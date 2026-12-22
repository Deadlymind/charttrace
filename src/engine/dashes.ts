// Dashed lines. The ends of a dash are cut off square to its way, so a column
// there shows only a part of the stroke. The middle of a whole dash lies on the
// line, and between two corners all these middles lie on one straight stroke.
import type { Inked } from "./hollows";
import { type Area, inArea, type Point } from "./types";

/** A straight stroke through the middles of some dashes, from the first of them to the last. */
type Stroke = { slope: number; at: (x: number) => number; first: Point; last: Point; cost: number };

/** The middle of all ink that hangs together with a pixel. Null where there is more than a dash, or where something else touches it. */
function middleOfInk(start: Point, area: Area, most: number, own: Inked, foreign: Inked, soft: (x: number, y: number) => number, seen: Set<number>): Point | null {
  const key = (x: number, y: number) => y * 65536 + x;
  if (seen.has(key(start.x, start.y))) return null;
  const todo = [start];
  const cells = new Set([key(start.x, start.y)]);
  const rim = new Set<number>();
  let touched = 0;
  while (todo.length && cells.size <= most) {
    const { x, y } = todo.pop() as Point;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [nx, ny] = [x + dx, y + dy];
      const next = key(nx, ny);
      if (cells.has(next) || rim.has(next) || !inArea(area, nx, ny)) continue;
      if (own(nx, ny)) {
        cells.add(next);
        todo.push({ x: nx, y: ny });
        continue;
      }
      rim.add(next);
      if (foreign(nx, ny)) touched += 1;
    }
  }
  for (const cell of cells) seen.add(cell);
  if (cells.size > most || touched > 1) return null;
  let [sum, sumX, sumY] = [0, 0, 0];
  for (const cell of [...cells, ...rim]) {
    const [x, y] = [cell % 65536, Math.floor(cell / 65536)];
    const part = soft(x, y);
    sum += part;
    sumX += part * (x + 0.5);
    sumY += part * (y + 0.5);
  }
  return sum ? { x: sumX / sum, y: sumY / sum } : null;
}

/** The straight stroke through some points, square to it, without the few that lie beside it. Null when they are not on one. */
function strokeThrough(points: readonly Point[], play: number): Stroke | null {
  let kept = points;
  for (;;) {
    const [mx, my] = [kept.reduce((sum, { x }) => sum + x, 0) / kept.length, kept.reduce((sum, { y }) => sum + y, 0) / kept.length];
    let [xx, xy, yy] = [0, 0, 0];
    for (const { x, y } of kept) {
      xx += (x - mx) ** 2;
      xy += (x - mx) * (y - my);
      yy += (y - my) ** 2;
    }
    const turn = Math.atan2(2 * xy, xx - yy) / 2;
    const [dx, dy] = [Math.cos(turn), Math.sin(turn)];
    if (Math.abs(dx) < 0.02) return null;
    const off = ({ x, y }: Point) => Math.abs((y - my) * dx - (x - mx) * dy);
    const worst = kept.reduce((most, point) => (off(point) > off(most) ? point : most), kept[0]);
    if (off(worst) <= play) {
      const rest = kept.reduce((sum, point) => sum + (off(point) / play) ** 2, 0);
      return { slope: dy / dx, at: (x) => my + ((x - mx) * dy) / dx, first: kept[0], last: kept[kept.length - 1], cost: 1 + 0.55 * (points.length - kept.length) + 0.05 * rest + (kept.length > 2 ? 0 : 0.3) };
    }
    if (kept.length <= 2 || points.length - kept.length >= Math.max(1, points.length * 0.25)) return null;
    kept = kept.filter((point) => point !== worst);
  }
}

/** The fewest straight strokes that lead through a row of points. Two points always lie on one, which says less than three do. */
function strokesThrough(points: readonly Point[], play: number): Stroke[] {
  type Way = { cost: number; before: number; stroke: Stroke | null };
  const best: Way[] = [{ cost: 0, before: -1, stroke: null }];
  for (let end = 1; end <= points.length; end += 1) {
    // A dash that belongs to no stroke has a corner inside.
    let way: Way = { cost: best[end - 1].cost + 0.8, before: end - 1, stroke: null };
    let misses = 0;
    for (let start = end - 2; start >= 0 && misses < 4; start -= 1) {
      const stroke = strokeThrough(points.slice(start, end), play);
      if (!stroke) misses += 1;
      else if (best[start].cost + stroke.cost < way.cost) way = { cost: best[start].cost + stroke.cost, before: start, stroke };
    }
    best.push(way);
  }
  const strokes: Stroke[] = [];
  for (let at = points.length; at > 0; at = best[at].before) {
    const { stroke } = best[at];
    if (stroke) strokes.unshift(stroke);
  }
  return strokes;
}

export type Dashed = { height: (x: number) => number; corners: Point[] };

/**
 * Draws a dashed line anew: straight through the middles of its dashes, with a
 * corner where two such strokes meet. `centres` is the line as it was followed,
 * from the column `left` on. Null when it is not made of enough dashes.
 */
export function overDashes(left: number, centres: readonly number[], thickness: number, area: Area, { own, foreign, soft }: { own: Inked; foreign: Inked; soft: (x: number, y: number) => number }): Dashed | null {
  const seen = new Set<number>();
  const middles: Point[] = [];
  let dashes = 0;
  const most = 14 * thickness * thickness + 60;
  let before = centres[0];
  centres.forEach((height, index) => {
    // Where the line is steep, several dashes lie above each other.
    const [low, high] = [Math.min(before, height), Math.max(before, height)].map(Math.floor);
    before = height;
    for (let y = low; y <= high; y += 1) {
      if (!own(left + index, y) || seen.has(y * 65536 + left + index)) continue;
      dashes += 1;
      const middle = middleOfInk({ x: left + index, y }, area, most, own, foreign, soft, seen);
      if (middle) middles.push(middle);
    }
  });
  if (middles.length < 5 || middles.length < dashes * 0.5) return null;
  middles.sort((a, b) => a.x - b.x);
  const strokes = strokesThrough(middles, 0.3 * Math.max(1, thickness / 4));
  if (!strokes.length) return null;
  const corners: Point[] = [];
  /** From which place on the next stroke counts, and between which places neither does. */
  const joints = strokes.slice(1).map((next, index) => {
    const one = strokes[index];
    const [a, b] = [one.last, next.first];
    const meet = a.x + (next.at(a.x) - one.at(a.x)) / (one.slope - next.slope);
    if (meet >= a.x - 1 && meet <= b.x + 1) {
      corners.push({ x: meet, y: one.at(meet) });
      return { from: meet, to: meet };
    }
    return { from: a.x, to: Math.max(b.x, a.x + 0.01) };
  });
  const height = (x: number) => {
    const at = joints.findIndex((joint) => x < joint.to);
    if (at < 0) return strokes[strokes.length - 1].at(x);
    const { from, to } = joints[at];
    if (x <= from || from === to) return strokes[at].at(x);
    const [start, end] = [strokes[at].at(from), strokes[at + 1].at(to)];
    return start + ((end - start) * (x - from)) / (to - from);
  };
  // A long dash has a direction of its own. On a round curve that is not the way from one middle to the next.
  const offs: number[] = [];
  let run: number[] = [];
  const close = () => {
    if (run.length >= Math.max(5, thickness * 1.5)) offs.push(...run);
    run = [];
  };
  centres.forEach((centre, index) => {
    const [x, y] = [left + index, Math.floor(centre)];
    if (!own(x, y)) return close();
    let [top, bottom] = [y, y + 1];
    while (own(x, top - 1)) top -= 1;
    while (own(x, bottom)) bottom += 1;
    const steep = Math.hypot(1, height(x + 1) - height(x));
    // Only columns in which the whole stroke can be seen.
    if (Math.abs(bottom - top - thickness * steep) > 1.3) close();
    else run.push(Math.abs(height(x + 0.5) - centre) / steep);
  });
  close();
  offs.sort((a, b) => a - b);
  if (offs.length >= 20 && offs[Math.floor(offs.length * 0.9)] > Math.max(0.4, thickness * 0.12)) return null;
  return { height, corners };
}
