"use client";
import { ChartColumn, ChartScatter, ChartSpline, Pencil } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { Fit } from "@/engine/fit";
import type { Point } from "@/engine/types";
import { plural, t } from "@/i18n";
import { copy, fileName, save, useCommands, useIntake } from "@/kit";
import { printIds, printOf } from "@/prints/prints";
import { useLocale } from "@/use-locale";
import { Check, checkOf } from "./Check";
import { makeCross } from "./cross";
import { Curve } from "./Curve";
import { Export } from "./Export";
import { countRows, hasComma, mimeTypes, obstacle, tableOf } from "./exporting";
import { Instrument } from "./Glass";
import { acceptedPictures } from "./handover";
import { Numbers } from "./Numbers";
import { Options } from "./Options";
import { toBase64 } from "./pictures";
import { projectEnding, writeProject } from "./project";
import { SeriesList } from "./SeriesList";
import { Stage, type StageHandle } from "./Stage";
import { TopBar } from "./TopBar";
import { type Tab, useEditor } from "./useEditor";
import { activeOf, addSeries, movePoint, removePoints, setPin, type Work } from "./work";
import { titleOf, type Tool, toolName, tools } from "./words";
import "./editor.css";

/** Follows a media query. On the server the screen is taken to be a large one. */
function useScreen(wanted: string): boolean {
  const listen = useCallback(
    (tell: () => void) => {
      const query = window.matchMedia(wanted);
      query.addEventListener("change", tell);
      return () => query.removeEventListener("change", tell);
    },
    [wanted],
  );
  return useSyncExternalStore(listen, () => window.matchMedia(wanted).matches, () => true);
}

const AxesIcon = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
    <path d="M5 7.5V19h11.5" />
    <circle cx="5" cy="4.8" r="2.2" />
    <circle cx="19.2" cy="19" r="2.2" />
  </svg>
);
const icons: Record<Tool, ReactNode> = {
  axes: <AxesIcon />,
  line: <ChartSpline size={22} strokeWidth={1.9} aria-hidden="true" />,
  bars: <ChartColumn size={22} strokeWidth={1.9} aria-hidden="true" />,
  dots: <ChartScatter size={22} strokeWidth={1.9} aria-hidden="true" />,
  hand: <Pencil size={21} strokeWidth={1.9} aria-hidden="true" />,
};

const tabs: readonly Tab[] = ["tool", "numbers", "check", "curve"];

/** What to do next, as long as nothing else has to be said. */
function advice(work: Work, tool: Tool): string {
  if (tool === "axes") {
    const missing = work.axes.pins.indexOf(null);
    if (missing >= 0) return t("Click where {name} belongs on the axis.", { name: ["X₁", "X₂", "Y₁", "Y₂"][missing] });
    return work.axes.values.some((value) => !value.trim()) ? t("Type in the values printed at the four pins.") : t("The blue marks should lie on the printed ones. Drag a pin to move it, or click a line, a bar or a dot to read it.");
  }
  return { line: t("Click a line to read it from end to end."), bars: t("Click a bar to measure all bars of its colour."), dots: t("Click a dot to find all the others like it."), hand: t("Click to set a point. Drag a point to move it.") }[tool];
}

export function Editor() {
  useLocale();
  const editor = useEditor();
  const { work, scales, look, setLook, tab, setTab, tool, pickTool, selected, setSelected, note, history, edit, openFile, openPrint, lost, addAt } = editor;
  const [tracing, setTracing] = useState(0);
  const [fit, setFit] = useState<Fit | null>(null);
  const [scale, setScale] = useState(1);
  /** On a phone the picture can make room for the numbers. */
  const [small, setSmall] = useState(false);
  const [cross] = useState(makeCross);
  const stage = useRef<StageHandle>(null);
  const wide = useScreen("(min-width: 940px)");
  const large = useScreen("(min-width: 940px) and (min-height: 860px)");
  const reveal = useCallback((place: Point) => stage.current?.reveal(place), []);

  const intake = useIntake({
    accept: `.${projectEnding},${acceptedPictures}`,
    dropText: t("Drop to read this chart"),
    onFiles: ([file]) => void openFile(file),
  });

  const choose = (next: Tool) => {
    pickTool(next);
    setTab("tool");
  };
  const stop = work ? obstacle(work) : "points";
  const saveTable = () => {
    if (!work || stop) return;
    save(new Blob([tableOf(work, look.format, look.layout, hasComma(look))], { type: mimeTypes[look.format] }), fileName(titleOf(work), look.format), { next: ["chartsnap"] });
  };
  // Cells from a clipboard are separated by tabs, whatever the file will use.
  const copyTable = () => {
    if (!work || stop) return;
    const rows = countRows(work);
    void copy(tableOf(work, look.format === "json" ? "json" : "tsv", look.layout, hasComma(look)), plural(rows, "Copied {count} point", "Copied {count} points"));
  };
  const showDoubt = (id: string) => {
    editor.activate(id);
    setTab("check");
  };
  const saveProject = async () => {
    if (!work) return;
    const { source } = work.picture;
    const bytes = "file" in source ? await toBase64(source.file) : undefined;
    save(new Blob([writeProject(work, look, bytes)], { type: "application/json" }), fileName(titleOf(work), projectEnding), { next: [] });
  };
  const removeSelected = () => {
    if (!work || selected === null) return;
    edit((now) => removePoints(now, activeOf(now).id, [selected]));
    setSelected(null);
  };

  useCommands([
    { id: "open", title: t("Open chart"), group: t("File"), keys: "mod+o", run: intake.pick, also: "picture image png jpg project" },
    { id: "save", title: { csv: t("Save CSV"), tsv: t("Save TSV"), json: t("Save JSON") }[look.format], group: t("File"), keys: "mod+s", run: saveTable, when: stop === null, also: "download export" },
    { id: "copy", title: t("Copy the table"), group: t("File"), run: copyTable, when: stop === null },
    { id: "project", title: t("Save project"), group: t("File"), run: () => void saveProject(), when: work !== null },
    { id: "undo", title: t("Undo"), group: t("Edit"), keys: "mod+z", run: history.undo, when: history.canUndo },
    { id: "redo", title: t("Redo"), group: t("Edit"), keys: ["mod+shift+z", "mod+y"], run: history.redo, when: history.canRedo },
    { id: "delete", title: t("Remove the selected point"), group: t("Edit"), keys: ["delete", "backspace"], run: removeSelected, when: selected !== null },
    { id: "deselect", title: t("Deselect"), group: t("Edit"), keys: "escape", run: () => setSelected(null), when: selected !== null, onlyKeys: true },
    { id: "series", title: t("Add series"), group: t("Edit"), run: () => edit(addSeries), when: work !== null },
    // The picture listens to these itself. They stand here for the list of keys.
    { id: "cross", title: t("Move the crosshair or a chosen point by one pixel"), group: t("On the picture"), keys: "←+↑+↓+→" },
    { id: "cross-ten", title: t("Move by ten pixels"), group: t("On the picture"), keys: "shift+←+↑+↓+→" },
    { id: "cross-enter", title: t("Click at the crosshair"), group: t("On the picture"), keys: "enter", run: () => stage.current?.enter(), onlyKeys: true },
    { id: "size", title: t("Enlarge, reduce or fit the picture"), group: t("On the picture"), keys: ["plus", "-", "0"] },
    ...tools.map((one) => ({ id: `tool-${one}`, title: t("Tool: {name}", { name: toolName(one) }), group: t("Tools"), run: () => choose(one) })),
    { id: "tracing", title: t("Tracing paper"), group: t("Tools"), run: () => setTracing(tracing ? 0 : 0.9) },
    ...printIds.map((id) => ({ id: `sample-${id}`, title: t("Open sample: {title}", { title: t(printOf(id).title) }), group: t("Samples"), run: () => void openPrint(id, false) })),
  ]);

  const check = useMemo(() => (work && tab === "check" ? checkOf(activeOf(work)) : null), [work, tab]);
  const focusValue = (index: number) => {
    setTab("tool");
    // The field may only appear with the tab.
    requestAnimationFrame(() => document.getElementById(`value-${index}`)?.focus({ preventScroll: true }));
  };
  const place = (at: Point) => {
    if (!work) return;
    if (selected !== null) edit((now) => movePoint(now, activeOf(now).id, selected, at));
    else if (tool === "axes") {
      const index = editor.chosen ?? work.axes.pins.indexOf(null);
      if (index < 0) void editor.readAny(at);
      else {
        edit((now) => setPin(now, index, at));
        editor.setChosen(null);
      }
    } else if (tool === "hand") addAt(at);
    else void editor.read(at, { kind: tool });
    reveal(at);
  };
  const turnTab = (event: KeyboardEvent) => {
    const way = { ArrowRight: 1, ArrowLeft: -1, Home: -9, End: 9 }[event.key];
    if (!way) return;
    event.preventDefault();
    const turn = document.documentElement.dir === "rtl" && Math.abs(way) === 1 ? -way : way;
    const next = tabs[Math.min(tabs.length - 1, Math.max(0, tabs.indexOf(tab) + turn))];
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  const tabName: Record<Tab, string> = { tool: toolName(tool), numbers: t("Numbers"), check: t("Check"), curve: t("Curve") };

  return (
    <div className="desk" data-busy={note?.tone === "busy" || undefined}>
      <h1 className="unseen">Turn a chart image into a data table</h1>
      {work && scales ? (
        <TopBar editor={editor} work={work} onOpen={intake.pick} onSaveProject={() => void saveProject()} />
      ) : (
        <div className="desk-bar">
          <span className="title-field" />
        </div>
      )}
      <div className="rail" role="radiogroup" aria-label={t("Tools")}>
        {tools.map((one) => (
          <label key={one}>
            <input type="radio" name="tool" checked={tool === one} disabled={!work} onChange={() => choose(one)} onClick={() => setTab("tool")} />
            {icons[one]}
            <span>{toolName(one)}</span>
          </label>
        ))}
      </div>
      <div className="middle" data-small={small || undefined}>
        <p className="note" data-tone={note?.tone} role="status">
          {note ? note.words() : work ? advice(work, tool) : t("Opening the last chart …")}
        </p>
        {work && scales ? (
          <Stage editor={editor} work={work} scales={scales} cross={cross} tracing={tracing} onTracing={(on) => setTracing(on ? 0.9 : 0)} fit={fit} spot={check && check.largest >= 0.5 ? check.worst : null} floating={!large} small={small} onSmall={setSmall} onScale={setScale} onPin={focusValue} handle={stage} />
        ) : (
          <div className="easel">
            <div className="stage">
              <div className="sheet sheet-blank" />
            </div>
          </div>
        )}
        {lost && (
          <div className="lost" role="alert">
            <p>{t("The picture of this chart cannot be shown any more. Your numbers are still here.")}</p>
            <button type="button" className="button small" onClick={intake.pick}>
              Open chart
            </button>
          </div>
        )}
      </div>
      <div className="panel">
        {work && scales && (
          <>
            {large && <Instrument cross={cross} work={work} loaded={editor.loaded} scale={scale} selected={selected} scales={scales} />}
            {wide && <SeriesList editor={editor} work={work} />}
            <div className="tabs" role="tablist" aria-label={t("Settings and results")} onKeyDown={turnTab}>
              {tabs.map((one) => (
                <button key={one} id={`tab-${one}`} type="button" role="tab" aria-selected={tab === one} aria-controls="tab-panel" tabIndex={tab === one ? 0 : -1} onClick={() => setTab(one)}>
                  {tabName[one]}
                </button>
              ))}
            </div>
            <div className="tab-panel" id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} tabIndex={-1}>
              {!wide && (tab === "numbers" || (tab === "tool" && tool !== "axes")) && <SeriesList editor={editor} work={work} compact />}
              {tab === "tool" && <Options editor={editor} work={work} scales={scales} onPlace={place} />}
              {tab === "numbers" && <Numbers editor={editor} work={work} scales={scales} compact={!wide} onReveal={reveal} />}
              {tab === "check" && <Check editor={editor} work={work} scales={scales} tracing={tracing} onTracing={setTracing} onReveal={reveal} />}
              {tab === "curve" && <Curve work={work} scales={scales} onFit={setFit} />}
            </div>
            <Export work={work} look={look} compact={!wide} onLook={setLook} onSave={saveTable} onCopy={copyTable} onCheck={showDoubt} />
          </>
        )}
      </div>
      {intake.field}
    </div>
  );
}
