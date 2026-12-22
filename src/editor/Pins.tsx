"use client";
import { useId, useRef } from "react";
import type { Point } from "@/engine/types";
import { t } from "@/i18n";
import type { Axes } from "@/engine/scale";
import { type Size, toPicture, toScreen, type View } from "./view";
import { pinNames } from "./words";

type Props = {
  axes: Axes;
  view: View;
  size: Size;
  chosen: number | null;
  onMove: (index: number, place: Point) => void;
  /** A pin was clicked, not dragged. */
  onPick: (index: number) => void;
  /** Shows the place under the loupe while the pin moves. */
  onLook: (place: Point | null) => void;
};

/** On which side of its pin a label has room, so that it covers neither the printed numbers nor another label. */
function labelAt(index: number, pins: readonly Point[], size: Size): { side: "left" | "right"; lift: number } {
  const pin = pins[index];
  const other = pins[index < 2 ? 1 - index : 5 - index];
  if (index < 2) return { side: (other ? pin.x > other.x : pin.x > size.width / 2) ? "left" : "right", lift: 26 };
  const crowded = [pins[0], pins[1]].some((one) => one && Math.hypot(one.x - pin.x, one.y - pin.y) < 70);
  return { side: pin.x > size.width - 130 ? "left" : "right", lift: crowded ? 62 : 0 };
}

/** The four pins of the axes. Each can be dragged, or moved with the arrow keys. */
export function Pins({ axes, view, size, chosen, onMove, onPick, onLook }: Props) {
  const help = useId();
  const drag = useRef<{ x: number; y: number; from: Point; moved: boolean } | null>(null);
  const spots = axes.pins.map((pin) => pin && toScreen(view, pin));
  const pins = axes.pins.map((pin, index) => {
    const spot = spots[index];
    if (!pin || !spot) return null;
    const name = pinNames[index];
    const { side, lift } = labelAt(index, spots as Point[], size);
    const value = axes.values[index];
    return (
      <button
        key={name}
        type="button"
        className="pin"
        data-side={side}
        data-flat={lift === 0 || undefined}
        data-chosen={chosen === index || undefined}
        style={{ left: spot.x, top: spot.y, "--lift": `${lift}px` } as React.CSSProperties}
        aria-describedby={help}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { x: event.clientX, y: event.clientY, from: spot, moved: false };
          onLook(pin);
        }}
        onPointerMove={(event) => {
          const start = drag.current;
          if (!start) return;
          const [dx, dy] = [event.clientX - start.x, event.clientY - start.y];
          if (!start.moved && Math.hypot(dx, dy) < 3) return;
          start.moved = true;
          const place = toPicture(view, { x: start.from.x + dx, y: start.from.y + dy });
          onMove(index, place);
          onLook(place);
        }}
        onPointerUp={() => {
          if (drag.current && !drag.current.moved) onPick(index);
          drag.current = null;
          onLook(null);
        }}
        onPointerCancel={() => {
          drag.current = null;
          onLook(null);
        }}
        onClick={(event) => {
          // Enter and Space arrive as a click without a pointer.
          if (event.detail === 0) onPick(index);
        }}
        onFocus={() => onLook(pin)}
        onBlur={() => onLook(null)}
        onKeyDown={(event) => {
          const step = event.shiftKey ? 10 : 1;
          const way = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key];
          if (!way || event.ctrlKey || event.metaKey || event.altKey) return;
          event.preventDefault();
          const place = { x: pin.x + way[0], y: pin.y + way[1] };
          onMove(index, place);
          onLook(place);
        }}
      >
        <span className="pin-tag" data-user-content="">
          <b>{name}</b> <span className="pin-value">{value}</span>
        </span>
      </button>
    );
  });
  return (
    <>
      {pins}
      <p id={help} className="unseen">
        {t("A pin on the axis. The arrow keys move it by one pixel, with Shift by ten.")}
      </p>
    </>
  );
}
