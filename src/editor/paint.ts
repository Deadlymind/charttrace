// Draws what was read on top of the picture, and the tracing paper between.
import { type Scales, scalesOf, type Series } from "@/engine/document";
import type { Fit } from "@/engine/fit";
import { type Axes, marksOn, placeOf, readValue, type Scale } from "@/engine/scale";
import type { Point } from "@/engine/types";
import { type Size, toPicture, toScreen, type View } from "./view";
import type { Work } from "./work";
import { figure } from "./words";

/** One colour for each series, all of them readable on paper. */
export const inks = ["#1d50bf", "#c0392b", "#0f7558", "#7a3fa0", "#96590a", "#00697a"] as const;
export const inkOf = (index: number): string => inks[index % inks.length];

export type Scene = {
  view: View;
  size: Size;
  work: Work;
  selected: number | null;
  /** How thick the tracing paper is, from 0 to 1. */
  tracing: number;
  /** Show the axes with their round values, to compare them with the printed ones. */
  axes: boolean;
  fit: Fit | null;
  /** Marks one place, such as the largest gap. */
  spot: Point | null;
};

type Pen = CanvasRenderingContext2D;

function drawAxes(pen: Pen, { view, work }: Scene, { x, y }: Scales, strength: number, grid: boolean): void {
  const { pins } = work.axes;
  pen.save();
  pen.lineWidth = 1.5;
  pen.strokeStyle = "#1d50bf";
  pen.fillStyle = "#163f99";
  // A canvas knows no variables: the typeface of the page has to be asked for.
  pen.font = `600 12px ${getComputedStyle(pen.canvas).fontFamily}`;
  for (const side of [0, 1] as const) {
    const [a, b] = [pins[side * 2], pins[side * 2 + 1]];
    if (!a || !b) continue;
    pen.globalAlpha = strength;
    const [from, to] = [toScreen(view, a), toScreen(view, b)];
    pen.beginPath();
    pen.moveTo(from.x, from.y);
    pen.lineTo(to.x, to.y);
    pen.stroke();
    const scale: Scale | null = side ? (y.ok ? y : null) : x.ok ? x : null;
    if (!scale) continue;
    const length = Math.hypot(to.x - from.x, to.y - from.y);
    for (const { value, text } of marksOn(scale, length / (side ? 46 : 74))) {
      const part = scale.partOf(value);
      const at = { x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part };
      pen.globalAlpha = strength;
      pen.beginPath();
      if (side) {
        pen.moveTo(at.x - 5, at.y);
        pen.lineTo(at.x + 5, at.y);
      } else {
        pen.moveTo(at.x, at.y - 5);
        pen.lineTo(at.x, at.y + 5);
      }
      pen.stroke();
      if (grid && x.ok && y.ok) {
        const ends = [0, 1].map((one) => toScreen(view, side ? placeOf(work.axes, x, y, x.valueOf(one), value) : placeOf(work.axes, x, y, value, y.valueOf(one))));
        pen.globalAlpha = strength * 0.22;
        pen.beginPath();
        pen.moveTo(ends[0].x, ends[0].y);
        pen.lineTo(ends[1].x, ends[1].y);
        pen.stroke();
        pen.globalAlpha = strength;
      }
      pen.textAlign = side ? "right" : "center";
      pen.textBaseline = side ? "middle" : "top";
      if (grid) pen.fillText(scale.dates ? text : figure(value), side ? at.x - 9 : at.x, side ? at.y : at.y + 9);
    }
  }
  pen.restore();
}

function drawBars(pen: Pen, view: View, series: Series, colour: string, active: boolean, tracing: number): void {
  pen.lineWidth = active ? 2 : 1.4;
  series.points.forEach((point, index) => {
    const end = toScreen(view, point);
    const half = ((series.widths?.[index] ?? 14) * view.scale) / 2;
    const foot = series.feet?.[index] ?? series.base ?? null;
    const base = foot === null ? null : toScreen(view, { x: foot, y: foot });
    if (base) {
      const box: [number, number, number, number] = series.lying ? [base.x, end.y - half, end.x - base.x, half * 2] : [end.x - half, end.y, half * 2, base.y - end.y];
      pen.fillStyle = colour;
      const before = pen.globalAlpha;
      pen.globalAlpha = before * (0.1 + 0.3 * tracing);
      pen.fillRect(...box);
      pen.globalAlpha = before;
      pen.strokeRect(...box);
    }
    pen.save();
    pen.lineWidth = active ? 3.5 : 2.5;
    pen.beginPath();
    if (series.lying) {
      pen.moveTo(end.x, end.y - half - 2);
      pen.lineTo(end.x, end.y + half + 2);
    } else {
      pen.moveTo(end.x - half - 2, end.y);
      pen.lineTo(end.x + half + 2, end.y);
    }
    pen.stroke();
    pen.restore();
  });
}

function drawSeries(pen: Pen, { view, size, tracing }: Scene, series: Series, colour: string, active: boolean): void {
  const { points, kind } = series;
  if (!points.length) return;
  pen.save();
  pen.strokeStyle = colour;
  pen.globalAlpha = active ? 1 : 0.72;
  pen.lineJoin = "round";
  const seen = points.map((point) => toScreen(view, point));
  if (kind === "bars") drawBars(pen, view, series, colour, active, tracing);
  else if (kind === "line" || (kind === "hand" && series.joined)) {
    const order = [...seen].sort((a, b) => a.x - b.x);
    pen.lineWidth = (active ? 2 : 1.5) + tracing;
    pen.beginPath();
    order.forEach(({ x, y }, index) => {
      if (index) pen.lineTo(x, y);
      else pen.moveTo(x, y);
    });
    pen.stroke();
  }
  if (kind !== "bars") {
    // When the points stand close together, rings would hide the line below them.
    const wide = seen.length > 1 ? Math.abs(seen[seen.length - 1].x - seen[0].x) / seen.length : 99;
    const small = kind !== "dots" && wide < 9;
    const radius = kind === "dots" ? Math.max(5, (series.radius ?? 4) * view.scale + 2.5) : small ? 1.8 : active ? 4 : 3;
    pen.lineWidth = active ? 2 : 1.6;
    for (const { x, y } of seen) {
      if (x < -20 || y < -20 || x > size.width + 20 || y > size.height + 20) continue;
      pen.beginPath();
      pen.arc(x, y, radius, 0, Math.PI * 2);
      if (small) {
        pen.fillStyle = colour;
        pen.fill();
        continue;
      }
      if (kind === "dots") {
        pen.fillStyle = colour;
        const before = pen.globalAlpha;
        pen.globalAlpha = before * 0.65 * tracing;
        pen.fill();
        pen.globalAlpha = before;
      } else {
        pen.fillStyle = "#fffdfa";
        pen.fill();
      }
      pen.stroke();
    }
  }
  pen.restore();
}

function drawFit(pen: Pen, { view, size, work }: Scene, axes: Axes, fit: Fit): void {
  const { x, y } = scalesOf(axes);
  if (!x.ok || !y.ok) return;
  const left = toScreen(view, { x: Math.min(axes.pins[0]?.x ?? 0, axes.pins[1]?.x ?? 0), y: 0 }).x;
  const right = toScreen(view, { x: Math.max(axes.pins[0]?.x ?? 0, axes.pins[1]?.x ?? work.picture.width), y: 0 }).x;
  pen.save();
  pen.strokeStyle = "#c0392b";
  pen.lineWidth = 2.4;
  pen.setLineDash([9, 5]);
  pen.beginPath();
  let drawn = false;
  const middle = ((axes.pins[2]?.y ?? 0) + (axes.pins[3]?.y ?? 0)) / 2;
  for (let at = Math.max(0, left); at <= Math.min(size.width, right); at += 3) {
    const value = readValue(x, toPicture(view, { x: at, y: toScreen(view, { x: 0, y: middle }).y }));
    const height = fit.at(value);
    const place = Number.isFinite(height) && !(y.log && height <= 0) ? toScreen(view, placeOf(axes, x, y, value, height)) : null;
    if (!place || place.y < -4000 || place.y > size.height + 4000) {
      drawn = false;
      continue;
    }
    if (drawn) pen.lineTo(place.x, place.y);
    else pen.moveTo(place.x, place.y);
    drawn = true;
  }
  pen.stroke();
  pen.restore();
}

/** Paints one frame. The pen is expected to count in CSS pixels. */
export function paintScene(pen: Pen, scene: Scene): void {
  const { view, size, work, selected, tracing, fit, spot } = scene;
  pen.clearRect(0, 0, size.width, size.height);
  const scales = scalesOf(work.axes);
  if (tracing > 0) {
    const corner = toScreen(view, { x: 0, y: 0 });
    pen.fillStyle = `rgba(250, 251, 252, ${0.95 * tracing})`;
    pen.fillRect(corner.x, corner.y, work.picture.width * view.scale, work.picture.height * view.scale);
    drawAxes(pen, scene, scales, tracing, true);
  }
  if (scene.axes) drawAxes(pen, scene, scales, 1 - tracing, false);
  const active = work.series.findIndex((one) => one.id === work.active);
  work.series.forEach((series, index) => {
    if (index !== active) drawSeries(pen, scene, series, inkOf(index), false);
  });
  if (active >= 0) drawSeries(pen, scene, work.series[active], inkOf(active), true);
  if (fit) drawFit(pen, scene, work.axes, fit);
  const point = selected === null ? undefined : work.series[active]?.points[selected];
  for (const [place, colour] of [[point, inkOf(active)] as const, [spot ?? undefined, "#c0392b"] as const]) {
    if (!place) continue;
    const { x, y } = toScreen(view, place);
    for (const [width, ink] of [[6, "#fffdfa"] as const, [2.4, colour] as const]) {
      pen.strokeStyle = ink;
      pen.lineWidth = width;
      pen.beginPath();
      pen.arc(x, y, 10, 0, Math.PI * 2);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        pen.moveTo(x + dx * 10, y + dy * 10);
        pen.lineTo(x + dx * 17, y + dy * 17);
      }
      pen.stroke();
    }
  }
}
