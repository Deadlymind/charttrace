// Finds the bars of one colour and measures where each one ends.
import { colourAt, commonColour, cover, difference, matcher, pageAround } from "./colour";
import { asideOf } from "./groups";
import { groundsOf, panelOf } from "./panel";
import { containsPixel, fillOf, heightOf, type Region, regionsIn, widthOf } from "./regions";
import { type Crossing, widened } from "./room";
import { type Area, clamp, inArea, median, type Pixels, type Point, type Rgb } from "./types";

export type BarsOptions = { area: Area; tolerance?: number; /** Leave it out to have it seen from the bars. */ upright?: boolean };
export type Bar = {
  /** The middle of the end that shows the value. */
  end: Point;
  /** The middle of the other end, which stands on the base line or on another bar. */
  foot: Point;
  /** Thickness across the bar, in pixels. */
  width: number;
};
export type Bars = {
  bars: Bar[];
  upright: boolean;
  /** The line all bars start from: a height for upright bars, a horizontal position for lying ones. Null when they float. */
  base: number | null;
  /** Most of them stand on other bars, or hang from them, as in stacked columns. */
  resting: boolean;
  /** How far the middle of its group lies from each bar, in pixels: several bars for one name stand side by side. Left out when that cannot be seen. */
  aside?: number;
  /** How many pixels the ends need to go from ink to paper. 1 is as sharp as it gets. */
  softness: number;
  look: { ink: Rgb; paper: Rgb; tolerance: number };
};
export type BarsProblem = "nothing";

/** The colour of the area that was clicked. A grid line or a letter on the bar should not decide. */
function fillAt(pixels: Pixels, seed: Point, area: Area): Rgb {
  const near: Rgb[] = [];
  for (let y = Math.floor(seed.y) - 2; y <= seed.y + 2; y += 1) for (let x = Math.floor(seed.x) - 2; x <= seed.x + 2; x += 1) if (inArea(area, x, y)) near.push(colourAt(pixels, x, y));
  // The shade that most of the pixels around the click are close to.
  const groups = near.map((colour) => near.filter((other) => difference(colour, other) < 30));
  const group = groups.reduce((best, one) => (one.length > best.length ? one : best));
  const sum = (channel: 0 | 1 | 2) => group.reduce((total, colour) => total + colour[channel], 0) / group.length;
  return [sum(0), sum(1), sum(2)];
}

/** Pieces of one bar that a grid line or a label cuts in two are put together again. */
function mend(pieces: Region[], upright: boolean, gap: number): Region[] {
  const along = upright ? (["top", "bottom"] as const) : (["left", "right"] as const);
  const across = upright ? (["left", "right"] as const) : (["top", "bottom"] as const);
  const sorted = [...pieces].sort((a, b) => a[across[0]] - b[across[0]] || a[along[0]] - b[along[0]]);
  const whole: Region[] = [];
  for (const piece of sorted) {
    const before = whole.find((one) => {
      const same = Math.abs(one[across[0]] - piece[across[0]]) <= 2 && Math.abs(one[across[1]] - piece[across[1]]) <= 2;
      const space = Math.max(piece[along[0]] - one[along[1]], one[along[0]] - piece[along[1]]);
      return same && space <= gap;
    });
    if (!before) whole.push({ ...piece, runs: [...piece.runs] });
    else {
      before.left = Math.min(before.left, piece.left);
      before.top = Math.min(before.top, piece.top);
      before.right = Math.max(before.right, piece.right);
      before.bottom = Math.max(before.bottom, piece.bottom);
      before.size += piece.size;
      before.runs.push(...piece.runs);
    }
  }
  return whole;
}

/** Where the ink of a region begins and ends in every lane along the bars, from `low` on. */
function lanesOf(region: Region, upright: boolean): { low: number; near: number[]; far: number[] } {
  const [low, high] = upright ? [region.left, region.right] : [region.top, region.bottom];
  const count = high - low;
  const near = new Array<number>(count).fill(Number.POSITIVE_INFINITY);
  const far = new Array<number>(count).fill(Number.NEGATIVE_INFINITY);
  for (let at = 0; at < region.runs.length; at += 3) {
    const [y, from, to] = [region.runs[at], region.runs[at + 1], region.runs[at + 2]];
    if (upright) {
      for (let x = from; x < to; x += 1) {
        near[x - low] = Math.min(near[x - low], y);
        far[x - low] = Math.max(far[x - low], y + 1);
      }
    } else {
      near[y - low] = Math.min(near[y - low], from);
      far[y - low] = Math.max(far[y - low], to);
    }
  }
  return { low, near, far };
}

/**
 * Whether a piece is a bar on a page that is a little askew: each row of it is
 * as long as the next one and lies only a little further on. Such a bar, when it
 * is tall and slim, fills less than half of the box around it.
 */
function leans(region: Region, upright: boolean): boolean {
  if (!region.runs.length) return false;
  const { near, far } = lanesOf(region, !upright);
  const thick = median(near.map((from, lane) => far[lane] - from));
  const [length, room] = upright ? [heightOf(region), widthOf(region)] : [widthOf(region), heightOf(region)];
  return room - thick > 1 && room - thick <= length * 0.07 && region.size > 0.85 * thick * length;
}

/** The box around a leaning bar close to one of its ends, over its whole length. */
function tipOf(bar: Region, upright: boolean, way: 1 | -1): Area {
  const { near, far } = lanesOf(bar, !upright);
  const lanes = [1, 2, 3, 4, 5].map((step) => (way < 0 ? step : near.length - 1 - step)).filter((lane) => near[lane] < far[lane]);
  if (lanes.length < 3) return bar;
  const [from, to] = [median(lanes.map((lane) => near[lane])), median(lanes.map((lane) => far[lane]))];
  return upright ? { left: from, right: to, top: bar.top, bottom: bar.bottom } : { left: bar.left, right: bar.right, top: from, bottom: to };
}

/** The part of a region that lies in some of its lanes. */
function between(region: Region, upright: boolean, from: number, to: number): Region {
  const part: Region = { left: Number.POSITIVE_INFINITY, top: Number.POSITIVE_INFINITY, right: 0, bottom: 0, size: 0, runs: [] };
  for (let at = 0; at < region.runs.length; at += 3) {
    const y = region.runs[at];
    if (!upright && (y < from || y >= to)) continue;
    const start = upright ? Math.max(from, region.runs[at + 1]) : region.runs[at + 1];
    const stop = upright ? Math.min(to, region.runs[at + 2]) : region.runs[at + 2];
    if (stop <= start) continue;
    part.left = Math.min(part.left, start);
    part.right = Math.max(part.right, stop);
    part.top = Math.min(part.top, y);
    part.bottom = Math.max(part.bottom, y + 1);
    part.size += stop - start;
    part.runs.push(y, start, stop);
  }
  return part;
}

/**
 * An axis in nearly the colour of the bars joins those that stand on it, or
 * reaches from a bar into the gap beside it. Cuts such a region apart where
 * nothing is left of it but the thin line. `away` tells how far a pixel is
 * from the colour of the bars.
 */
function offTheAxis(region: Region, upright: boolean, away: (x: number, y: number) => number): Region[] {
  const { low, near, far } = lanesOf(region, upright);
  const lengths = near.map((from, lane) => far[lane] - from);
  // Nothing but a piece of the axis between two bars.
  if (Math.max(...lengths) <= 3.5 && median(lengths.map((_, lane) => (upright ? away(low + lane, Math.floor((near[lane] + far[lane]) / 2)) : away(Math.floor((near[lane] + far[lane]) / 2), low + lane)))) >= 14) return [];
  const limit = Math.min(12, Math.max(...lengths) * 0.3);
  const thin = lengths.flatMap((length, lane) => (length <= limit ? [lane] : []));
  // Single thin lanes are the soft sides of a bar.
  if (thin.length < 3) return [region];
  const thick = median(thin.map((lane) => lengths[lane]));
  const strange = median(
    thin.map((lane) => {
      const middle = Math.floor((near[lane] + far[lane]) / 2);
      return upright ? away(low + lane, middle) : away(middle, low + lane);
    }),
  );
  // A line has a colour of its own, or is thin. Everything else is a very low bar.
  if (thick > 3.5 && strange < 14) return [region];
  const line = thick + 1.5;
  const parts: Region[] = [];
  let from = -1;
  for (let lane = 0; lane <= lengths.length; lane += 1) {
    const solid = lane < lengths.length && lengths[lane] > line;
    if (solid && from < 0) from = lane;
    if (solid || from < 0) continue;
    parts.push(between(region, upright, low + from, low + lane));
    from = -1;
  }
  return parts;
}

/**
 * The bars of a histogram stand shoulder to shoulder and look like one flight
 * of stairs. Cuts it into its steps, and steps of double width into two bars.
 */
function stairs(region: Region, upright: boolean): Region[] {
  const { low, near, far } = lanesOf(region, upright);
  const count = near.length;
  if (count < 8) return [region];
  const spread = (list: readonly number[]) => Math.max(...list) - Math.min(...list);
  // One side has to be the common ground. The other one has the steps.
  const profile = spread(far.slice(1, -1)) <= 2 ? near : spread(near.slice(1, -1)) <= 2 ? far : null;
  if (!profile || spread(profile) <= 2) return [region];
  const cuts = [0];
  for (let i = 1; i < count; i += 1) if (Math.abs(profile[i] - profile[i - 1]) > 1.5 && i - cuts[cuts.length - 1] > 1) cuts.push(i);
  cuts.push(count);
  const wide = cuts.slice(1).map((cut, index) => cut - cuts[index]);
  const unit = Math.min(...wide.filter((one) => one >= 3));
  // Stairs have flat steps. A slope is not a histogram, even where its edge rises by two pixels now and then.
  const rises = profile.filter((height, i) => i > 0 && !cuts.includes(i) && Math.abs(height - profile[i - 1]) > 0.6).length;
  if (rises > cuts.length) return [region];
  if (cuts.length < 3 || !Number.isFinite(unit) || wide.some((one) => one < 3) || wide.some((one) => Math.abs(one / unit - Math.round(one / unit)) * unit > Math.max(2, unit * 0.2))) return [region];
  const counts = wide.map((one) => Math.max(1, Math.round(one / unit)));
  // Hardly any neighbours are equally high in a long row. A strip that another bar covers does not make a flight of stairs of the rest.
  if (counts.reduce((sum, count) => sum + count, 0) > 3 * counts.length) return [region];
  const steps: Region[] = [];
  cuts.slice(1).forEach((cut, index) => {
    const from = cuts[index];
    const times = counts[index];
    for (let one = 0; one < times; one += 1) {
      const [a, b] = [Math.round(from + ((cut - from) * one) / times), Math.round(from + ((cut - from) * (one + 1)) / times)];
      const middle = (a + b) >> 1;
      const box = upright ? { left: low + a, right: low + b, top: near[middle], bottom: far[middle] } : { top: low + a, bottom: low + b, left: near[middle], right: far[middle] };
      steps.push({ ...box, size: (box.right - box.left) * (box.bottom - box.top), runs: [] });
    }
  });
  return steps;
}

/** The position on which most ends agree. */
function agreed(ends: readonly number[]): { at: number; votes: number } {
  let best = { at: ends[0], votes: 0 };
  for (const end of ends) {
    const close = ends.filter((one) => Math.abs(one - end) <= 1.5);
    if (close.length > best.votes) best = { at: close.reduce((sum, one) => sum + one, 0) / close.length, votes: close.length };
  }
  return best;
}

type Look = { ink: Rgb; paper: Rgb; tolerance: number };

/**
 * The middle of a thin line that lies in front of the end of a bar, in steps
 * from its last pixel on. `away` tells how far a step is from the colour of the
 * bar. Null when that colour does not go on right behind the line.
 */
function ringAt(away: (step: number) => number, tolerance: number): number | null {
  let from = 1;
  while (from < 3 && away(from) <= tolerance / 2) from += 1;
  let to = from;
  while (to <= 8 && away(to) > tolerance / 2) to += 1;
  if (to === from || to > 7) return null;
  const line = Array.from({ length: to - from }, (_, index) => away(from + index));
  const most = Math.max(...line);
  if (most <= tolerance) return null;
  const weights = line.map((one) => Math.max(0, one - most / 4));
  return weights.reduce((sum, weight, index) => sum + weight * (from + index), 0) / weights.reduce((sum, weight) => sum + weight, 0);
}

/**
 * The exact end of a bar, between pixels, and how soft it is. `from` is a pixel
 * inside the bar, `way` leads out of it. A thin outline around the bar belongs
 * to it: the value is then in the middle of the outline. `hollow` bars have the
 * colour of the paper.
 */
function endOf(pixels: Pixels, bar: Area, upright: boolean, way: 1 | -1, look: Look, area: Area, hollow: boolean): { at: number; soft: number } {
  const [low, high] = upright ? [bar.left, bar.right] : [bar.top, bar.bottom];
  const inset = Math.floor((high - low) * 0.2);
  const lanes: { at: number; outline: number; soft: number }[] = [];
  const last = upright ? (way < 0 ? bar.top : bar.bottom - 1) : way < 0 ? bar.left : bar.right - 1;
  const length = upright ? heightOf(bar) : widthOf(bar);
  const look2 = Math.min(3, length - 1);
  const pixelIn = (lane: number, at: number): Rgb | null => {
    const [x, y] = upright ? [lane, at] : [at, lane];
    return inArea(area, x, y) ? colourAt(pixels, x, y) : null;
  };
  /** What the bar stands in front of, as seen beside it at the same height: the paper, or a line of the grid that touches its end. */
  const behind = Array.from({ length: 8 }, (_, step) => {
    const [one, other] = [pixelIn(low - 3, last + way * step), pixelIn(high + 2, last + way * step)];
    return one && other && difference(one, other) < 20 && difference(one, look.ink) > look.tolerance ? one : null;
  });
  const alike = (one: Rgb | null, other: Rgb | null) => one !== null && other !== null && difference(one, other) < 14;
  // Whether its sides have an outline, seen in its middle.
  const middle = Math.round(last - (way * length) / 2);
  const framed = [low - 1, high].every((lane, side) => {
    const [line, beyond] = [pixelIn(lane, middle), pixelIn(lane + (side ? 4 : -4), middle)];
    return line !== null && difference(line, look.ink) > look.tolerance && (!beyond || difference(line, beyond) > 60);
  });
  for (let lane = low + inset; lane < high - inset; lane += 1) {
    const pixel = (at: number) => pixelIn(lane, at);
    // Nothing but an outline around the colour of the paper: its middle is the end. A line of the grid right behind it is far paler.
    // Where the chart ends right behind it, the paper goes on, and not the colour of a filled bar.
    const ring = ringAt((step) => difference(pixel(last + way * step) ?? (hollow ? look.ink : look.paper), look.ink), look.tolerance);
    if (ring !== null) {
      lanes.push({ at: last + way * ring + 0.5, outline: 0, soft: 1 });
      continue;
    }
    // The paper just outside, beyond any outline. A line of the grid may run right there, so it is the colour of most places that counts.
    const beyond = [7, 6, 5, 4].map((far) => pixel(last + way * far)).filter((colour): colour is Rgb => colour !== null && difference(colour, look.ink) > look.tolerance);
    const votes = beyond.map((colour) => beyond.filter((other) => difference(other, colour) < 24).length + (difference(colour, look.paper) < 24 ? 0.5 : 0));
    const outside = beyond[votes.indexOf(Math.max(...votes))] ?? look.paper;
    // Where another bar follows, or a number stands on the bar, what lies beside it says nothing.
    const free = [4, 5, 6, 7].filter((step) => alike(pixel(last + way * step), behind[step])).length > 2;
    // Add up how much of each pixel is covered, from inside the bar outwards.
    let covered = 0;
    let soft = 0;
    let outline = 0;
    for (let step = -look2; step <= 7; step += 1) {
      const colour = pixel(last + way * step);
      if (!colour) break;
      const back = free && step > 0 ? behind[step] : null;
      if (alike(colour, back) && (outline || !framed)) break;
      const part = cover(colour, (!framed && back) || outside, look.ink);
      const stranger = difference(colour, look.ink) > look.tolerance * 1.5 && difference(colour, outside) > 60 && part > 0.15 && Math.abs(difference(colour, look.ink) + difference(colour, outside) - difference(outside, look.ink)) > 45;
      if (stranger) {
        outline += 1;
        continue;
      }
      if (outline) break;
      if (part < 0.05) break;
      if (part > 0.1 && part < 0.9) soft += 1;
      covered += part;
    }
    const inner = way < 0 ? last + look2 + 1 : last - look2;
    lanes.push({ at: inner + way * covered, outline: outline <= 5 ? outline : 0, soft: Math.max(1, soft) });
  }
  // An outline runs along the whole end. What covers only some of it is a number that stands there.
  const plain = lanes.filter((lane) => !lane.outline);
  const outlined = plain.length <= lanes.length * 0.1;
  const seen = outlined || plain.length < 3 ? lanes : plain;
  return { at: median(seen.map((lane) => lane.at + (outlined ? (way * lane.outline) / 2 : 0))), soft: median(seen.map((lane) => lane.soft)) };
}

/** Whether another bar begins where this one ends on one side: a field of another colour, as wide as the bar. */
function touches(pixels: Pixels, bar: Area, upright: boolean, way: 1 | -1, look: Look, area: Area, papers: readonly Rgb[]): boolean {
  const [low, high] = upright ? [bar.left, bar.right] : [bar.top, bar.bottom];
  const inset = Math.floor((high - low) * 0.2);
  const last = upright ? (way < 0 ? bar.top : bar.bottom - 1) : way < 0 ? bar.left : bar.right - 1;
  let [filled, all] = [0, 0];
  for (let lane = low + inset; lane < high - inset; lane += 1) {
    const [near, far] = [3, 6].map((step): Rgb | null => {
      const [x, y] = upright ? [lane, last + way * step] : [last + way * step, lane];
      return inArea(area, x, y) ? colourAt(pixels, x, y) : null;
    });
    all += 1;
    if (near && far && difference(near, far) < 24 && difference(near, look.ink) > look.tolerance * 0.8 && papers.every((paper) => difference(near, paper) > 24)) filled += 1;
  }
  return filled > all * 0.7;
}

/**
 * How many corners a piece in the colour of the paper has at each of its two
 * ends. What makes a bar of it is an outline, or a field of another colour that
 * it lies on: both have the same colour on its free sides, and an outline ends
 * at the corners. The lines of the grid go on.
 */
function cornersOf(pixels: Pixels, bar: Area, upright: boolean, { ink, tolerance }: Look, area: Area): [near: number, far: number] {
  if (upright ? widthOf(bar) > 0.9 * widthOf(area) : heightOf(bar) > 0.9 * heightOf(area)) return [0, 0];
  const at = (x: number, y: number): Rgb | null => (x < 0 || y < 0 || x >= pixels.width || y >= pixels.height ? null : colourAt(pixels, x, y));
  type Line = { shade: Rgb; place: number; away: number; /** All of its ink across the line. Where it lies between two pixels, each of them holds only a part. */ weight: number; thin: boolean };
  /** What lies beside one side of it: the strongest colour within a few pixels and where that is. Behind a thin line the paper goes on. */
  const beside = (level: boolean, side: 1 | -1): Line | null => {
    const [low, high] = level ? [bar.left, bar.right] : [bar.top, bar.bottom];
    const last = level ? (side < 0 ? bar.top : bar.bottom - 1) : side < 0 ? bar.left : bar.right - 1;
    const seen = [0.25, 0.5, 0.75].flatMap((part) => {
      const lane = Math.floor(low + (high - low) * part);
      let line: Line | null = null;
      for (let step = 1; step <= 8; step += 1) {
        const place = last + side * step;
        const shade = level ? at(lane, place) : at(place, lane);
        const away = shade ? difference(shade, ink) : 0;
        if (!shade || (away <= tolerance && (line || step > 1))) return line ? [{ ...line, thin: true }] : [];
        const before: Line = line ?? { shade, place, away: 0, weight: 0, thin: false };
        line = { ...before, ...(away > before.away && { shade, place, away }), weight: before.weight + away };
      }
      return line ? [line] : [];
    });
    return seen.length > 1 ? seen.sort((a, b) => a.weight - b.weight)[seen.length >> 1] : null;
  };
  const alike = (one: Line, other: Line) => {
    if (difference(one.shade, other.shade) < 45) return true;
    const [a, b] = [one, other].map(({ shade }) => shade.map((channel, index) => channel - ink[index]));
    const same = a.reduce((sum, channel, index) => sum + channel * b[index], 0) > 0.95 * Math.hypot(...a) * Math.hypot(...b);
    const ratio = (of: "weight" | "away") => Math.min(one[of], other[of]) / Math.max(one[of], other[of]);
    return same && ratio(one.thin && other.thin ? "weight" : "away") > 0.65;
  };
  const flanks = ([-1, 1] as const).map((side) => beside(!upright, side));
  const countAt = (way: 1 | -1): number => {
    const line = beside(upright, way);
    if (!line || line.away <= tolerance || flanks.some((flank) => !flank || !alike(flank, line))) return 0;
    if (!line.thin) return 2;
    // Inside of a bar with an outline the axis can lie a pixel higher or lower than its foot.
    const goesOn = (lane: number) => [-2, -1, 0, 1, 2].map((step) => (upright ? at(lane, line.place + step) : at(line.place + step, lane))).some((shade) => shade !== null && difference(shade, line.shade) < 40);
    return (upright ? [bar.left - 9, bar.right + 8] : [bar.top - 9, bar.bottom + 8]).filter((lane) => !goesOn(lane)).length;
  };
  return [countAt(-1), countAt(1)];
}

/**
 * The bars among some pieces of paper. Between two of them, and between the
 * axis and the first one, there are lines around the paper as well, but that
 * has corners at the foot of all bars only. A bar beside another one of the
 * same height has just one corner at its end, or none, as the outermost piece
 * of a grid does. There it counts that all of them stand on one line.
 */
function drawnIn(pixels: Pixels, pieces: readonly Region[], upright: boolean, look: Look, area: Area): Region[] {
  const endsOf = (region: Region) => (upright ? [region.top, region.bottom] : [region.left, region.right]);
  const seen = pieces.map((region) => ({ region, corners: cornersOf(pixels, region, upright, look, area) })).filter(({ corners }) => corners.some(Boolean));
  if (!seen.length) return [];
  const base = agreed(seen.flatMap(({ region }) => endsOf(region)));
  if (seen.length < 2 || base.votes < seen.length * 0.6) return seen.filter(({ corners }) => corners.includes(2)).map(({ region }) => region);
  /** Which end of a bar shows its value: the one that is not at the common line. Null for what does not stand there. */
  const valueEnd = (region: Region): 0 | 1 | null => {
    const [near, far] = endsOf(region).map((end) => Math.abs(end - base.at));
    return Math.max(near, far) <= 3 || Math.min(near, far) > 2 ? null : near > far ? 0 : 1;
  };
  const found = seen.flatMap(({ region, corners }) => ((end) => (end !== null && corners[end] ? [region] : []))(valueEnd(region)));
  const beside = (one: Region, other: Region) => endsOf(one).every((end, index) => Math.abs(end - endsOf(other)[index]) <= 1.5) && (upright ? Math.max(one.left - other.right, other.left - one.right) : Math.max(one.top - other.bottom, other.top - one.bottom)) <= 6;
  for (let last = 0; last < found.length; last += 1) for (const region of pieces) if (!found.includes(region) && valueEnd(region) !== null && beside(region, found[last])) found.push(region);
  return found;
}

/** As far from the ink as a pixel of the same bar is in a clean picture. */
const closely = 28;

/**
 * Whether the bar under the click has one even colour. Then the picture is
 * clean, and bars of a similar colour can be told from it.
 */
function asWhole(pixels: Pixels, seed: Point, ink: Rgb, area: Area, loose: number): boolean {
  if (loose <= closely) return false;
  const bar = regionsIn(area, matcher(pixels, ink, closely)).find((region) => containsPixel(region, Math.floor(seed.x), Math.floor(seed.y)));
  if (!bar || widthOf(bar) < 5 || heightOf(bar) < 5) return false;
  // Its soft edge does not count: where a grid line ends behind it, a pixel or two can match.
  let [sum, count] = [0, 0];
  for (let y = bar.top + 1; y < bar.bottom - 1; y += 1) {
    for (let x = bar.left + 1; x < bar.right - 1; x += 1) {
      sum += difference(colourAt(pixels, x, y), ink);
      count += 1;
    }
  }
  return sum < count * 1.5;
}

/** The stretches of an edge where ink of this colour touches it from inside. */
function crossingsOf(area: Area, inked: (x: number, y: number) => boolean): Crossing[] {
  const found: Crossing[] = [];
  for (const edge of ["left", "top", "right", "bottom"] as const) {
    const upright = edge === "top" || edge === "bottom";
    const inner = edge === "left" || edge === "top" ? area[edge] : area[edge] - 1;
    const [low, high] = upright ? [area.left, area.right] : [area.top, area.bottom];
    let from = -1;
    for (let lane = low; lane <= high; lane += 1) {
      const on = lane < high && (upright ? inked(lane, inner) : inked(inner, lane));
      if (on && from < 0) from = lane;
      if (on || from < 0) continue;
      found.push({ edge, from, to: lane });
      from = -1;
    }
  }
  return found;
}

/** All bars that have the colour under the click, from left to right or from top to bottom. Those that are cut off at an edge of the area are followed beyond it. */
export function findBars(pixels: Pixels, seed: Point, options: BarsOptions): Bars | BarsProblem {
  let { area } = options;
  let found = barsIn(pixels, seed, options);
  for (let round = 0; round < 3 && typeof found !== "string"; round += 1) {
    const inked = matcher(pixels, found.look.ink, found.look.tolerance);
    // The marks of an axis can have the colour of the bars, but they are thin.
    const slim = Math.max(2, median(found.bars.map(({ width }) => width)) * 0.4);
    const wider = widened(pixels, area, inked, crossingsOf(area, inked).filter(({ from, to }) => to - from >= slim), { least: () => 2, slim });
    const again = wider && barsIn(pixels, seed, { ...options, area: wider });
    if (!again || typeof again === "string") break;
    [area, found] = [wider, again];
  }
  return found;
}

function barsIn(pixels: Pixels, seed: Point, { area, tolerance, upright: wanted }: BarsOptions): Bars | BarsProblem {
  const sx = Math.floor(seed.x);
  const sy = Math.floor(seed.y);
  if (!inArea(area, sx, sy)) return "nothing";
  const ink = fillAt(pixels, seed, area);
  const paper = commonColour(pixels, area, Math.max(1, Math.round(Math.min(widthOf(area), heightOf(area)) / 300)), ink);
  const contrast = difference(ink, paper);
  const loose = Math.round(clamp(contrast * 0.36, 10, 90));
  const look: Look = { ink, paper, tolerance: tolerance ?? (asWhole(pixels, seed, ink, area, loose) ? closely : loose) };
  const matches = matcher(pixels, ink, look.tolerance);
  const regions = regionsIn(area, matches).filter((region) => widthOf(region) >= 2 && region.size >= 6);
  // The click may have hit a grid line or a letter on the bar: the closest pixel of its colour counts.
  let model: Region | undefined;
  let at = { x: sx, y: sy };
  for (let reach = 0; reach <= 4 && !model; reach += 1) {
    for (let y = sy - reach; y <= sy + reach && !model; y += 1) {
      for (let x = sx - reach; x <= sx + reach && !model; x += 1) {
        if (!inArea(area, x, y) || !matches(x, y)) continue;
        model = regions.find((region) => containsPixel(region, x, y));
        at = { x, y };
      }
    }
  }
  if (!model) return "nothing";
  // The paper itself, or a field of colour behind the chart, is not a bar.
  if (model.size > widthOf(area) * heightOf(area) * 0.5) return "nothing";
  if (Math.min(widthOf(model), heightOf(model)) < 3) return "nothing";

  const away = (x: number, y: number) => difference(colourAt(pixels, x, y), ink);
  const isPaper = groundsOf(pixels).some((ground) => difference(ground, ink) < 16);
  const lookAt = (upright: boolean) => {
    // On a page that is a little askew a tall bar takes more room than it is thick.
    const thickness = (region: Region) => Math.min(upright ? widthOf(region) : heightOf(region), region.size / (upright ? heightOf(region) : widthOf(region)) + 1);
    /** How thick the bar under the click is, or 0. */
    const clicked = (all: readonly Region[]) => {
      const under = all.filter((piece) => sx >= piece.left - 4 && sx < piece.right + 4 && sy >= piece.top - 4 && sy < piece.bottom + 4);
      return under.length ? thickness(under.reduce((small, one) => (widthOf(one) * heightOf(one) < widthOf(small) * heightOf(small) ? one : small))) : 0;
    };
    const full = (region: Region) => fillOf(region) > 0.55 || leans(region, upright);
    const solid = regions
      .flatMap((region) => offTheAxis(region, upright, away))
      .flatMap((region) => (full(region) || containsPixel(region, at.x, at.y) ? stairs(region, upright) : []))
      .filter((region) => widthOf(region) >= 2 && region.size >= 6 && full(region));
    const whole = isPaper ? drawnIn(pixels, solid, upright, look, area) : solid;
    const pieces = mend(whole, upright, clamp(Math.round(clicked(whole) * 0.6), 3, 40));
    const wide = clicked(pieces);
    if (!wide) return { bars: [], base: { at: 0, votes: 0 }, upright, pieces: 0 };
    // Bars of one chart are equally thick. A key next to the chart is not.
    const bars = pieces.filter((piece) => Math.abs(thickness(piece) - wide) <= Math.max(2.5, wide * 0.2));
    const base = agreed(bars.flatMap((bar) => (upright ? [bar.top, bar.bottom] : [bar.left, bar.right])));
    // Numbers that cut into the side of one tall bar can make it look like a flight of many small stairs.
    const found = new Set(bars.map((bar) => regions.findIndex((one) => one.left < bar.right && one.right > bar.left && one.top < bar.bottom && one.bottom > bar.top)));
    return { bars, base, upright, pieces: found.size };
  };
  const both = [lookAt(true), lookAt(false)];
  // Upright bars stand on one height, lying bars start from one side. Without that, the direction in which more bars are equally thick is right.
  const [most, parts] = [Math.max(both[0].bars.length, both[1].bars.length), Math.max(both[0].pieces, both[1].pieces)];
  const standing = (one: (typeof both)[number]) => (one.bars.length > 1 && one.base.votes >= Math.max(2, one.bars.length * 0.6) ? 2 : 0) + one.bars.length / Math.max(1, most) + (2 * one.pieces) / Math.max(1, parts);
  const tall = heightOf(model) >= widthOf(model);
  const upright = wanted ?? (Math.abs(standing(both[0]) - standing(both[1])) < 0.05 ? tall : standing(both[0]) > standing(both[1]));
  const { bars: found, base: line } = both[upright ? 0 : 1];
  if (!found.length) return "nothing";
  if (isPaper) {
    // The rows between the lines of a grid with a frame around it are all equally long, and reach from side to side.
    const lengths = found.map((bar) => (upright ? heightOf(bar) : widthOf(bar)));
    if (Math.max(...lengths) - Math.min(...lengths) <= 3 && (found.length > 1 || lengths[0] > 0.9 * (upright ? heightOf(area) : widthOf(area)))) return "nothing";
  }
  // Bars that float, such as the upper parts of stacked bars, have no line in common.
  const near = found.length === 1 ? (upright ? found[0].bottom : found[0].left) : line.votes >= Math.max(2, found.length * 0.6) ? line.at : null;
  const softness: number[] = [];
  const papers = [pageAround(pixels) ?? look.paper, panelOf(pixels)?.shade].filter((one) => one !== undefined);
  let resting = 0;
  const measured = found.map((bar) => {
    const [start, end] = upright ? [bar.top, bar.bottom] : [bar.left, bar.right];
    // The end that is not on the base line shows the value. It points up or to the right unless the other end is the free one.
    const usual: 1 | -1 = upright ? -1 : 1;
    const footAtStart = near !== null && Math.abs(start - near) <= 2.5;
    const footAtEnd = near !== null && Math.abs(end - near) <= 2.5;
    // A very low bar has both ends close to the line. The one further off shows the value.
    const further = near === null ? 0 : Math.abs(end - near) - Math.abs(start - near);
    const way: 1 | -1 = upright ? (footAtStart && (!footAtEnd || further > 0.5) ? 1 : usual) : footAtEnd && (!footAtStart || further < -0.5) ? -1 : usual;
    const back = way > 0 ? -1 : 1;
    const [tip, heel] = leans(bar, upright) ? [tipOf(bar, upright, way), tipOf(bar, upright, back)] : [bar, bar];
    const value = endOf(pixels, tip, upright, way, look, area, isPaper);
    softness.push(value.soft);
    if (([-1, 1] as const).some((side) => touches(pixels, bar, upright, side, look, area, papers))) resting += 1;
    return { tip, heel, end: value.at, foot: endOf(pixels, heel, upright, back, look, area, isPaper).at };
  });
  // In a stack the length counts. The feet that stand on one line tell together where in its pixels that line runs.
  const stacked = resting >= found.length * 0.6;
  const level = near === null || !stacked ? Number.NaN : median(measured.flatMap(({ foot }) => (Math.abs(foot - near) <= 1.5 ? [foot] : [])));
  const base = Number.isNaN(level) ? near : level;
  const middleOf = (box: Area) => (upright ? (box.left + box.right) / 2 : (box.top + box.bottom) / 2);
  const bars = measured.map(({ tip, heel, end, foot }): Bar => {
    const from = base !== null && Math.abs(foot - base) <= (stacked ? 0.8 : 2.5) ? base : foot;
    return {
      end: upright ? { x: middleOf(tip), y: end } : { x: end, y: middleOf(tip) },
      foot: upright ? { x: middleOf(heel), y: from } : { x: from, y: middleOf(heel) },
      width: upright ? widthOf(tip) : heightOf(tip),
    };
  });
  bars.sort((a, b) => (upright ? a.end.x - b.end.x : a.end.y - b.end.y));
  /** Whether something stands on the axis at a place near a bar, seen a little further in than the axis itself. */
  const inked = (bar: number, at: number) => {
    const { end, foot } = bars[bar];
    const from = upright ? foot.y : foot.x;
    const way = Math.sign((upright ? end.y : end.x) - from) || (upright ? -1 : 1);
    return [4, 6].every((step) => {
      const [x, y] = (upright ? [at, from + way * step] : [from + way * step, at]).map(Math.floor);
      return inArea(area, x, y) && [...papers, isPaper ? look.ink : look.paper].every((paper) => difference(colourAt(pixels, x, y), paper) > 24);
    });
  };
  const aside = asideOf(bars.map(({ foot }) => (upright ? foot.x : foot.y)), median(bars.map(({ width }) => width)), inked);
  return { bars, upright, base, resting: stacked, ...(aside !== null && { aside }), softness: median(softness), look };
}
