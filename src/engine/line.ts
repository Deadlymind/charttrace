// Follows a line across the picture, column by column, and finds its middle to
// a fraction of a pixel.
import { sharpen, straight } from "./bends";
import { colourAt, commonColour, cover, difference, matcher, type Probe, paperAround, probe, rulesIn } from "./colour";
import { overDashes } from "./dashes";
import { type Grid, gridBehind, groundAt, isGrid, usualColour } from "./ground";
import { type Inked, insides, remembered, tinted } from "./hollows";
import { pieceInKey, stopsAtBox } from "./key";
import { endAt, endingOf, leadThrough, lidOn, lumpsOn } from "./lids";
import { type Mark, overMarks } from "./marks";
import { heightAt, type LineDoubt, lineDoubts, type Path } from "./path";
import { type Crossing, widened } from "./room";
import { isJagged, stepsOf } from "./steps";
import { type Area, clamp, inArea, median, type Pixels, type Point, type Rgb, wholeArea } from "./types";

/** A stretch of ink in one column. The bottom pixel is not included. */
type Run = { top: number; bottom: number };
type Context = { pixels: Pixels; area: Area; matches: Inked; ink: Rgb; paper: Rgb; grid: Grid };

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

/** The middle of a stretch of ink and how much ink there is. Half-covered pixels at both ends count for half, which places it between pixels. */
function weigh({ pixels, area, ink, paper, grid }: Context, x: number, run: Run): { middle: number; tall: number } {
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
    // The paper may differ on each side, as under the line of an area chart. Then one shade begins right at the line and goes on.
    const beyond: Rgb[] = [];
    for (let at = edge + way * softEdge, more = 0; more < 6 && beyond.length < 3 && at >= area.top && at < area.bottom; more += 1, at += way) if (!grid(x, at).length) beyond.push(colourAt(pixels, x, at));
    const [seen = paper] = beyond;
    const even = beyond.every((one) => difference(one, seen) < 14) && difference(seen, ink) > 0.45 * contrast;
    const bare = [1, 2, 3].some((step) => inArea(area, x, edge + way * step) && difference(colourAt(pixels, x, edge + way * step), paper) < 10);
    const ground = even && !bare ? seen : paper;
    for (let y = from; y !== stop; y += way) add(y, Math.max(0.05, cover(colourAt(pixels, x, y), groundAt(grid, x, y, ground), ink)));
    let last = 1;
    for (let step = 0, y = stop; step < softEdge && y >= area.top && y < area.bottom; step += 1, y += way) {
      const part = cover(colourAt(pixels, x, y), groundAt(grid, x, y, ground), ink);
      if (part < 0.1 || part > last + 0.05) break;
      add(y, part);
      last = part;
    }
  };
  side(low - 1, run.top - 1, -1, run.top);
  side(high, run.bottom, 1, run.bottom - 1);
  return weight ? { middle: sum / weight, tall: weight } : { middle: (run.top + run.bottom) / 2, tall: lengthOf(run) };
}

const middleOf = (context: Context, x: number, run: Run): number => weigh(context, x, run).middle;

/** Where a stretch of ink ends on one side, between pixels. */
function edgeOf({ pixels, area, ink, paper, grid }: Context, x: number, run: Run, way: 1 | -1): number {
  const outer = way < 0 ? run.top : run.bottom - 1;
  const inner = Math.min(2, lengthOf(run));
  let sum = 0;
  let last = 1;
  for (let step = 1 - inner; step <= softEdge; step += 1) {
    const y = outer + way * step;
    if (y < area.top || y >= area.bottom) break;
    const part = cover(colourAt(pixels, x, y), groundAt(grid, x, y, paper), ink);
    if (step > 0 && (part < 0.1 || part > last + 0.05)) break;
    sum += part;
    last = part;
  }
  return (way < 0 ? run.top + inner : run.bottom - inner) + way * sum;
}

/** Reads a line in a single column: the middle of the stretch of ink closest to `near`, or null. */
export function strokeAt(pixels: Pixels, x: number, near: number, reach: number, look: { ink: Rgb; paper: Rgb; tolerance: number }, area: Area): number | null {
  const column = Math.floor(x);
  if (column < area.left || column >= area.right) return null;
  const context: Context = { pixels, area, matches: matcher(pixels, look.ink, look.tolerance), ink: look.ink, paper: look.paper, grid: gridBehind(pixels, area, look) };
  let best: Run | undefined;
  for (const run of runsIn(context, column, near - reach, near + reach)) {
    if (!best || Math.abs(run.top + run.bottom - 2 * near) < Math.abs(best.top + best.bottom - 2 * near)) best = run;
  }
  return best ? middleOf(context, column, best) : null;
}

/**
 * Tells the columns, or the rows, that a line of the grid or the frame runs
 * along. It may be dashed, or broken by the lines that cross it, but it leaves
 * ink in nearly every part of the way, which a curve does not. In a large
 * picture some of its pixels are enough: every `stride` of them, and one more
 * every second time, or the dashes of a line could all be missed.
 */
export function ruler(from: number, to: number, isInk: (at: number, along: number) => boolean, stride = 1): (at: number) => boolean {
  const known = new Map<number, { full: boolean; share: number }>();
  const parts = 8;
  const long = (to - from) / parts;
  const look = (at: number) => {
    let [filled, all] = [0, 0];
    for (let part = 0; part < parts; part += 1) {
      const end = Math.round(from + (part + 1) * long);
      let [ink, tried] = [0, 0];
      for (let along = Math.round(from + part * long); along < end; along += stride > 1 && tried % 2 ? stride + 1 : stride) {
        tried += 1;
        if (isInk(at, along)) ink += 1;
      }
      if (ink >= tried * 0.25) filled += 1;
      all += (ink * long) / Math.max(1, tried);
    }
    return { full: long >= 4 && filled >= parts - 1, share: all / (to - from) };
  };
  const seen = (at: number) => {
    const found = known.get(at) ?? look(at);
    known.set(at, found);
    return found;
  };
  const most = Math.max(8, (to - from) / 40);
  return (at) => {
    const { full, share } = seen(at);
    if (!full) return false;
    // A filled area is as long as a line of the grid, but far wider. Its last columns have others beside them with nearly as much ink.
    let wide = 1;
    for (const way of [-1, 1]) {
      let next = at + way;
      for (; wide <= most && seen(next).full; next += way) wide += 1;
      if (Math.min(seen(next).share, seen(next + way).share) > share * 0.8) return false;
    }
    return wide <= most;
  };
}

export type LineOptions = { area: Area; /** Leave it out to have it judged from the contrast under the click. */ tolerance?: number };

/** A line that was followed with one idea of its colour: how far off that colour it was in every column, in how many columns another colour is mixed in, and how many in a row are hidden. At its ends it may go on behind something else: `veiled` columns were drawn there without being seen. `gaps` are the closed gaps it was followed across, as if they were hollow marks. */
type Trace = { path: Path; /** How large a share of its marks, or of the strokes between them, was really measured. */ sure?: number; off: number[]; mixed: number; hidden: number; veiled: number; gaps: { wide: number; tall: number }[]; /** A line along the edge of an area. */ rim?: Probe; /** The first and the last column in which it was seen. A line with marks is taken to end in the middle of the last one. */ seen: readonly [number, number]; /** The piece in the key of the chart that it was followed into. */ piece?: Area; /** Set when it is not known to go on behind the key. */ cut?: 1 | -1 };

/** The rows of columns for which something holds, each with the first column and the one after the last. */
function stretches(list: readonly boolean[]): [from: number, to: number][] {
  const found: [number, number][] = [];
  list.forEach((one, index) => {
    if (!one) return;
    if (index && list[index - 1]) found[found.length - 1][1] = index + 1;
    else found.push([index, index + 1]);
  });
  return found;
}

/** The longest row of columns for which something holds. */
function longest(list: readonly boolean[]): number {
  let [most, now] = [0, 0];
  for (const one of list) {
    now = one ? now + 1 : 0;
    most = Math.max(most, now);
  }
  return most;
}

/** Whether a line that is hidden for some columns goes on behind them as it came: straight, and in line with what follows. */
function goesStraight(centres: readonly number[], from: number, to: number): boolean {
  const reach = clamp(to + 1 - from, 8, 20);
  if (from < reach || to + reach >= centres.length) return false;
  const [before, after] = [straight(centres, from - reach, from - 1), straight(centres, to + 1, to + reach)];
  if (Math.max(before.rest, after.rest) > 0.35) return false;
  for (let at = from; at <= to; at += 1) if (Math.max(Math.abs(before.at(at) - after.at(at)), Math.abs(before.at(at) - centres[at])) > 1.2) return false;
  return true;
}

/**
 * The last columns of a line may lie in something else, such as a mark of
 * another shade, where its height is a guess. A stroke that comes there
 * straight leads on to its end. `clean` tells whether it can be seen in a
 * column as in the others, and `bare` whether there is only paper at a place.
 */
function straightEnds(centres: number[], usual: number, clean: (index: number) => boolean, bare: (index: number, height: number) => boolean): void {
  for (const way of [1, -1] as const) {
    const last = way > 0 ? centres.length - 1 : 0;
    for (let zone = 3; zone <= Math.min(20, centres.length / 3); zone += 1) {
      const [from, to] = way > 0 ? [last - zone - 20, last - zone] : [zone, zone + 20];
      if (from < 0 || to >= centres.length) break;
      const stroke = straight(centres, from, to);
      if (stroke.rest > 0.35) continue;
      const columns = Array.from({ length: zone }, (_, step) => last - way * step);
      const off = Math.max(...columns.map((at) => Math.abs(centres[at] - stroke.at(at))));
      if (off > Math.max(1, usual * 0.5) && columns.filter((at) => !clean(at)).length > zone * 0.6 && columns.filter((at) => bare(at, stroke.at(at))).length < 2) for (const at of columns) centres[at] = stroke.at(at);
      break;
    }
  }
}

/**
 * The same in the middle of a line: marks of another shade lie over its bends,
 * and what was followed there is the edge of a mark. Two straight strokes that
 * lead into such a place meet in it. Tells whether there is a place left where
 * they do not meet, so that nobody can tell how the line goes on inside.
 */
function straightInside(centres: number[], usual: number, clean: (index: number) => boolean, bare: (index: number, height: number) => boolean): boolean {
  const dirty = centres.map((_, index) => !clean(index));
  const zones: [number, number][] = [];
  for (const [from, to] of stretches(dirty)) {
    const last = zones[zones.length - 1];
    if (last && from - last[1] <= 4) last[1] = to;
    else zones.push([from, to]);
  }
  let open = false;
  for (const [first, end] of zones) {
    const [from, to] = [first - 2, end + 1];
    if (end - first < 4 || to - from > Math.max(24, 12 * usual)) continue;
    const reach = clamp(to - from, 8, 16);
    if (from < reach || to + reach >= centres.length) continue;
    const [before, after] = [straight(centres, from - reach, from - 1), straight(centres, to + 1, to + reach)];
    if (Math.max(before.rest, after.rest) > 0.35) continue;
    const columns = Array.from({ length: to + 1 - from }, (_, step) => from + step);
    const meet = (after.at(0) - before.at(0)) / (before.slope - after.slope);
    const joins = meet > from - 1 && meet < to + 1;
    if (!joins && Math.max(Math.abs(before.at(to) - after.at(to)), Math.abs(before.at(from) - after.at(from))) > 1.2) {
      if (columns.some((at) => Math.min(Math.abs(centres[at] - before.at(at)), Math.abs(centres[at] - after.at(at))) > Math.max(2, usual))) open = true;
      continue;
    }
    const way = columns.map((at) => (joins ? (at < meet ? before : after).at(at) : (before.at(at) * (to - at) + after.at(at) * (at - from)) / (to - from)));
    if (Math.max(...columns.map((at, index) => Math.abs(centres[at] - way[index]))) <= Math.max(1, usual * 0.5) || columns.filter((at, index) => bare(at, way[index])).length > 1) continue;
    columns.forEach((at, index) => {
      centres[at] = way[index];
    });
  }
  return open;
}

type Field = { edge: number[]; ground: number; stacked: boolean; hidden: number };

/**
 * The edge of a filled area. No stroke has all of its ink standing on one
 * line, and none is far thicker in one place than in another. The value is on
 * the side away from that line. An area without one lies on another area:
 * then its upper edge is taken.
 */
function fieldEdge(context: Context, left: number, centres: readonly number[]): Field | null {
  const runs = centres.map((height, index): Run | undefined => runsIn(context, left + index, height - 1, height + 1)[0]);
  const seen = runs.flatMap((run, index) => (run ? [{ run, tall: lengthOf(run) / Math.hypot(1, ((centres[Math.min(centres.length - 1, index + 3)] - centres[Math.max(0, index - 3)]) / 6) * 2) }] : []));
  if (seen.length < 24) return null;
  const sorted = seen.map(({ tall }) => tall).sort((a, b) => a - b);
  const at = (part: number) => sorted[Math.floor(part * (sorted.length - 1))];
  if (at(0.5) < 8) return null;
  // The line on which most of the columns begin or end.
  const votes = new Map<number, number>();
  for (const { run } of seen) for (const end of [run.top, run.bottom]) votes.set(end, (votes.get(end) ?? 0) + 1);
  const near = (end: number) => (votes.get(end - 1) ?? 0) + (votes.get(end) ?? 0) + (votes.get(end + 1) ?? 0);
  const ground = [...votes.keys()].reduce((best, end) => (near(end) > near(best) ? end : best));
  const stands = ({ top, bottom }: Run) => Math.abs(top - ground) <= 1 || Math.abs(bottom - ground) <= 1;
  const share = seen.filter(({ run }) => stands(run)).length / seen.length;
  const free = seen.map(({ run }) => (Math.abs(run.bottom - ground) <= 1 ? run.top : run.bottom)).sort((a, b) => a - b);
  const uneven = at(0.9) > 2 * at(0.1) + 4;
  const moves = free[Math.floor(free.length * 0.9)] - free[Math.floor(free.length * 0.1)] >= 3;
  const broad = at(0.5) > Math.max(14, (context.area.bottom - context.area.top) * 0.02);
  if (!uneven && !(moves && (broad || share > 0.9))) return null;
  const stacked = share < 0.6;
  const edge = runs.map((run, index) => {
    if (!run) return Number.NaN;
    const down = !stacked && Math.abs(run.top - ground) <= 1 && Math.abs(run.bottom - ground) > 1;
    return edgeOf(context, left + index, run, down ? 1 : -1);
  });
  // Behind another area the edge runs straight from where it was last seen to where it is seen again.
  let before = -1;
  edge.forEach((height, index) => {
    if (Number.isNaN(height)) return;
    for (let gap = before + 1; gap < index; gap += 1) edge[gap] = before < 0 ? height : edge[before] + ((height - edge[before]) * (gap - before)) / (index - before);
    before = index;
  });
  for (let index = before + 1; index < edge.length; index += 1) edge[index] = edge[before];
  return { edge, ground, stacked, hidden: longest(runs.map((run) => !run)) };
}

/**
 * Many areas have a line along their edge, in a stronger colour than the area.
 * Then the values are in the middle of that line, wherever the click was.
 */
function rimOf({ pixels, area, paper }: Context, left: number, { edge, ground, stacked }: Field): Probe | null {
  const step = Math.max(1, Math.floor(edge.length / 80));
  const places = edge.flatMap((height, index) => (index % step ? [] : [{ x: left + index, y: Math.floor(height), way: stacked || ground > height ? 1 : -1 }]));
  const shades = places.flatMap(({ x, y, way }) => (stacked || way * (ground - y) > 14 ? [colourAt(pixels, x, clamp(y + way * 10, area.top, area.bottom - 1))] : []));
  if (shades.length < 12) return null;
  const fill = usualColour(shades);
  const least = difference(fill, paper) * 1.2 + 12;
  const strong = places.flatMap(({ x, y, way }) => {
    const row = Array.from({ length: 11 }, (_, index) => y + way * (index - 4)).filter((at) => at >= area.top && at < area.bottom);
    const best = row.reduce((most, at) => (difference(colourAt(pixels, x, at), paper) > difference(colourAt(pixels, x, most), paper) ? at : most), row[0]);
    const ink = colourAt(pixels, x, best);
    if (difference(ink, paper) < least || difference(ink, fill) < distinct) return [];
    const like = (at: number) => at >= area.top && at < area.bottom && difference(colourAt(pixels, x, at), ink) < difference(ink, fill) / 2;
    let [top, bottom] = [best, best + 1];
    while (like(top - 1) && bottom - top < 24) top -= 1;
    while (like(bottom) && bottom - top < 24) bottom += 1;
    // What is as thick as that is no line, but the next area.
    return bottom - top < 24 ? [{ x, y: best, ink, tall: bottom - top }] : [];
  });
  if (strong.length < places.length * 0.7) return null;
  const ink = usualColour(strong.map((one) => one.ink));
  const same = strong.filter((one) => difference(one.ink, ink) < 40);
  if (same.length < strong.length * 0.5) return null;
  const { x, y } = same[same.length >> 1];
  const contrast = difference(ink, paper);
  return { x, y, ink, paper, contrast, thickness: median(same.map(({ tall }) => tall)), tolerance: Math.round(clamp(Math.min(contrast, difference(ink, fill)) * 0.5, 14, 150)) };
}

/**
 * Half the thickness of the outline that is drawn along the edge of an area in
 * its own colour. It cannot be told from the area, but it is cut off square to
 * its way. Where it goes up or down at an end, one corner of it sticks out
 * beside the straight side of the area.
 */
function outlineOf({ pixels, paper, ink }: Context, left: number, edge: readonly number[], ground: number): number {
  const last = edge.length - 1;
  const found = ([[0, -1], [last, 1]] as const).flatMap(([index, way]) => {
    const column = left + index;
    const down = Math.sign(ground - edge[index]);
    const { slope } = straight(edge, way < 0 ? 2 : last - 8, way < 0 ? 8 : last - 2);
    /** How far the ink reaches outwards in a row. */
    const reach = (y: number) => {
      let sum = 0;
      for (let step = 0; step <= 6; step += 1) {
        const x = column + way * step;
        if (x < 0 || x >= pixels.width || y < 0 || y >= pixels.height) break;
        const part = cover(colourAt(pixels, x, y), paper, ink);
        if (part < 0.08) break;
        sum += part;
      }
      return sum;
    };
    const top = Math.floor(edge[index]);
    const side = Array.from({ length: 24 }, (_, step) => top + down * (step + 12 + Math.ceil(2 * Math.abs(slope)))).filter((y) => down * (ground - 4 - y) > 0);
    if (side.length < 6) return [];
    const near = Math.max(...Array.from({ length: 13 }, (_, step) => reach(top + step - 6)));
    return [near - median(side.map(reach))];
  });
  const half = found.length ? found.reduce((sum, nub) => sum + nub, 0) / found.length : 0;
  return found.every((nub) => nub > 0.2) && half < 4 ? half : 0;
}

/**
 * Many pictures that were sent around keep their brightness in every pixel, and
 * their colours only for every second one. There a thin line looks greyer than
 * it was drawn, and the marks on it do not. Tells whether a colour is as bright
 * as the ink and of the same kind, but stronger.
 */
function washedOut({ data, width }: Pixels, ink: Rgb): Inked {
  const light = 0.299 * ink[0] + 0.587 * ink[1] + 0.114 * ink[2];
  const [red, blue] = [ink[0] - light, ink[2] - light];
  const own = Math.hypot(red, blue);
  // Grey has no kind of colour that could be stronger.
  if (own < 30) return () => false;
  return (x, y) => {
    const at = (y * width + x) * 4;
    const bright = 0.299 * data[at] + 0.587 * data[at + 1] + 0.114 * data[at + 2];
    if (Math.abs(bright - light) >= 18) return false;
    const [r, b] = [data[at] - bright, data[at + 2] - bright];
    const much = Math.sqrt(r * r + b * b);
    return much > own && much < 3 * own && r * red + b * blue > 0.985 * much * own;
  };
}

/** Follows the line under a mark in both directions, taking every colour up to `allowed` away from the ink for the line. */
function trace(pixels: Pixels, start: Probe, area: Area, allowed: number, tint: Inked, hollow: Inked, skipped: readonly Area[] = []): Trace | null {
  const { ink, paper } = start;
  const grid = gridBehind(pixels, area, { ink, paper, tolerance: allowed });
  const [near, strong] = [matcher(pixels, ink, allowed), washedOut(pixels, ink)];
  const inked = remembered(area, (x, y) => (near(x, y) || strong(x, y)) && !isGrid(grid, x, y, colourAt(pixels, x, y)));
  const within = (x: number, y: number) => x >= area.left && y >= area.top && x < area.right && y < area.bottom;
  const own: Inked = (x, y) => within(x, y) && (inked(x, y) || hollow(x, y)) && !skipped.some((piece) => inArea(piece, x, y));
  const context: Context = { pixels, area, matches: own, ink, paper, grid };
  const usual = Math.max(2, start.thickness);
  const ruled = ruler(area.top, area.bottom, inked);
  const ruledRow = ruler(area.left, area.right, (y, x) => inked(x, y));
  // Whoever clicks where the line crosses the grid means the line: it starts right beside.
  const steps = Array.from({ length: 13 }, (_, index) => (index % 2 ? (index + 1) / 2 : -index / 2));
  const column = steps.map((step) => start.x + step).find((x) => x >= area.left && x < area.right && !ruled(x));
  if (column === undefined) return null;
  const aside = column === start.x ? 0 : usual + Math.abs(column - start.x);
  const first = runsIn(context, column, start.y - aside, start.y + 1 + aside).sort((a, b) => Math.abs(a.top + a.bottom - 2 * start.y) - Math.abs(b.top + b.bottom - 2 * start.y))[0];
  if (!first) return null;
  const width = area.right - area.left;
  const bridge = Math.max(16, Math.round(width * 0.035)) + 2 * usual;
  const origin = middleOf(context, column, first);
  /** What may lie under the line at a place. */
  const grounds = (x: number, y: number): Rgb[] => {
    const shades = grid(x, y);
    return shades.length ? shades.map(({ shade }) => shade) : [paper];
  };
  const strength = (x: number, y: number) => (within(x, y) ? Math.min(...grounds(x, y).map((ground) => difference(colourAt(pixels, x, y), ground))) / start.contrast : 0);
  /** Whether something of another colour is drawn at a place, which may hide the line. */
  const covered = (x: number, y: number) => !inked(x, y) && strength(x, y) > 0.3;
  /** Whether a pixel holds another colour. The soft edge of the line itself is a mixture of its ink and the paper. */
  const unlike = (x: number, y: number, least = distinct) => {
    const colour = colourAt(pixels, x, y);
    return grounds(x, y).every((ground) => {
      const part = cover(colour, ground, ink);
      return difference(colour, [0, 1, 2].map((index) => ground[index] + part * (ink[index] - ground[index])) as unknown as Rgb) > least;
    });
  };
  const strange = (x: number, y: number) => strength(x, y) >= 0.3 && !inked(x, y) && unlike(x, y);
  /** Whether something else touches a run on one side. */
  const touched = (x: number, run: Run, way: 1 | -1, steep = 1) => {
    const next = way < 0 ? run.top - 1 : run.bottom;
    if (strength(x, next) > 0.92 || strange(x, next) || strange(x, next + way)) return true;
    // With a line of nearly the same colour around, ink a little further away than a soft edge reaches is the other one.
    const beyond = next + way * Math.ceil(steep);
    return allowed < start.tolerance && strength(x, beyond) > 0.3 && !inked(x, beyond);
  };
  /** What lies over the place where the line should be. */
  const cloak = (x: number, y: number): Run | null => {
    const at = [0, -1, 1].map((step) => Math.floor(y) + step).find((one) => covered(x, one));
    if (at === undefined) return null;
    let [top, bottom] = [at, at + 1];
    while (covered(x, top - 1)) top -= 1;
    while (covered(x, bottom)) bottom += 1;
    return { top, bottom };
  };
  /** How far the best pixel of a run is from the ink. */
  const offBy = (x: number, run: Run) => {
    let off = Number.POSITIVE_INFINITY;
    for (let y = run.top; y < run.bottom; y += 1) off = Math.min(off, difference(colourAt(pixels, x, y), ink));
    return off;
  };
  /** Where lines part, a run says by its place and its colour whether it is the grid or a line of another colour. */
  const foreign = (x: number, run: Run) => {
    let onGrid = true;
    for (let y = run.top; y < run.bottom && onGrid; y += 1) onGrid = ruledRow(y) || grid(x, y).length > 0;
    return (3 * offBy(x, run)) / allowed + (onGrid ? usual : 0);
  };
  /** The soft edge of a darker line or mark has the colour of a lighter line. It is thinner, and lies against the darker ink. */
  const isEdge = (x: number, run: Run) =>
    usual < 3 ? lengthOf(run) === 1 && [run.top - 1, run.bottom].some((y) => strength(x, y) > 0.92 && strange(x, y)) : lengthOf(run) < Math.min(5, usual * 0.5) && (strength(x, run.top - 1) > 0.92 || strength(x, run.bottom) > 0.92);

  /** Columns without any ink of the line, first and last. */
  const holes: [number, number][] = [];
  const barred = ruler(area.left, area.right, (y, x) => strength(x, y) > 0.2, Math.max(1, Math.floor((area.right - area.left) / 240)));
  /** Whether what lies over a line at its end was beside it before. Another line that only begins there carries it on, as a forecast does. */
  const passes = (x: number, y: number, steep: number) => {
    const reach = 8 * Math.abs(steep) + 3 * usual + 4;
    for (let at = Math.floor(y - reach); at <= y + reach; at += 1) if (covered(x, at) && !barred(at)) return true;
    return false;
  };
  const walk = (way: 1 | -1): { centres: number[]; veiled: number } => {
    const centres: number[] = [];
    /** Where the line should be in the columns since it was last seen, as long as something as thin as a line lies there. */
    let behind: number[] = [];
    let veil = true;
    let previous = first;
    /** Columns without the line, and those among them in which there is nothing but paper in its place. */
    let gap = 0;
    let open = 0;
    /** Where the line should be while it cannot be seen, and how thick the thing is that hides it. */
    let expected = 0;
    let hidden = 0;
    /** How long the gaps were that it was seen beyond. */
    const gaps: number[] = [];
    /** Columns passed over because the grid covers them. */
    let skipped = 0;
    /** Set while the line runs together with another one of its colour: which side it came from, and where it was heading. */
    let joined: { at: number; y: number; slope: number; bend: number; above: boolean; length: number; runs: Run[] } | null = null;
    const last = () => centres[centres.length - 1] ?? origin;
    const slopeOver = (tail: number[]) => (tail.length < 3 ? 0 : (tail[tail.length - 1] - tail[0]) / (tail.length - 1));
    const slope = () => slopeOver(centres.length < 10 ? [origin, ...centres] : centres.slice(-10));
    /** How much the slope changes from one column to the next. */
    const bend = () => (centres.length < 24 ? 0 : (slopeOver(centres.slice(-12)) - slopeOver(centres.slice(-24, -12))) / 12);
    /** How many columns a run goes on for, on its own, up to a few. */
    const life = (from: number, run: Run) => {
      let now = run;
      for (let step = 1; step <= 4 * usual + 12; step += 1) {
        const next = runsIn(context, from + way * step, now.top - 1, now.bottom + 1);
        if (!next.length) return step;
        now = next.reduce((best, one) => (Math.abs(one.top + one.bottom - now.top - now.bottom) < Math.abs(best.top + best.bottom - now.top - now.bottom) ? one : best));
      }
      return Number.POSITIVE_INFINITY;
    };
    const nearest = (runs: Run[], aim: number, x: number) => {
      if (runs.length === 1) return runs[0];
      // Where a mark ends, what is left of it soon ends too. The line goes on.
      const blot = lengthOf(previous) > 2.2 * usual;
      const lives = blot ? runs.map((run) => life(x, run)) : [];
      const longest = Math.max(...lives);
      const cost = (run: Run, index: number) => Math.abs(middleOf(context, x, run) - aim) + foreign(x, run) + (joined ? 0 : 0.7 * Math.abs(lengthOf(run) - lengthOf(previous))) + (blot && lives[index] < longest ? 1000 : 0);
      return runs.map((run, index) => ({ run, cost: cost(run, index) })).reduce((best, one) => (one.cost < best.cost ? one : best)).run;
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
      const heightOf = (index: number) => ((run) => (run.top + run.bottom) / 2)(runs[clamp(index, 0, runs.length - 1)]);
      runs.forEach((run, index) => {
        const half = (length + ((exit - length) * (index + 1)) / (runs.length + 1)) / 2;
        const upper = index < crossing ? above : leavesAbove;
        // Where only one stroke is left, its middle is known better than by its edges. A steep one also climbs within the column.
        const steep = Math.abs(heightOf(index + 2) - heightOf(index - 2)) / 4;
        const alone = thick * Math.hypot(1, steep) + steep + 1;
        if (lengthOf(run) > Math.max(2 * half, alone)) centres[at + index] = upper ? run.top + half : run.bottom - half;
      });
      joined = null;
    };
    /** The thickness of the stroke, measured square to it, in the last columns where all of it could be seen. */
    let thick = 0;
    /** The middle of a run. Where something else covers one side of it, the other side and its usual thickness tell. */
    const settle = (x: number, run: Run): number => {
      const { middle, tall } = weigh(context, x, run);
      const steep = Math.hypot(1, slope());
      const [above, below] = [touched(x, run, -1, steep), touched(x, run, 1, steep)];
      if (!above && !below) thick = thick ? thick + (tall / steep - thick) * 0.2 : tall / steep;
      if (above === below || !thick || lengthOf(run) > thick * steep + 1) return middle;
      return edgeOf(context, x, run, above ? 1 : -1) + ((above ? -1 : 1) * thick * steep) / 2;
    };
    for (let x = column + way; x >= area.left && x < area.right; x += way) {
      if (ruled(x)) {
        skipped += 1;
        continue;
      }
      if (gap) gap += skipped;
      const aim = gap ? expected : last() + slope() * (skipped + 1);
      const spread = gap ? usual + 2 + open * 0.9 + hidden : 0;
      // Without a gap the strokes in neighbouring columns touch, however steep the line is.
      const room = 1 + (gap ? 0 : skipped * (Math.min(lengthOf(previous), Math.abs(slope()) + usual) + 1));
      const all = gap ? runsIn(context, x, aim - spread, aim + spread) : runsIn(context, x, previous.top - room, previous.bottom + room);
      let found = all.filter((run) => !isEdge(x, run));
      // The far rim of a mark may have the shade of the line for a column or two. The line itself goes on.
      if (usual < 3 && hidden && open < 3 && gap < 16) found = found.filter((run) => life(x, run) > 2);
      if (!found.length && !gap && lengthOf(previous) > 1.6 * usual) {
        // What can be seen of a mark behind another one may end a pixel or two from where the line leaves it.
        const [top, bottom] = [previous.top, previous.bottom];
        const beside = (y: number) => [x, x - way].some((column) => covered(column, y));
        found = runsIn(context, x, top - 3, bottom + 3).filter((run) => !isEdge(x, run) && (run.bottom <= top ? beside(run.bottom) || beside(top - 1) : beside(run.top - 1) || beside(bottom)));
      }
      if (!found.length && open && open === gap && gaps.length > 2 && gap <= 2 * median(gaps) + 2) {
        // A dashed line may turn sharply in one of its gaps.
        const far = usual + (gap + 1) * Math.max(2, 2.5 * Math.abs(slope()));
        found = runsIn(context, x, last() - far, last() + far);
      }
      if (!found.length) {
        if (!gap) expected = aim;
        const over = cloak(x, expected);
        if (over) {
          // Behind something else the line stays where that is, or it would be seen beside it.
          const half = Math.min(usual, lengthOf(over)) / 2;
          expected = clamp(expected, over.top + half, over.bottom - half);
          hidden = Math.max(lengthOf(over), 0);
        } else open += 1 + (gap ? 0 : skipped);
        const dark = over ? lengthOf(over) <= Math.max(16, 5 * usual) : strength(x, Math.floor(expected)) > 0.3 || strength(x, Math.floor(expected) + 1) > 0.3;
        veil = veil && dark && !barred(Math.floor(expected));
        if (veil) for (let step = 0; step <= skipped; step += 1) behind.push(expected);
        expected += slope();
        gap += 1 + (gap ? 0 : skipped);
        skipped = 0;
        if (open > bridge || gap > Math.max(bridge, width * 0.3)) break;
        continue;
      }
      if (gap) {
        if (joined) separate(joined.above, joined.length);
        const run = nearest(found, aim, x);
        const from = last();
        const middle = settle(x, run);
        for (let step = 1; step <= gap; step += 1) centres.push(from + ((middle - from) * step) / (gap + 1));
        centres.push(middle);
        holes.push(way > 0 ? [x - gap, x - 1] : [x + 1, x + gap]);
        gaps.push(gap);
        previous = run;
        [gap, open, hidden, skipped, behind, veil] = [0, 0, 0, 0, [], true];
        continue;
      }
      if (skipped) {
        const run = nearest(found, aim, x);
        const from = last();
        const middle = joined ? from : settle(x, run);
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
      centres.push(settle(x, run));
      previous = run;
      // As thin as one line for so long: the other one has ended there, or it was the end of a mark.
      if (joined && thick && joined.runs.length > 40 && joined.runs.slice(-40).every((one) => lengthOf(one) <= thick * Math.hypot(1, slope()) + 1.5)) separate(joined.above, joined.length);
    }
    if (joined) separate(joined.above, joined.length);
    // Two columns are no more than the soft end of the line itself.
    if (behind.length < 3 || centres.length < 12 || !passes(column + way * (centres.length - 8), last(), slope())) return { centres, veiled: 0 };
    return { centres: [...centres, ...behind], veiled: behind.length };
  };
  const [toRight, toLeft] = [walk(1), walk(-1)];
  const left = toLeft.centres.reverse();
  const centres = [...left, origin, ...toRight.centres];
  const edge = column - left.length;
  const breaks = holes.flatMap(([from, to]) => {
    const straightOn = [...centres];
    /** Columns in the gap in which the line would run over bare paper, where everyone could see it. */
    const bare = (heights: readonly number[]) => Array.from({ length: to + 1 - from }, (_, step) => from + step).filter((x) => ![0, -1, 1].some((step) => strength(x, Math.floor(heights[x - edge]) + step) > 0.3)).length;
    const corner = mendHole(centres, from - edge, to - edge, Math.ceil(usual * 0.6));
    if (bare(centres) <= bare(straightOn) + 2) return corner ?? [];
    // Behind another line it runs along with that one.
    centres.splice(0, centres.length, ...straightOn);
    return [];
  });
  const plain: Path = { left: edge, centres, bends: [], thickness: usual, ink, paper, tolerance: allowed };
  const field = fieldEdge(context, edge, centres);
  if (field) {
    const rim = rimOf(context, edge, field) ?? undefined;
    const half = rim ? 0 : outlineOf(context, edge, field.edge, field.ground);
    if (half) {
      const drawn = [...field.edge];
      const last = drawn.length - 1;
      // The outline is as thick everywhere, square to the edge. Beside a corner the straighter side tells how steep it is.
      drawn.forEach((height, index) => {
        const sides = [[index - 6, index], [index, index + 6]].filter(([from, to]) => from >= 0 && to <= last).map(([from, to]) => straight(drawn, from, to));
        const slope = sides.length ? sides.reduce((best, one) => (one.rest < best.rest ? one : best)).slope : 0;
        field.edge[index] = height + Math.sign(field.ground - height) * half * Math.hypot(1, slope);
      });
    }
    const bends = sharpen(field.edge, 2, { area: true }).map(({ at, height }) => ({ x: edge + at + 0.5, y: height }));
    return { path: { ...plain, centres: field.edge, bends, thickness: 1, field: field.stacked ? "stacked" : "ground" }, off: centres.map(() => 0), mixed: 0, hidden: field.hidden, veiled: 0, gaps: [], seen: [edge, edge + centres.length - 1], rim };
  }
  /** The middle of the stroke where nothing touches it: at a height, or anywhere if it is alone in its column. */
  const middle = (x: number, near: number | null): number | null => {
    const runs = near === null ? runsIn(context, x, area.top, area.bottom) : runsIn(context, x, near - 2, near + 2).slice(0, 1);
    const run = runs.length === 1 ? runs[0] : undefined;
    return run && !touched(x, run, -1) && !touched(x, run, 1) ? middleOf(context, x, run) : null;
  };
  /** The thickness of the stroke, measured square to it. Marks and lines that cross make it thicker, so the thinner columns count. */
  const thin = centres
    .flatMap((height, index) => {
      const run = runsIn(context, edge + index, height - 1, height + 1)[0];
      const [before, after] = [Math.max(0, index - 3), Math.min(centres.length - 1, index + 3)];
      return run ? weigh(context, edge + index, run).tall / Math.hypot(1, (centres[after] - centres[before]) / Math.max(1, after - before)) : [];
    })
    .sort((a, b) => a - b);
  /** How much of a pixel is ink of this line. What is darker than the ink belongs to something else. */
  const soft = (x: number, y: number) => {
    if (!own(x, y) && !tint(x, y)) return 0;
    if (hollow(x, y)) return 1;
    const part = cover(colourAt(pixels, x, y), groundAt(grid, x, y, paper), ink);
    return part > 0.95 && !inked(x, y) ? 0 : part;
  };
  const onGrid = (x: number, y: number) => ruled(Math.floor(x)) || ruledRow(Math.floor(y));
  // Gaps with nothing but paper in them, again and again: the line is dashed.
  const open = holes.filter(([from, to]) => to - from < 6 * usual + 12 && Array.from({ length: to + 1 - from }, (_, step) => from + step).every((x) => !covered(x, Math.floor(centres[x - edge]))));
  const inDashes = open.length >= 4 && open.length > holes.length * 0.6;
  // The ends of the dashes are thinner than the line, and its dots are no marks.
  const stroke = thin[Math.floor(thin.length * (inDashes ? 0.75 : 0.35))] ?? usual;
  const pens = { own, inked, soft, middle, onGrid, over: strange };
  let marked = overMarks(plain, stroke, { x: column, y: origin }, area, pens);
  /** From where on a pixel holds ink. Pale marks on a black line are far paler than that line. */
  const visible = Math.min(0.3, 55 / start.contrast);
  /** Whether a pixel and all beside it have the same shade. The soft edge of a stroke is never as wide. */
  const even = (x: number, y: number) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dy]) => within(x + dx, y + dy) && difference(colourAt(pixels, x, y), colourAt(pixels, x + dx, y + dy)) < 16);
  /** Marks of another colour than the line, which cover it. */
  const lid = (marked.sure ?? 0) > 0.6 ? null : lidOn(pixels, edge, centres, stroke, area, { ink, paper }, (x, y) => strength(x, y) >= visible && (strength(x, y) > 1.25 || (!inked(x, y) && (unlike(x, y) || even(x, y)))));
  const covering = lid && overMarks(plain, stroke, { x: column, y: origin }, area, pens, { ...lid, fits: (marks) => leadThrough(edge, centres, marks) });
  // The soft edge of a dark mark can look like a ring in the colour of the line.
  const underLids = covering?.marks && covering.marks.length > (marked.marks?.length ?? 0) ? covering.marks : [];
  if (covering && underLids.length) marked = covering;
  const { sure, lost: unseen, ...plainly } = marked;
  marked = plainly;
  /** Whether a run holds another line as well. The soft edges of a stroke hold all shades between ink and paper, but inside of it there is only one. */
  const isMixed = (x: number, heights: readonly number[], index: number, run: Run) => {
    const steep = Math.ceil(Math.hypot(1, heights[Math.min(heights.length - 1, index + 1)] - heights[Math.max(0, index - 1)]) / 2);
    const far = Array.from({ length: lengthOf(run) }, (_, step) => (hollow(x, run.top + step) ? 0 : difference(colourAt(pixels, x, run.top + step), ink)));
    // What is left of the paper between two strokes of this line has ink on both sides.
    return far.some((one, at) => at > steep && at < far.length - 1 - steep && one > distinct && !(Math.min(...far.slice(0, at)) < one / 2 && Math.min(...far.slice(at + 1)) < one / 2));
  };
  /** Whether something else hides at least a good part of the stroke in a column. */
  const dim = (index: number) => {
    const [x, y] = [edge + index, Math.floor(centres[index])];
    const run = runsIn(context, x, centres[index] - 1, centres[index] + 1)[0];
    if (!run) return [0, -1, 1].some((step) => covered(x, y + step));
    if (usual > 2 && offBy(x, run) > 1.3 * distinct) return true;
    if (usual > 2 && isMixed(x, centres, index, run)) return true;
    const [before, after] = [Math.max(0, index - 3), Math.min(centres.length - 1, index + 3)];
    const tall = weigh(context, x, run).tall / Math.hypot(1, (centres[after] - centres[before]) / Math.max(1, after - before));
    return tall < 0.85 * (thin[Math.floor(thin.length * 0.35)] ?? usual) && (touched(x, run, -1) || touched(x, run, 1));
  };
  const dashed = inDashes && !marked.marks ? overDashes(edge, centres, usual, area, { own, foreign: strange, soft }) : null;
  if (dashed) centres.forEach((_, index) => {
    centres[index] = dashed.height(edge + index + 0.5);
  });
  // Any ink, and what it closes in. A mark may have a white middle.
  const upright = ruler(area.top, area.bottom, (x, y) => strength(x, y) > 0.2, Math.max(1, Math.floor((area.bottom - area.top) / 240)));
  // Where the grid is covered by paper again, as in a ring, there is no ink either.
  const holds = (x: number, y: number) => within(x, y) && strength(x, y) > visible && difference(colourAt(pixels, x, y), paper) > visible * start.contrast;
  /** Whether ink goes on beyond a line of the grid on both sides of it. */
  const through = (onLine: (step: number) => boolean, inkAt: (step: number) => boolean) =>
    [-1, 1].every((way) => {
      let step = way;
      while (onLine(step) && Math.abs(step) < 6) step += way;
      return inkAt(step);
    });
  const drawn = remembered(area, (x, y) => holds(x, y) && (!barred(y) || through((step) => barred(y + step), (step) => holds(x, y + step))) && (!upright(x) || through((step) => upright(x + step), (step) => holds(x + step, y))));
  const inRing = insides(area, drawn, Math.max(12, 8 * stroke));
  const filled = remembered(area, (x, y) => drawn(x, y) || inRing(x, y));
  const any = (x: number, y: number) => within(x, y) && filled(x, y);
  const anySoft = (x: number, y: number) => (any(x, y) ? 1 : within(x, y) ? Math.min(1, strength(x, y), difference(colourAt(pixels, x, y), paper) / start.contrast) : 0);
  /** Marks that hide the line, but not where it goes. */
  const known: Mark[] = underLids.map((mark) => ({ ...mark, radius: 3 * stroke + 4 }));
  /** Whether marks hide how the line goes on. */
  let lostInside = false;
  if (!dashed && !marked.marks) {
    /** The runs of the line in each column, with how far each is from its ink. */
    const seen = centres.map((height, index) => runsIn(context, edge + index, height - 1, height + 1)[0]);
    const offs = seen.map((run, index) => (run ? offBy(edge + index, run) : 999));
    const most = median(offs) * 1.5 + 12;
    const steep = (index: number) => Math.hypot(1, (centres[Math.min(centres.length - 1, index + 3)] - centres[Math.max(0, index - 3)]) / 6);
    // A mark is only so tall. What is taller is the line itself, where it goes up or down in a step.
    const tall = (index: number) => (seen[index] ? lengthOf(seen[index]) : 0);
    const lumps = lumpsOn(edge, centres, stroke, any, anySoft, area);
    known.push(...lumps);
    const clean = (index: number) => ((offs[index] <= most && tall(index) <= 1.6 * usual * steep(index) + 1.5) || tall(index) > 8 * usual + 8) && !lumps.some((one) => Math.abs(edge + index + 0.5 - one.x) <= one.radius + 1);
    const bare = (index: number, height: number) => strength(edge + index, Math.floor(height)) < 0.3 && !any(edge + index, Math.floor(height));
    straightEnds(centres, usual, clean, bare);
    lostInside = straightInside(centres, usual, clean, bare);
  }
  const stairs = dashed || marked.marks ? null : stepsOf(centres, usual, (index) => runsIn(context, edge + index, centres[index] - 1, centres[index] + 1)[0] ?? null);
  if (stairs) centres.splice(0, centres.length, ...stairs.heights);
  if (marked.marks) {
    // A line may have marks on some of its points only. Its other corners are found as on any line.
    const { left: from, marks: points } = marked;
    const heights = [...marked.centres];
    const free = (x: number) => points.every((point) => Math.abs(point.x - x) > 3 * stroke + 5);
    const others = sharpen(heights, usual, { stuck: (index, height) => grid(from + index, Math.floor(height)).length > 0, dim: (index) => centres[from + index - edge] !== undefined && dim(from + index - edge) }).filter(({ at }) => free(from + at + 0.5));
    if (others.length) {
      marked = {
        ...marked,
        centres: marked.centres.map((height, index) => (others.some(({ at }) => Math.abs(at - index) <= 3 * usual + 4) && free(from + index + 0.5) ? heights[index] : height)),
        bends: [...marked.bends, ...others.map(({ at, height }) => ({ x: from + at + 0.5, y: height }))].sort((a, b) => a.x - b.x),
      };
    }
  }
  const bends = stairs ? [] : dashed ? dashed.corners : marked.marks ? marked.bends : [...sharpen(centres, usual, { stuck: (index, height) => grid(edge + index, Math.floor(height)).length > 0, dim }), ...breaks].map(({ at, height }) => ({ x: edge + at + 0.5, y: height })).sort((a, b) => a.x - b.x);
  let path: Path = marked.marks ? marked : { ...plain, bends, ...(stairs && { steps: stairs.at.map((at) => edge + at) }), ...(dashed && { gap: Math.max(...open.map(([from, to]) => to + 1 - from)) }) };
  const veiled = { left: toLeft.veiled, right: toRight.veiled };
  for (const way of [1, -1] as const) {
    const end = way > 0 ? path.left + path.centres.length : path.left;
    if (path.marks?.some((mark) => Math.abs(mark.x - end) < 2)) continue;
    const ending = endingOf(path.left, path.centres, way, stroke, own, any, anySoft);
    if (!ending) continue;
    path = endAt(path, way, ending);
    known.push(ending);
    veiled[way > 0 ? "right" : "left"] = 0;
  }
  const runs = path.centres.map((height, index) => runsIn(context, path.left + index, height - 1, height + 1)[0]);
  const off = runs.map((run, index) => (run ? offBy(path.left + index, run) : Number.NaN));
  const mixed = runs.filter((run, index) => {
    if (!run) return false;
    // A hairline never has the full colour. Nothing but another shade tells that it is another line.
    return off[index] > distinct ? usual > 2 || unlike(path.left + index, Math.floor(path.centres[index])) : isMixed(path.left + index, path.centres, index, run);
  }).length;
  // The gaps of a dashed line are all alike. A much longer one is a part of the line that was not found.
  const missing = stretches(runs.map((run) => !run));
  const dash = median(missing.map(([from, to]) => to - from));
  const lost = runs.map(() => false);
  for (const [from, to] of missing) if (to - from > Math.max(12, 2.2 * dash)) lost.fill(true, from, to);
  // Where something else lies over the line, its course is a guess.
  const guessed = path.centres.map((height, index) => {
    const [x, y] = [path.left + index, Math.floor(height)];
    if (known.some((mark) => Math.abs(mark.x - x - 0.5) <= mark.radius + 2)) return false;
    if (!runs[index]) return lost[index] || [0, -1, 1].some((step) => covered(x, y + step));
    return (off[index] > 1.5 * distinct && usual > 2) || (!hollow(x, y) && unlike(x, y, 1.8 * distinct));
  });
  /** How tall the ink of any colour is at a place of the line, square to it. */
  const tallAt = (index: number) => {
    const [x, y] = [path.left + index, Math.floor(path.centres[index])];
    let [top, bottom] = [y, y];
    while (strength(x, top - 1) > 0.3 && y - top < 60) top -= 1;
    while (strength(x, bottom + 1) > 0.3 && bottom - y < 60) bottom += 1;
    return (bottom + 1 - top) / Math.hypot(1, (path.centres[Math.min(path.centres.length - 1, index + 2)] - path.centres[Math.max(0, index - 2)]) / 4);
  };
  // Behind something as thin as a line it cannot be far from where it was drawn, as long as it goes straight on.
  guessed.forEach((one, from) => {
    if (!one || guessed[from - 1]) return;
    let to = from;
    while (guessed[to + 1]) to += 1;
    const thin = median(Array.from({ length: to + 1 - from }, (_, step) => tallAt(from + step))) < 3 * usual + 4;
    if (thin && goesStraight(path.centres, from, to)) guessed.fill(false, from, to + 1);
  });
  /** How large a part of a blot on the line something else covers, and how many pixels of its own ink lie beside the stroke. */
  const coverOf = ({ x, radius }: Mark, height: number) => {
    let [all, over, aside] = [0, 0, 0];
    for (let row = Math.floor(height - radius); row <= height + radius; row += 1) {
      for (let column = Math.floor(x - radius); column <= x + radius; column += 1) {
        if (Math.hypot(column + 0.5 - x, row + 0.5 - height) > radius) continue;
        all += 1;
        if (within(column, row) && strange(column, row)) over += 1;
        const middle = path.centres[column - path.left] ?? height;
        if (own(column, row) && Math.abs(row + 0.5 - middle) > (stroke / 2 + 1.2) * Math.hypot(1, (path.centres[column + 1 - path.left] ?? middle) - middle)) aside += 1;
      }
    }
    return { over: over / all, aside };
  };
  /** Whether the strokes on both sides of a blot do not lead to where the line was read. */
  const isUnsettled = ({ x, radius }: Mark, height: number) =>
    ([-1, 1] as const).some((way) => {
      const places: Point[] = [];
      for (let step = 1; step <= 3 * radius + 20 && places.length < 8; step += 1) {
        const column = Math.floor(x) + way * step;
        const near = path.centres[column - path.left];
        // The line ends here.
        if (near === undefined) return step > radius + 6;
        const seen = middle(column, near);
        if (seen === null || Math.abs(seen - near) > 1) places.length = 0;
        else places.push({ x: column + 0.5, y: seen });
      }
      if (places.length < 8) return true;
      const [mx, my] = [places.reduce((sum, one) => sum + one.x, 0) / 8, places.reduce((sum, one) => sum + one.y, 0) / 8];
      const slope = places.reduce((sum, one) => sum + (one.x - mx) * (one.y - my), 0) / places.reduce((sum, one) => sum + (one.x - mx) ** 2, 0);
      return Math.abs(my + slope * (x - mx) - height) > 1.2 * Math.hypot(1, slope);
    });
  /** Whether a mark of this line lies half behind something else, so that nobody knows where it is. Those at even distances were looked for in their places. */
  const isLost = () => {
    if (unseen !== undefined || underLids.length) return Boolean(unseen);
    const blots = (path.marks ? lumpsOn(path.left, path.centres, stroke, any, anySoft, area) : known).flatMap((mark) => {
      const height = path.centres[Math.floor(mark.x) - path.left];
      return height === undefined ? [] : [{ mark, height, ...coverOf(mark, height) }];
    });
    const clear = blots.filter(({ over, aside }) => over < 0.1 && aside > 3).map(({ mark }) => mark.radius);
    const least = clear.length > 1 ? 0.85 * median(clear) : Number.POSITIVE_INFINITY;
    return blots.some(({ mark, height, over, aside }) => over >= 0.1 && (aside > 2 || mark.radius >= least) && isUnsettled(mark, height));
  };
  const gaps: Trace["gaps"] = [];
  runs.forEach((run, index) => {
    const x = path.left + index;
    const tall = run ? Array.from({ length: lengthOf(run) }, (_, step) => run.top + step).filter((y) => !inked(x, y) && hollow(x, y)).length : 0;
    if (!tall) return;
    const before = runs[index - 1];
    const open = gaps[gaps.length - 1];
    if (open && before && Array.from({ length: lengthOf(before) }, (_, step) => before.top + step).some((y) => !inked(x - 1, y) && hollow(x - 1, y))) {
      open.wide += 1;
      open.tall = Math.max(open.tall, tall);
    } else gaps.push({ wide: 1, tall });
  });
  const key = holes.length ? pieceInKey(pixels, area, path, own, path.gap ?? 0) : null;
  return { path, sure, off, mixed, hidden: lostInside || isLost() || key === "perhaps" ? Number.POSITIVE_INFINITY : longest(guessed), veiled: underLids.length ? 0 : Math.max(veiled.left, veiled.right), gaps, seen: [edge, edge + centres.length - 1], piece: key === "perhaps" || !key ? undefined : key };
}

/** Hollow marks look like each other. A single gap was closed by something else: another line, or the line itself where it turns back. */
const areMarks = (gaps: Trace["gaps"]) => {
  const wide = gaps.filter((gap) => Math.min(gap.wide, gap.tall) > 2);
  return wide.some((one, index) => wide.some((other, at) => at > index && Math.abs(one.wide - other.wide) <= 1 && Math.abs(one.tall - other.tall) <= 1));
};

/**
 * Follows the line under (or right next to) a click in both directions. The
 * gaps of a dashed line, and places where something is drawn over it, are
 * bridged. Where it crosses a line of the same colour, the one that carries on
 * in the same direction wins.
 */
export function followLine(pixels: Pixels, seed: Point, options: LineOptions): Path | null {
  let { area } = options;
  let path = followIn(pixels, seed, options);
  for (let round = 0; round < 3 && path; round += 1) {
    const wider = roomFor(pixels, path, area);
    const again = wider && followIn(pixels, seed, { ...options, area: wider });
    // What was found beyond the edge has to be more of the same line.
    if (!again || again.centres.length < path.centres.length) break;
    [area, path] = [wider, again];
  }
  return path;
}

/** The area that a line needs when it is cut off at an edge. Null when it ends inside. */
function roomFor(pixels: Pixels, path: Path, area: Area): Area | null {
  const half = path.thickness / 2 + 1.5;
  const crossings: Crossing[] = [];
  const last = path.centres.length - 1;
  const [first, end] = [path.centres[0], path.centres[last]];
  if (path.left <= area.left + 1) crossings.push({ edge: "left", from: Math.floor(first - half), to: Math.ceil(first + half) });
  if (path.left + last >= area.right - 2) crossings.push({ edge: "right", from: Math.floor(end - half), to: Math.ceil(end + half) });
  path.centres.forEach((height, index) => {
    const x = path.left + index;
    if (height - half <= area.top) crossings.push({ edge: "top", from: x, to: x + 1 });
    if (height + half >= area.bottom) crossings.push({ edge: "bottom", from: x, to: x + 1 });
  });
  // Neighbouring columns belong together.
  const joined = crossings.reduce<Crossing[]>((list, one) => {
    const before = list.findLast(({ edge }) => edge === one.edge);
    if (before && one.from <= before.to + 1) before.to = one.to;
    else list.push({ ...one });
    return list;
  }, []);
  // A line that starts at an axis can meet a mark of the axis there, which is no part of it. But where the line has marks of its own, half of one may lie beyond the edge.
  const beside = path.marks?.length ? 2 : Math.max(14, Math.min(pixels.width, pixels.height) * 0.035);
  return widened(pixels, area, matcher(pixels, path.ink, path.tolerance), joined, { least: (edge) => (edge === "left" || edge === "right" ? beside : 3), patience: path.gap ?? 0 });
}

/** Follows a line inside of an area, and stops at its edges. */
function followIn(pixels: Pixels, seed: Point, { area, tolerance }: LineOptions): Path | null {
  const clicked = probe(pixels, seed, area);
  // In the middle of a filled area there is no stroke to be seen, but its colour is known.
  const start = clicked ? besideField(pixels, clicked, area) : insideField(pixels, seed, area);
  const first = start && followFrom(pixels, start, area, tolerance);
  // A field without an uneven edge is the ground of the chart, and nothing that was drawn on it.
  if (!first || (!clicked && !first.path.field)) return null;
  const along = first.rim && followFrom(pixels, first.rim, area);
  const best = along && !along.path.field && along.path.centres.length > first.path.centres.length * 0.8 ? along : first;
  const doubts = doubtsAbout(pixels, best, area);
  return doubts.length ? { ...best.path, doubts } : best.path;
}

function followFrom(pixels: Pixels, start: Probe, area: Area, tolerance?: number): Trace | null {
  const grid = gridBehind(pixels, area, start);
  const [tint, faint] = [0.3, 0.1].map((least) => remembered(area, tinted(pixels, start.ink, start.paper, grid, least)));
  const largest = clamp(7 * start.thickness, 12, Math.max(24, (area.right - area.left) * 0.04));
  const [ringed, shaded] = [insides(area, tint, largest), insides(area, remembered(area, matcher(pixels, start.ink, tolerance ?? start.tolerance)), largest, tint)];
  let hollow = remembered(area, (x, y) => ringed(x, y) || shaded(x, y));
  const skipped: Area[] = [];
  const look = (allowed: number) => trace(pixels, start, area, allowed, faint, hollow, skipped);
  let first = look(tolerance ?? start.tolerance);
  if (first?.gaps.length && !first.path.marks && !areMarks(first.gaps)) {
    hollow = () => false;
    first = look(tolerance ?? start.tolerance);
  }
  // Without the piece in the key the line may go on below the box, or it ends there.
  let cut: Trace["cut"];
  while (first?.piece && skipped.length < 3 && !inArea(first.piece, start.x, start.y)) {
    const { piece } = first;
    skipped.push(piece);
    first = look(tolerance ?? start.tolerance);
    cut = !first ? undefined : first.seen[1] < piece.left + 2 ? 1 : first.seen[0] > piece.right - 2 ? -1 : undefined;
  }
  if (!first) return null;
  first.cut = cut;
  // Another line of nearly the same colour can lead astray. A stricter look at the colour tells the two apart, as long as the picture is clean.
  const looks = tolerance !== undefined || first.mixed < 3 ? [] : [strictly * 1.6, strictly].filter((one) => one < start.tolerance * 0.8);
  const best = looks.reduce((one, allowed) => better(one, look(allowed)), first);
  // Only the stricter look may have seen that there is a piece of the key in it.
  return { ...best, cut, hidden: best.piece ? Number.POSITIVE_INFINITY : best.hidden };
}

const paperOf = (pixels: Pixels): Rgb => paperAround(pixels) ?? commonColour(pixels, wholeArea(pixels), Math.max(1, Math.round(Math.min(pixels.width, pixels.height) / 300)));

/** A click into a filled area, far from its edges. */
function insideField(pixels: Pixels, seed: Point, area: Area): Probe | null {
  const [x, y] = [Math.floor(seed.x), Math.floor(seed.y)];
  if (!inArea(area, x, y)) return null;
  const [ink, paper] = [colourAt(pixels, x, y), paperOf(pixels)];
  const contrast = difference(ink, paper);
  return contrast < 60 ? null : { x, y, ink, paper, contrast, thickness: 20, tolerance: Math.round(clamp(contrast * 0.36, 14, 150)) };
}

/** At the edge of a filled area it is hard to say which side is the mark. */
function besideField(pixels: Pixels, start: Probe, area: Area): Probe {
  if (start.thickness < 8) return start;
  const common = paperOf(pixels);
  if (difference(start.ink, common) > distinct || difference(start.paper, common) <= distinct) return start;
  const filled = matcher(pixels, start.paper, distinct);
  for (let reach = 1; reach <= 10; reach += 1) {
    for (let y = start.y - reach; y <= start.y + reach; y += 1) {
      for (let x = start.x - reach; x <= start.x + reach; x += 1) {
        if (inArea(area, x, y) && filled(x, y)) return { ...start, x, y, ink: start.paper, paper: start.ink };
      }
    }
  }
  return start;
}

/** What may be wrong with a line that was followed. */
function doubtsAbout(pixels: Pixels, { path, hidden, veiled, seen, cut }: Trace, area: Area): LineDoubt[] {
  const width = area.right - area.left;
  const inked = matcher(pixels, path.ink, Math.min(path.tolerance, 1.5 * strictly));
  /** Whether ink of its colour goes on for most of the way from an end of the line to the edge of the chart. */
  const goesOn = (from: number, to: number) => {
    let found = 0;
    for (let x = from; x < to; x += 1) for (let y = area.top; y < area.bottom; y += 1) if (inked(x, y) && (inked(x, y + 1) || inked(x, y - 1))) {
      found += 1;
      break;
    }
    return to - from > Math.max(8, width * 0.05) && found > (to - from) * 0.3;
  };
  const ruled = rulesIn(pixels, area, path.paper);
  const drawn = (x: number, y: number) => inArea(area, x, y) && difference(colourAt(pixels, x, y), path.paper) > 60 && !ruled(x, y);
  /** Whether another line goes on where this one ends. The rest of this one may lie behind it. */
  const runsOn = (way: 1 | -1) => {
    const end = way > 0 ? path.left + path.centres.length - 1 : path.left;
    const height = path.centres[end - path.left];
    let [top, bottom] = [Math.floor(height - path.thickness / 2) - 1, Math.ceil(height + path.thickness / 2)];
    // It may end in a mark that lies half behind another one.
    for (let step = 0; step < 4 * path.thickness + 4 && drawn(end, top - 1); step += 1) top -= 1;
    for (let step = 0; step < 4 * path.thickness + 4 && drawn(end, bottom + 1); step += 1) bottom += 1;
    let [ink, long] = [0, 0];
    const far = 18;
    for (let step = 1; step <= far; step += 1) {
      const x = end + way * step;
      const y = Array.from({ length: bottom - top + 3 }, (_, index) => top - 1 + index).find((one) => drawn(x, one));
      if (y === undefined) return false;
      const middle = (top + bottom) / 2;
      [top, bottom] = [y, y];
      while (drawn(x, top - 1)) top -= 1;
      while (drawn(x, bottom + 1)) bottom += 1;
      ink += bottom + 1 - top;
      long += Math.hypot(1, (top + bottom) / 2 - middle);
    }
    // A bar or a filled area behind the line hides nothing.
    return ink < long * (3 * path.thickness + 4);
  };
  /** Whether the line stops at a box that lies over the chart, and may go on behind it. A mark at its end shows that it does not. */
  const atBox = (way: 1 | -1) => {
    const [own, end] = [way > 0 ? path.left + path.centres.length - 1 : path.left, seen[way > 0 ? 1 : 0]];
    // At the edge of the chart the line has come to its end.
    if (way > 0 ? own >= area.right - 2 : own <= area.left + 1) return false;
    const mark = path.marks?.find(({ x }) => Math.abs(x - own) < 2);
    if (mark) {
      let [top, bottom] = [Math.floor(mark.y), Math.floor(mark.y)];
      while (inked(Math.floor(mark.x), top - 1)) top -= 1;
      while (inked(Math.floor(mark.x), bottom + 1)) bottom += 1;
      if (Math.abs(end - own) < (bottom + 1 - top) / 2 + 3) return false;
    }
    return cut === way || stopsAtBox(pixels, path, end, way, ruled);
  };
  /** How many columns of the line lie in rows of the same ink that go on where the line is somewhere else. */
  const alongGrid = () => {
    // Below the edge of an area there is nothing but its own ink.
    if (path.field) return 0;
    const rows = new Map<number, number>();
    for (const height of path.centres) rows.set(Math.floor(height), (rows.get(Math.floor(height)) ?? 0) + 1);
    let along = 0;
    for (const [y, columns] of rows) {
      if (columns < 4) continue;
      let [ink, all] = [0, 0];
      for (let x = area.left; x < area.right; x += 1) {
        const height = path.centres[x - path.left];
        if (height !== undefined && Math.abs(height - y) <= path.thickness + 3) continue;
        all += 1;
        if (inked(x, y)) ink += 1;
      }
      if (all > 12 && ink > all * 0.5) along += columns;
    }
    return along;
  };
  /** A click on the place where a line crosses the grid can lead along the grid. */
  const onRule = () => path.centres.filter((height, index) => ruled(path.left + index, Math.floor(height))).length > path.centres.length * 0.5;
  const early = atBox(-1) || atBox(1) || goesOn(area.left + 2, path.left - 2) || goesOn(path.left + path.centres.length + 2, area.right - 2) || runsOn(-1) || runsOn(1);
  const doubts: Record<LineDoubt, boolean> = { early, hidden: hidden > Math.max(14, width * 0.03) || veiled > 3, grid: onRule() || alongGrid() > Math.max(8, width * 0.02), steps: Boolean(path.steps), jagged: !path.steps && isJagged(path.centres, path.thickness) };
  return lineDoubts.filter((doubt) => doubts[doubt]);
}

/** How far from the ink a pixel may be when lines of similar colours are to be told apart. */
const strictly = 40;
/** From here on two colours are not the same ink with a little noise. */
const distinct = 26;

/** Of two ways to follow a line, the one that stays closer to its colour. */
export function better(one: Trace, other: Trace | null): Trace {
  if (!other) return one;
  const [a, b] = [one.path, other.path];
  const strange = ({ off }: Trace, index: number) => (Number.isNaN(off[index]) ? 30 : Math.min(60, off[index]));
  const low = Math.max(a.left, b.left);
  const high = Math.min(a.left + a.centres.length, b.left + b.centres.length);
  let [apart, more] = [0, 0];
  for (let x = low; x < high; x += 1) {
    if (Math.abs(a.centres[x - a.left] - b.centres[x - b.left]) < Math.max(1.5, a.thickness * 0.5)) continue;
    apart += 1;
    more += strange(one, x - a.left) - strange(other, x - b.left);
  }
  /** Around a mark of another colour nothing has the colour of the line, and yet it is there. */
  const atMark = ({ path }: Trace, x: number) => path.marks?.some((mark) => Math.abs(mark.x - x) < 8 * Math.max(1, path.thickness));
  // What only one of the two has followed counts for it, as long as it has the colour of the line.
  const alone = (own: Trace) => own.path.centres.reduce((sum, _, index) => (own.path.left + index >= low && own.path.left + index < high ? sum : sum + (strange(own, index) < 26 ? 1 : atMark(own, own.path.left + index) ? 0 : -1)), 0);
  const longer = alone(other) - alone(one);
  if (Math.abs(longer) > Math.max(3, a.centres.length * 0.02)) return longer > 0 ? other : one;
  // Marks at even distances are those of the line. Where there are more, crossings with other lines were taken for some of them.
  const areEven = ({ marks = [] }: Path) => marks.length > 4 && marks.slice(2).every(({ x }, index) => Math.abs(x - 2 * marks[index + 1].x + marks[index].x) < 1);
  if (a.marks && b.marks && areEven(a) !== areEven(b)) return areEven(a) ? one : other;
  // Marks look smaller to a strict eye, and may then be missed.
  const [some, others] = [a.marks?.length ?? 0, b.marks?.length ?? 0];
  if (Math.min(some, others) < Math.max(some, others) * 0.8) return some > others ? one : other;
  if (one.sure !== undefined && other.sure !== undefined && Math.abs(one.sure - other.sure) > 0.1) return one.sure > other.sure ? one : other;
  if (apart > 3 && Math.abs(more / apart) > 4) return more > 0 ? other : one;
  // Equally good: the stricter look has mixed in less of the other colour, unless it has lost sight of the line in between.
  const lost = ({ off }: Trace) => off.filter(Number.isNaN).length;
  return lost(other) <= lost(one) + a.centres.length * 0.01 ? other : one;
}

/**
 * Draws a bend through a gap. The stroke is cut off at both sides of it, which
 * pulls its middle off the line there, so those columns are drawn again too.
 * Two straight strokes meet in a corner, which is returned.
 */
function mendHole(centres: number[], from: number, to: number, edge: number): { at: number; height: number } | null {
  const [a, b] = [from - 1 - edge, to + 1 + edge];
  const reach = 6;
  if (a < reach || b >= centres.length - reach) return null;
  const [before, after] = [straight(centres, a - reach, a), straight(centres, b, b + reach)];
  // A gentle turn is a bend, not a corner.
  const meet = Math.abs(Math.atan(before.slope) - Math.atan(after.slope)) > 0.3 ? (after.at(0) - before.at(0)) / (before.slope - after.slope) : Number.NaN;
  if (before.rest < 0.35 && after.rest < 0.35 && meet > a && meet < b) {
    for (let at = a + 1; at < b; at += 1) centres[at] = (at < meet ? before : after).at(at);
    return { at: meet, height: before.at(meet) };
  }
  const [slopeA, slopeB] = [(centres[a] - centres[a - reach]) / reach, (centres[b + reach] - centres[b]) / reach];
  const plain = (centres[b] - centres[a]) / (b - a);
  // Where the line has a corner in the gap, the ends say nothing about the way between them.
  if (Math.abs(slopeA - plain) > 1.5 || Math.abs(slopeB - plain) > 1.5) return null;
  const [ya, yb, length] = [centres[a], centres[b], b - a];
  // The slopes were measured a little outside: half a reach further on they have changed along.
  const turn = (slopeB - slopeA) / (length + reach);
  const [startA, startB] = [(slopeA + (turn * reach) / 2) * length, (slopeB - (turn * reach) / 2) * length];
  for (let at = a + 1; at < b; at += 1) {
    const t = (at - a) / length;
    centres[at] = (2 * t ** 3 - 3 * t ** 2 + 1) * ya + (t ** 3 - 2 * t ** 2 + t) * startA + (3 * t ** 2 - 2 * t ** 3) * yb + (t ** 3 - t ** 2) * startB;
  }
  return null;
}

/** Columns on each side of a place that say how the line runs there. */
const around = 60;

/** Reads a line at one place, without following it from end to end. The columns beside it tell whether it has a corner there. */
export function readAt(pixels: Pixels, x: number, near: number, reach: number, look: { ink: Rgb; paper: Rgb; tolerance: number }, area: Area): number | null {
  const height = strokeAt(pixels, x, near, reach, look, area);
  if (height === null) return null;
  const part = { ...area, left: Math.max(area.left, Math.floor(x) - around), right: Math.min(area.right, Math.floor(x) + around + 1) };
  const path = followIn(pixels, { x, y: height }, { area: part, tolerance: look.tolerance });
  return (path && heightAt(path, x)) ?? height;
}
