"use client";
import { ChevronsDownUp, ChevronsUpDown, Maximize, Minus, Plus, SquareDashed } from "lucide-react";
import { type PointerEvent, type Ref, useCallback, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { colourAt, commonColour, difference } from "@/engine/colour";
import type { Scales, Series } from "@/engine/document";
import type { Fit } from "@/engine/fit";
import { heightAt } from "@/engine/path";
import { clamp, type Point, wholeArea } from "@/engine/types";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import type { Cross } from "./cross";
import { Glass, readout } from "./Glass";
import { paintScene } from "./paint";
import { Pins } from "./Pins";
import type { Editor } from "./useEditor";
import { fitView, holdView, revealView, type Room, toPicture, toScreen, type View, zoomView } from "./view";
import { activeOf, movePoint, setPin, type Work } from "./work";
import { titleOf } from "./words";

export type StageHandle = {
  /** Brings a place of the picture into view, and puts the crosshair there. */
  reveal: (place: Point) => void;
  /** What Enter does while nothing else has the focus. */
  enter: () => void;
};

type Props = {
  editor: Editor;
  work: Work;
  scales: Scales;
  cross: Cross;
  /** Thickness of the tracing paper, 0 to 1. */
  tracing: number;
  onTracing: (on: boolean) => void;
  fit: Fit | null;
  spot: Point | null;
  /** The loupe has no place of its own on small screens and then lies on the picture. */
  floating: boolean;
  /** On a phone the picture can be folded to a strip, so that there is more room for the numbers. */
  small: boolean;
  onSmall: (small: boolean) => void;
  onScale: (scale: number) => void;
  /** A pin was placed or clicked: time to type its value. */
  onPin: (index: number) => void;
  handle: Ref<StageHandle>;
};

type Drag = { kind: "press"; from: Point; touch: boolean } | { kind: "pan"; from: Point; view: View } | { kind: "point"; index: number; off: Point; moved: boolean } | { kind: "pinch"; span: number; middle: Point; view: View } | { kind: "over" };

const still: View = { scale: 1, x: 0, y: 0 };

/** Whether the keyboard belongs to nothing in particular. On small screens the arrow keys then scroll the page. */
const idle = (): boolean => {
  const held = document.activeElement;
  return (!held || held === document.body || held.id === "workspace") && window.matchMedia("(min-width: 940px)").matches && !document.querySelector("dialog:modal");
};

export function Stage({ editor, work, scales, cross, tracing, onTracing, fit, spot, floating, small, onSmall, onScale, onPin, handle }: Props) {
  useLocale();
  const { tool, loaded, chosen, selected, setChosen, setSelected, edit, read, readAny, addAt, activate, done } = editor;
  const { picture } = work;
  const described = useId();
  const frame = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const marks = useRef<HTMLCanvasElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const lines = useRef<HTMLDivElement>(null);
  const tagX = useRef<HTMLOutputElement>(null);
  const tagY = useRef<HTMLOutputElement>(null);
  const pointers = useRef(new Map<number, Point>());
  const drag = useRef<Drag | null>(null);
  const [size, setSize] = useState<Room>({ width: 0, height: 0 });
  // Null as long as nobody has moved the picture: it then always fits the table.
  const [moved, setMoved] = useState<{ picture: string; view: View } | null>(null);
  const [touching, setTouching] = useState(false);
  const [corner, setCorner] = useState<"left" | "right">("right");
  const [over, setOver] = useState(false);
  const [spoken, setSpoken] = useState("");
  const speaking = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const own = moved && moved.picture === picture.id ? moved.view : null;
  const view = own ?? (size.width ? fitView(picture, size) : still);
  const ready = size.width > 0;
  const setView = useCallback((next: View) => setMoved({ picture: picture.id, view: next }), [picture.id]);

  useLayoutEffect(() => {
    const element = frame.current;
    if (!element) return;
    const watch = new ResizeObserver(([{ contentRect }]) => {
      // On small screens the buttons lie on the table, and the picture ends above them.
      const covered = element.getBoundingClientRect().bottom - (bar.current?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY);
      const strip = element.closest("[data-small]") !== null;
      setSize({ width: contentRect.width, height: contentRect.height, foot: covered > 4 && !strip ? covered : 0 });
    });
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  useEffect(() => onScale(view.scale), [onScale, view.scale]);

  // The pixels themselves lie on the table, not a copy of them.
  useEffect(() => {
    if (!ready) return;
    if (loaded) holder.current?.replaceChildren(loaded.canvas);
    else holder.current?.replaceChildren();
  }, [loaded, ready]);

  useEffect(() => {
    const canvas = marks.current;
    const pen = canvas?.getContext("2d");
    if (!canvas || !pen || !size.width) return;
    const dense = Math.min(3, window.devicePixelRatio || 1);
    const [wide, high] = [Math.round(size.width * dense), Math.round(size.height * dense)];
    if (canvas.width !== wide || canvas.height !== high) {
      canvas.width = wide;
      canvas.height = high;
    }
    pen.setTransform(dense, 0, 0, dense, 0, 0);
    paintScene(pen, { view, size, work, selected, tracing, axes: tool === "axes", fit, spot });
  });

  // The crosshair and its two readings follow the pointer without asking React.
  useEffect(() => {
    const paint = (place: Point | null) => {
      const element = lines.current;
      if (!element) return;
      element.hidden = !place;
      setOver(place !== null);
      if (!place) return;
      const { x, y } = toScreen(view, place);
      element.style.setProperty("--x", `${x}px`);
      element.style.setProperty("--y", `${y}px`);
      if (tagX.current) tagX.current.textContent = readout(scales.x, place);
      if (tagY.current) tagY.current.textContent = readout(scales.y, place);
      setCorner(x > size.width / 2 ? "left" : "right");
    };
    paint(cross.place);
    return cross.listen(paint);
  }, [cross, view, scales, size.width]);

  const zoom = useCallback(
    (factor: number, at?: Point) => {
      setView(zoomView(view, factor, at ?? { x: size.width / 2, y: size.height / 2 }, picture, size));
    },
    [view, size, picture, setView],
  );
  const reveal = useCallback(
    (place: Point) => {
      const next = revealView(view, place, picture, size);
      if (next !== view) setView(next);
      cross.set(place);
    },
    [view, picture, size, setView, cross],
  );
  // React listens to the wheel passively, which would let the page scroll along.
  const wheel = useRef<(event: WheelEvent) => void>(() => undefined);
  useEffect(() => {
    wheel.current = (event) => {
      const box = frame.current?.getBoundingClientRect();
      if (!box) return;
      const lined = event.deltaMode === 1 ? 16 : 1;
      if (event.ctrlKey || event.metaKey) {
        event.preventDefault();
        zoom(Math.exp(-clamp(event.deltaY * lined, -120, 120) * 0.0045), { x: event.clientX - box.left, y: event.clientY - box.top });
      } else if (own && (picture.width * view.scale > size.width || picture.height * view.scale > size.height)) {
        event.preventDefault();
        const [dx, dy] = event.shiftKey && !event.deltaX ? [event.deltaY, 0] : [event.deltaX, event.deltaY];
        setView(holdView({ ...view, x: view.x - dx * lined, y: view.y - dy * lined }, picture, size));
      }
    };
  });
  useEffect(() => {
    const element = frame.current;
    const turn = (event: WheelEvent) => wheel.current(event);
    element?.addEventListener("wheel", turn, { passive: false });
    return () => element?.removeEventListener("wheel", turn);
  }, []);

  const paper = useMemo(() => loaded && commonColour(loaded.pixels, wholeArea(loaded.pixels), 3), [loaded]);
  /** Whether a place lies on a mark that has another colour than this series. */
  const onOther = ({ ink }: Series, place: Point): boolean => {
    const { x, y } = toPicture(view, place);
    if (!loaded || !paper || !ink || x < 0 || y < 0 || x >= picture.width || y >= picture.height) return false;
    const colour = colourAt(loaded.pixels, Math.floor(x), Math.floor(y));
    return difference(colour, paper) > 60 && difference(colour, ink) > 60;
  };

  /** The point next to a place on screen: first of the active series, then of the others. */
  const pointNear = (place: Point, touch: boolean): { id: string; index: number } | null => {
    const active = activeOf(work);
    for (const series of [active, ...work.series.filter((one) => one !== active)]) {
      let best = -1;
      // Who clicks on a bar means that bar, and not the end of the one below it.
      let least = onOther(series, place) ? (touch ? 8 : 5) : touch ? 20 : 9;
      series.points.forEach((point, index) => {
        const spotted = toScreen(view, point);
        const away = Math.hypot(spotted.x - place.x, spotted.y - place.y);
        if (away < least) [best, least] = [index, away];
      });
      if (best >= 0) return { id: series.id, index: best };
    }
    return null;
  };

  /** What a click does depends on the tool. */
  const act = (place: Point, touch: boolean, mouse = false) => {
    const reach = touch ? 18 : 7;
    const wide = clamp(reach / view.scale, 8, 120);
    if (tool === "axes") {
      const index = chosen ?? work.axes.pins.indexOf(null);
      if (index < 0) {
        // With all pins in their places, the next click is for the chart itself. Before that it may be meant for a pin.
        if (work.axes.values.every((value) => value.trim())) void readAny(place, wide);
        else done(() => t("All four pins are placed. Drag one onto any printed number, and type that number in."));
        return;
      }
      edit((now) => setPin(now, index, place));
      const next = work.axes.pins.findIndex((pin, at) => pin === null && at !== index);
      setChosen(next < 0 ? null : next);
      if (mouse) onPin(index);
      return;
    }
    if (tool === "hand") {
      addAt(place);
      return;
    }
    for (const series of [activeOf(work), ...work.series]) {
      const height = series.path && place.x >= series.path.left ? heightAt(series.path, place.x) : null;
      if (tool !== "line" || height === null || !series.points.length || Math.abs(height - place.y) * view.scale > reach) continue;
      if (series.id !== work.active) activate(series.id);
      else {
        addAt({ x: place.x, y: height });
        done(() => t("Added a point on the line."));
      }
      return;
    }
    void read(place, { kind: tool, reach: wide });
  };

  const spotOf = (event: PointerEvent): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - box.left, y: event.clientY - box.top };
  };
  const inside = (place: Point): Point => ({ x: clamp(place.x, 0, picture.width), y: clamp(place.y, 0, picture.height) });

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const at = spotOf(event);
    const touch = event.pointerType !== "mouse";
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, at);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      drag.current = { kind: "pinch", span: Math.max(20, Math.hypot(a.x - b.x, a.y - b.y)), middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, view };
      setTouching(false);
      cross.set(null);
      return;
    }
    if (pointers.current.size > 2 || (event.button !== 0 && event.button !== 1)) return;
    if (event.button === 1) {
      event.preventDefault();
      drag.current = { kind: "pan", from: at, view };
      return;
    }
    if (touch) setTouching(true);
    const near = tool === "axes" ? null : pointNear(at, touch);
    if (near) {
      if (near.id !== work.active) activate(near.id);
      setSelected(near.index);
      const point = work.series.find((one) => one.id === near.id)?.points[near.index] ?? toPicture(view, at);
      const spotted = toScreen(view, point);
      drag.current = { kind: "point", index: near.index, off: { x: spotted.x - at.x, y: spotted.y - at.y }, moved: false };
      cross.set(point);
      return;
    }
    drag.current = { kind: "press", from: at, touch };
    cross.set(inside(toPicture(view, at)));
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const at = spotOf(event);
    if (pointers.current.has(event.pointerId)) pointers.current.set(event.pointerId, at);
    const now = drag.current;
    if (!now) {
      if (event.pointerType === "mouse" && !event.buttons) cross.set(inside(toPicture(view, at)));
      return;
    }
    if (now.kind === "pinch") {
      const [a, b] = [...pointers.current.values()];
      if (!a || !b) return;
      const factor = Math.hypot(a.x - b.x, a.y - b.y) / now.span;
      const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const next = zoomView(now.view, factor, now.middle, picture, size);
      setView(holdView({ scale: next.scale, x: next.x + middle.x - now.middle.x, y: next.y + middle.y - now.middle.y }, picture, size));
    } else if (now.kind === "pan") {
      setView(holdView({ ...now.view, x: now.view.x + at.x - now.from.x, y: now.view.y + at.y - now.from.y }, picture, size));
    } else if (now.kind === "point") {
      const place = inside(toPicture(view, { x: at.x + now.off.x, y: at.y + now.off.y }));
      const { points } = activeOf(work);
      const start = points[now.index];
      if (!now.moved && start && Math.hypot(start.x - place.x, start.y - place.y) * view.scale < 3) return;
      now.moved = true;
      const { id } = activeOf(work);
      edit((one) => movePoint(one, id, now.index, place), `point-${now.index}`);
      cross.set(place);
    } else if (now.kind === "press") {
      // With a finger the place can be corrected under the loupe until the finger is lifted.
      if (now.touch) cross.set(inside(toPicture(view, at)));
      else if (Math.hypot(at.x - now.from.x, at.y - now.from.y) > 4) drag.current = { kind: "pan", from: now.from, view };
    }
  };

  const onPointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const now = drag.current;
    pointers.current.delete(event.pointerId);
    if (now?.kind === "pinch") {
      drag.current = pointers.current.size ? { kind: "over" } : null;
      return;
    }
    if (pointers.current.size) return;
    drag.current = null;
    setTouching(false);
    if (now?.kind === "press" && event.type === "pointerup") {
      const place = toPicture(view, now.touch ? spotOf(event) : now.from);
      const outside = place.x < -4 || place.y < -4 || place.x > picture.width + 4 || place.y > picture.height + 4;
      if (outside) setSelected(null);
      else act(inside(place), now.touch, !now.touch);
    }
    if (event.pointerType !== "mouse") cross.set(null);
  };

  const say = (place: Point) => {
    clearTimeout(speaking.current);
    speaking.current = setTimeout(() => setSpoken(t("X {x}, Y {y}", { x: readout(scales.x, place), y: readout(scales.y, place) })), 250);
  };
  useEffect(() => () => clearTimeout(speaking.current), []);

  const middle = { x: Math.round(picture.width / 2), y: Math.round(picture.height / 2) };
  /** Clicks at the crosshair. As long as there is none, it first comes out in the middle. */
  const enter = () => {
    const point = selected === null ? null : activeOf(work).points[selected];
    if (point) {
      setSelected(null);
      cross.set(point);
    } else if (cross.place) act(cross.place, false);
    else {
      cross.set(middle);
      say(middle);
    }
  };
  const onKeyDown = (event: Pick<KeyboardEvent, "key" | "altKey" | "ctrlKey" | "metaKey" | "shiftKey" | "preventDefault">) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const step = event.shiftKey ? 10 : 1;
    const way = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
    const series = activeOf(work);
    const point = selected === null ? null : series.points[selected];
    if (way) {
      event.preventDefault();
      const from = point ?? cross.place ?? middle;
      const place = inside({ x: from.x + way[0], y: from.y + way[1] });
      if (point && selected !== null) edit((now) => movePoint(now, series.id, selected, place), `nudge-${selected}`);
      reveal(place);
      say(place);
    } else if (event.key === "Enter") {
      event.preventDefault();
      enter();
    } else if (event.key === "+" || event.key === "=") zoom(1.4, cross.place ? toScreen(view, cross.place) : undefined);
    else if (event.key === "-") zoom(1 / 1.4, cross.place ? toScreen(view, cross.place) : undefined);
    else if (event.key === "0") setMoved(null);
  };

  useImperativeHandle(handle, () => ({
    reveal,
    enter: () => {
      if (!idle()) return;
      enter();
      surface.current?.focus({ preventScroll: true });
    },
  }));
  // A click on the picture already does something. The arrow keys therefore reach it without one.
  const press = useRef(onKeyDown);
  useEffect(() => {
    press.current = onKeyDown;
  });
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || !event.key.startsWith("Arrow") || !idle()) return;
      surface.current?.focus({ preventScroll: true });
      press.current(event);
    };
    window.addEventListener("keydown", listen);
    return () => window.removeEventListener("keydown", listen);
  }, []);

  return (
    <div className="easel">
      <div
        ref={frame}
        className="stage"
        data-ltr
        data-tool={tool}
        data-touching={touching || undefined}
        style={{ backgroundPosition: `${view.x % 80}px ${view.y % 80}px` }}
        onContextMenu={(event) => {
          if (touching) event.preventDefault();
        }}
      >
        {ready && (
          <div className="sheet" style={{ left: view.x, top: view.y, width: picture.width * view.scale, height: picture.height * view.scale }} data-large={view.scale >= 3 || undefined}>
            <div ref={holder} className="sheet-pixels" aria-hidden="true" />
          </div>
        )}
        <canvas ref={marks} className="marks" />
        <div ref={lines} className="cross" hidden>
          <i className="cross-down" />
          <i className="cross-over" />
          <output ref={tagX} className="cross-x" data-user-content="" />
          <output ref={tagY} className="cross-y" data-user-content="" />
        </div>
        <div
          ref={surface}
          className="surface"
          // biome-ignore lint/a11y/noNoninteractiveTabindex: a drawing surface with its own keys
          tabIndex={0}
          role="application"
          aria-label={t("Picture of the chart: {title}", { title: titleOf(work) })}
          aria-describedby={described}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={(event) => {
            if (event.pointerType === "mouse" && !drag.current) cross.set(null);
          }}
          onKeyDown={onKeyDown}
          onFocus={(event) => {
            if (!cross.place && event.currentTarget.matches(":focus-visible")) cross.set(middle);
          }}
        />
        {tool === "axes" && ready && (
          <Pins
            axes={work.axes}
            view={view}
            size={size}
            chosen={chosen}
            onMove={(index, place) => edit((now) => setPin(now, index, place), `pin-${index}`)}
            onPick={onPin}
            onLook={(place) => cross.set(place)}
          />
        )}
        {floating && (
          <div className="glass-float" data-corner={corner} data-shown={over || undefined}>
            <Glass cross={cross} work={work} loaded={loaded} scale={view.scale} selected={selected} />
          </div>
        )}
        <p id={described} className="unseen">
          {t("Use the arrow keys to move the crosshair by one pixel, with Shift by ten. Enter clicks there. Plus, minus and zero change the size.")}
        </p>
        <p className="unseen" aria-live="polite">
          {spoken}
        </p>
      </div>
      <div ref={bar} className="stage-bar">
        <div className="zoom" data-ltr>
          <button type="button" className="icon-button" aria-label={t("Zoom out")} onClick={() => zoom(1 / 1.4)}>
            <Minus size={18} strokeWidth={2} aria-hidden="true" />
          </button>
          <output data-user-content="">{Math.round(view.scale * 100)} %</output>
          <button type="button" className="icon-button" aria-label={t("Zoom in")} onClick={() => zoom(1.4)}>
            <Plus size={18} strokeWidth={2} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button" aria-label={t("Show the whole picture")} disabled={!own} onClick={() => setMoved(null)}>
            <Maximize size={17} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
        <p className="stage-size" dir="ltr" data-user-content="">
          {picture.width} × {picture.height} px
        </p>
        <button type="button" className="tracing-switch" aria-pressed={tracing > 0} onClick={() => onTracing(tracing === 0)}>
          <SquareDashed size={18} strokeWidth={1.9} aria-hidden="true" />
          Tracing paper
        </button>
        <button type="button" className="icon-button stage-fold" aria-pressed={small} aria-label={t("Small picture")} onClick={() => onSmall(!small)}>
          {small ? <ChevronsUpDown size={19} strokeWidth={2} aria-hidden="true" /> : <ChevronsDownUp size={19} strokeWidth={2} aria-hidden="true" />}
        </button>
      </div>
    </div>
  );
}
