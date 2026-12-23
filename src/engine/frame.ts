// Finds the axes of a chart: the long straight lines, the grid and the small
// tick marks, also on a page that lies a little askew.
import { paperAround } from "./colour";
import { type Panel, panelOf } from "./panel";
import { type Area, clamp, median, type Pixels, type Point } from "./types";

/** A long straight line. `at` is its position half way through the picture, `from` and `to` are its ends, `first` and `last` how far it may go on behind something large. */
type Line = { at: number; from: number; to: number; first: number; last: number; strength: number };
/** The picture seen in one direction: `length` along the lines, `breadth` across them. */
type View = { grey: Uint8Array; paper: number; length: number; breadth: number; along: number; across: number; reach: number };

export type FoundAxes = {
  frame: Area;
  /** Places for X₁, X₂, Y₁ and Y₂: the first and last mark on each axis. */
  pins: [Point, Point, Point, Point];
  /** Where marks or grid lines meet the axes, as places in the picture. */
  marks: { x: Point[]; y: Point[] };
  /** Strokes on an axis that has too few of them to make a row. */
  few: { x: Point[]; y: Point[] };
  /** How far the page is turned, in degrees clockwise. */
  tilt: number;
  /** The frame on the page before it was turned: see `straightened`. */
  box: Area;
  /** There is only one long line. How far the chart reaches away from it is a guess. */
  guessed: boolean;
};

/** Turns a place around the top left corner of the picture, so that lines on a tilted page run straight. */
export function straightened({ x, y }: Point, tilt: number): Point {
  const [cos, sin] = [Math.cos((tilt * Math.PI) / 180), Math.sin((tilt * Math.PI) / 180)];
  return { x: x * cos + y * sin, y: y * cos - x * sin };
}

export function greyOf({ data, width, height }: Pixels): Uint8Array {
  const grey = new Uint8Array(width * height);
  for (let at = 0, from = 0; at < grey.length; at += 1, from += 4) grey[at] = (data[from] * 77 + data[from + 1] * 150 + data[from + 2] * 29) >> 8;
  return grey;
}

/**
 * How much a pixel looks like part of a thin line: it differs from the pixels
 * on both sides of the line, in the same direction. The edge of a bar does not,
 * and the gap between two bars is paper that shows between them. White lines
 * on a grey ground have the same shade on both sides.
 */
function thin({ grey, paper, along, across, breadth, reach }: View, a: number, c: number): number {
  if (c < reach || c >= breadth - reach) return 0;
  const at = a * along + c * across;
  const [before, after] = [grey[at - reach * across], grey[at + reach * across]];
  const one = grey[at] - before;
  const two = grey[at] - after;
  if (one > 0 !== two > 0) return 0;
  const least = Math.min(Math.abs(before - paper), Math.abs(after - paper));
  if (Math.abs(grey[at] - paper) < least && (least > 24 || Math.abs(before - after) > 24)) return 0;
  return Math.abs(one) < Math.abs(two) ? one : two;
}

/** How far the shade of a place is from the paper. */
const inkAt = ({ grey, paper, along, across, breadth }: View, a: number, c: number): number => (c < 0 || c >= breadth ? 0 : Math.abs(grey[a * along + c * across] - paper));

/** Whether a place lies in something large, such as a bar or an area, or at its edge. Signs are not that thick. */
const buried = (view: View, a: number, c: number): boolean => inkAt(view, a, c) > 20 && [-1, 1].some((way) => [1, 2, 3].every((far) => inkAt(view, a, c + way * far * view.reach) > 40));

/** Whether a line at this place would be hidden behind something, or runs along the foot of something large. */
function hidden(view: View, a: number, c: number): boolean {
  const { breadth, reach } = view;
  if (c < reach || c >= breadth - reach || inkAt(view, a, c) <= 20) return false;
  const least = Math.min(inkAt(view, a, c - reach), inkAt(view, a, c + reach));
  return least > 20 || (least < 6 && buried(view, a, c));
}

/** Whether there is nothing but paper here and on both sides. */
function empty({ grey, paper, along, across, breadth, reach }: View, a: number, c: number): boolean {
  if (c < reach || c >= breadth - reach) return true;
  const at = a * along + c * across;
  return Math.abs(grey[at] - paper) <= 20 && Math.abs(grey[at - reach * across] - paper) <= 20 && Math.abs(grey[at + reach * across] - paper) <= 20;
}

const blocks = 40;

/** All long lines in one direction, with the slope they share. A page that is known to be `level` has none. */
function longLines(view: View, level: boolean): { lines: Line[]; slope: number; faint: number } {
  const { length, breadth, reach } = view;
  const size = length / blocks;
  const middle = (blocks - 1) / 2;
  const covered: Float32Array[] = [];
  const profile = Array.from({ length: blocks }, (_, block) => {
    const row = new Float32Array(breadth);
    const behind = new Float32Array(breadth);
    const [from, to] = [Math.floor(block * size), Math.floor((block + 1) * size)];
    for (let a = from; a < to; a += 1) {
      for (let c = reach; c < breadth - reach; c += 1) {
        const value = thin(view, a, c);
        if (value) row[c] += value;
        else if (hidden(view, a, c)) behind[c] += 1;
      }
    }
    for (let c = 0; c < breadth; c += 1) {
      row[c] /= Math.max(1, to - from);
      behind[c] /= Math.max(1, to - from);
    }
    covered.push(behind);
    return row;
  });
  const noise = median(profile.flatMap((row) => Array.from(row.filter((_, c) => c % 7 === 3), Math.abs)));
  const faint = Math.max(5, noise * 5);
  // Try all slopes up to three degrees. With the right one, the lines add up to sharp peaks.
  const most = level ? 0 : Math.ceil(length * 0.053);
  const sharpness = (shift: number) => {
    let total = 0;
    // From edge to edge: the axis of a wide chart lies close to the edge of the picture.
    for (let c = 0; c < breadth; c += 1) {
      let sum = 0;
      for (let block = 0; block < blocks; block += 1) sum += clamp(profile[block][c + Math.round(((block - middle) / blocks) * shift)] ?? 0, -60, 60);
      total += sum * sum;
    }
    return total;
  };
  let shift = 0;
  let best = sharpness(0) * 1.02;
  for (let one = 1; one <= most; one += 1) {
    for (const way of [one, -one]) {
      const score = sharpness(way);
      if (score > best) {
        best = score;
        shift = way;
      }
    }
  }
  const slope = shift / length;
  const placeIn = (block: number, c: number) => c + Math.round(((block - middle) / blocks) * shift);
  const strengthAt = (block: number, c: number) => {
    const at = placeIn(block, c);
    let strongest = 0;
    for (const near of [at, at - 1, at + 1]) strongest = Math.max(strongest, Math.abs(profile[block][near] ?? 0));
    return strongest;
  };
  const lines: Omit<Line, "first" | "last">[] = [];
  for (let c = 0; c < breadth; c += 1) {
    // The longest stretch of blocks that hold a piece of the line. Two blocks may be missing in between, and any number behind bars.
    let [from, to, strength] = [0, 0, 0];
    let [start, last, missed] = [-1, -1, 0];
    let seen: number[] = [];
    const close = () => {
      // The middle one of all blocks: where the curve runs along the line, it is stronger than the line itself.
      if (start >= 0 && last + 1 - start > to - from && seen.length >= Math.max(4, (last + 1 - start) * 0.2)) [from, to, strength] = [start, last + 1, median(seen)];
      start = -1;
    };
    for (let block = 0; block < blocks; block += 1) {
      const here = strengthAt(block, c);
      if (here < faint) {
        if ((covered[block][placeIn(block, c)] ?? 0) < 0.3) missed += 1;
        if (missed > 2) close();
        continue;
      }
      if (start < 0) [start, seen] = [block, []];
      // Behind bars it shows only here and there. That does not make it a paler line.
      seen.push(here / Math.max(0.3, 1 - (covered[block][placeIn(block, c)] ?? 0)));
      last = block;
      missed = 0;
    }
    close();
    if (to - from >= blocks * 0.33) lines.push({ at: c, from: from * size, to: to * size, strength });
  }
  // Of neighbouring rows only the strongest is the line.
  const peaks = lines.filter((line) => !lines.some((other) => other !== line && Math.abs(other.at - line.at) <= reach && (other.strength > line.strength || (other.strength === line.strength && other.at < line.at))));
  const exact = peaks.flatMap((line) => {
    /** All ink in one row. It has a sign: lines are darker than what is around them, or lighter. */
    const inkIn = (c: number) => {
      let sum = 0;
      for (let block = Math.round(line.from / size); block < Math.round(line.to / size); block += 1) sum += profile[block][placeIn(block, c)] ?? 0;
      return sum;
    };
    const peak = [0, -1, 1].map((off) => line.at + off).reduce((most, one) => (Math.abs(inkIn(one)) > Math.abs(inkIn(most)) ? one : most));
    const own = inkIn(peak);
    let row = line.at;
    const placeAt = (a: number) => Math.round(row + (a - length / 2) * slope);
    /** The strongest of three neighbouring rows, averaged over a few pixels, so that dust does not count. The inside of a 0 is no ink. */
    const solid = (a: number, spread: number) => {
      let strongest = 0;
      for (let off = -1; off <= 1; off += 1) {
        let sum = 0;
        for (let near = a - spread; near <= a + spread; near += 1) if (near >= 0 && near < length) sum += thin(view, near, placeAt(near) + off);
        strongest = Math.max(strongest, (sum * Math.sign(own)) / (2 * spread + 1));
      }
      return strongest;
    };
    // Along the line pixel by pixel: a row of letters has more holes than ink.
    let inked = 0;
    let count = 0;
    for (let a = Math.floor(line.from); a < line.to; a += 1) {
      if (solid(a, 0) >= Math.max(4, line.strength * 0.3)) inked += 1;
      else if (hidden(view, a, placeAt(a))) continue;
      count += 1;
    }
    if (inked < count * 0.45) return [];
    // The middle lies between pixels.
    let [weight, moment] = [0, 0];
    // Outwards from the peak, as far as this line goes: the next line, or the light gap before it, has no weight.
    for (const way of [-1, 1]) {
      for (let c = way < 0 ? peak : peak + 1; Math.abs(c - line.at) <= reach; c += way) {
        const sum = inkIn(c);
        if (sum > 0 !== own > 0 || Math.abs(sum) < Math.abs(own) * 0.12) break;
        weight += Math.abs(sum);
        moment += Math.abs(sum) * (c + 0.5);
      }
    }
    // The ends, to the pixel: from the middle outwards until the ink stops for good.
    const spread = noise > 0.25 ? 3 : 1;
    const long = Math.max(24, length * 0.05);
    const end = (from: number, way: 1 | -1): { stop: number; far: number; exact: number } => {
      /** Stretches of ink on the way out, each with the hole before it. */
      const pieces = [{ start: from, stop: from, hole: 0 }];
      let hole = 0;
      for (let a = from; a >= 0 && a < length && hole < Math.max(12, size * 2); a += way) {
        if (solid(a, spread) >= Math.max(3, line.strength * 0.3)) {
          if (hole >= 4) pieces.push({ start: a, stop: a, hole });
          else pieces[pieces.length - 1].stop = a;
          hole = 0;
        } else if (empty(view, a, placeAt(a))) hole += 1;
      }
      const sizeOf = (piece: (typeof pieces)[number]) => Math.abs(piece.stop - piece.start) + 1;
      /** A long number beside the line is as long as a piece of line. But it has holes all along, or it is a row of strokes much darker than a pale line. */
      const isLine = (piece: (typeof pieces)[number]) => {
        if (sizeOf(piece) < long) return false;
        let [ink, strokes, dark] = [0, 0, false];
        for (let a = Math.min(piece.start, piece.stop); a <= Math.max(piece.start, piece.stop); a += 1) {
          const here = solid(a, 0);
          if (here >= Math.max(4, line.strength * 0.3)) ink += 1;
          if (here > line.strength * 2.2 && !dark) strokes += 1;
          dark = here > line.strength * 2.2;
        }
        return ink >= sizeOf(piece) * 0.75 && strokes < 3 + sizeOf(piece) / 40;
      };
      // Short pieces behind a hole are digits as well, unless the whole line is made of dashes.
      const dashed = sizeOf(pieces[0]) < long;
      let last = 0;
      for (let next = 1; next < pieces.length; next += 1) {
        const dash = median(pieces.slice(0, next).map(sizeOf));
        const gap = Math.max(pieces[1].hole, ...pieces.slice(1, next).map((piece) => piece.hole));
        const another = dashed && sizeOf(pieces[next]) >= dash * 0.35 && pieces[next].hole <= gap * 1.6 + 2;
        if (!another && !isLine(pieces[next])) break;
        last = next;
      }
      const { stop } = pieces[last];
      // Behind an area it may go on as far as the area does.
      let far = stop;
      for (let a = stop + way, bare = 0; a >= 0 && a < length && bare <= 3; a += way) {
        if (buried(view, a, placeAt(a))) [far, bare] = [a, 0];
        else if (empty(view, a, placeAt(a))) bare += 1;
      }
      // The average over a few pixels reaches one pixel too far.
      const outer = stop === from ? stop : stop - way;
      // The last pixel is often covered in part. How dark it is tells where in it the line ends.
      const usual = median(Array.from({ length: 13 }, (_, step) => solid(outer - way * (step + 3), 0)));
      const shares = usual > 0 ? Array.from({ length: 5 }, (_, step) => Math.min(1, solid(outer + way * (step - 2), 0) / usual)) : [1, 1, 1, 0, 0];
      const end = shares.reduce((sum, share) => sum + share, 0) - 3;
      return { stop: outer, far, exact: Math.abs(end) < 1.5 ? end : 0 };
    };
    const inside = Math.round((line.from + line.to) / 2);
    let [low, high] = [end(inside, -1), end(inside, 1)];
    if (peak !== row) {
      // Bars with an outline can stand one row lower than the axis between them. From the darkest row on, both can be seen.
      row = peak;
      const [left, right] = [end(inside, -1), end(inside, 1)];
      if (low.stop - left.stop > length * 0.12) low = left;
      if (right.stop - high.stop > length * 0.12) high = right;
    }
    return [{ ...line, at: moment / weight, from: low.stop - low.exact, to: high.stop + 1 + high.exact, first: Math.min(low.stop, low.far), last: Math.max(high.stop, high.far) + 1 }];
  });
  // With the lines known, the slope can be measured between pixels: every line counts, block by block.
  let [up, down] = [0, 0];
  const residues = exact.map((line) => {
    const list: { t: number; off: number }[] = [];
    for (let block = Math.ceil(line.from / size); block < Math.floor(line.to / size); block += 1) {
      const wanted = line.at - 0.5 + ((block - middle) / blocks) * shift;
      let [weight, moment] = [0, 0];
      for (let c = Math.round(wanted) - reach + 1; c < Math.round(wanted) + reach; c += 1) {
        const value = Math.abs(profile[block][c] ?? 0);
        if (value < faint * 0.5) continue;
        weight += value;
        moment += value * c;
      }
      if (weight) list.push({ t: (block - middle) / blocks, off: moment / weight - wanted });
    }
    const usual = median(list.map((one) => one.off));
    const good = list.filter((one) => Math.abs(one.off - usual) < 1.2);
    const mean = (pick: (one: { t: number; off: number }) => number) => good.reduce((sum, one) => sum + pick(one), 0) / Math.max(1, good.length);
    const [t, off] = [mean((one) => one.t), mean((one) => one.off)];
    for (const one of good) {
      up += (one.t - t) * (one.off - off);
      down += (one.t - t) ** 2;
    }
    return { t, off };
  });
  const extra = down ? up / down : 0;
  const fine = level || Math.abs(shift + extra) < 0.6 ? 0 : (shift + extra) / length;
  const settled = exact.map((line, index) => (Number.isFinite(residues[index].off) ? { ...line, at: line.at + residues[index].off - residues[index].t * extra } : line));
  return { lines: settled, slope: fine, faint };
}

/**
 * Digits beside an axis pass for a continuation of the grid line they name,
 * above all in a JPEG, where the gap between them is not empty. But a line has
 * the same ink all along, and digits do not.
 */
function trimmed(view: View, line: Line, slope: number): Line {
  const { length, breadth } = view;
  /** Ink where the line should be, in shares of its strength. Behind a bar it goes on unseen. */
  const inkAt = (a: number) => {
    const c = Math.floor(line.at + (a + 0.5 - length / 2) * slope);
    if (c < 1 || c > breadth - 2) return 0;
    return hidden(view, a, c) ? 1 : Math.max(...[-1, 0, 1].map((off) => Math.abs(thin(view, a, c + off)))) / line.strength;
  };
  const isEven = (a: number) => inkAt(a) > 0.35 && inkAt(a) < 2.2;
  const size = Math.max(10, Math.round(length * 0.012));
  const evenIn = (from: number) => {
    let [even, any, strokes] = [0, 0, 0];
    for (let a = from; a < from + size; a += 1) {
      if (isEven(a)) even += 1;
      if (inkAt(a) > 0.35) any += 1;
      if (inkAt(a) >= 2.2 && (a === from || inkAt(a - 1) < 2.2)) strokes += 1;
    }
    // Where the curve runs along the line there is more ink than usual, but in one piece.
    return any > size * 0.92 && strokes < 2 ? 1 : even / size;
  };
  const [first, last] = [Math.round(line.from), Math.round(line.to)];
  const usual: number[] = [];
  for (let a = first; a + size <= last; a += size) usual.push(evenIn(a));
  const least = median(usual) * 0.75;
  if (!(least > 0.3)) return line;
  const most = Math.min(length * 0.1, (last - first) / 3);
  const cut = (at: (step: number) => number, edge: (step: number) => number) => {
    // A short dark piece at the very end is a mark of the axis there.
    let dark = 0;
    while (dark < 2 && inkAt(edge(dark)) < 2.2) dark += 1;
    let step = dark;
    while (step <= dark + size && inkAt(edge(step)) >= 2.2) step += 1;
    if (step > dark + size || step === dark) step = 0;
    // One gap between two figures can look even. The line itself stays so.
    while (step < most && (evenIn(at(step)) < least || evenIn(at(step + size)) < least)) step += 1;
    if (!step || step >= most) return 0;
    while (!isEven(edge(step))) step += 1;
    return step;
  };
  const [less, more] = [cut((step) => first + step, (step) => first + step), cut((step) => last - step - size, (step) => last - step - 1)];
  return { ...line, from: line.from + less, to: line.to - more, first: less ? line.from + less : line.first, last: more ? line.to - more : line.last };
}

/**
 * The marks that keep an equal distance from each other. A curve that crosses
 * the axis leaves a mark as well, and it has to go.
 */
function regular(places: readonly number[]): number[] {
  let best: number[] = [];
  let score = 0;
  const some = places.slice(0, 60);
  for (let i = 0; i < some.length; i += 1) {
    for (let j = i + 1; j < some.length; j += 1) {
      const step = some[j] - some[i];
      if (step < 9) continue;
      const near = Math.min(2.2, step * 0.09);
      const fitting = places.filter((place) => Math.abs((place - some[i]) / step - Math.round((place - some[i]) / step)) * step <= near);
      const expected = Math.round((fitting[fitting.length - 1] - fitting[0]) / step) + 1;
      if (fitting.length < 3 || fitting.length < expected * 0.6) continue;
      const own = (fitting.length * fitting.length) / expected;
      if (own > score + 1e-9) [best, score] = [fitting, own];
    }
  }
  return best;
}

/**
 * Small strokes that stand on an axis. `way` says on which side of it to look.
 * Long and short ones mixed: only the long ones carry numbers.
 */
function tickMarks(view: View, axis: Line, slope: number, faint: number, way: 1 | -1): number[] {
  const { length, breadth } = view;
  const across: View = { ...view, length: breadth, breadth: length, along: view.across, across: view.along };
  const longest = Math.round(clamp(Math.min(length, breadth) * 0.035, 8, 40));
  const heights: number[] = [];
  const from = Math.max(0, Math.floor(axis.from) - 3);
  const to = Math.min(length, Math.ceil(axis.to) + 3);
  for (let a = from; a < to; a += 1) {
    const base = axis.at + (a + 0.5 - length / 2) * slope;
    let height = 0;
    let missed = 0;
    let [before, last] = [0, 0];
    for (let step = 1; step <= longest * 1.6; step += 1) {
      const c = Math.floor(base + way * step);
      if (c < 0 || c >= breadth) break;
      const value = thin(across, c, a);
      // The average of three pixels: a speck of dust is not a mark. The paper below a mark is none either, or the number under it would belong to it.
      const average = Math.abs(value + last + before) / Math.min(step, 3);
      if (average >= Math.max(faint, 14) && Math.abs(value) >= 0.4 * average) {
        height = step;
        missed = 0;
      } else if (++missed > (height ? 1 : 3)) break;
      [before, last] = [last, value];
    }
    heights.push(height > longest ? 0 : height);
  }
  const marks: { at: number; height: number }[] = [];
  for (let index = 0; index < heights.length; index += 1) {
    if (heights[index] < 3) continue;
    const start = index;
    while (index < heights.length && heights[index] >= 3) index += 1;
    const part = heights.slice(start, index);
    const height = Math.max(...part);
    const core = part.flatMap((one, offset) => (one >= height * 0.7 ? [start + offset] : []));
    if (index - start <= view.reach * 2 + 2) marks.push({ at: from + (core[0] + core[core.length - 1] + 1) / 2, height });
  }
  if (!marks.length) return [];
  const tallest = Math.max(...marks.map((mark) => mark.height));
  const tall = marks.filter((mark) => mark.height >= tallest * 0.72);
  const chosen = tall.length >= 3 ? tall : marks;
  return chosen.map((mark) => mark.at);
}

/** On a turned page the ends of parallel lines lie on a slanted line, square to them. This is where it is half way across the page. */
const levelled = ({ length, breadth }: View, slope: number, line: Line, end: number): number => end - (breadth / 2 - line.at - (end - length / 2) * slope) * slope;
/** And this is where the line at another place ends that ends there. */
const endOn = ({ length, breadth }: View, slope: number, middle: number, at: number): number => middle - (at + (middle - length / 2) * slope - breadth / 2) * slope;

/**
 * The foot of a filled area, where all of it stands on one straight edge. The
 * axis under it is often not drawn, or hidden behind it.
 */
function footOf(view: View): Omit<Line, "strength"> | null {
  const { length, breadth, reach } = view;
  const feet: number[][] = Array.from({ length: breadth }, () => []);
  for (let a = 0; a < length; a += 1) {
    for (let c = breadth - 4; c > 3 * reach; c -= 1) {
      if (inkAt(view, a, c - 1) <= 40 || inkAt(view, a, c + 2) > 20) continue;
      // The words below the chart have a lower edge, too, but nothing that thick.
      if ([1, 2, 3].some((far) => inkAt(view, a, c - far * reach) <= 40)) continue;
      feet[c].push(a);
      break;
    }
  }
  const near = (c: number) => [...(feet[c - 1] ?? []), ...feet[c], ...(feet[c + 1] ?? [])];
  let at = 0;
  for (let c = 1; c < breadth; c += 1) if (near(c).length > near(at).length) at = c;
  const found = near(at);
  if (found.length < length * 0.4) return null;
  const [first, last] = [Math.min(...found), Math.max(...found)];
  if (found.length < (last + 1 - first) * 0.9) return null;
  // How dark the pixels at the edge are tells where in them it is.
  const ends = found.map((a) => {
    const full = inkAt(view, a, at - reach);
    let end = at - 2;
    for (let c = at - 2; c < at + 3; c += 1) end += clamp(inkAt(view, a, c) / full, 0, 1);
    return end;
  });
  /** How much of the outermost column belongs to the area. */
  const part = (a: number, inner: number) => clamp(inkAt(view, a, at - reach) / inkAt(view, inner, at - reach), 0, 1);
  const [from, to] = [first + 1 - part(first, first + 2), last + part(last, last - 2)];
  return { at: median(ends), from, to, first: from, last: to };
}

/** Takes away the field of colour behind a chart. What is drawn on it then stands on the page itself, as far from its shade as before. */
function withoutPanel(grey: Uint8Array, width: number, panel: Panel): void {
  const [field, page] = [panel.shade, panel.page].map(([red, green, blue]) => (red * 77 + green * 150 + blue * 29) / 256);
  const way = page > 128 ? -1 : 1;
  for (let y = Math.floor(panel.top); y < Math.ceil(panel.bottom); y += 1) {
    for (let x = Math.floor(panel.left); x < Math.ceil(panel.right); x += 1) {
      const at = y * width + x;
      const atSide = x < panel.left || y < panel.top || x + 1 > panel.right || y + 1 > panel.bottom;
      // Along its sides the field and the page mix.
      if (atSide) grey[at] = grey[at] > Math.min(field, page) - 3 && grey[at] < Math.max(field, page) + 3 ? page : grey[at];
      else grey[at] = clamp(Math.round(page + way * Math.abs(grey[at] - field)), 0, 255);
    }
  }
}

/** Lines at even distances inside of a field. Where its sides keep to that distance, there are marks as well: right on them, or so close that they cannot be seen. */
function withSides(lines: readonly Line[], low: Line, high: Line): Line[] {
  const all = [...lines].sort((a, b) => a.at - b.at);
  const gaps = all.slice(1).map((line, index) => line.at - all[index].at);
  if (!gaps.length || Math.max(...gaps) - Math.min(...gaps) > Math.max(2.5, gaps[0] * 0.06)) return all;
  const step = (all[all.length - 1].at - all[0].at) / gaps.length;
  const fits = (side: Line, next: Line) => Math.abs(Math.abs(next.at - side.at) - step) < Math.max(2, step * 0.05);
  const last = all[all.length - 1];
  return [...(fits(low, all[0]) ? [{ ...low, at: all[0].at - step }] : []), ...all, ...(fits(high, last) ? [{ ...high, at: last.at + step }] : [])];
}

/** Finds the axes and their marks. Null when the picture has no long straight lines. */
export function findAxes(pixels: Pixels): FoundAxes | null {
  const { width, height } = pixels;
  if (width < 60 || height < 60) return null;
  const grey = greyOf(pixels);
  const panel = panelOf(pixels);
  if (panel) withoutPanel(grey, width, panel);
  const reach = Math.round(clamp(Math.min(width, height) / 140, 3, 9));
  const counts = new Uint32Array(256);
  for (let at = 0; at < grey.length; at += 3) counts[grey[at]] += 1;
  let paper = 0;
  let most = -1;
  for (let shade = 0; shade < 256; shade += 1) {
    const near = counts[shade] + (counts[shade - 1] ?? 0) + (counts[shade + 1] ?? 0) + (counts[shade - 2] ?? 0) + (counts[shade + 2] ?? 0);
    if (near > most) [most, paper] = [near, shade];
  }
  const rim = paperAround(pixels);
  if (rim) paper = Math.round((rim[0] * 77 + rim[1] * 150 + rim[2] * 29) / 256);
  const lying: View = { grey, paper, length: width, breadth: height, along: 1, across: width, reach };
  const standing: View = { grey, paper, length: height, breadth: width, along: width, across: 1, reach };
  const across = longLines(lying, panel !== null);
  const down = longLines(standing, panel !== null);
  // A line around the whole picture is not part of the chart.
  const edge = 0.012;
  const inner = (lines: Line[], breadth: number, length: number) => lines.filter((line) => line.at > breadth * edge && line.at < breadth * (1 - edge) && !(line.from <= 2 && line.to >= length - 2));
  const nearX = Math.max(6, width * 0.025);
  const nearY = Math.max(6, height * 0.025);
  const rows = inner(across.lines, height, width).map((line) => trimmed(lying, line, across.slope));
  const columns = inner(down.lines, width, height).map((line) => trimmed(standing, line, down.slope));
  const ground = across.slope ? null : footOf(lying);
  if (ground && !rows.some((row) => Math.abs(row.at - ground.at) <= 2 * reach)) rows.push({ ...ground, strength: median(rows.map((row) => row.strength)) || 40 });
  // On a turned page the ends of parallel lines move along with the other direction. An end that lies behind an area can be anywhere there.
  const alike = (a: Line, b: Line, near: number, skew: number) => {
    const moved = (a.at - b.at) * skew;
    return a.first - b.from - moved <= near && b.first - a.from + moved <= near && b.to - a.last + moved <= near && a.to - b.last - moved <= near;
  };

  /**
   * The grid that a line belongs to: lines of the same length at even
   * distances. A rule under the title may be as long, but it has another shade.
   */
  const gridOf = (line: Line, all: Line[], near: number, skew: number): Line[] => {
    const same = all.filter((other) => alike(other, line, near, skew));
    const usual = median(same.filter((other) => other !== line).map((other) => other.strength));
    const shades = same.filter((other) => other === line || (other.strength < usual * 2.2 && other.strength > usual * 0.45));
    const places = regular(shades.map((other) => other.at).sort((a, b) => a - b));
    return shades.filter((other) => places.includes(other.at));
  };
  const rungs = new Map(rows.map((row) => [row, gridOf(row, rows, nearX, down.slope)]));
  const posts = new Map(columns.map((column) => [column, gridOf(column, columns, nearY, across.slope)]));
  /**
   * Whether a grid that a line meets goes on beyond the ends of it. That line is
   * then the side of a bar, and no axis. In a JPEG there is a pale line along
   * every edge.
   */
  const goesOn = (grids: Map<Line, Line[]>, line: Line, near: number, wide: number, slope: number, half: number) =>
    [...grids].some(([one, grid]) => {
      const at = line.at + (one.at - half) * slope;
      const meets = one.at >= line.from - near && one.at <= line.to + near && at >= one.from - wide && at <= one.to + wide;
      return meets && grid.some((other) => other.at < line.from - near || other.at > line.to + near);
    });

  const barsides = new Set([...columns.filter((column) => goesOn(rungs, column, nearY, nearX, down.slope, height / 2)), ...rows.filter((row) => goesOn(posts, row, nearX, nearY, across.slope, width / 2))]);

  type Candidate = { x: Line; y: Line; rows: Line[]; columns: Line[]; score: number };
  const candidates: Candidate[] = [];
  for (const x of rows) {
    for (const y of columns) {
      // Two axes meet: the lower one passes the foot of the upright one, or they cross.
      const cx = y.at + (x.at - height / 2) * down.slope;
      const cy = x.at + (y.at - width / 2) * across.slope;
      if (cx < x.from - nearX || cx > x.to + nearX || cy < y.from - nearY || cy > y.to + nearY) continue;
      if (barsides.has(y) || barsides.has(x)) continue;
      const own = rows.filter((row) => alike(row, x, nearX, down.slope) && row.at >= y.from - nearY && row.at <= y.to + nearY);
      const other = columns.filter((column) => alike(column, y, nearY, across.slope) && column.at >= x.from - nearX && column.at <= x.to + nearX);
      const foot = Math.abs(cy - y.to) <= nearY;
      const left = Math.abs(cx - x.from) <= nearX;
      const size = ((x.to - x.from) * (y.to - y.from)) / (width * height);
      const strong = (x.strength + y.strength) / 255;
      candidates.push({ x, y, rows: own, columns: other, score: Math.min(own.length, 8) + Math.min(other.length, 8) + (foot ? 2 : 0) + (left ? 2 : 0) + size * 2 + strong });
    }
  }
  if (panel) {
    // On a field of its own colour the axes run along its sides, whether or not they are drawn.
    const [lyingSide, standingSide] = [(at: number): Line => ({ at, from: panel.left, to: panel.right, first: panel.left, last: panel.right, strength: 40 }), (at: number): Line => ({ at, from: panel.top, to: panel.bottom, first: panel.top, last: panel.bottom, strength: 40 })];
    const [head, x, y, end] = [lyingSide(panel.top), lyingSide(panel.bottom), standingSide(panel.left), standingSide(panel.right)];
    const [own, other] = [withSides(rows.filter((row) => alike(row, x, nearX, 0) && row.at > panel.top + 3 && row.at < panel.bottom - 3), head, x), withSides(columns.filter((column) => alike(column, y, nearY, 0) && column.at > panel.left + 3 && column.at < panel.right - 3), y, end)];
    // A chart that stands in the field with its own paper around it has its axes further inside.
    if (own.length + other.length >= 2) candidates.splice(0, candidates.length, { x, y, rows: own, columns: other, score: 0 });
  }
  candidates.sort((a, b) => b.score - a.score);
  const measured = candidates.slice(0, 12).map((one) => {
    // A grid without a drawn axis: its edge is the best place for the pins, next to the numbers.
    const candidate = { ...one };
    const plain = (line: Line, all: Line[]) => all.length > 2 && line.strength < median(all.map((other) => other.strength)) * 1.5;
    const cx = one.y.at + (one.x.at - height / 2) * down.slope;
    const cy = one.x.at + (one.y.at - width / 2) * across.slope;
    if (Math.abs(cy - one.y.to) > 3 && plain(one.x, one.rows)) candidate.x = { ...one.x, at: one.y.to + (width / 2 - one.y.at) * across.slope };
    if (Math.abs(cx - one.x.from) > 3 && plain(one.y, one.columns)) candidate.y = { ...one.y, at: one.x.from + (height / 2 - one.x.at) * down.slope };
    const marksOf = (view: View, axis: Line, slope: number, faint: number, grid: Line[], lean: number, outside: 1 | -1) => {
      // Where the grid lines cross this axis.
      const lines = grid.map((line) => line.at + (axis.at - view.breadth / 2) * lean).sort((a, b) => a - b);
      const out = tickMarks(view, axis, slope, faint, outside);
      const ticks = regular(out);
      const within = ticks.length ? [] : tickMarks(view, axis, slope, faint, outside > 0 ? -1 : 1);
      const marks = ticks.length ? ticks : regular(within);
      // Grid lines are certain, ticks may be more in number.
      if (lines.length >= 3 && lines.length >= marks.length * 0.6) return { places: lines, few: [], sure: true };
      return marks.length ? { places: marks, few: [], sure: true } : { places: lines.length >= 2 ? lines : [axis.from, axis.to], few: [...out, ...within], sure: false };
    };
    const x = marksOf(lying, candidate.x, across.slope, across.faint, candidate.columns, down.slope, 1);
    const y = marksOf(standing, candidate.y, down.slope, down.faint, candidate.rows, across.slope, -1);
    return { ...candidate, marks: { x: x.places, y: y.places }, few: { x: x.few, y: y.few }, score: candidate.score + (x.sure ? 4 : 0) + (y.sure ? 4 : 0) };
  });
  measured.sort((a, b) => b.score - a.score);
  let found = measured[0];
  let guessed = false;
  if (!found) {
    // Many charts only have lines in one direction. Their ends mark the other one.
    const largest = (all: Line[], near: number, skew: number) =>
      all.map((line) => ((grid) => (grid.length > 2 ? grid : all.filter((other) => alike(line, other, near, skew))))(gridOf(line, all, near, skew))).reduce((most, one) => (one.length > most.length ? one : most), []);
    const [lyingLines, standingLines] = [largest(rows, nearX, down.slope), largest(columns, nearY, across.slope)];
    const seen = (group: Line[], room: number) => group.reduce((sum, line) => sum + line.to - line.from, 0) / room;
    const flat = seen(lyingLines, width) >= seen(standingLines, height);
    const group = flat ? lyingLines : standingLines;
    if (!group.length) return null;
    const places = group.map((line) => line.at).sort((a, b) => a - b);
    const view = flat ? lying : standing;
    const { slope, faint } = flat ? across : down;
    // The ends that can be seen best are those that nothing lies in front of. Of these the one furthest out counts where another line goes as far.
    const open = (pick: (line: Line) => number, far: (line: Line) => number, way: 1 | -1) => {
      const ends = group.map((line) => ({ end: levelled(view, slope, line, pick(line)), far: levelled(view, slope, line, far(line)) }));
      const free = ends.filter((one) => Math.abs(one.end - one.far) <= 3).map((one) => one.end);
      if (!free.length) return median(ends.map((one) => one.far));
      const outer = [...free].sort((a, b) => way * (b - a)).find((end) => ends.filter((one) => Math.min(Math.abs(one.end - end), Math.abs(one.far - end)) <= 3).length > 1);
      return outer ?? median(free);
    };
    const from = open((line) => line.from, (line) => line.first, -1);
    const to = open((line) => line.to, (line) => line.last, 1);
    const single = places.length < 2;
    guessed = single;
    const lineOf = (at: number, start: number, stop: number): Line => ({ at, from: start, to: stop, first: start, last: stop, strength: 0 });
    // Lines are measured in the middle of the picture. On a turned page they are higher or lower at the axis.
    const crossings = places.map((at) => at + (endOn(view, slope, flat ? from : to, at) - view.length / 2) * slope);
    const box = lineOf(flat ? from : to, single ? (flat ? height * 0.08 : from) : crossings[0], crossings[crossings.length - 1]);
    const main = flat ? places[places.length - 1] : places[0];
    const axis = lineOf(main, endOn(view, slope, from, main), endOn(view, slope, to, main));
    const ticks = regular(tickMarks(view, axis, slope, faint, flat ? 1 : -1));
    const marks = ticks.length ? ticks : [axis.from, axis.to];
    const own = single ? [box.from, box.to] : crossings;
    found = flat ? { x: axis, y: { ...box, at: from }, rows: group, columns: [], score: 0, marks: { x: marks, y: own }, few: { x: [], y: [] } } : { x: { ...box, at: to }, y: axis, rows: [], columns: group, score: 0, marks: { x: own, y: marks }, few: { x: [], y: [] } };
  }
  const slopeX = across.slope;
  const slopeY = down.lines.length ? down.slope : -slopeX;
  const onX = (x: number): Point => ({ x, y: found.x.at + (x - width / 2) * slopeX });
  const onY = (y: number): Point => ({ x: found.y.at + (y - height / 2) * slopeY, y });
  const marks = { x: found.marks.x.map(onX), y: found.marks.y.map(onY).reverse() };
  const box = [...marks.x, ...marks.y, onX(found.x.from), onX(found.x.to), onY(found.y.from), onY(found.y.to)];
  // On a turned page the fourth corner reaches further than the other three.
  const [foot, head, wide] = [onX(found.x.from), onY(found.y.from), onX(found.x.to)];
  if (Math.abs(slopeX) > 0.002) box.push({ x: head.x + wide.x - foot.x, y: head.y + wide.y - foot.y });
  // Bars may hide the end of the axis. The rest of the grid shows how far it goes.
  if (found.rows.length > 2) box.push(onX(endOn(lying, across.slope, median(found.rows.map((row) => levelled(lying, across.slope, row, row.to))), found.x.at)));
  if (found.columns.length > 2) box.push(onY(endOn(standing, down.slope, median(found.columns.map((column) => levelled(standing, down.slope, column, column.from))), found.y.at)));
  const around = (points: Point[]): Area => ({ left: Math.min(...points.map(({ x }) => x)), top: Math.min(...points.map(({ y }) => y)), right: Math.max(...points.map(({ x }) => x)), bottom: Math.max(...points.map(({ y }) => y)) });
  const outer = around(box);
  const frame = { left: Math.floor(outer.left), top: Math.floor(outer.top), right: Math.ceil(outer.right), bottom: Math.ceil(outer.bottom) };
  if (frame.right - frame.left < 20 || frame.bottom - frame.top < 20) return null;
  const tilt = (Math.atan(rows.length ? slopeX : -slopeY) * 180) / Math.PI;
  return { frame, pins: [marks.x[0], marks.x[marks.x.length - 1], marks.y[0], marks.y[marks.y.length - 1]], marks, few: { x: found.few.x.map(onX), y: found.few.y.map(onY) }, tilt, box: around(box.map((point) => straightened(point, tilt))), guessed };
}
