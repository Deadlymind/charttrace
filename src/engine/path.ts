// The course of a line that was followed: its height at any place, its corners,
// and points along it.
import { straight } from "./bends";
import { clamp, type Point, type Rgb } from "./types";

/**
 * `early`: ink of its colour goes on beyond the last point. `hidden`: a longer
 * part lies behind something else. `grid`: a part runs along a line of the grid
 * that looks the same. `steps`: it jumps from level to level. `jagged`: it
 * turns every few pixels.
 */
export const lineDoubts = ["early", "hidden", "grid", "steps", "jagged"] as const;
export type LineDoubt = (typeof lineDoubts)[number];

export type Path = {
  /** The first column. The middle of the line in column `left + i` is `centres[i]`. */
  left: number;
  centres: readonly number[];
  /** Sharp corners. They mostly lie between two columns, and the middles beside them are on the strokes that meet there. */
  bends: readonly Point[];
  /** The middles of the marks that the line carries at its points, such as circles or squares. */
  marks?: readonly Point[];
  /** Where a line that goes in steps jumps from one level to the next. */
  steps?: readonly number[];
  /** How wide the widest gap of a dashed line is. The line may end in one of them. */
  gap?: number;
  /** Set for the edge of a filled area: whether it stands on the axis, or on another area. */
  field?: "ground" | "stacked";
  /** What the reader is not sure of. */
  doubts?: readonly LineDoubt[];
  /** Thickness of the stroke, in pixels. */
  thickness: number;
  ink: Rgb;
  paper: Rgb;
  tolerance: number;
};

export const pathStart = (path: Path): number => path.left;
export const pathEnd = (path: Path): number => path.left + path.centres.length;

/**
 * How far beyond the part that can be seen a line is still read. Its end may be
 * cut askew or lie behind another line, and a dashed one can end in a gap.
 */
export const reachOf = (path: Path): number => Math.max(path.gap ?? 0, path.thickness * 1.25 + 1.5);

/** The height of the line at any horizontal position, between columns too. Null beyond its ends. */
export function heightAt(path: Path, x: number): number | null {
  const { centres } = path;
  const at = x - path.left - 0.5;
  const last = centres.length - 1;
  // A line often stops a pixel short of the axis it starts from. It goes on in the direction it had.
  const over = at < 0 ? -at : at - last;
  if (!(over <= reachOf(path) + 0.5)) return null;
  const inner = Math.min(2, last);
  // Right at a step the level after it counts, also where the axis is a little off.
  const step = path.steps?.find((one) => Math.abs(one - x) < 1.6);
  if (step !== undefined) return centres[clamp(Math.floor(step - path.left + 0.5), 0, last)];
  if (over > 2 && last >= 8) {
    // Further out the direction of more than two columns counts, as far as they are one straight stroke.
    const stroke = at < 0 ? straight(centres, 0, 8) : straight(centres, last - 8, last);
    if (stroke.rest < 0.4) return stroke.at(at);
  }
  if (over > 0) return at < 0 ? centres[0] + ((centres[0] - centres[inner]) / (inner || 1)) * over : centres[last] + ((centres[last] - centres[last - inner]) / (inner || 1)) * over;
  const low = Math.min(Math.floor(at), Math.max(0, last - 1));
  const high = Math.min(last, low + 1);
  const part = at - low;
  const bend = path.bends.find((one) => Math.abs(one.x - x) < 1);
  // The way from one column to the next leads over the corner between them.
  const turn = bend ? bend.x - path.left - 0.5 - low : 0;
  if (bend && turn > 0 && turn < 1) return part < turn ? centres[low] + ((bend.y - centres[low]) * part) / turn : bend.y + ((centres[high] - bend.y) * (part - turn)) / (1 - turn);
  return centres[low] * (1 - part) + centres[high] * part;
}

/** Points on the line at the given horizontal positions. Positions it does not reach are left out. */
export function pointsAt(path: Path, positions: readonly number[]): Point[] {
  return positions.flatMap((x) => {
    const y = heightAt(path, x);
    return y === null ? [] : [{ x, y }];
  });
}

/** A point every so many pixels, with the place of the click as one of them. */
export function pointsEvery(path: Path, step: number, through: number): Point[] {
  const gap = Math.max(1, step);
  const low = pathStart(path) + 0.5;
  const high = pathEnd(path) - 0.5;
  const anchor = clamp(Math.floor(through) + 0.5, low, high);
  const positions: number[] = [];
  for (let x = anchor - Math.floor((anchor - low) / gap) * gap; x <= high + 1e-9; x += gap) positions.push(x);
  return pointsAt(path, positions);
}

/**
 * Points only where the line bends. For a line drawn from point to point these
 * are the points it was drawn from: the straight pieces on both sides are
 * extended until they meet, which also undoes the rounding of the corner.
 */
export function corners(path: Path, tolerance = 1): Point[] {
  const { centres } = path;
  const last = centres.length - 1;
  if (last < 1) return [{ x: path.left + 0.5, y: centres[0] }];
  if (path.steps) {
    const inner = path.steps.map((x) => ({ x, column: clamp(Math.floor(x - path.left + 0.5), 0, last) }));
    const jumps = inner.flatMap(({ x, column }) => [{ x, y: centres[Math.max(0, column - 1)] }, { x, y: centres[column] }]);
    return [{ x: path.left, y: centres[0] }, ...jumps, { x: path.left + last + 1, y: centres[last] }];
  }
  const limit = Math.max(tolerance, path.thickness * 0.16);
  const keep = new Set([0, last]);
  const stack: [number, number][] = [[0, last]];
  while (stack.length) {
    const [from, to] = stack.pop() as [number, number];
    const slope = (centres[to] - centres[from]) / (to - from);
    let worst = limit;
    let at = -1;
    for (let i = from + 1; i < to; i += 1) {
      // Measured square to the line, so that steep pieces are not divided too often.
      const away = Math.abs(centres[i] - centres[from] - slope * (i - from)) / Math.hypot(1, slope);
      if (away > worst) {
        worst = away;
        at = i;
      }
    }
    if (at < 0) continue;
    keep.add(at);
    stack.push([from, at], [at, to]);
  }
  const at = [...keep].sort((a, b) => a - b);
  const margin = Math.ceil(path.thickness * 0.75);
  const pieces = at.slice(1).map((to, index) => {
    const from = at[index];
    const inner = Math.min(margin, Math.floor((to - from) / 4));
    const piece = to - from >= 5 ? straight(centres, from + inner, to - inner) : null;
    return piece && piece.rest * Math.hypot(1, piece.slope) < 0.45 ? piece : null;
  });
  const place = (column: number, height: number): Point => ({ x: path.left + column + 0.5, y: height });
  return at.map((column, index) => {
    const before = pieces[index - 1];
    const after = pieces[index];
    if (index === 0) return after ? place(-0.5, after.at(-0.5)) : place(column, centres[column]);
    if (index === at.length - 1) return before ? place(last + 0.5, before.at(last + 0.5)) : place(column, centres[column]);
    const bend = path.bends.find((one) => Math.abs(one.x - path.left - 0.5 - column) <= 1.5);
    if (bend) return bend;
    if (!before || !after || Math.abs(before.slope - after.slope) < 0.02) return place(column, centres[column]);
    const meet = column + (after.at(column) - before.at(column)) / (before.slope - after.slope);
    return Math.abs(meet - column) <= path.thickness + 2 ? place(meet, before.at(meet)) : place(column, centres[column]);
  });
}
