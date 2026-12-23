// From places in the picture to values on the axes, and back.
import { type Amount, amountOf, readNumber, type Sign, signIn } from "./amounts";
import { daysBetween, isDay, markSteps, readDay, stepNear, writeDay } from "./dates";
import type { Area, Pixels, Point, Side } from "./types";
import { fitArea } from "./types";

export type Names = { side: Side; list: readonly string[] };
export type Axes = {
  /** Two known places on the horizontal axis (X₁, X₂), then two on the vertical one (Y₁, Y₂). Null until placed. */
  pins: readonly (Point | null)[];
  /** The values printed there, as they were typed. */
  values: readonly string[];
  /** Whether equal steps on the axis multiply the value instead of adding to it. */
  logs: readonly [x: boolean, y: boolean];
  /** Follow the direction of the axes, for pages that were not scanned straight. */
  tilted: boolean;
  /** The frame of the chart, when it is known. Marks outside of it do not count. */
  frame: Area | null;
  /** On a tilted page, the four places that were found on its axes. They tell which way both run when somebody puts a pin onto a printed number. */
  found?: readonly Point[];
  /** Into how many equal parts the printed words divide the way between the two pins of an axis. 0 when that is not known. */
  parts?: readonly [x: number, y: number];
  /** An axis with words instead of numbers. Its values count them, from 1 on. The list is what they say, as far as it was typed. */
  names?: Names;
  /** The sign for decimals, once somebody has said it. 1.234 can be read in two ways. */
  decimal?: Sign;
};

/** Why an axis cannot be used yet. */
export type ScaleProblem = "pins" | "close" | "number" | "units" | "same" | "positive" | "range" | "dates";

export type Scale = {
  ok: true;
  side: Side;
  log: boolean;
  /** The values are dates, counted in days. */
  dates: boolean;
  /** How far a place is along the axis: 0 at the first pin, 1 at the second. */
  part: (place: Point) => number;
  valueOf: (part: number) => number;
  partOf: (value: number) => number;
  /** What one pixel is worth at this place, in values of the axis. */
  worth: (part: number) => number;
  /** The way from the first pin to the second, in pixels. */
  along: Point;
  /** From one printed number to the next, where that is known. */
  every?: number;
};
export type NoScale = { ok: false; side: Side; problem: ScaleProblem };

/**
 * What was found together with the axes: the frame of the chart, and the names
 * along an axis. It counts as long as all pins stay with that chart. Some
 * people put them onto the printed numbers, which stand a little outside. A pin
 * further away belongs to another chart in the same picture.
 */
export function foundAt({ pins, frame, names, parts, found }: Axes): Pick<Axes, "frame" | "names" | "parts" | "found"> {
  if (!frame) return { frame, names, parts };
  const room = Math.max(24, 0.25 * Math.min(frame.right - frame.left, frame.bottom - frame.top));
  const near = pins.every((pin) => !pin || (pin.x > frame.left - room && pin.x < frame.right + room && pin.y > frame.top - room && pin.y < frame.bottom + room));
  return near ? { frame, names, parts, found } : { frame: null };
}

/** The sign for decimals in this chart: said by somebody, or shown by one of the other values. */
const signOf = (axes: Axes): Sign | null => axes.decimal ?? signIn(axes.values);

/** The first value that can be read in two ways, with both of them. Null when all of them are clear. */
export function unclearIn(axes: Axes): { index: number; text: string; value: number; other: number; sign: Sign } | null {
  const sign = signOf(axes);
  const index = axes.values.findIndex((text) => amountOf(text, sign).open);
  if (index < 0) return null;
  const text = axes.values[index];
  const value = readNumber(text);
  const [point, comma] = [readNumber(text, "."), readNumber(text, ",")];
  return { index, text, value, other: value === point ? comma : point, sign: value === point ? "." : "," };
}

/** Reads the values of an axis. As soon as one of them is a date, the other may be a plain year. */
export function readEnds(texts: readonly string[], sign: Sign | null = signIn(texts)): { ends: number[]; dates: boolean } {
  const ends = texts.map((text) => readNumber(text, sign));
  const dates = texts.some((text, index) => Number.isNaN(ends[index]) && !Number.isNaN(readDay(text)));
  return { ends: dates ? texts.map((text) => readDay(text, true)) : ends, dates };
}

/** Whether two values can stand on one axis: 70 % and 5 kg cannot. A unit at one of them counts for both. */
function sameUnits([one, other]: readonly Amount[], log: boolean): boolean {
  if (one.unit && other.unit && one.unit !== other.unit) return false;
  // Beside 70 million, a plain 10 most likely means ten million, too.
  const [small, large] = [one, other].sort((a, b) => Math.abs(a.value) - Math.abs(b.value));
  return log || large.times === 1 || small.times > 1 || small.value === 0 || Math.abs(large.value / small.value) <= 1000;
}

const cross = (a: Point, b: Point) => a.x * b.y - a.y * b.x;
const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });

/**
 * The way from the first pin of an axis to the second, along the axis. On a
 * straight page only the distance counts, so the pins may sit at different
 * heights. On a tilted one they show which way the axis runs, unless they stand
 * beside the axis that was found, on the printed numbers.
 */
function wayAlong(axes: Axes, side: Side): Point | null {
  const at = side === "x" ? 0 : 2;
  const [a, b] = [axes.pins[at], axes.pins[at + 1]];
  if (!a || !b) return null;
  const way = minus(b, a);
  if (!axes.tilted) return side === "x" ? { x: way.x, y: 0 } : { x: 0, y: way.y };
  const { found } = foundAt(axes);
  if (!found) return way;
  const [line, across] = [minus(found[at + 1], found[at]), minus(found[3 - at], found[2 - at])];
  const beside = [a, b].some((pin) => Math.abs(cross(minus(pin, found[at]), line)) > 4 * Math.hypot(line.x, line.y));
  if (!beside || !cross(line, across)) return way;
  const part = cross(way, across) / cross(line, across);
  return { x: part * line.x, y: part * line.y };
}

/** The direction of an axis on a tilted page, or the plain one. */
function direction(axes: Axes, side: Side): Point {
  const way = axes.tilted ? wayAlong(axes, side) : null;
  return way && Math.hypot(way.x, way.y) >= 1 ? way : side === "x" ? { x: 1, y: 0 } : { x: 0, y: 1 };
}

/** The scale of one axis, or the reason why there is none yet. */
export function scaleOf(axes: Axes, side: Side): Scale | NoScale {
  const no = (problem: ScaleProblem): NoScale => ({ ok: false, side, problem });
  const at = side === "x" ? 0 : 2;
  const [a, b] = [axes.pins[at], axes.pins[at + 1]];
  const own = wayAlong(axes, side);
  if (!a || !b || !own) return no("pins");
  const {
    ends: [from, to],
    dates,
  } = readEnds(axes.values.slice(at, at + 2), signOf(axes));
  const length = Math.hypot(own.x, own.y);
  if (length < 1) return no("close");
  if (!Number.isFinite(from) || !Number.isFinite(to)) return no("number");
  const log = axes.logs[side === "x" ? 0 : 1];
  if (!dates && !sameUnits(axes.values.slice(at, at + 2).map((text) => amountOf(text, signOf(axes))), log)) return no("units");
  if (from === to) return no("same");
  if (log && dates) return no("dates");
  if (log && Math.min(from, to) <= 0) return no("positive");
  let other = direction(axes, side === "x" ? "y" : "x");
  // Without the other axis, a tilted page is taken to have square corners.
  if (axes.tilted && other.x * own.x + other.y * own.y !== 0 && Math.abs(cross(own, other)) < 0.2 * length * Math.hypot(other.x, other.y)) other = { x: -own.y, y: own.x };
  if (axes.tilted && (!axes.pins[side === "x" ? 2 : 0] || !axes.pins[side === "x" ? 3 : 1])) other = { x: -own.y, y: own.x };
  const whole = cross(own, other);
  const [low, high] = log ? [Math.log10(from), Math.log10(to)] : [from, to];
  // Mixing the logarithms, instead of dividing the values first, keeps 1e-200 to 1e200 in range.
  const worthAt = (part: number) => {
    if (part === 0) return from;
    if (part === 1) return to;
    const mixed = low * (1 - part) + high * part;
    return log ? 10 ** mixed : mixed;
  };
  if (!Number.isFinite(worthAt(0.5))) return no("range");
  const parts = log || dates ? 0 : foundAt(axes).parts?.[side === "x" ? 0 : 1];
  return {
    ...(parts && { every: Math.abs(to - from) / parts }),
    ok: true,
    side,
    log,
    dates,
    part: (place) => cross(minus(place, a), other) / whole,
    valueOf: worthAt,
    partOf: (value) => ((log ? Math.log10(value) : value) - low) / (high - low),
    worth: (part) => (log ? worthAt(part) * Math.LN10 * Math.abs(high - low) : Math.abs(high - low)) / length,
    along: own,
  };
}

/** The value of a place on one axis. */
export const readValue = (scale: Scale, place: Point): number => scale.valueOf(scale.part(place));

/** What a person typed, as a value of this axis. */
export const readOn = (scale: Scale, text: string): number => (scale.dates ? readDay(text, true) : readNumber(text));

/** Moves a place along one axis until it has this value there. Its value on the other axis stays. */
export function movedTo(scale: Scale, place: Point, value: number): Point {
  const way = scale.partOf(value) - scale.part(place);
  return { x: place.x + way * scale.along.x, y: place.y + way * scale.along.y };
}

/** Where a pair of values lies in the picture. */
export function placeOf(axes: Axes, x: Scale, y: Scale, valueX: number, valueY: number): Point {
  const [x1, y1] = [axes.pins[0] as Point, axes.pins[2] as Point];
  const [u, w] = [x.along, y.along];
  const alongX = x.partOf(valueX);
  const alongY = y.partOf(valueY);
  if (!axes.tilted) return { x: x1.x + alongX * u.x, y: y1.y + alongY * w.y };
  const start = { x: x1.x + alongX * u.x, y: x1.y + alongX * u.y };
  // From there along the other axis until the height is right.
  const s = alongY - cross(minus(start, y1), u) / cross(w, u);
  return { x: start.x + s * w.x, y: start.y + s * w.y };
}

/** How far the page is turned, in degrees clockwise, judged from pins that sit exactly on both axes. */
export function tiltOf(axes: Axes): { x: number | null; y: number | null } {
  const angle = (a: Point | null, b: Point | null, side: Side) => {
    if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < 20) return null;
    const turn = side === "x" ? Math.atan2(b.y - a.y, b.x - a.x) : Math.atan2(a.x - b.x, b.y - a.y);
    const degrees = (turn * 180) / Math.PI;
    // The pins may be placed in either order.
    return degrees > 90 ? degrees - 180 : degrees < -90 ? degrees + 180 : degrees;
  };
  return { x: angle(axes.pins[0], axes.pins[1], "x"), y: angle(axes.pins[2], axes.pins[3], "y") };
}

/** The part of the picture where marks are looked for: the frame, or the room between the pins with a little to spare. */
export function plotArea(axes: Axes, pixels: Pick<Pixels, "width" | "height">): Area {
  const placed = axes.pins.filter((pin): pin is Point => pin !== null);
  const whole = { left: 0, top: 0, right: pixels.width, bottom: pixels.height };
  const { frame } = foundAt(axes);
  if (frame) return fitArea(frame, { ...pixels, data: new Uint8ClampedArray() });
  if (placed.length < 4) return whole;
  const xs = [placed[0].x, placed[1].x];
  const ys = [placed[2].y, placed[3].y];
  const spareX = Math.abs(xs[0] - xs[1]) * 0.04 + 2;
  const spareY = Math.abs(ys[0] - ys[1]) * 0.04 + 2;
  return fitArea({ left: Math.min(...xs) - spareX, top: Math.min(...ys) - spareY, right: Math.max(...xs) + spareX, bottom: Math.max(...ys) + spareY }, { ...pixels, data: new Uint8ClampedArray() });
}

/**
 * Rounds a value to what the picture can show. By itself it keeps about a
 * quarter of a pixel; otherwise the given number of significant digits.
 */
export function tidy(value: number, digits: number | "auto", worth: number): number {
  if (!Number.isFinite(value)) return value;
  if (digits !== "auto") return Number(value.toPrecision(digits));
  if (!(worth > 0)) return Number(value.toPrecision(6));
  const places = Math.ceil(-Math.log10(worth / 4) - 1e-9);
  if (places > 12) return Number(value.toPrecision(Math.min(17, Math.max(3, places + Math.ceil(Math.log10(Math.abs(value) || 1)) + 1))));
  if (places >= 0) return Number(value.toFixed(places)) + 0;
  const step = 10 ** -places;
  return Math.round(value / step) * step + 0;
}

/** Rounds a value of an axis to what can be read there. A date is always a whole day. Null when it cannot be written. */
export function tidyOn(scale: Scale, place: Point, digits: number | "auto"): number | null {
  const part = scale.part(place);
  const value = scale.dates ? Math.round(scale.valueOf(part)) + 0 : tidy(scale.valueOf(part), digits, scale.worth(part));
  return (scale.dates ? isDay(value) : Number.isFinite(value)) ? value : null;
}

/** Marks for an axis with their labels, about `wanted` of them: 0, 20, 40 … or 1, 10, 100, or the first days of months. */
export function marksOn(scale: Scale, wanted: number): { value: number; text: string }[] {
  const [low, high] = [scale.valueOf(0), scale.valueOf(1)];
  if (!scale.dates) return roundSteps(low, high, wanted, scale.log).map((value) => ({ value, text: String(value) }));
  const step = stepNear(Math.abs(high - low) / Math.max(1, wanted), markSteps);
  const precision = step.unit === "day" ? "day" : step.count % 12 ? "month" : "year";
  return daysBetween(low, high, step).map((value) => ({ value, text: writeDay(value, precision) }));
}

/** Round values between two ends, about `wanted` of them: 0, 20, 40 … or 1, 10, 100. */
export function roundSteps(from: number, to: number, wanted: number, log = false): number[] {
  const [low, high] = from < to ? [from, to] : [to, from];
  if (log) {
    if (low <= 0) return [];
    const decades: number[] = [];
    for (let power = Math.ceil(Math.log10(low) - 1e-9); power <= Math.floor(Math.log10(high) + 1e-9); power += 1) decades.push(10 ** power);
    if (decades.length >= 2) return decades;
    return roundSteps(low, high, wanted).filter((value) => value > 0);
  }
  const step = roundStep((high - low) / Math.max(1, wanted));
  return multiples(low, high, step);
}

/** The next 1, 2 or 5 times a power of ten that is not smaller. */
export function roundStep(rough: number): number {
  if (!(rough > 0) || !Number.isFinite(rough)) return 1;
  const power = 10 ** Math.floor(Math.log10(rough));
  const times = rough / power;
  return (times <= 1 + 1e-9 ? 1 : times <= 2 + 1e-9 ? 2 : times <= 5 + 1e-9 ? 5 : 10) * power;
}

/** All multiples of a step between two ends, both included. */
export function multiples(from: number, to: number, step: number, limit = 5000): number[] {
  const [low, high] = from < to ? [from, to] : [to, from];
  if (!(step > 0) || (high - low) / step > limit) return [];
  const list: number[] = [];
  const slack = step * 1e-6;
  for (let count = Math.ceil((low - slack) / step); count * step <= high + slack; count += 1) list.push(Number((count * step).toPrecision(12)) + 0);
  return list;
}
