// The fit check: how far the result lies from the drawing it was read from, and
// how far off a single reading may be.
import type { Path } from "./line";
import { polynomial } from "./squares";
import { median, type Point } from "./types";

export type Gap = { x: number; line: number; points: number; miss: number };
export type LineCheck = {
  /** Average and largest distance between the line and the points joined up, in pixels, measured upwards. */
  average: number;
  largest: number;
  /** Where the largest one is. */
  worst: Point;
  /** Part of the traced line that the points span, from 0 to 1. */
  covered: number;
  /** Distances along the way, for drawing. */
  gaps: Gap[];
};

/** Compares points joined with straight lines to the middle of the traced line, in every column. */
export function checkLine(path: Path, points: readonly Point[]): LineCheck | null {
  const sorted = [...points].sort((a, b) => a.x - b.x);
  if (sorted.length < 2) return null;
  const gaps: Gap[] = [];
  let next = 1;
  let sum = 0;
  let worst: Gap | null = null;
  for (let index = 0; index < path.centres.length; index += 1) {
    const x = path.left + index + 0.5;
    if (x < sorted[0].x || x > sorted[sorted.length - 1].x) continue;
    while (next < sorted.length - 1 && sorted[next].x < x) next += 1;
    const [a, b] = [sorted[next - 1], sorted[next]];
    const line = path.centres[index];
    const joined = b.x === a.x ? (a.y + b.y) / 2 : a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
    // Square to the line, or every step in the curve would count as a large miss.
    const slope = b.x === a.x ? 0 : (b.y - a.y) / (b.x - a.x);
    const miss = Math.abs(joined - line) / Math.hypot(1, slope);
    const gap = { x, line, points: joined, miss };
    gaps.push(gap);
    sum += miss;
    if (!worst || miss > worst.miss) worst = gap;
  }
  if (!worst) return null;
  return { average: sum / gaps.length, largest: worst.miss, worst: { x: worst.x, y: worst.line }, covered: gaps.length / path.centres.length, gaps };
}

/**
 * How far off a reading from this line may be, in pixels and upwards: about
 * nine in ten are closer. The middles of a clean line lie on a smooth course.
 * What they scatter around it is dust and compression, and the middle of a
 * thick stroke is harder to tell than that of a thin one. The three weights
 * were set on charts whose numbers are known.
 */
export function lineError({ centres, thickness }: Path): number {
  const long = Math.min(13, centres.length);
  if (long < 6) return 1;
  const rests: number[] = [];
  const steeps: number[] = [];
  for (let from = 0; from + long <= centres.length; from += Math.ceil(long / 2)) {
    const columns = Array.from({ length: long }, (_, index) => from + index);
    const heights = centres.slice(from, from + long);
    const course = polynomial(columns, heights, 2);
    if (!course) continue;
    const middle = from + (long - 1) / 2;
    const steep = Math.hypot(1, course.at(middle + 0.5) - course.at(middle - 0.5));
    steeps.push(steep);
    rests.push(Math.sqrt(columns.reduce((sum, column, index) => sum + (heights[index] - course.at(column)) ** 2, 0) / (long - 3)) / steep);
  }
  return Math.hypot(0.12, 2.2 * median(rests), 0.04 * thickness) * median(steeps);
}

/** The same for the end of a bar: the softer its edge, the harder it is to place. */
export const barError = (softness: number): number => Math.max(0.15, softness * 0.18);

/** The same for dots. Where they touch, each one is only placed on a whole pixel. */
export const dotError = (all: number, parted: number): number => (parted > all / 10 ? 0.5 : 0.2);

/** The straight line, the curve or the bars that belong to known numbers, compared with what was read: for charts whose truth is known. */
export function missesAgainst(truth: readonly number[], read: readonly (number | null)[]): { average: number; largest: number; at: number; read: number } {
  let [sum, count, largest, at] = [0, 0, 0, 0];
  truth.forEach((value, index) => {
    const one = read[index];
    if (one === null || one === undefined || !Number.isFinite(one)) return;
    const miss = Math.abs(one - value);
    sum += miss;
    count += 1;
    if (miss > largest) [largest, at] = [miss, index];
  });
  return { average: count ? sum / count : 0, largest, at, read: count };
}

