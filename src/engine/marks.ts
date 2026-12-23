// The marks that a line carries at its points: circles, squares, diamonds and
// triangles, filled or hollow. They cover the stroke just where it bends, so
// the line is drawn anew from mark to mark.
import { type Inked, measured } from "./hollows";
import type { Path } from "./path";
import { type Area, median, type Point } from "./types";

/** A mark. `radius` is half of its smallest width. When it is `met`, two strokes lead to it, and its place is where they meet. */
export type Mark = Point & { radius: number; met?: boolean };
/** How much of a pixel holds ink of the line, from 0 to 1. */
export type Soft = (x: number, y: number) => number;
/** A straight stroke: its height at any column, and how well it is known, in pixels. */
type Stroke = { slope: number; at: (x: number) => number; loose: number };
/** Reads the middle of the stroke in one column, close to a height or, without one, where the column holds only one stroke. Null where it cannot be seen on its own. */
type Middle = (x: number, near: number | null) => number | null;

let offsets: { reach: number; list: Int16Array; far: Float32Array } = { reach: 0, list: new Int16Array(), far: new Float32Array() };
/** The places around a pixel, the closest ones first. */
function placesWithin(reach: number): typeof offsets {
  if (offsets.reach >= reach) return offsets;
  const all: [number, number, number][] = [];
  for (let dy = -reach; dy <= reach; dy += 1) for (let dx = -reach; dx <= reach; dx += 1) if (dx * dx + dy * dy <= reach * reach) all.push([dx, dy, Math.hypot(dx, dy)]);
  all.sort((a, b) => a[2] - b[2]);
  offsets = { reach, list: Int16Array.from(all.flatMap(([dx, dy]) => [dx, dy])), far: Float32Array.from(all, ([, , far]) => far) };
  return offsets;
}

/** How far a pixel is from the next one without ink, up to `most`. */
export function depthAt(own: Inked, x: number, y: number, most: number): number {
  const { list, far } = placesWithin(Math.ceil(most));
  for (let at = 0; at < far.length && far[at] < most; at += 1) if (!own(x + list[2 * at], y + list[2 * at + 1])) return far[at];
  return most;
}

const ways = [0, 4, 2, 6, 1, 5, 3, 7].map((turn) => [Math.cos((turn * Math.PI) / 8), Math.sin((turn * Math.PI) / 8)]);

/** Half of the smallest width of the ink around a place, to a part of a pixel. Whoever only asks for more than `least` gets the answer sooner. */
export function girth(soft: Soft, { x, y }: Point, most: number, least = 0): number {
  const at = (px: number, py: number) => {
    const [left, top] = [Math.floor(px - 0.5), Math.floor(py - 0.5)];
    const [h, v] = [px - 0.5 - left, py - 0.5 - top];
    return (soft(left, top) * (1 - h) + soft(left + 1, top) * h) * (1 - v) + (soft(left, top + 1) * (1 - h) + soft(left + 1, top + 1) * h) * v;
  };
  const reach = (dx: number, dy: number, stop: number) => {
    let before = 1;
    for (let far = 0.5; far < stop; far += 0.5) {
      const now = at(x + dx * far, y + dy * far);
      if (now < 0.5) return far - 0.5 + (0.5 * (before - 0.5)) / Math.max(0.01, before - now);
      before = now;
    }
    return stop;
  };
  let found = most;
  for (const [dx, dy] of ways) {
    found = Math.min(found, (reach(dx, dy, most) + reach(-dx, -dy, most)) / 2);
    if (found < least) break;
  }
  return found;
}

/** Climbs from a pixel to the thickest place of the ink around it, and takes the middle of that place. */
/** The thickest place of the ink around a pixel, and how far it is from there to the next one without ink. `deep` is for whoever asks many times, and remembers. */
export function summit(own: Inked, from: Point, most: number, deep = (x: number, y: number) => depthAt(own, x, y, most)): Point & { depth: number } {
  let [x, y] = [from.x, from.y];
  let depth = deep(x, y);
  /** The thickest place among those up to so many pixels away. */
  const higher = (far: number) => {
    let next = { x, y, depth };
    for (let dy = -far; dy <= far; dy += 1) {
      for (let dx = -far; dx <= far; dx += 1) {
        const other = deep(x + dx, y + dy);
        if (other > next.depth) next = { x: x + dx, y: y + dy, depth: other };
      }
    }
    return next;
  };
  for (let step = 0; step < most; step += 1) {
    // This is a field and no mark, and looking further would take long.
    if (depth >= most) return { x: x + 0.5, y: y + 0.5, depth };
    let next = higher(1);
    // Where the line meets a mark, the ink is a little thicker than next to it, and the mark itself is only a few steps further.
    if (next.depth <= depth) next = higher(Math.ceil(depth));
    if (next.depth <= depth) break;
    ({ x, y, depth } = next);
  }
  let [weight, sumX, sumY] = [0, 0, 0];
  const reach = Math.ceil(depth / 2);
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const high = deep(x + dx, y + dy) - depth + 1;
      if (high <= 0) continue;
      weight += high;
      sumX += high * (x + dx + 0.5);
      sumY += high * (y + dy + 0.5);
    }
  }
  return { x: sumX / weight, y: sumY / weight, depth };
}

const heightOn = (path: Path, x: number): number => path.centres[Math.min(path.centres.length - 1, Math.max(0, Math.floor(x) - path.left))];

/** All places in the area where the ink is thicker than the stroke of the line. */
function thickPlaces(stroke: number, own: Inked, inked: Inked, pale: Soft, area: Area): Mark[] {
  const most = Math.max(12, stroke * 6);
  const thick = Math.max(stroke * 0.64, stroke / 2 + 0.4);
  const marks: Mark[] = [];
  // In a large field of this colour every place is thick. There the search would take minutes and find nothing.
  let left = Math.max(60, 1.5e7 / most ** 3);
  // In bars of this colour many ways lead over the same pixels.
  const deep = measured(area, (x, y) => depthAt(own, x, y, most));
  const soft = measured(area, pale);
  for (let x = area.left; x < area.right; x += 1) {
    for (let y = area.top; y < area.bottom; y += 1) {
      if (!inked(x, y)) continue;
      const top = y;
      while (y < area.bottom && own(x, y)) y += 1;
      const long = y - top;
      if (long < 2 * thick - 1) continue;
      // The middle of a short stretch is the thickest place in this column. A long one may be a steep stroke that leaves a mark.
      const short = long < 5 * thick;
      for (let at = short ? top + (long >> 1) : top + Math.floor(thick); at < y; at += short ? long : Math.max(1, Math.floor(thick / 2))) {
        const place = { x: x + 0.5, y: at + 0.5 };
        if (marks.some((mark) => Math.hypot(mark.x - place.x, mark.y - place.y) <= mark.radius) || girth(soft, place, most, thick * 0.9) < thick * 0.9) continue;
        left -= 1;
        if (left < 0) return [];
        const { depth: _, ...middle } = summit(own, { x, y: at }, most, deep);
        const radius = girth(soft, middle, most);
        if (radius >= thick && radius < most && !marks.some((mark) => Math.hypot(mark.x - middle.x, mark.y - middle.y) <= mark.radius)) marks.push({ ...middle, radius });
      }
    }
  }
  return marks;
}

/** How large a share of a mark something else covers. */
function shareOver({ x, y, radius }: Mark, over: Inked): number {
  let [all, covered] = [0, 0];
  for (let row = Math.floor(y - radius); row <= y + radius; row += 1) {
    for (let column = Math.floor(x - radius); column <= x + radius; column += 1) {
      if (Math.hypot(column + 0.5 - x, row + 0.5 - y) > radius) continue;
      all += 1;
      if (over(column, row)) covered += 1;
    }
  }
  return covered / all;
}

/** The marks of the kind that sits on this line, wherever they are in the area. `another` says that they have another colour than the line. */
function marksLike(path: Path, stroke: number, own: Inked, inked: Inked, soft: Soft, area: Area, onGrid: Inked, over: Inked, another: boolean): Mark[] {
  // Where the line crosses a grid of its own colour is no mark.
  const places = thickPlaces(stroke, own, inked, soft, area).filter((mark) => mark.radius > 1.8 * stroke || !onGrid(mark.x, mark.y));
  const sorted = (marks: Mark[]) => {
    // What is left of a mark behind another one looks like many things, and says nothing about the others.
    const along = marks.filter((mark) => mark.x > path.left - mark.radius && mark.x < path.left + path.centres.length + mark.radius && Math.abs(heightOn(path, mark.x) - mark.y) <= mark.radius + stroke && shareOver({ ...mark, radius: mark.radius + 1.5 }, over) < 0.2);
    // Where the line leaves a mark at a slant, the ink is a little thicker once more. That is still the same mark.
    const near = along.filter((mark) => !along.some((other) => other.radius > mark.radius && Math.hypot(other.x - mark.x, other.y - mark.y) < other.radius + mark.radius + 1));
    // Marks stand apart. Where two lines run together, one thick place touches the next.
    return { marks, along, near, apart: near.filter((mark) => near.every((other) => other === mark || Math.hypot(other.x - mark.x, other.y - mark.y) >= 2 * mark.radius)) };
  };
  const all = sorted(places);
  // Nobody draws marks that are hardly wider than their line. The dust of a poor picture is, and so are the crossings with other lines.
  const least = 0.85 * stroke + 0.5;
  // Marks half behind others look small as well. But where all the larger ones have one size, they are the marks, and nothing else is.
  const large = all.apart.filter(({ radius }) => radius >= least);
  const size = large.length && median(large.map(({ radius }) => radius));
  const clear = !another && large.length > Math.max(2, all.apart.length * 0.4) && large.every(({ radius }) => Math.abs(radius - size) <= Math.max(0.6, size * 0.25));
  const { marks, along, near, apart } = clear ? sorted(places.filter(({ radius }) => radius >= least)) : all;
  if (apart.length < 3 || apart.length < near.length * 0.5) return [];
  const usual = median(apart.map((mark) => mark.radius));
  // Two lines that run together for a while are thick for longer than a mark is wide.
  const alone = (mark: Mark) => [-1, 1].some((way) => {
    const x = Math.floor(mark.x + way * (2 * mark.radius + 1));
    return girth(soft, { x: x + 0.5, y: heightOn(path, x) }, 2 * mark.radius) < (mark.radius + stroke / 2) / 2;
  });
  const alike = (mark: Mark) => Math.abs(mark.radius - usual) <= Math.max(0.6, usual * 0.25);
  const same = apart.filter((mark) => alike(mark) && alone(mark));
  if (same.length < 3 || same.length < near.length * 0.5) return [];
  // Marks of another colour cannot be mistaken for a corner of the line.
  if (another) return marks.filter(alike).sort((a, b) => a.x - b.x);
  if (usual < least) return [];
  const slope = (x: number, way: 1 | -1) => (heightOn(path, x + way * (usual * 1.4 + 7)) - heightOn(path, x + way * usual * 1.4)) / (7 * way);
  // The inside of a sharp corner is thick as well, and the sharper it is the thicker. A mark is as large at a gentle one.
  if (usual < 2.4 * stroke) {
    const inCorner = (mark: Mark) => {
      const [before, after] = [slope(mark.x, -1), slope(mark.x, 1)];
      const open = Math.acos(Math.min(1, Math.max(-1, (-1 - before * after) / (Math.hypot(1, before) * Math.hypot(1, after)))));
      return stroke / 2 / Math.max(0.05, Math.sin(open / 2));
    };
    if (same.filter((mark) => mark.radius > 1.25 * inCorner(mark) + 0.2).length < Math.max(2, same.length * 0.3)) return [];
    // A line with marks has one at every corner. A poor picture shows a few thick places on any line.
    const turn = (x: number) => Math.abs(Math.atan(slope(x, 1)) - Math.atan(slope(x, -1)));
    const corners: number[] = [];
    for (let x = path.left + 12; x < path.left + path.centres.length - 12; x += 1) {
      const last = corners[corners.length - 1];
      if (turn(x) < 0.6) continue;
      if (last === undefined || x - last > 10) corners.push(x);
      else if (turn(x) > turn(last)) corners[corners.length - 1] = x;
    }
    const bare = corners.filter((x) => !along.some((mark) => Math.abs(mark.x - x) < mark.radius + stroke + 3));
    if (bare.length > 2 && bare.length > corners.length * 0.5) return [];
  }
  // Where a line turns back sharply, or crosses another one of its colour, two strokes run together and look like a mark, though never one as wide as this.
  if (usual < stroke) {
    const others = (mark: Mark, way: 1 | -1) => {
      const x = Math.floor(mark.x + way * (2 * mark.radius + 2));
      const from = Math.floor(heightOn(path, x));
      let strokes = 0;
      for (let y = from - Math.ceil(3 * mark.radius + stroke), before = false; y <= from + 3 * mark.radius + stroke; y += 1) {
        const now = own(x, y);
        if (now && !before) strokes += 1;
        before = now;
      }
      return strokes > 1;
    };
    const plain = same.filter((mark) => Math.abs(Math.atan(slope(mark.x, 1)) - Math.atan(slope(mark.x, -1))) < 0.4 && !others(mark, 1) && !others(mark, -1));
    if (plain.length < Math.max(2, same.length * 0.3)) return [];
    // A line has its marks from end to end. Small ones in one short part of it are the rims of another line.
    if (same[same.length - 1].x - same[0].x < 0.4 * path.centres.length) return [];
  }
  const chosen = marks.filter(alike).sort((a, b) => a.x - b.x);
  // Marks do not stand as close as this, but the crossings with other lines do.
  const on = chosen.filter((mark) => along.includes(mark));
  return on.filter((mark, index) => index > 0 && mark.x - on[index - 1].x < 2 * usual + 1).length > on.length * 0.2 ? [] : chosen;
}

/** How much of the straight way between two marks is inked, not counting what the marks themselves cover. */
function inkBetween(a: Mark, b: Mark, shift: number, own: Inked): { inked: number; all: number } {
  const long = Math.hypot(b.x - a.x, b.y - a.y);
  const margin = Math.max(a.radius, b.radius) * 1.3;
  let [inked, all] = [0, 0];
  for (let at = margin; at <= long - margin; at += 1) {
    all += 1;
    if (own(Math.floor(a.x + ((b.x - a.x) * at) / long), Math.floor(a.y + shift + ((b.y - a.y) * at) / long))) inked += 1;
  }
  return { inked, all };
}

/** The straight stroke between two marks, measured where neither of them covers it. */
function strokeBetween(a: Mark, b: Mark, shift: number, middle: Middle): Stroke | null {
  const slope = (b.y - a.y) / (b.x - a.x);
  const places: Point[] = [];
  for (let x = Math.ceil(a.x + a.radius + 1); x + 1 <= b.x - b.radius - 1; x += 1) {
    const near = a.y + shift + slope * (x + 0.5 - a.x);
    const y = middle(x, near);
    if (y !== null && Math.abs(y - near) <= 2 + Math.abs(slope)) places.push({ x: x + 0.5, y });
  }
  return places.length < 4 ? null : through(places, b.x - a.x);
}

/** The straight stroke through some places where the line was seen. `far` is the way it has to be known for. */
function through(places: readonly Point[], far: number): Stroke | null {
  const [mx, my] = [places.reduce((sum, one) => sum + one.x, 0) / places.length, places.reduce((sum, one) => sum + one.y, 0) / places.length];
  const own = places.reduce((sum, one) => sum + (one.x - mx) * (one.y - my), 0) / places.reduce((sum, one) => sum + (one.x - mx) ** 2, 0);
  const rest = Math.sqrt(places.reduce((sum, one) => sum + (one.y - my - own * (one.x - mx)) ** 2, 0) / places.length) / Math.hypot(1, own);
  const at = (x: number) => my + own * (x - mx);
  // The further a mark is from where the stroke was seen, the less the stroke can say about it.
  const lever = far / (Math.abs(places[places.length - 1].x - places[0].x) + 1);
  return rest > 0.6 ? null : { slope: own, at, loose: 0.08 + ((rest + 0.06) * lever) / Math.sqrt(places.length) };
}

/** The stroke right beside a mark, as the line was followed there. It ends where the `next` mark begins. */
function strokeBeside(path: Path, mark: Mark, way: 1 | -1, next: Mark | undefined, middle: Middle): Stroke | null {
  const places: Point[] = [];
  const first = Math.floor(mark.x + way * (mark.radius + 1.5));
  for (let step = 0; step < 10; step += 1) {
    const x = first + way * step;
    if (x < path.left || x >= path.left + path.centres.length || (next && Math.abs(next.x - x) < next.radius + 2)) break;
    const near = heightOn(path, x);
    const y = middle(x, near);
    if (y !== null && Math.abs(y - near) <= 2) places.push({ x: x + 0.5, y });
  }
  return places.length < 5 ? null : through(places, mark.radius + 1.5 + places.length);
}

/** Where the two strokes at a mark meet. Null when they run nearly in one line, or meet somewhere else. */
function meeting(mark: Mark, [before, after]: readonly (Stroke | null)[]): Point | null {
  if (!before || !after || Math.abs(Math.atan(before.slope) - Math.atan(after.slope)) < 0.5) return null;
  const x = mark.x + (after.at(mark.x) - before.at(mark.x)) / (before.slope - after.slope);
  return Math.abs(x - mark.x) < 0.25 * mark.radius + 0.7 && Math.abs(before.at(x) - mark.y) < 1.2 * mark.radius + 1 ? { x, y: before.at(x) } : null;
}

/** How much further the line is from the middles of its marks than `shift` says: where two strokes meet, or else where flat ones lead. Null when too few of them tell. */
function shiftBy(marks: readonly Mark[], pairs: readonly (readonly [Stroke | null, Stroke | null])[], shift: number): number | null {
  const meets = marks.flatMap((mark, index) => {
    const meet = meeting(mark, pairs[index]);
    return meet ? [meet.y - mark.y - shift] : [];
  });
  if (meets.length) return median(meets);
  const flat = marks.flatMap((mark, index) => pairs[index].flatMap((stroke) => (stroke && Math.abs(stroke.slope) < 1.2 ? [stroke.at(mark.x) - mark.y - shift] : [])));
  return flat.length > 2 ? median(flat) : null;
}

/** The point under a mark: close to its middle, and on the strokes that meet there. `play` is how far the middle may be off, across and down. */
function pointUnder(mark: Mark, shift: number, strokes: readonly (Stroke | null)[], play: readonly [number, number]): Point {
  const meet = meeting(mark, strokes);
  if (meet) return meet;
  let [xx, xy, yy, tx, ty] = [1 / play[0] ** 2, 0, 1 / play[1] ** 2, 0, 0];
  for (const stroke of strokes) {
    if (!stroke) continue;
    const weight = 1 / ((1 + stroke.slope ** 2) * stroke.loose ** 2);
    const off = stroke.at(mark.x) - mark.y - shift;
    xx += weight * stroke.slope ** 2;
    xy -= weight * stroke.slope;
    yy += weight;
    tx -= weight * stroke.slope * off;
    ty += weight * off;
  }
  const whole = xx * yy - xy * xy;
  const [dx, dy] = [(tx * yy - ty * xy) / whole, (ty * xx - tx * xy) / whole];
  // Strokes that disagree with the mark by more than this belong to something else.
  return Math.hypot(dx, dy) > mark.radius ? { x: mark.x, y: mark.y + shift } : { x: mark.x + dx, y: mark.y + shift + dy };
}

/** Equal distances between marks, as on an axis with names: where the first one is and how far it is to the next. Null when they stand anywhere. */
function evenly(marks: readonly Mark[]): { start: number; step: number } | null {
  const gaps = marks.slice(1).map((mark, index) => mark.x - marks[index].x);
  const sorted = [...gaps].sort((a, b) => a - b);
  let step = sorted[Math.floor(sorted.length * 0.3)];
  if (marks.length < 3 || !(step > 2 * marks[0].radius)) return null;
  // Counting along the row settles the step to a small part of a pixel.
  for (let round = 0; round < 3; round += 1) {
    const counts = [0];
    for (const gap of gaps) counts.push(counts[counts.length - 1] + Math.max(1, Math.round(gap / step)));
    const [mean, middle] = [counts.reduce((sum, one) => sum + one, 0) / counts.length, marks.reduce((sum, one) => sum + one.x, 0) / marks.length];
    step = counts.reduce((sum, one, index) => sum + (one - mean) * (marks[index].x - middle), 0) / counts.reduce((sum, one) => sum + (one - mean) ** 2, 0);
    const start = middle - mean * step;
    if (counts.some((one, index) => Math.abs(start + one * step - marks[index].x) > 1.3)) return null;
    if (round === 2) return { start, step };
  }
  return null;
}

/**
 * The heights of a line at even places, such that straight strokes between them
 * run through all `places` where the stroke was seen, and through the marks
 * that are known. A mark that something else covers is found as well. `trust`
 * says how much a mark counts, compared with one place on a stroke.
 */
function heightsAt(xs: readonly number[], places: readonly Point[], marks: ReadonlyMap<number, number>, trust: (index: number) => number): number[] {
  const n = xs.length;
  const [low, middle, right] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  marks.forEach((y, index) => {
    middle[index] += trust(index);
    right[index] += trust(index) * y;
  });
  let at = 0;
  for (const { x, y } of places) {
    while (at < n - 2 && xs[at + 1] <= x) at += 1;
    const t = (x - xs[at]) / (xs[at + 1] - xs[at]);
    middle[at] += (1 - t) ** 2;
    middle[at + 1] += t * t;
    low[at + 1] += t * (1 - t);
    right[at] += (1 - t) * y;
    right[at + 1] += t * y;
  }
  // A little pull towards the neighbours keeps places without any ink in the row.
  for (let index = 1; index < n; index += 1) {
    middle[index - 1] += 1e-6;
    middle[index] += 1e-6;
    low[index] -= 1e-6;
  }
  // Three bands of equations, solved from top to bottom and back.
  const [upper, height] = [new Float64Array(n), new Float64Array(n)];
  for (let index = 0; index < n; index += 1) {
    const under = index ? low[index] : 0;
    const whole = middle[index] - under * (index ? upper[index - 1] : 0);
    upper[index] = index < n - 1 ? low[index + 1] / whole : 0;
    height[index] = (right[index] - under * (index ? height[index - 1] : 0)) / whole;
  }
  for (let index = n - 2; index >= 0; index -= 1) height[index] -= upper[index] * height[index + 1];
  return [...height];
}

/** What the marks of a line look like: at every place around the middle, how large a share of them has ink there. */
type Shape = { wide: number; tall: number; part: (dx: number, dy: number) => number };

function shapeOf(marks: readonly Mark[], ink: Inked): Shape {
  const radius = median(marks.map((mark) => mark.radius));
  const [wide, tall] = [Math.ceil(radius), Math.ceil(radius * 1.5) + 2];
  const parts = new Map<number, number>();
  const key = (dx: number, dy: number) => (dy + tall) * (2 * wide + 1) + dx + wide;
  for (const { x, y } of marks) {
    for (let dy = -tall; dy <= tall; dy += 1) for (let dx = -wide; dx <= wide; dx += 1) if (ink(Math.floor(x + dx), Math.floor(y + dy))) parts.set(key(dx, dy), (parts.get(key(dx, dy)) ?? 0) + 1 / marks.length);
  }
  return { wide, tall, part: (dx, dy) => parts.get(key(dx, dy)) ?? 0 };
}

/**
 * The height of a mark that something else covers in part. What can still be
 * seen of it, and the paper beside it, allow only few places for a mark of this
 * shape. Null when too many are left. `aside` says that a place belongs to the
 * strokes that lead to the mark.
 */
function heightBehind(x: number, near: number, shape: Shape, ink: Inked, over: Inked, aside: (x: number, y: number, middle: number) => boolean): number | null {
  const tries: { y: number; wrong: number }[] = [];
  const far = 1.5 * shape.tall;
  for (let y = near - far; y <= near + far; y += 0.25) {
    let [wrong, seen] = [0, 0];
    for (let dy = -shape.tall; dy <= shape.tall; dy += 1) {
      for (let dx = -shape.wide; dx <= shape.wide; dx += 1) {
        const part = shape.part(dx, dy);
        const [column, row] = [Math.floor(x + dx), Math.floor(y + dy)];
        if ((part > 0.2 && part < 0.8) || over(column, row)) continue;
        const has = ink(column, row);
        if (part >= 0.8) {
          if (has) seen += 1;
          else wrong += 1;
        } else if (has && !aside(column + 0.5, row + 0.5, y)) wrong += 1;
      }
    }
    if (seen > 2) tries.push({ y, wrong });
  }
  if (!tries.length) return null;
  const least = Math.min(...tries.map(({ wrong }) => wrong));
  const good = tries.filter(({ wrong }) => wrong <= least + 1).map(({ y }) => y);
  return least > 3 || good[good.length - 1] - good[0] > 2 ? null : (good[0] + good[good.length - 1]) / 2;
}

/**
 * Draws a line whose marks stand at even distances: straight from one to the
 * next. `marks` are those the line was followed over, `all` the others of
 * their kind as well: where the line was lost behind something, they show how
 * it goes on. Null when it does not run straight. `ink` is what the marks are
 * made of, and `over` what may cover them. `lost` counts the points that
 * nothing in the picture shows, and `sure` is the share of the marks that were
 * seen in their places.
 */
function evenLine(path: Path, marks: readonly Mark[], all: readonly Mark[], shift: number, middle: Middle, stroke: number, ink: Inked, over: Inked): { points: Point[]; lost: number; sure: number } | null {
  const even = evenly(marks);
  if (!even) return null;
  const radius = median(marks.map((mark) => mark.radius));
  const end = path.left + path.centres.length;
  /** The marks in their places. Two of them above each other belong to two lines. */
  const placedBy = ({ start, step }: { start: number; step: number }) => {
    const row = new Map<number, Mark | null>();
    for (const mark of all) {
      const index = Math.round((mark.x - start) / step);
      const onPath = marks.includes(mark);
      if (Math.abs(start + index * step - mark.x) <= 1.5 && (onPath || mark.x <= path.left - radius || mark.x >= end - radius)) row.set(index, row.has(index) ? null : mark);
    }
    return row;
  };
  // Those further away settle the distance between them more exactly.
  const spread = [...placedBy(even).values()].filter((mark) => mark !== null).sort((a, b) => a.x - b.x);
  const { start, step } = (spread.length > marks.length && evenly(spread)) || even;
  const row = placedBy({ start, step });
  // A mark at either end may be covered. The line itself still leads there.
  const first = Math.min(...row.keys(), Math.round((path.left + radius / 2 - start) / step));
  const last = Math.max(...row.keys(), Math.round((end - radius / 2 - start) / step));
  if (last - first < 2 || last - first > 2000) return null;
  const xs = Array.from({ length: last - first + 1 }, (_, index) => start + (first + index) * step);
  const known = new Map([...row].flatMap(([index, mark]): [number, number][] => (mark === null ? [] : [[index - first, mark.y]])));
  /** Where strokes meet, the height is known best. */
  const met = new Map(marks.filter((mark) => mark.met).map((mark) => [Math.round((mark.x - start) / step) - first, mark.y + shift]));
  // Most of them have to be seen, or they are something else, such as crossings with a grid. Those behind something else do not count.
  const behind = xs.filter((x, index) => !known.has(index) && shareOver({ x, y: heightOn(path, x) - shift, radius }, over) > 0.1).length;
  if (known.size < (xs.length - behind) * 0.6) return null;
  const places: Point[] = [];
  for (let column = Math.ceil(xs[0]); column < xs[xs.length - 1]; column += 1) {
    const x = column + 0.5;
    const away = Math.abs(((((x - xs[0]) % step) + 1.5 * step) % step) - step / 2);
    if (away < Math.min(radius + 1, step * 0.4)) continue;
    const near = column >= path.left && column < end - radius ? heightOn(path, x) : null;
    const y = middle(column, near);
    if (y !== null && (near === null || Math.abs(y - near) < 3)) places.push({ x, y });
  }
  if (places.length < xs.length) return null;
  const off = (heights: readonly number[], { x, y }: Point) => {
    const at = Math.min(xs.length - 2, Math.max(0, Math.floor((x - xs[0]) / step)));
    const slope = (heights[at + 1] - heights[at]) / step;
    return Math.abs(heights[at] + slope * (x - xs[at]) - y) / Math.hypot(1, slope);
  };
  // First the strokes alone, which shows how far the middle of a mark is from the line.
  let heights = heightsAt(xs, places, new Map([...known].map(([index, y]) => [index, y + shift])), () => 0.02);
  const own = median([...known].map(([index, y]) => heights[index] - y));
  // A mark that is off by more than the others is half hidden: the strokes know better.
  const placed = new Map([...known].flatMap(([index, y]): [number, number][] => (Math.abs(heights[index] - y - own) > 0.9 ? [] : [[index, y + own]])).concat([...met]));
  const covered = xs.map((x, index) => shareOver({ x, y: heights[index] - own, radius }, over) > 0.1);
  const open = marks.filter((mark) => ((index) => !covered[index] && placed.has(index))(Math.round((mark.x - start) / step) - first));
  if (open.length > 1 && covered.includes(true)) {
    const shape = shapeOf(open, ink);
    covered.forEach((one, index) => {
      if (!one || met.has(index)) return;
      const ends = [index - 1, index + 1].flatMap((other) => (heights[other] === undefined ? [] : [{ x: xs[other], y: heights[other] }]));
      const y = heightBehind(xs[index], heights[index] - own, shape, ink, over, (px, py, at) =>
        ends.some((end) => {
          const slope = (end.y - at - own) / (end.x - xs[index]);
          return Math.sign(px - xs[index]) === Math.sign(end.x - xs[index]) && Math.abs(at + own + slope * (px - xs[index]) - py) <= (stroke / 2 + 1) * Math.hypot(1, slope);
        }),
      );
      if (y !== null) placed.set(index, y + own);
      else placed.delete(index);
    });
  }
  let kept = places;
  /** Points without a mark that no stroke leads to either. Where the column is known, one that can be seen close to it will do. */
  const lost = () => {
    const leads = (x: number, way: 1 | -1) => kept.filter((place) => (place.x - x) * way > 0 && (place.x - x) * way < Math.min(step, radius + 18)).length > 7;
    return xs.filter((x, index) => !placed.has(index) && !leads(x, -1) && !leads(x, 1)).length;
  };
  for (let round = 0; round < 3; round += 1) {
    heights = heightsAt(xs, kept, placed, (index) => (met.has(index) ? 40 : 1));
    const rests = places.map((place) => off(heights, place));
    if (round === 2) return median(rests) < 0.4 && rests.filter((rest) => rest < 1.2).length > places.length * 0.8 ? { points: xs.map((x, index) => ({ x, y: met.get(index) ?? heights[index] })), lost: lost(), sure: placed.size / xs.length } : null;
    const limit = Math.max(0.6, 3 * median(rests));
    kept = places.filter((_, index) => rests[index] <= limit);
  }
  return null;
}

/** A path that runs straight from point to point. */
function joined(path: Path, points: readonly Point[]): Path {
  const [first, last] = [points[0], points[points.length - 1]];
  const [left, right] = [Math.floor(first.x), Math.max(Math.floor(first.x) + 1, Math.ceil(last.x) - 1)];
  let at = 1;
  const centres = Array.from({ length: right - left + 1 }, (_, index) => {
    const x = Math.min(last.x, Math.max(first.x, left + index + 0.5));
    while (at < points.length - 1 && points[at].x < x) at += 1;
    const [a, b] = [points[at - 1], points[at]];
    return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
  });
  return { ...path, left, centres, bends: points, marks: points };
}

/**
 * Draws a line anew that carries marks at its points. Between two marks it runs
 * straight, if there is ink all the way, or as it was followed. A line without
 * marks comes back as it was. `stroke` is the true thickness of the line. The
 * marks can be of another ink, the `lid`. Then `fits` has to agree to them.
 * `sure` is the share of the points, or of the ways between them, that was
 * really seen and measured. The larger it is, the better the points are known.
 */
export function overMarks(path: Path, stroke: number, seed: Point, area: Area, { own, inked, soft, middle, onGrid, over }: { own: Inked; inked: Inked; soft: Soft; middle: Middle; onGrid: Inked; over: Inked }, lid?: { own: Inked; inked: Inked; soft: Soft; akin: boolean; fits: (marks: readonly Mark[]) => boolean }): Path & { sure?: number; lost?: number } {
  // What is this thick is no stroke with marks on it.
  if (stroke > Math.max(9, Math.min(area.right - area.left, area.bottom - area.top) * 0.03)) return path;
  const [ink, hides] = lid ? [lid.own, (x: number, y: number) => over(x, y) && !lid.own(x, y)] : [own, over];
  const all = lid ? marksLike(path, stroke, lid.own, lid.inked, lid.soft, area, () => false, hides, !lid.akin) : marksLike(path, stroke, own, inked, soft, area, onGrid, over, false);
  if (all.length < 3) return path;
  const onPath = (mark: Mark) => mark.x >= path.left - mark.radius && mark.x <= path.left + path.centres.length + mark.radius && Math.abs(heightOn(path, mark.x) - mark.y) <= mark.radius * 2;
  const known = all.filter(onPath);
  if (lid && (known.length < 3 || !lid.fits(known))) return path;
  // The middle of a triangle is not where the line meets it. The strokes tell how far it is off, wherever one runs from mark to mark without a point between them.
  const reach = Math.ceil(known[0].radius * 1.2);
  const sharesAt = (one: number) =>
    known.slice(1).flatMap((mark, index) => {
      const { inked: found, all: long } = inkBetween(known[index], mark, one, own);
      return long && found > 0.45 * long ? [found / long] : [];
    });
  const tries = Array.from({ length: 4 * reach + 1 }, (_, step) => (step - 2 * reach) / 2).map((one) => ({ one, share: sharesAt(one).reduce((sum, part) => sum + part, 0) }));
  const best = Math.max(...tries.map(({ share }) => share));
  // A thick or a steep line is met with several of them. The middle one is right.
  let shift = best ? median(tries.filter(({ share }) => share >= best - 0.03 * known.length).map(({ one }) => one)) : 0;
  // Where strokes meet, the point is known better than by the middle of the ink.
  const ways = known.slice(1).map((mark, index) => strokeBetween(known[index], mark, shift, middle));
  shift += shiftBy(known, known.map((_, index) => [ways[index - 1] ?? null, ways[index] ?? null] as const), shift) ?? 0;
  const exact = known.map((mark, index) => {
    const meet = meeting(mark, [ways[index - 1] ?? null, ways[index] ?? null]);
    return meet ? { ...mark, x: meet.x, y: meet.y - shift, met: true } : mark;
  });
  const even = evenLine(path, exact, all.map((mark) => exact[known.indexOf(mark)] ?? mark), shift, middle, stroke, ink, hides);
  if (even) return { ...joined(path, even.points), sure: even.sure, lost: even.lost };
  // The gaps of a dashed line are the same everywhere. Where there is less ink than elsewhere, the line bends between two marks.
  const solid = Math.max(0, ...sharesAt(shift)) || 1;
  const straight = (a: Mark, b: Mark) => {
    const { inked: found, all: long } = inkBetween(a, b, shift, own);
    const middle = (a.x + b.x) / 2;
    // The line was followed from the one to the other, and bends on the way.
    const away = Math.abs(heightOn(path, middle) - shift - (a.y + b.y) / 2) / Math.hypot(1, (b.y - a.y) / (b.x - a.x));
    if (long > 12 && onPath(a) && onPath(b) && away > 0.4 * stroke + 0.8 && away < 3 * stroke + 3 && own(Math.floor(middle), Math.floor(heightOn(path, middle)))) return false;
    return long < 2 ? Math.hypot(b.x - a.x, b.y - a.y) < 4 * a.radius : found / long >= Math.max(0.45, Math.min(0.9, solid * 0.85));
  };
  // From the marks beside the click on to the next one, each time over ink. The mark in a key next to the line has none on both sides.
  const row: { mark: Mark; straight: boolean }[] = [];
  const before = all.filter((mark) => mark.x <= seed.x && onPath(mark)).pop() ?? known[0];
  const go = (way: 1 | -1) => {
    let at = all.indexOf(before);
    for (;;) {
      const next = Array.from({ length: 4 }, (_, index) => at + way * (index + 1)).filter((one) => all[one] && Math.abs(all[one].x - all[at].x) > 1);
      const direct = next.find((one) => (way > 0 ? straight(all[at], all[one]) : straight(all[one], all[at])));
      const walked = next.find((one) => onPath(all[one]));
      const chosen = direct !== undefined && (walked === undefined || Math.abs(direct - at) <= Math.abs(walked - at)) ? direct : walked;
      if (chosen === undefined) return;
      if (way > 0) row.push({ mark: all[chosen], straight: chosen === direct });
      else {
        row[0].straight = chosen === direct;
        row.unshift({ mark: all[chosen], straight: false });
      }
      at = chosen;
    }
  };
  row.push({ mark: before, straight: false });
  go(-1);
  go(1);
  if (row.length < 3) return path;
  const strokes = row.map(({ mark, straight: direct }, index) => (index && direct ? strokeBetween(row[index - 1].mark, mark, shift, middle) : null));
  // Where the way to the next mark is not straight, what was followed right beside the mark has to do.
  const pairs = row.map(({ mark }, index) => [strokes[index] ?? strokeBeside(path, mark, -1, row[index - 1]?.mark, middle), strokes[index + 1] ?? strokeBeside(path, mark, 1, row[index + 1]?.mark, middle)] as const);
  // What the strokes say about the middles of all marks together settles the shift to a part of a pixel.
  const more = shiftBy(row.map(({ mark }) => mark), pairs, shift);
  shift += more ?? 0;
  // Without strokes nobody knows how far the point of a triangle is from the middle of its ink.
  const off = more === null ? 0.35 + 0.35 * row[0].mark.radius : 0.35;
  const points = row.map(({ mark }, index) => pointUnder(mark, shift, pairs[index], [0.35, off]));
  const [first, last] = [points[0], points[points.length - 1]];
  const edge = row[0].mark.radius + 3;
  // Where the line goes on without marks, it stays as it was followed.
  const left = path.left < first.x - edge ? path.left : Math.floor(first.x);
  const end = path.left + path.centres.length - 1;
  const right = end > last.x + edge ? end : Math.max(left + 1, Math.ceil(last.x) - 1);
  const centres: number[] = [];
  let at = 0;
  for (let column = left; column <= right; column += 1) {
    const x = column + 0.5;
    while (at < points.length - 1 && points[at].x < x) at += 1;
    const [a, b] = [points[at - 1], points[at]];
    const free = heightOn(path, x);
    const beside = (point: Point | undefined) => (point ? Math.abs(point.x - x) - edge : 1);
    if (!a || x > last.x) {
      // Before the first mark and after the last one.
      const near = a ? last : first;
      const [aside, away] = [near.x + Math.sign(x - near.x) * edge, Math.abs(x - near.x)];
      const inside = x >= first.x - 1 && x <= last.x + 1;
      centres.push(away >= edge ? free : inside ? near.y : near.y + ((heightOn(path, aside) - near.y) * away) / edge);
    } else if (row[at].straight || b.x - a.x < 2 * edge + 2) centres.push(a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x));
    else if (beside(a) < 0) centres.push(a.y + ((heightOn(path, a.x + edge) - a.y) * (x - a.x)) / edge);
    else if (beside(b) < 0) centres.push(b.y + ((heightOn(path, b.x - edge) - b.y) * (b.x - x)) / edge);
    else centres.push(free);
  }
  const kept = path.bends.filter((bend) => (bend.x < first.x - edge && left === path.left) || (bend.x > last.x + edge && right === end));
  return { ...path, left, centres, bends: [...kept, ...points].sort((a, b) => a.x - b.x), marks: points, sure: strokes.filter(Boolean).length / (row.length - 1) };
}
