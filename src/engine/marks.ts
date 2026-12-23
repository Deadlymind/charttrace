// The marks that a line carries at its points: circles, squares, diamonds and
// triangles, filled or hollow. They cover the stroke just where it bends, so
// the line is drawn anew from mark to mark.
import type { Inked } from "./hollows";
import type { Path } from "./path";
import { type Area, median, type Point } from "./types";

/** A mark. `radius` is half of its smallest width. */
type Mark = Point & { radius: number };
/** How much of a pixel holds ink of the line, from 0 to 1. */
type Soft = (x: number, y: number) => number;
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
function depthAt(own: Inked, x: number, y: number, most: number): number {
  const { list, far } = placesWithin(Math.ceil(most));
  for (let at = 0; at < far.length && far[at] < most; at += 1) if (!own(x + list[2 * at], y + list[2 * at + 1])) return far[at];
  return most;
}

const ways = [0, 4, 2, 6, 1, 5, 3, 7].map((turn) => [Math.cos((turn * Math.PI) / 8), Math.sin((turn * Math.PI) / 8)]);

/** Half of the smallest width of the ink around a place, to a part of a pixel. Whoever only asks for more than `least` gets the answer sooner. */
function girth(soft: Soft, { x, y }: Point, most: number, least = 0): number {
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
function summit(own: Inked, from: Point, most: number): Point & { depth: number } {
  let [x, y] = [from.x, from.y];
  let depth = depthAt(own, x, y, most);
  for (let step = 0; step < most; step += 1) {
    let next = { x, y, depth };
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const other = depthAt(own, x + dx, y + dy, most);
        if (other > next.depth) next = { x: x + dx, y: y + dy, depth: other };
      }
    }
    if (next.depth <= depth) break;
    ({ x, y, depth } = next);
  }
  let [weight, sumX, sumY] = [0, 0, 0];
  const reach = Math.ceil(depth / 2);
  for (let dy = -reach; dy <= reach; dy += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const high = depthAt(own, x + dx, y + dy, most) - depth + 1;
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
function thickPlaces(stroke: number, own: Inked, inked: Inked, soft: Soft, area: Area): Mark[] {
  const most = Math.max(12, stroke * 6);
  const thick = Math.max(stroke * 0.64, stroke / 2 + 0.4);
  const marks: Mark[] = [];
  // In a large field of this colour every place is thick. There the search would take minutes and find nothing.
  let left = Math.max(60, 1.5e7 / most ** 3);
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
        const { depth: _, ...middle } = summit(own, { x, y: at }, most);
        const radius = girth(soft, middle, most);
        if (radius >= thick && radius < most && !marks.some((mark) => Math.hypot(mark.x - middle.x, mark.y - middle.y) <= mark.radius)) marks.push({ ...middle, radius });
      }
    }
  }
  return marks;
}

/** The marks of the kind that sits on this line, wherever they are in the area. */
function marksLike(path: Path, stroke: number, own: Inked, inked: Inked, soft: Soft, area: Area, onGrid: Inked): Mark[] {
  // Where the line crosses a grid of its own colour is no mark.
  const marks = thickPlaces(stroke, own, inked, soft, area).filter((mark) => mark.radius > 1.8 * stroke || !onGrid(mark.x, mark.y));
  const along = marks.filter((mark) => mark.x > path.left - mark.radius && mark.x < path.left + path.centres.length + mark.radius && Math.abs(heightOn(path, mark.x) - mark.y) <= mark.radius + stroke);
  // Where the line leaves a mark at a slant, the ink is a little thicker once more. That is still the same mark.
  const near = along.filter((mark) => !along.some((other) => other.radius > mark.radius && Math.hypot(other.x - mark.x, other.y - mark.y) < other.radius + mark.radius + 1));
  // Marks stand apart. Where two lines run together, one thick place touches the next.
  const apart = near.filter((mark) => near.every((other) => other === mark || Math.hypot(other.x - mark.x, other.y - mark.y) >= 2 * mark.radius));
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
  // Where a line turns back sharply, or crosses another one of its colour, two strokes run together and look like a mark, though never one as wide as this.
  if (usual < stroke) {
    const slope = (x: number, way: 1 | -1) => (heightOn(path, x + way * (usual * 1.4 + 7)) - heightOn(path, x + way * usual * 1.4)) / (7 * way);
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
  if (places.length < 4) return null;
  const [mx, my] = [places.reduce((sum, one) => sum + one.x, 0) / places.length, places.reduce((sum, one) => sum + one.y, 0) / places.length];
  const own = places.reduce((sum, one) => sum + (one.x - mx) * (one.y - my), 0) / places.reduce((sum, one) => sum + (one.x - mx) ** 2, 0);
  const rest = Math.sqrt(places.reduce((sum, one) => sum + (one.y - my - own * (one.x - mx)) ** 2, 0) / places.length) / Math.hypot(1, own);
  const at = (x: number) => my + own * (x - mx);
  // The further a mark is from where the stroke was seen, the less the stroke can say about it.
  const lever = (b.x - a.x) / (places[places.length - 1].x - places[0].x + 1);
  return rest > 0.6 ? null : { slope: own, at, loose: 0.08 + ((rest + 0.06) * lever) / Math.sqrt(places.length) };
}

/** The point under a mark: close to its middle, and on the strokes that meet there. */
function pointUnder(mark: Mark, shift: number, strokes: readonly (Stroke | null)[]): Point {
  const play = 0.35;
  let [xx, xy, yy, tx, ty] = [1 / play ** 2, 0, 1 / play ** 2, 0, 0];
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
 * that are known. A mark that something else covers is found as well.
 */
function heightsAt(xs: readonly number[], places: readonly Point[], marks: ReadonlyMap<number, number>, trust: number): number[] {
  const n = xs.length;
  const [low, middle, right] = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  marks.forEach((y, index) => {
    middle[index] += trust;
    right[index] += trust * y;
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
  // Three bands of equations, solved from top to bottom and back. A little pull towards the neighbours keeps places without any ink in the row.
  for (let index = 0; index < n; index += 1) middle[index] += 1e-6;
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

/**
 * Draws a line whose marks stand at even distances: straight from one to the
 * next. `marks` are those the line was followed over, `all` the others of
 * their kind as well: where the line was lost behind something, they show how
 * it goes on. Null when it does not run straight.
 */
function evenLine(path: Path, marks: readonly Mark[], all: readonly Mark[], shift: number, middle: Middle): Point[] | null {
  const even = evenly(marks);
  if (!even) return null;
  const { start, step } = even;
  const radius = median(marks.map((mark) => mark.radius));
  const end = path.left + path.centres.length;
  const row = new Map<number, number | null>();
  for (const mark of all) {
    const index = Math.round((mark.x - start) / step);
    const onPath = marks.includes(mark);
    if (Math.abs(start + index * step - mark.x) > 1.5 || (!onPath && mark.x > path.left - radius && mark.x < end - radius)) continue;
    // Two marks above each other belong to two lines.
    row.set(index, row.has(index) ? null : mark.y);
  }
  // A mark at either end may be covered. The line itself still leads there.
  const first = Math.min(...row.keys(), Math.round((path.left + radius / 2 - start) / step));
  const last = Math.max(...row.keys(), Math.round((end - radius / 2 - start) / step));
  if (last - first < 2 || last - first > 2000) return null;
  const xs = Array.from({ length: last - first + 1 }, (_, index) => start + (first + index) * step);
  const known = new Map([...row].flatMap(([index, y]): [number, number][] => (y === null ? [] : [[index - first, y]])));
  // Most of them have to be seen, or they are something else, such as crossings with a grid.
  if (known.size < xs.length * 0.6) return null;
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
  let heights = heightsAt(xs, places, new Map([...known].map(([index, y]) => [index, y + shift])), 0.02);
  const own = median([...known].map(([index, y]) => heights[index] - y));
  // A mark that is off by more than the others is half hidden: the strokes know better.
  const placed = new Map([...known].flatMap(([index, y]): [number, number][] => (Math.abs(heights[index] - y - own) > 0.9 ? [] : [[index, y + own]])));
  let kept = places;
  for (let round = 0; round < 3; round += 1) {
    heights = heightsAt(xs, kept, placed, 1);
    const rests = places.map((place) => off(heights, place));
    if (round === 2) return median(rests) < 0.4 && rests.filter((rest) => rest < 1.2).length > places.length * 0.8 ? xs.map((x, index) => ({ x, y: heights[index] })) : null;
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
 * marks comes back as it was. `stroke` is the true thickness of the line.
 */
export function overMarks(path: Path, stroke: number, seed: Point, area: Area, { own, inked, soft, middle, onGrid }: { own: Inked; inked: Inked; soft: Soft; middle: Middle; onGrid: Inked }): Path {
  // What is this thick is no stroke with marks on it.
  if (stroke > Math.max(9, Math.min(area.right - area.left, area.bottom - area.top) * 0.03)) return path;
  const all = marksLike(path, stroke, own, inked, soft, area, onGrid);
  if (all.length < 3) return path;
  const onPath = (mark: Mark) => mark.x >= path.left - mark.radius && mark.x <= path.left + path.centres.length + mark.radius && Math.abs(heightOn(path, mark.x) - mark.y) <= mark.radius * 2;
  const known = all.filter(onPath);
  // The middle of a triangle is not where the line meets it. The strokes tell how far it is off.
  let [shift, best] = [0, -1];
  const reach = Math.ceil(known[0].radius * 1.2);
  for (let half = 0; half <= 4 * reach; half += 1) {
    const one = (half % 2 ? half + 1 : -half) / 4;
    const share = known.slice(1).reduce((sum, mark, index) => {
      const { inked: found, all: long } = inkBetween(known[index], mark, one, own);
      return sum + (long ? found / long : 0);
    }, 0);
    if (share > best + 1e-6) [shift, best] = [one, share];
  }
  const even = evenLine(path, known, all, shift, middle);
  if (even) return joined(path, even);
  const solid = best / Math.max(1, known.length - 1);
  const straight = (a: Mark, b: Mark) => {
    const { inked: found, all: long } = inkBetween(a, b, shift, own);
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
  // What the strokes say about the middles of all marks together settles the shift to a part of a pixel.
  const offs = row.flatMap(({ mark }, index) => [strokes[index], strokes[index + 1]].flatMap((stroke) => (stroke && Math.abs(stroke.slope) < 1.2 ? [stroke.at(mark.x) - mark.y - shift] : [])));
  if (offs.length >= 3) shift += median(offs);
  const points = row.map(({ mark }, index) => pointUnder(mark, shift, [strokes[index], strokes[index + 1] ?? null]));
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
  return { ...path, left, centres, bends: [...kept, ...points].sort((a, b) => a.x - b.x), marks: points };
}
