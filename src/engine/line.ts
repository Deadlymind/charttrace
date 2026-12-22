// Follows a line across the picture, column by column, and finds its middle to
// a fraction of a pixel.
import { sharpen, straight } from "./bends";
import { colourAt, cover, difference, matcher, probe } from "./colour";
import { type Area, clamp, type Pixels, type Point, type Rgb } from "./types";

export type Path = {
  /** The first column. The middle of the line in column `left + i` is `centres[i]`. */
  left: number;
  centres: readonly number[];
  /** Sharp corners. They mostly lie between two columns, and the middles beside them are on the strokes that meet there. */
  bends: readonly Point[];
  /** Thickness of the stroke, in pixels. */
  thickness: number;
  ink: Rgb;
  paper: Rgb;
  tolerance: number;
};

/** A stretch of ink in one column. The bottom pixel is not included. */
type Run = { top: number; bottom: number };
type Context = { pixels: Pixels; area: Area; matches: (x: number, y: number) => boolean; ink: Rgb; paper: Rgb };

const lengthOf = (run: Run) => run.bottom - run.top;

/** All stretches of ink that reach into a part of a column, each in full length. */
function runsIn({ area, matches }: Context, x: number, from: number, to: number): Run[] {
  const runs: Run[] = [];
  let y = Math.max(area.top, Math.floor(from));
  const end = Math.min(area.bottom, Math.ceil(to));
  if (y < end && matches(x, y)) while (y > area.top && matches(x, y - 1)) y -= 1;
  while (y < end) {
    if (!matches(x, y)) {
      y += 1;
      continue;
    }
    const top = y;
    while (y < area.bottom && matches(x, y)) y += 1;
    runs.push({ top, bottom: y });
  }
  return runs;
}

/** How many half-covered pixels an edge may have. */
const softEdge = 4;

/** The middle of a stretch of ink. Half-covered pixels at both ends count for half, which places it between pixels. */
function middleOf({ pixels, area, ink, paper }: Context, x: number, run: Run): number {
  let weight = 0;
  let sum = 0;
  const add = (y: number, part: number) => {
    weight += part;
    sum += part * (y + 0.5);
  };
  const low = Math.min(run.top + 2, run.bottom);
  const high = Math.max(run.bottom - 2, low);
  // Everything between the outermost pixels is ink.
  if (high > low) {
    weight += high - low;
    sum += ((high - low) * (low + high)) / 2;
  }
  const contrast = difference(paper, ink);
  const side = (from: number, stop: number, way: 1 | -1, edge: number) => {
    // The paper may differ on each side, as under the line of an area chart.
    const far = edge + way * softEdge;
    const seen = far >= area.top && far < area.bottom ? colourAt(pixels, x, far) : paper;
    const ground = difference(seen, ink) > 0.6 * contrast ? seen : paper;
    for (let y = from; y !== stop; y += way) add(y, Math.max(0.05, cover(colourAt(pixels, x, y), ground, ink)));
    let last = 1;
    for (let step = 0, y = stop; step < softEdge && y >= area.top && y < area.bottom; step += 1, y += way) {
      const part = cover(colourAt(pixels, x, y), ground, ink);
      if (part < 0.1 || part > last + 0.05) break;
      add(y, part);
      last = part;
    }
  };
  side(low - 1, run.top - 1, -1, run.top);
  side(high, run.bottom, 1, run.bottom - 1);
  return weight ? sum / weight : (run.top + run.bottom) / 2;
}

/** Reads a line in a single column: the middle of the stretch of ink closest to `near`, or null. */
export function strokeAt(pixels: Pixels, x: number, near: number, reach: number, look: { ink: Rgb; paper: Rgb; tolerance: number }, area: Area): number | null {
  const column = Math.floor(x);
  if (column < area.left || column >= area.right) return null;
  const context: Context = { pixels, area, matches: matcher(pixels, look.ink, look.tolerance), ink: look.ink, paper: look.paper };
  let best: Run | undefined;
  for (const run of runsIn(context, column, near - reach, near + reach)) {
    if (!best || Math.abs(run.top + run.bottom - 2 * near) < Math.abs(best.top + best.bottom - 2 * near)) best = run;
  }
  return best ? middleOf(context, column, best) : null;
}

/**
 * Tells the columns, or the rows, that a line of the grid or the frame runs
 * along. It may be dashed, or broken by the lines that cross it, but it leaves
 * ink in nearly every part of the way, which a curve does not.
 */
function ruler(from: number, to: number, isInk: (at: number, along: number) => boolean): (at: number) => boolean {
  const known = new Map<number, boolean>();
  const parts = 8;
  const long = (to - from) / parts;
  const look = (at: number) => {
    let filled = 0;
    for (let part = 0; part < parts; part += 1) {
      const end = Math.round(from + (part + 1) * long);
      let ink = 0;
      for (let along = Math.round(from + part * long); along < end; along += 1) if (isInk(at, along)) ink += 1;
      if (ink >= long * 0.25) filled += 1;
    }
    return filled >= parts - 1;
  };
  return (at) => {
    const ruled = known.get(at) ?? (long >= 4 && look(at));
    known.set(at, ruled);
    return ruled;
  };
}

export type LineOptions = { area: Area; /** Leave it out to have it judged from the contrast under the click. */ tolerance?: number };

/**
 * Follows the line under (or right next to) a click in both directions. The
 * gaps of a dashed line, and places where something is drawn over it, are
 * bridged. Where it crosses a line of the same colour, the one that carries on
 * in the same direction wins.
 */
export function followLine(pixels: Pixels, seed: Point, { area, tolerance }: LineOptions): Path | null {
  const start = probe(pixels, seed, area);
  if (!start) return null;
  const allowed = tolerance ?? start.tolerance;
  const context: Context = { pixels, area, matches: matcher(pixels, start.ink, allowed), ink: start.ink, paper: start.paper };
  const usual = Math.max(2, start.thickness);
  const ruled = ruler(area.top, area.bottom, context.matches);
  const ruledRow = ruler(area.left, area.right, (y, x) => context.matches(x, y));
  // Whoever clicks where the line crosses the grid means the line: it starts right beside.
  const steps = Array.from({ length: 13 }, (_, index) => (index % 2 ? (index + 1) / 2 : -index / 2));
  const column = steps.map((step) => start.x + step).find((x) => x >= area.left && x < area.right && !ruled(x));
  if (column === undefined) return null;
  const aside = column === start.x ? 0 : usual + Math.abs(column - start.x);
  const first = runsIn(context, column, start.y - aside, start.y + 1 + aside).sort((a, b) => Math.abs(a.top + a.bottom - 2 * start.y) - Math.abs(b.top + b.bottom - 2 * start.y))[0];
  if (!first) return null;
  const bridge = Math.max(16, Math.round((area.right - area.left) * 0.035)) + 2 * usual;
  const origin = middleOf(context, column, first);
  /** Where lines part, a run says by its place and its colour whether it is the grid or a line of another colour. */
  const foreign = (x: number, run: Run) => {
    let off = Number.POSITIVE_INFINITY;
    let onGrid = true;
    for (let y = run.top; y < run.bottom; y += 1) {
      off = Math.min(off, difference(colourAt(pixels, x, y), start.ink));
      onGrid &&= ruledRow(y);
    }
    return (3 * off) / allowed + (onGrid ? usual : 0);
  };

  /** Columns without any ink of the line, first and last. */
  const holes: [number, number][] = [];
  const walk = (way: 1 | -1): number[] => {
    const centres: number[] = [];
    let previous = first;
    let gap = 0;
    /** Columns passed over because the grid covers them. */
    let skipped = 0;
    /** Set while the line runs together with another one of its colour: which side it came from, and where it was heading. */
    let joined: { at: number; y: number; slope: number; bend: number; above: boolean; length: number; runs: Run[] } | null = null;
    const last = () => centres[centres.length - 1] ?? origin;
    const slopeOver = (tail: number[]) => (tail.length < 3 ? 0 : (tail[tail.length - 1] - tail[0]) / (tail.length - 1));
    const slope = () => slopeOver(centres.length < 10 ? [origin, ...centres] : centres.slice(-10));
    /** How much the slope changes from one column to the next. */
    const bend = () => (centres.length < 24 ? 0 : (slopeOver(centres.slice(-12)) - slopeOver(centres.slice(-24, -12))) / 12);
    const nearest = (runs: Run[], aim: number, x: number) => {
      if (runs.length === 1) return runs[0];
      const cost = (run: Run) => Math.abs(middleOf(context, x, run) - aim) + foreign(x, run) + (joined ? 0 : 0.7 * Math.abs(lengthOf(run) - lengthOf(previous)));
      return runs.map((run) => ({ run, cost: cost(run) })).reduce((best, one) => (one.cost < best.cost ? one : best)).run;
    };
    /**
     * Two strokes on top of each other show only their outer edges. The line is
     * at the edge it came from until the blot is thinnest, where they cross, and
     * at the edge it leaves by from there on.
     */
    const separate = (leavesAbove: boolean, exit: number) => {
      if (!joined) return;
      const { at, above, length, runs } = joined;
      const crossing = above === leavesAbove ? runs.length : runs.reduce((best, run, index) => (lengthOf(run) < lengthOf(runs[best]) ? index : best), 0);
      runs.forEach((run, index) => {
        const half = (length + ((exit - length) * (index + 1)) / (runs.length + 1)) / 2;
        const upper = index < crossing ? above : leavesAbove;
        centres[at + index] = lengthOf(run) <= 2 * half ? (run.top + run.bottom) / 2 : upper ? run.top + half : run.bottom - half;
      });
      joined = null;
    };
    for (let x = column + way; x >= area.left && x < area.right; x += way) {
      if (ruled(x)) {
        skipped += 1;
        continue;
      }
      if (gap) gap += skipped;
      const aim = last() + slope() * (gap + (gap ? 0 : skipped) + 1);
      const spread = gap ? usual + 2 + gap * 0.9 : 0;
      // Without a gap the strokes in neighbouring columns touch, however steep the line is.
      const room = 1 + (gap ? 0 : skipped * (Math.min(lengthOf(previous), Math.abs(slope()) + usual) + 1));
      const found = gap ? runsIn(context, x, aim - spread, aim + spread) : runsIn(context, x, previous.top - room, previous.bottom + room);
      if (!found.length) {
        gap += 1 + (gap ? 0 : skipped);
        skipped = 0;
        if (gap > bridge) break;
        continue;
      }
      if (gap) {
        if (joined) separate(joined.above, joined.length);
        const run = nearest(found, aim, x);
        const from = last();
        const middle = middleOf(context, x, run);
        for (let step = 1; step <= gap; step += 1) centres.push(from + ((middle - from) * step) / (gap + 1));
        centres.push(middle);
        holes.push(way > 0 ? [x - gap, x - 1] : [x + 1, x + gap]);
        previous = run;
        gap = 0;
        skipped = 0;
        continue;
      }
      if (skipped) {
        const run = nearest(found, aim, x);
        const from = last();
        const middle = joined ? from : middleOf(context, x, run);
        for (let step = 1; step <= skipped; step += 1) {
          centres.push(from + ((middle - from) * step) / (skipped + 1));
          joined?.runs.push(previous);
        }
        skipped = 0;
        if (!joined) {
          centres.push(middle);
          previous = run;
          continue;
        }
      }
      let run = found[0];
      if (joined && found.length > 1) {
        // The two lines part again: go on in the old direction.
        const far = centres.length + 1 - joined.at;
        run = nearest(found, joined.y + joined.slope * far + (joined.bend * far * far) / 2, x);
        separate(run.top === found[0].top, lengthOf(run));
      } else if (!joined) {
        if (found.length > 1) run = nearest(found, aim, x);
        const beside = runsIn(context, x - way, run.top - 1, run.bottom + 1).find((one) => one.top !== previous.top && lengthOf(one) >= usual * 0.4);
        if (beside) joined = { at: centres.length, y: last(), slope: slope(), bend: bend(), above: previous.top < beside.top, length: lengthOf(previous), runs: [] };
      }
      joined?.runs.push(run);
      centres.push(middleOf(context, x, run));
      previous = run;
    }
    if (joined) separate(joined.above, joined.length);
    return centres;
  };
  const right = walk(1);
  const left = walk(-1).reverse();
  const centres = [...left, origin, ...right];
  for (const [from, to] of holes) mendHole(centres, from - column + left.length, to - column + left.length, Math.ceil(usual * 0.6));
  const edge = column - left.length;
  const bends = sharpen(centres, usual).map(({ at, height }) => ({ x: edge + at + 0.5, y: height }));
  return { left: edge, centres, bends, thickness: usual, ink: start.ink, paper: start.paper, tolerance: allowed };
}

/**
 * Draws a bend through a gap. The stroke is cut off at both sides of it, which
 * pulls its middle off the line there, so those columns are drawn again too.
 */
function mendHole(centres: number[], from: number, to: number, edge: number): void {
  const [a, b] = [from - 1 - edge, to + 1 + edge];
  const reach = 6;
  if (a < reach || b >= centres.length - reach) return;
  const [slopeA, slopeB] = [(centres[a] - centres[a - reach]) / reach, (centres[b + reach] - centres[b]) / reach];
  const plain = (centres[b] - centres[a]) / (b - a);
  // Where the line has a corner in the gap, the ends say nothing about the way between them.
  if (Math.abs(slopeA - plain) > 1.5 || Math.abs(slopeB - plain) > 1.5) return;
  const [ya, yb, length] = [centres[a], centres[b], b - a];
  // The slopes were measured a little outside: half a reach further on they have changed along.
  const turn = (slopeB - slopeA) / (length + reach);
  const [startA, startB] = [(slopeA + (turn * reach) / 2) * length, (slopeB - (turn * reach) / 2) * length];
  for (let at = a + 1; at < b; at += 1) {
    const t = (at - a) / length;
    centres[at] = (2 * t ** 3 - 3 * t ** 2 + 1) * ya + (t ** 3 - 2 * t ** 2 + t) * startA + (3 * t ** 2 - 2 * t ** 3) * yb + (t ** 3 - t ** 2) * startB;
  }
}

export const pathStart = (path: Path): number => path.left;
export const pathEnd = (path: Path): number => path.left + path.centres.length;

/** The height of the line at any horizontal position, between columns too. Null beyond its ends. */
export function heightAt(path: Path, x: number): number | null {
  const { centres } = path;
  const at = x - path.left - 0.5;
  const last = centres.length - 1;
  // A line often stops a pixel short of the axis it starts from. It goes on in the direction it had.
  const over = at < 0 ? -at : at - last;
  if (!(over <= 2)) return null;
  const inner = Math.min(2, last);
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

/** Columns on each side of a place that say how the line runs there. */
const around = 60;

/** Reads a line at one place, without following it from end to end. The columns beside it tell whether it has a corner there. */
export function readAt(pixels: Pixels, x: number, near: number, reach: number, look: { ink: Rgb; paper: Rgb; tolerance: number }, area: Area): number | null {
  const height = strokeAt(pixels, x, near, reach, look, area);
  if (height === null) return null;
  const part = { ...area, left: Math.max(area.left, Math.floor(x) - around), right: Math.min(area.right, Math.floor(x) + around + 1) };
  const path = followLine(pixels, { x, y: height }, { area: part, tolerance: look.tolerance });
  return (path && heightAt(path, x)) ?? height;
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
