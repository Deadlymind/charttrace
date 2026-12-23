// What stands on a line in another colour, or only at its end: red dots on a
// grey line, the one dot where a line in a newspaper stops. The line leads to
// the middle of such a mark, wherever its own ink was last seen.
import { straight } from "./bends";
import { colourAt, cover, difference, matcher } from "./colour";
import { type Inked, insides, measured, remembered } from "./hollows";
import { depthAt, girth, type Mark, type Soft, summit } from "./marks";
import type { Path } from "./path";
import { type Area, inArea, median, type Pixels, type Point, type Rgb } from "./types";

/** Ink that marks are looked for in: which pixels hold it, with the insides of rings, and how much of a pixel it covers. */
export type Lid = { own: Inked; inked: Inked; soft: Soft; /** It may be the ink of the line itself, which a thin line never shows in full but in its corners. */ akin: boolean };

type Spot = { x: number; y: number; colour: Rgb };

/** One spot from each stretch of columns that some spots lie in. */
function placesOf(spots: readonly Spot[]): Spot[] {
  const zones: Spot[][] = [];
  for (const spot of [...spots].sort((a, b) => a.x - b.x)) {
    const zone = zones[zones.length - 1];
    if (zone && spot.x <= zone[zone.length - 1].x + 2) zone.push(spot);
    else zones.push([spot]);
  }
  return zones.map((zone) => zone[zone.length >> 1]);
}

const middleOf = (spots: readonly Spot[]): Rgb => [0, 1, 2].map((channel) => median(spots.map(({ colour }) => colour[channel]))) as unknown as Rgb;

/** The colour that lies on a line in at least three places, with one pixel from each of them, or null. `strange` tells whether a pixel holds another ink than the line. */
function shadeOn(pixels: Pixels, left: number, heights: readonly number[], stroke: number, area: Area, paper: Rgb, strange: Inked): { shade: Rgb; places: readonly Spot[] } | null {
  const reach = Math.ceil(2.5 * stroke + 2);
  const spots: Spot[] = [];
  for (let index = -2; index < heights.length + 2; index += 1) {
    const [x, middle] = [left + index, Math.floor(heights[Math.min(heights.length - 1, Math.max(0, index))])];
    for (let y = middle - reach; y <= middle + reach; y += 1) if (inArea(area, x, y) && strange(x, y)) spots.push({ x, y, colour: colourAt(pixels, x, y) });
  }
  if (spots.length < 12) return null;
  // Most of a mark has one colour.
  const some = spots.filter((_, index) => index % Math.ceil(spots.length / 80) === 0);
  const flat = some.map((one) => some.filter((other) => difference(one.colour, other.colour) < 22)).reduce((most, group) => (group.length > most.length ? group : most));
  if (flat.length > some.length / 4) {
    const shade = middleOf(flat);
    const places = placesOf(spots.filter(({ colour }) => difference(colour, shade) < 30));
    if (places.length > 2) return { shade, places };
  }
  // A thin ring only has its colour where nothing of the paper is mixed in. Half-covered pixels are paler, but they lie in the same direction from the paper.
  const bins = new Map<number, Spot[]>();
  for (const spot of spots) {
    const ways = [0, 1, 2].map((channel) => spot.colour[channel] - paper[channel]);
    const most = Math.max(...ways.map(Math.abs), 1);
    const key = ways.reduce((sum, way) => sum * 8 + Math.round((2.4 * way) / most) + 3, 0);
    const bin = bins.get(key);
    if (bin) bin.push(spot);
    else bins.set(key, [spot]);
  }
  const best = [...bins.values()].filter((bin) => placesOf(bin).length > 2).sort((a, b) => b.length - a.length)[0];
  if (!best) return null;
  const full = [...best].sort((a, b) => difference(b.colour, paper) - difference(a.colour, paper)).slice(0, Math.ceil(best.length / 4));
  return { shade: middleOf(full), places: placesOf(best) };
}

/** How far the pixels of the paper beside a line usually are from its colour: a few steps in a clean picture, many in a noisy one. */
function noiseBeside(pixels: Pixels, left: number, heights: readonly number[], stroke: number, area: Area, paper: Rgb): number {
  const far = Math.ceil(4 * stroke + 6);
  const every = Math.max(1, Math.floor(heights.length / 80));
  const offs = heights.flatMap((height, index) => (index % every ? [] : [-far, far].filter((away) => inArea(area, left + index, Math.floor(height + away))).map((away) => difference(colourAt(pixels, left + index, Math.floor(height + away)), paper))));
  return offs.length ? median(offs) : 0;
}

/** The ink of the marks on a line that have a colour of their own. Null when nothing of the kind lies on it. */
export function lidOn(pixels: Pixels, left: number, heights: readonly number[], stroke: number, area: Area, { ink, paper }: { ink: Rgb; paper: Rgb }, strange: Inked): Lid | null {
  const found = shadeOn(pixels, left, heights, stroke, area, paper, strange);
  if (!found) return null;
  const { shade, places } = found;
  const away = difference(shade, paper);
  // What the noise makes of the paper and of the line is no other ink.
  if (Math.min(away, difference(shade, ink)) < 3 * noiseBeside(pixels, left, heights, stroke, area, paper)) return null;
  const like = remembered(area, matcher(pixels, shade, Math.min(70, 0.45 * away, 0.6 * difference(shade, ink))));
  /** How much of a pixel is covered by the shade, and by nothing else. */
  const part = (x: number, y: number) => {
    const colour = colourAt(pixels, x, y);
    const share = cover(colour, paper, shade);
    return difference(colour, [0, 1, 2].map((channel) => paper[channel] + share * (shade[channel] - paper[channel])) as unknown as Rgb) < 0.25 * away ? share : 0;
  };
  const rim = remembered(area, (x, y) => like(x, y) || part(x, y) > 0.3);
  const inside = insides(area, rim, Math.max(12, 8 * stroke));
  const own: Inked = (x, y) => inArea(area, x, y) && (like(x, y) || inside(x, y));
  // Single pixels of a noisy picture are no marks, and neither are bars and areas behind the line. A mark ends soon in every direction.
  const around = [-2, -1, 0, 1, 2];
  const solid = (x: number, y: number) => around.reduce((sum, dy) => sum + around.filter((dx) => own(x + dx, y + dy)).length, 0) > 8;
  const most = 12 * stroke + 12;
  const long = (x: number, y: number, dx: number, dy: number) => {
    let [from, to] = [0, 0];
    while (to - from <= most && own(x + dx * (from - 1), y + dy * (from - 1))) from -= 1;
    while (to - from <= most && own(x + dx * (to + 1), y + dy * (to + 1))) to += 1;
    return to - from;
  };
  const small = ({ x, y }: Spot) => solid(x, y) && long(x, y, 1, 0) < most && long(x, y, 0, 1) < most;
  if (places.filter(small).length < Math.max(3, places.length * 0.5)) return null;
  // Ink that is only stronger than that of the line lies in the same direction from the paper.
  const ways = [0, 1, 2].map((channel) => [ink[channel] - paper[channel], shade[channel] - paper[channel]]);
  const times = ways.reduce((sum, [one, other]) => sum + one * other, 0) / ways.reduce((sum, [one]) => sum + one * one, 0);
  const akin = times > 1 && Math.hypot(...ways.map(([one, other]) => other - times * one)) < 0.15 * away + 10;
  // A thin ring between the pixels is paler than one that falls right on them, so the search starts wherever a mark is, and not only at its full shade.
  const inked: Inked = (x, y) => inArea(area, x, y) && (like(x, y) || ((rim(x, y) || rim(x, y - 1)) && inside(x, y)));
  return { own, inked, akin, soft: (x, y) => (!inArea(area, x, y) ? 0 : own(x, y) ? 1 : part(x, y)) };
}

/** A path that ends in the middle of a mark at one of its sides. */
export function endAt(path: Path, way: 1 | -1, { x, radius, at }: Ending): Path {
  const [first, last] = [path.left, path.left + path.centres.length - 1];
  const [left, right] = way > 0 ? [first, Math.max(first + 1, Math.ceil(x) - 1)] : [Math.min(last - 1, Math.floor(x)), last];
  // What was followed inside of the mark may be its rim.
  const covered = (column: number) => way * (column + 0.5 - x) > -radius - 2;
  const centres = Array.from({ length: right + 1 - left }, (_, index) => (covered(left + index) ? at(left + index + 0.5) : path.centres[left + index - first]));
  return { ...path, left, centres, bends: path.bends.filter((bend) => !covered(bend.x - 0.5)) };
}

/** Whether the strokes on both sides of the marks lead to their middles. Dots that only lie around a line, as around a fitted curve, are none of its marks. */
export function leadThrough(left: number, heights: readonly number[], marks: readonly Mark[]): boolean {
  const offs = marks.flatMap((mark, index) =>
    ([-1, 1] as const).flatMap((way) => {
      const next = marks[index + way];
      const far = Math.min(9, Math.floor((next ? Math.abs(next.x - mark.x) : 99) - 2 * (mark.radius + 2)));
      const at = mark.x - left - 0.5;
      const from = Math.round(at + way * (mark.radius + 2));
      const to = from + way * (far - 1);
      if (far < 3 || Math.min(from, to) < 0 || Math.max(from, to) >= heights.length) return [];
      const stroke = straight(heights, Math.min(from, to), Math.max(from, to));
      return stroke.rest > 0.5 ? [] : [(stroke.at(at) - mark.y) / Math.hypot(1, stroke.slope)];
    }),
  );
  const [usual, wide] = [median(offs), median(marks.map((mark) => mark.radius))];
  return offs.length >= marks.length && offs.filter((off) => Math.abs(off - usual) <= 0.25 * wide + 0.6).length >= offs.length * 0.75;
}

/** Whether a place lies in something that is larger than any mark in both directions, such as an area or a bar. */
function inField(any: Inked, x: number, y: number, limit: number): boolean {
  const long = (dx: number, dy: number) => {
    let [from, to] = [0, 0];
    while (to - from <= limit && any(x + dx * (from - 1), y + dy * (from - 1))) from -= 1;
    while (to - from <= limit && any(x + dx * (to + 1), y + dy * (to + 1))) to += 1;
    return to - from > limit;
  };
  return long(0, 1) && long(1, 0);
}

/** Something small and round, or square, that stands alone on a line: only strokes touch it, and those lie in the directions `arms`. */
function lumpAt(from: { x: number; y: number }, stroke: number, most: number, any: Inked, soft: Soft, deep?: Soft): (Mark & { arms: number[] }) | "field" | null {
  const { depth, ...middle } = summit(any, from, most, deep);
  if (depth >= most) return "field";
  const radius = girth(soft, middle, most);
  if (radius < Math.max(stroke * 0.8, stroke / 2 + 0.9) || radius >= most) return null;
  // The corners of a square are further out than its sides, and those of a triangle further still.
  const around = [1.42 * radius + 2, 2 * radius + 2.5].map((far) => Array.from({ length: 24 }, (_, turn) => (turn * Math.PI) / 12).filter((angle) => any(Math.floor(middle.x + Math.cos(angle) * far), Math.floor(middle.y + Math.sin(angle) * far))));
  return { ...middle, radius, arms: around[0].length <= around[1].length ? around[0] : around[1] };
}

/**
 * The marks that lie on a line, of whatever colour and wherever they are. What
 * was followed there may be their rim. `any` tells whether there is ink at all.
 */
export function lumpsOn(left: number, heights: readonly number[], stroke: number, any: Inked, soft: Soft, area: Area): Mark[] {
  const most = Math.max(14, Math.ceil(stroke * 6));
  const least = Math.max(stroke * 0.9, stroke / 2 + 1.2);
  const found: Mark[] = [];
  const deep = measured(area, (x, y) => depthAt(any, x, y, most));
  // In a large field every place is thick. There is nothing to be found, and it would take long.
  let [tries, fields] = [120, 0];
  for (let index = 0; index < heights.length && tries > 0 && fields < 6; index += 1) {
    const x = left + index;
    if (found.some((one) => Math.abs(one.x - x) < one.radius + 1)) continue;
    for (const step of [0, -2, 2, -4, 4]) {
      const y = Math.floor(heights[index]) + step;
      if (!any(x, y) || inField(any, x, y, 3 * most)) continue;
      const depth = deep(x, y);
      if (depth < least || depth >= most) continue;
      tries -= 1;
      const lump = lumpAt({ x, y }, stroke, most, any, soft, deep);
      if (lump === "field") fields += 1;
      if (!lump || lump === "field" || lump.arms.length > 10 || Math.abs(lump.x - x) > lump.radius + 2 || Math.abs(lump.y - heights[index]) > lump.radius + stroke + 2) continue;
      found.push({ x: lump.x, y: lump.y, radius: lump.radius });
      break;
    }
  }
  return found;
}

/** The mark in whose middle a line ends, and the height of the last stroke at any place. */
export type Ending = Mark & { at: (x: number) => number };

/** Whether the ink of the line lies on one side of a mark only. Then it is no mark, but another line that ends beside this one. */
function besideOther({ x, y, radius }: Mark, own: Inked): boolean {
  let [all, ink, right, down] = [0, 0, 0, 0];
  for (let row = Math.floor(y - radius); row <= y + radius; row += 1) {
    for (let column = Math.floor(x - radius); column <= x + radius; column += 1) {
      const [dx, dy] = [column + 0.5 - x, row + 0.5 - y];
      if (Math.hypot(dx, dy) > radius) continue;
      all += 1;
      if (!own(column, row)) continue;
      ink += 1;
      right += dx;
      down += dy;
    }
  }
  return ink > 0.15 * all && ink < 0.85 * all && Math.hypot(right, down) > 0.25 * radius * ink;
}

/**
 * The mark at an end of a line, to whose middle the last stroke leads. The line
 * may have been followed to its far side, or only to where it begins.
 */
export function endingOf(left: number, heights: readonly number[], way: 1 | -1, stroke: number, own: Inked, any: Inked, soft: Soft): Ending | null {
  const end = way > 0 ? heights.length - 1 : 0;
  if (heights.length < 24) return null;
  const most = Math.max(14, Math.ceil(stroke * 6));
  const slope = (heights[end] - heights[end - way * 6]) / 6;
  let [from, deep]: [Point | null, number] = [null, 0];
  for (let step = -2 * most; step <= 12; step += 1) {
    const x = left + end + way * step;
    const height = Math.floor(step <= 0 ? (heights[end + way * step] ?? Number.NaN) : heights[end] + slope * step);
    // What was followed may be the rim of a ring.
    for (const y of [height, height - 2, height + 2, height - 4, height + 4]) {
      if (Number.isNaN(y) || !any(x, y) || inField(any, x, y, 3 * most)) continue;
      const depth = depthAt(any, x, y, most);
      if (depth > deep) [from, deep] = [{ x, y }, depth];
    }
  }
  if (!from) return null;
  const lump = lumpAt(from, stroke, most, any, soft);
  // Nothing but the line itself may touch it, or it is a word, a crossing or a bar.
  if (!lump || lump === "field" || Math.abs(lump.x - (left + end + 0.5)) > 1.6 * lump.radius + 3 || lump.arms.length > 6 || lump.arms.some((angle) => way * Math.cos(angle) > 0.4)) return null;
  const { arms: _, ...mark } = lump;
  if (besideOther(mark, own)) return null;
  const { radius } = mark;
  const at = mark.x - left - 0.5;
  const near = Math.round(at - way * (radius + 2));
  for (const long of [12, 7]) {
    const far = near - way * (long - 1);
    if (Math.min(near, far) < 0 || Math.max(near, far) >= heights.length) continue;
    const last = straight(heights, Math.min(near, far), Math.max(near, far));
    // The point of a triangle is not in the middle of its ink.
    if (last.rest <= 0.5 && Math.abs(last.at(at) - mark.y) / Math.hypot(1, last.slope) <= 0.5 * radius + 0.7) return { ...mark, at: (x) => last.at(x - left - 0.5) };
  }
  return null;
}
