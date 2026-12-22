// Axes that a person only has to check: found in the picture, with the values
// that are printed there.
import { findAxes, greyOf, straightened } from "./frame";
import { type AxisLabels, readLabels } from "./labels";
import type { Axes } from "./scale";
import type { Glyph } from "./signs";
import type { Area, Pixels, Point, Side } from "./types";

/** A tilt that can be seen, in degrees. Below it, straight axes are the better guess. */
const visibleTilt = 0.12;

/** Behind an area most of the grid is hidden. Where the numbers go on beside it, the chart does so, too. */
function stretched(box: Area, side: Side, labels: AxisLabels | null, guessed: boolean): Area {
  if (!labels?.from || (!labels.names && labels.agree < 4)) return box;
  const [low, high] = side === "x" ? (["left", "right"] as const) : (["top", "bottom"] as const);
  const [from, to] = labels.span;
  if (guessed && !labels.names) return { ...box, [low]: from, [high]: to };
  const near = ((to - from) / Math.max(1, labels.parts)) * (labels.names ? 0.1 : 0.4);
  return { ...box, [low]: from < box[low] - near ? from : box[low], [high]: to > box[high] + near ? to : box[high] };
}

/** Looks for the axes and what is printed beside them. Null when the picture has no straight lines. */
export function suggestAxes(pixels: Pixels, glyphs: readonly Glyph[]): Axes | null {
  const found = findAxes(pixels);
  if (!found) return null;
  const { tilt } = found;
  const page = { grey: greyOf(pixels), width: pixels.width, height: pixels.height };
  const y = readLabels(page, found, glyphs, "y");
  const tall = stretched(found.box, "y", y, found.guessed);
  const x = readLabels(page, { ...found, box: tall }, glyphs, "x");
  const box = stretched(tall, "x", x, found.guessed);
  const back = (x: number, y: number) => straightened({ x, y }, -tilt);
  // Where both axes run, on the straight page. At the foot of the numbers, and not where the grid could last be seen.
  const foot = tall.bottom === found.box.bottom ? straightened(found.pins[0], tilt).y : tall.bottom;
  const side = box.left === tall.left ? straightened(found.pins[2], tilt).x : box.left;
  /** Every pin stands at a number that can be compared with its value, on the far side of the chart when that is where the numbers are. */
  const [x1, x2] = x ? x.at.map((at) => back(at, x.far ? box.top : foot)) : [found.pins[0], found.pins[1]].map((pin) => back(straightened(pin, tilt).x, foot));
  const [y1, y2] = y ? y.at.map((at) => back(y.far ? box.right : side, at)) : [found.pins[2], found.pins[3]].map((pin) => back(side, straightened(pin, tilt).y));
  const corners: Point[] = [back(box.left, box.top), back(box.right, box.top), back(box.left, box.bottom), back(box.right, box.bottom)];
  const named = x?.names ? "x" : y?.names ? "y" : null;
  return {
    pins: [x1, x2, y1, y2],
    values: [x?.from ?? "", x?.to ?? "", y?.from ?? "", y?.to ?? ""],
    logs: [x?.log ?? false, y?.log ?? false],
    tilted: Math.abs(tilt) > visibleTilt,
    frame: { left: Math.floor(Math.min(...corners.map((one) => one.x)) + 0.01), top: Math.floor(Math.min(...corners.map((one) => one.y)) + 0.01), right: Math.ceil(Math.max(...corners.map((one) => one.x)) - 0.01), bottom: Math.ceil(Math.max(...corners.map((one) => one.y)) - 0.01) },
    parts: [x?.parts ?? 0, y?.parts ?? 0],
    ...(named ? { names: { side: named, list: [] } } : {}),
  };
}
