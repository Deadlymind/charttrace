"use client";
import { useEffect, useRef } from "react";
import { probe } from "@/engine/colour";
import { type Axes, plotArea, type Scale, type NoScale, tidyOn } from "@/engine/scale";
import { clamp, type Point, type Rgb } from "@/engine/types";
import type { Cross } from "./cross";
import { inkOf } from "./paint";
import type { Loaded } from "./pictures";
import { activeOf, type Work } from "./work";
import { figureOn } from "./words";

type Props = {
  cross: Cross;
  work: Work;
  loaded: Loaded | null;
  /** How large the picture is on the table. The glass shows it four times as large. */
  scale: number;
  selected: number | null;
};

const hex = (ink: Rgb) => `#${ink.map((part) => Math.round(part).toString(16).padStart(2, "0")).join("")}`;

/** Where the glass rests while no pointer is over the picture. */
export function restingPlace(work: Work, selected: number | null): Point {
  const { points } = activeOf(work);
  return points[selected ?? Math.floor(points.length / 2)] ?? work.axes.pins.find((pin) => pin !== null) ?? { x: work.picture.width / 2, y: work.picture.height / 2 };
}

/** What the crosshair shows on one axis: a value, or pixels as long as the axis has no scale. */
export function readout(scale: Scale | NoScale, place: Point): string {
  if (!scale.ok) return `${Math.round(place[scale.side] * 10) / 10} px`;
  return figureOn(scale, tidyOn(scale, place, "auto"));
}

/** The loupe of the editor: the picture around the crosshair, enlarged, with the points that were read. */
export function Glass({ cross, work, loaded, scale, selected }: Props) {
  const glass = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const paint = (over: Point | null) => {
      const canvas = glass.current;
      const pen = canvas?.getContext("2d");
      const size = canvas?.clientWidth ?? 0;
      if (!canvas || !pen || !size || !loaded) return;
      const dense = Math.min(3, window.devicePixelRatio || 1);
      const wide = Math.round(size * dense);
      if (canvas.width !== wide) canvas.width = canvas.height = wide;
      const at = over ?? restingPlace(work, selected);
      const zoom = clamp(scale * 4, 2.5, 16);
      const seen = size / zoom;
      pen.setTransform(dense, 0, 0, dense, 0, 0);
      pen.fillStyle = "#cfcac4";
      pen.fillRect(0, 0, size, size);
      pen.imageSmoothingEnabled = zoom < 5;
      pen.imageSmoothingQuality = "high";
      pen.drawImage(loaded.canvas, at.x - seen / 2, at.y - seen / 2, seen, seen, 0, 0, size, size);
      const middle = size / 2;
      const series = activeOf(work);
      const colour = inkOf(work.series.indexOf(series));
      pen.lineWidth = 2;
      for (const point of series.points) {
        const [x, y] = [middle + (point.x - at.x) * zoom, middle + (point.y - at.y) * zoom];
        if (Math.hypot(x - middle, y - middle) > middle + 8) continue;
        pen.strokeStyle = colour;
        pen.beginPath();
        pen.arc(x, y, 5.5, 0, Math.PI * 2);
        pen.stroke();
      }
      for (const [width, ink] of [[3.5, "rgba(255, 253, 250, 0.85)"] as const, [1.4, "#1d50bf"] as const]) {
        pen.strokeStyle = ink;
        pen.lineWidth = width;
        pen.beginPath();
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          pen.moveTo(middle + dx * 5, middle + dy * 5);
          pen.lineTo(middle + dx * middle, middle + dy * middle);
        }
        pen.stroke();
      }
    };
    paint(cross.place);
    return cross.listen(paint);
  }, [cross, work, loaded, scale, selected]);
  return <canvas ref={glass} className="glass" />;
}

/** The loupe with its reading, at the head of the panel. */
export function Instrument({ cross, work, loaded, scale, selected, scales }: Props & { scales: { x: Scale | NoScale; y: Scale | NoScale } }) {
  const x = useRef<HTMLSpanElement>(null);
  const y = useRef<HTMLSpanElement>(null);
  const chip = useRef<HTMLSpanElement>(null);
  const name = useRef<HTMLSpanElement>(null);
  const axes: Axes = work.axes;
  useEffect(() => {
    const tell = (over: Point | null) => {
      const place = over ?? restingPlace(work, selected);
      for (const [element, scale] of [[x.current, scales.x], [y.current, scales.y]] as const) {
        if (!element) continue;
        element.textContent = readout(scale, place);
        // Dates and long numbers stay on one line.
        element.toggleAttribute("data-long", element.textContent.length > 8);
      }
      if (!loaded || !chip.current || !name.current) return;
      const found = probe(loaded.pixels, place, plotArea(axes, loaded.pixels), clamp(6 / scale, 6, 14));
      chip.current.style.background = found ? hex(found.ink) : "transparent";
      name.current.textContent = found ? hex(found.ink) : "–";
    };
    tell(cross.place);
    return cross.listen(tell);
  }, [cross, work, loaded, scale, selected, scales, axes]);
  return (
    <div className="instrument" aria-hidden="true">
      <div className="loupe-rest">
        <span className="loupe-stick" />
        <Glass cross={cross} work={work} loaded={loaded} scale={scale} selected={selected} />
      </div>
      <dl data-ltr>
        <div>
          <dt translate="no">X</dt>
          <dd>
            <span ref={x} data-user-content="" />
          </dd>
        </div>
        <div>
          <dt translate="no">Y</dt>
          <dd>
            <span ref={y} data-user-content="" />
          </dd>
        </div>
        <div className="ink">
          <dt>
            <span ref={chip} className="ink-chip" />
          </dt>
          <dd>
            <span ref={name} data-user-content="" />
          </dd>
        </div>
      </dl>
    </div>
  );
}
