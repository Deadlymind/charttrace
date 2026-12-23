"use client";
// The state of the editor: the work with its history and draft, and the jobs
// that read the picture.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { newSeries, scalesOf, type Series } from "@/engine/document";
import { probe } from "@/engine/colour";
import { roomForDots } from "@/engine/dots";
import { ask, newestOnly } from "@/engine/reader";
import { doubtsOf } from "@/engine/doubts";
import { coveredBy } from "@/engine/found";
import { type Axes, foundAt, plotArea } from "@/engine/scale";
import type { Point } from "@/engine/types";
import { plural, t } from "@/i18n";
import { readableSize, readKey, removeKey, toast, useDraft, useHistory } from "@/kit";
import { glyphs } from "@/prints/glyphs";
import { axesOf, hatsLost, isPrintId, placeOn, type PrintId, printOf } from "@/prints/prints";
import { readPrint } from "@/prints/read";
import { scanOf } from "@/prints/render";
import { useLocale } from "@/use-locale";
import type { Look } from "./exporting";
import { draftName, type Handover, handoverKey, largestPicture } from "./handover";
import { fromBase64, type Loaded, load, PictureError, pictureFromPrint, pictureOf, straightened } from "./pictures";
import { type Project, projectEnding, readProject } from "./project";
import { activeOf, addPoint, mostSeries, newWork, type Picture, take, takeAxes, type Work } from "./work";
import { doubtText, figure, firstDoubt, measureText, type Tool, unclearText } from "./words";

/** The four sheets of the panel. The first one belongs to the tool in hand. */
export type Tab = "tool" | "numbers" | "check" | "curve";
type Saved = { work: Work; look: Look };
/** One line above the picture: what to do next, or what has just happened. */
export type Note = { tone: "done" | "problem" | "busy" | "doubt"; words: () => string };

const version = 1;
/** A page that is tilted by no more than this, in degrees, is read as it is. */
const readable = 3;

/** The name of a series is written once. So a sample waits until the words of the language are there, for three seconds at most. */
const wordsThere = (): Promise<void> =>
  new Promise((go) => {
    const { wordsEarly: early } = window;
    if (!early || early.lang === document.documentElement.lang) return go();
    window.addEventListener("loadout-language", () => go(), { once: true });
    setTimeout(go, 3000);
  });

export type Editor = ReturnType<typeof useEditor>;

export function useEditor() {
  const language = useLocale();
  const history = useHistory<Work | null>(null);
  const { value: work, set, amend, reset, undo } = history;
  const [look, setLook] = useState<Look>({ format: "csv", layout: "rows" });
  const [tool, setTool] = useState<Tool>("line");
  const [chosen, setChosen] = useState<number | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const [pixels, setPixels] = useState<{ of: string; loaded: Loaded } | null>(null);
  const [lost, setLost] = useState(false);
  const [tab, setTab] = useState<Tab>("numbers");
  /** Numbers for everything that is being opened. What was begun earlier must not cover what is already shown. */
  const order = useRef({ begun: 0, shown: 0 });
  /** The file that is being opened just now. */
  const opening = useRef<Promise<void>>(Promise.resolve());

  const latest = useRef(work);
  useEffect(() => {
    latest.current = work;
  });

  const done = useCallback((words: () => string) => setNote({ tone: "done", words }), []);
  const problem = useCallback((words: () => string) => setNote({ tone: "problem", words }), []);
  const busy = useCallback((words: () => string) => setNote({ tone: "busy", words }), []);
  const doubt = useCallback((words: () => string) => setNote({ tone: "doubt", words }), []);

  /** A change by the visitor. The message about the step before is then out of date. */
  const edit = useCallback(
    (change: (work: Work) => Work, label?: string) => {
      set((now) => now && change(now), label);
      setNote((now) => (now?.tone === "busy" ? now : null));
    },
    [set],
  );

  const pickTool = useCallback((next: Tool) => {
    setTool(next);
    setChosen(null);
    setNote(null);
    if (next === "axes") setSelected(null);
  }, []);
  const activate = useCallback(
    (id: string) => {
      setSelected(null);
      // Which series is chosen is no change to the work: no step to undo, and what can be redone stays.
      amend((now) => now && { ...now, active: id });
      const kind = latest.current?.series.find((one) => one.id === id);
      if (kind?.points.length) setTool(kind.kind);
    },
    [amend],
  );

  // The pixels belong to the picture. They are loaded again after undo, or in another language.
  const picture = work?.picture;
  useEffect(() => {
    if (!picture) return;
    let gone = false;
    void language;
    load(picture).then(
      (made) => {
        if (gone) return;
        setPixels({ of: picture.id, loaded: made });
        setLost(false);
      },
      () => {
        if (!gone) setLost(true);
      },
    );
    return () => {
      gone = true;
    };
  }, [picture, language]);

  const begin = useCallback(() => {
    order.current.begun += 1;
    return order.current.begun;
  }, []);
  /** Shows other work. The work before stays in the history, one step back. Returns false when something newer is on the table. */
  const show = useCallback(
    (next: Work, view: { turn: number; tool: Tool; tab?: Tab; look?: Look }): boolean => {
      if (view.turn < order.current.shown) return false;
      order.current.shown = view.turn;
      if (latest.current) set(next);
      else reset(next);
      latest.current = next;
      setSelected(null);
      setChosen(null);
      setTool(view.tool);
      setTab(view.tab ?? "numbers");
      if (view.look) setLook(view.look);
      return true;
    },
    [set, reset],
  );

  const refuse = useCallback(
    (file: File, reason: unknown) => {
      setNote(null);
      if (reason instanceof PictureError && reason.problem === "small") toast.error(t("This picture is too small."), { description: t("Use a chart at least two pixels wide and two pixels tall.") });
      else toast.error(t("Unable to open this file."), { description: t("{name} may be damaged, or in a format this browser does not know. Save the chart as PNG and try again.", { name: file.name }) });
    },
    [],
  );

  /** Looks for the axes and the numbers beside them. Null when there are none. */
  const findAxes = useCallback(
    async (of: Picture): Promise<Axes | null> => {
      busy(() => t("Looking for the axes …"));
      return load(of)
        .then(({ key }) => ask("axes", key, { glyphs: glyphs() }))
        .catch(() => null);
    },
    [busy],
  );
  /** A photo that is far from straight, turned straight. Null when a picture can stay as it is. */
  const straighten = useCallback(async (of: Picture): Promise<{ picture: Picture; by: number } | null> => {
    try {
      const tilt = await ask("turn", (await load(of)).key, {});
      return tilt !== null && Math.abs(tilt) > readable ? { picture: await straightened(of, tilt), by: Math.abs(tilt) } : null;
    } catch {
      return null;
    }
  }, []);
  /** Says what the search for the axes has left to do. */
  const tellAxes = useCallback(
    ({ axes }: Work) => {
      const open = axes.values.filter((value) => !value.trim()).length;
      if (unclearText(axes)) doubt(() => `${t("Found the axes.")} ${unclearText(axes)} ${t("Choose below the four values.")}`);
      else if (open === 0 && axes.names) done(() => t("Found the axes. The names on the axis are counted from 1 to {last}. Compare the other values with the picture, then click what you want to read.", { last: axes.values[axes.names?.side === "x" ? 1 : 2] }));
      else if (open === 0) done(() => t("Found the axes and read their numbers. Compare the four values with the picture, then click what you want to read."));
      else if (open === 4) done(() => t("Found the axes. Type in the values printed at the four pins."));
      else doubt(() => t("Found the axes, but not all of their numbers. Drag the pins without a value onto printed numbers and type those in."));
    },
    [done, doubt],
  );

  /** Places the pins anew, for a picture that is already on the table. */
  const suggestAxes = useCallback(async () => {
    const before = latest.current;
    if (!before) return;
    const found = await findAxes(before.picture);
    const now = latest.current;
    if (now?.picture.id !== before.picture.id) return;
    if (!found) {
      problem(() => t("No axes found. Put the four pins on them yourself."));
      return;
    }
    const next = takeAxes(now, found);
    set(next);
    latest.current = next;
    tellAxes(next);
  }, [findAxes, problem, set, tellAxes]);

  const openPicture = useCallback(
    async (file: File) => {
      const turn = begin();
      busy(() => t("Opening {name} …", { name: file.name }));
      try {
        const next = await pictureOf(file, file.name || "chart.png");
        const first = !latest.current;
        const plain = newWork(next);
        if (!show(plain, { turn, tool: "axes", tab: "tool" })) return;
        const straight = await straighten(next);
        const axes = await findAxes(straight?.picture ?? next);
        if (latest.current?.picture.id !== next.id) return;
        if (straight) {
          // The picture as it was opened stays one step back.
          const fresh = newWork(straight.picture);
          const ready = axes ? takeAxes(fresh, axes) : fresh;
          set(ready);
          latest.current = ready;
          toast(t("Turned the picture by {angle}°.", { angle: figure(Math.round(straight.by * 10) / 10) }), { description: t("It was not straight. Undo brings back the one you opened."), action: { label: t("Undo"), onClick: undo } });
          if (axes) {
            tellAxes(ready);
            return;
          }
        }
        if (!axes) {
          setChosen(0);
          done(() => t("Put the four pins on the axes: click where X₁ belongs."));
          return;
        }
        const ready = takeAxes(latest.current, axes);
        // Finding the axes belongs to opening: one step back leads to the chart before.
        if (first && latest.current === plain) reset(ready);
        else {
          if (latest.current === plain) undo();
          set(ready);
        }
        latest.current = ready;
        tellAxes(ready);
      } catch (reason) {
        refuse(file, reason);
      }
    },
    [begin, busy, done, findAxes, refuse, reset, set, show, straighten, tellAxes, undo],
  );

  const openProject = useCallback(
    async (file: File) => {
      const turn = begin();
      const project: Project | null = await file.text().then(readProject, () => null);
      if (!project) {
        toast.error(t("This is not a ChartTrace project."), { description: t("The file is damaged, or comes from another program. Choose a file that was saved here, or open a picture.") });
        return;
      }
      const { picture: saved, axes, series, active, digits: exact, look, title } = project;
      try {
        let next: Picture;
        if ("print" in saved) next = pictureFromPrint(saved.print);
        else next = await pictureOf(await fromBase64(saved.bytes, saved.type), saved.name);
        if (next.width !== saved.width || next.height !== saved.height) throw new PictureError("broken");
        if (show({ title, picture: next, axes, series, active, digits: exact }, { turn, tool: series.find((one) => one.id === active)?.kind ?? "line", look })) done(() => t("Opened {name}.", { name: file.name }));
      } catch (reason) {
        refuse(file, reason);
      }
    },
    [begin, done, refuse, show],
  );

  /** Opens whatever a visitor drops here. */
  const openFile = useCallback(
    (file: File): Promise<void> => {
      if (file.size > largestPicture * 1.4) {
        toast.error(t("This file is too large."), { description: t("It has {size}. ChartTrace takes pictures of up to 32 MB.", { size: readableSize(file.size) }) });
        return Promise.resolve();
      }
      opening.current = file.name.toLowerCase().endsWith(`.${projectEnding}`) ? openProject(file) : openPicture(file);
      return opening.current;
    },
    [openPicture, openProject],
  );

  /**
   * Opens a print of the archive and lets the reader read it: all of it, or only the first series.
   * Turn 0 is for a print that nobody asked for. Everything else covers it, and it covers nothing.
   */
  const openPrint = useCallback(
    async (id: PrintId, all: boolean, turn = begin()) => {
      const print = printOf(id);
      busy(() => t("Reading {title} …", { title: t(print.title) }));
      const next = pictureFromPrint(id);
      try {
        const scan = await scanOf(print, 2);
        const read = await readPrint(all ? print : { ...print, series: print.series.slice(0, 1) }, scan);
        await wordsThere();
        const series = read.map((one) => ({ ...one, name: t(one.name) }));
        if (!show(newWork(next, axesOf(print, 2), series), { turn, tool: series[0]?.kind ?? "line" })) return;
        const work = latest.current;
        const unsure = work && firstDoubt(work);
        if (unsure) doubt(() => `${t("This print has been read.")} ${firstDoubt(work)?.text ?? ""}`);
        else if (all || print.series.length === 1) done(() => t("All of this print has been read. Move a point, or open a chart of your own."));
        else done(() => t("One series has been read. Click another one to add it."));
      } catch {
        if (show(newWork(next, axesOf(print, 2)), { turn, tool: print.series[0].kind, tab: "tool" })) problem(() => t("This print could not be read in your browser."));
      }
    },
    [begin, busy, done, doubt, problem, show],
  );

  /** Takes over what was read with the loupe on the home page. */
  const openHats = useCallback(
    (values: readonly (number | null)[]) => {
      const print = printOf("hats");
      const [{ name }] = print.series;
      const points = values.flatMap((value, index) => {
        if (value === null || index >= hatsLost.length) return [];
        const { x, y } = placeOn(print, 1894 + index, value);
        return [{ x: x * 2, y: y * 2 }];
      });
      show(newWork(pictureFromPrint("hats"), axesOf(print, 2), [{ ...newSeries("hand"), name: t(name), points, joined: true }]), { turn: begin(), tool: "line" });
      done(() => t("Here are the points you read with the loupe. Click the line to read it anew."));
    },
    [begin, done, show],
  );

  // First what another page handed over, then the draft, then something to try.
  const begun = useRef(false);
  const draft = useDraft<Saved>(
    draftName,
    useMemo(() => (work ? { work, look } : null), [work, look]),
    (saved) => {
      // While the page opens, a picture that was chosen in the meantime goes first.
      if (!saved?.work?.picture || (latest.current && !begun.current)) return;
      const { kind, points } = activeOf(saved.work);
      const view = points.length ? ({ tool: kind, tab: "numbers" } as const) : ({ tool: "axes", tab: "tool" } as const);
      if (begun.current) {
        // The version of another tab, which the visitor has just asked for. Undo leads back.
        if (show(saved.work, { turn: begin(), look: saved.look, ...view })) setNote(null);
        return;
      }
      reset(saved.work);
      latest.current = saved.work;
      if (saved.look) setLook(saved.look);
      setTool(view.tool);
      setTab(view.tab);
    },
    version,
  );
  useEffect(() => {
    if (!draft.ready || begun.current) return;
    begun.current = true;
    const start = async () => {
      const address = new URL(location.href);
      const sample = address.searchParams.get("sample");
      if (sample !== null) {
        address.searchParams.delete("sample");
        window.history.replaceState(window.history.state, "", address);
      }
      const handed = await readKey<Handover>(handoverKey).catch(() => undefined);
      if (handed) await removeKey(handoverKey).catch(() => undefined);
      if (handed && "file" in handed) await openFile(handed.file);
      else if (handed) openHats(handed.values);
      else if (isPrintId(sample)) await openPrint(sample, true);
      // A file from another app may be on its way. The sample is only for a table that stays empty.
      await opening.current;
      if (!latest.current) await openPrint("umbrellas", false, 0);
    };
    void start();
  }, [draft.ready, openFile, openHats, openPrint]);

  /** Where the grid was clicked instead of a line. Whoever clicks there once more means it. */
  const refused = useRef<Point | null>(null);

  /** Reads the line, the bars or the dots at a place. With `into`, that series is read anew. */
  const read = useCallback(
    async (place: Point, options: { kind: "line" | "bars" | "dots"; reach?: number; tolerance?: number | null; upright?: boolean; into?: Series; label?: string }): Promise<void> => {
      const before = latest.current;
      if (!before) return;
      const { kind, into, upright, label } = options;
      const tolerance = options.tolerance === undefined ? null : options.tolerance;
      try {
        const { key, pixels } = await load(before.picture);
        const area = plotArea(before.axes, pixels);
        // A finger hits less exactly than a mouse, so the click is first moved onto the mark next to it.
        const near = kind === "bars" ? null : probe(pixels, place, kind === "dots" ? roomForDots(area, pixels) : area, options.reach ?? 8);
        const seed = near ? { x: near.x + 0.5, y: near.y + 0.5 } : place;
        const input = { seed, area, tolerance: tolerance ?? undefined };
        if (!into) busy(() => (kind === "line" ? t("Following the line …") : kind === "bars" ? t("Measuring the bars …") : t("Looking for the dots …")));
        if (kind === "line" && !into) {
          const again = refused.current !== null && Math.hypot(place.x - refused.current.x, place.y - refused.current.y) < 12;
          refused.current = null;
          if (!again && (await ask("grid", key, { seed: place, area, reach: options.reach ?? 8 }))) {
            refused.current = place;
            problem(() => t("That looks like an axis or a line of the grid. Click it once more to read it all the same."));
            return;
          }
        }
        let found: Parameters<typeof take>[1] | null = null;
        if (kind === "line") {
          const path = await ask("line", key, input);
          found = path && { kind, seed, path };
        } else if (kind === "bars") {
          const bars = await ask("bars", key, { ...input, upright });
          found = typeof bars === "string" ? null : { kind, seed, bars };
        } else {
          const dots = await ask("dots", key, input);
          if (dots === "not-a-dot") {
            problem(() => t("This mark is too large for a dot. Click a single dot, or choose Bars or Line."));
            return;
          }
          found = typeof dots === "string" ? null : { kind, seed, dots };
        }
        // Pins alone do not say how far a chart reaches. What was read may then be only a part of it.
        if (found && !foundAt(before.axes).frame) {
          const look = found.kind === "line" ? found.path : found.kind === "bars" ? found.bars.look : found.dots.look;
          found.beyond = await ask("beyond", key, { area: coveredBy(found, area), ink: look.ink, tolerance: look.tolerance });
        }
        if (latest.current?.picture.id !== before.picture.id) return;
        if (!found) {
          problem(() => (kind === "line" ? t("No line found here. Click the middle of a stroke, or enlarge the picture first.") : kind === "bars" ? t("No bar found here. Click the coloured area of a bar.") : t("No dot found here. Click the middle of a dot.")));
          return;
        }
        const now = latest.current;
        const next = take(now, found, tolerance, into?.id);
        if (!next) {
          problem(() => t("There is room for {count} series. Remove one before you add another.", { count: mostSeries }));
          return;
        }
        set(next, label);
        latest.current = next;
        setSelected(null);
        if (into) return;
        // The first thing that is read replaces the instructions with the result.
        const first = activeOf(before).kind !== kind || !activeOf(before).points.length;
        setTab((shown) => (shown === "tool" && first ? "numbers" : shown));
        const count = activeOf(next).points.length;
        const [unsure] = doubtsOf(activeOf(next), next.axes);
        if (unsure) doubt(() => `${plural(count, "Read {count} point.", "Read {count} points.")} ${doubtText(unsure, activeOf(next), next)}`);
        else if (kind === "line") done(() => plural(count, "Read {count} point along the line. Click another line to add it.", "Read {count} points along the line. Click another line to add it."));
        else if (kind === "bars") done(() => `${plural(count, "Measured {count} bar. Click a bar of another colour to add it.", "Measured {count} bars. Click a bar of another colour to add them.")} ${measureText(activeOf(next), scalesOf(next.axes)) ?? ""}`.trim());
        else done(() => plural(count, "Found {count} dot. Click a dot of another colour to add it.", "Found {count} dots. Click a dot of another colour to add them."));
      } catch {
        problem(() => t("The picture could not be read. Reload the page and try again."));
      }
    },
    [busy, done, doubt, problem, set],
  );

  /** Reads whatever lies at a place, and takes up the tool for it. */
  const readAny = useCallback(
    async (place: Point, reach = 8): Promise<void> => {
      const before = latest.current;
      if (!before) return;
      busy(() => t("Looking at this place …"));
      const kind = await load(before.picture)
        .then(({ key, pixels }) => ask("kind", key, { seed: place, area: plotArea(before.axes, pixels), reach }))
        .catch(() => null);
      if (latest.current?.picture.id !== before.picture.id) return;
      if (!kind) {
        problem(() => t("Nothing found here. Click the middle of a line, a bar or a dot."));
        return;
      }
      setTool(kind);
      await read(place, { kind, reach });
    },
    [busy, problem, read],
  );

  /** For sliders: reads the active series again, always with the newest setting only. */
  const readAgain = useMemo(
    () =>
      newestOnly(async ({ tolerance, upright }: { tolerance: number | null; upright?: boolean }) => {
        const now = latest.current;
        const series = now && activeOf(now);
        if (!series?.seed || series.kind === "hand") return;
        await read(series.seed, { kind: series.kind, tolerance, upright, into: series, label: "tolerance" });
      }),
    [read],
  );

  const addAt = useCallback(
    (place: Point) => {
      const now = latest.current;
      if (!now) return;
      const { work: next, index } = addPoint(now, activeOf(now).id, place);
      set(next);
      latest.current = next;
      setSelected(index);
      setNote(null);
    },
    [set],
  );

  /** One step back or on. What was said about the step before is then out of date. */
  const steps = useMemo(() => {
    const quiet = (step: () => void) => () => {
      step();
      setNote(null);
    };
    return { ...history, undo: quiet(history.undo), redo: quiet(history.redo) };
  }, [history]);

  const scales = useMemo(() => work && scalesOf(work.axes), [work]);
  // Undo can take away the point that was selected.
  const point = work && selected !== null && selected < activeOf(work).points.length ? selected : null;
  const loaded = work && pixels?.of === work.picture.id ? pixels.loaded : null;
  return { history: steps, work, scales, look, setLook, tab, setTab, tool, pickTool, chosen, setChosen, selected: point, setSelected, note, done, problem, loaded, lost, draft, edit, activate, openFile, openPrint, suggestAxes, read, readAny, readAgain, addAt };
}
