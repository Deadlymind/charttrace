// What the editor works on: the axes, the series and what their points are worth.
import type { Bars } from "./bars";
import { barError } from "./check";
import type { DotsDoubt } from "./dots";
import { daysBetween, daysIn, pointSteps, stepNear, writeDay } from "./dates";
import { rowOf } from "./evenly";
import { corners, heightAt, type Path, pathEnd, pathStart, pointsAt, pointsEvery, reachOf } from "./path";
import { type Axes, foundAt, multiples, type Names, readValue, roundStep, type Scale, type NoScale, scaleOf, tidy, tidyOn } from "./scale";
import { polynomial } from "./squares";
import { clamp, median, type Point, type Rgb, type Side } from "./types";

export type Kind = "line" | "bars" | "dots" | "hand";
/** Where on a line the points are set. On an axis with dates a step in units is a number of days, and 0 always means: choose. */
export type Spacing = { by: "units" | "pixels"; step: number } | { by: "corners" };

export type Series = {
  id: string;
  /** Empty as long as it was not named: it is then called "Series 1" in the language of the page. */
  name: string;
  kind: Kind;
  points: readonly Point[];
  /** Names of the bars, in the order of the points. Null where the place on the axis is the name. */
  labels?: readonly (string | null)[];
  /** The colour it was read from. */
  ink?: Rgb;
  /** Where the picture was clicked, to read it again with other settings. */
  seed?: Point;
  /** How far a colour may be from the ink. Null: judged from the contrast. */
  tolerance: number | null;
  /** The tolerance that was used in the end. */
  used?: number;
  spacing: Spacing;
  /** The middle of the traced line in every column. */
  path?: Path;
  /** Bars that lie have their value on X. */
  lying?: boolean;
  /** How far off one reading may be, in pixels, as far as the picture tells. */
  error?: number;
  /** Thickness of each bar, in the order of the points, and the line they all stand on. */
  widths?: readonly number[];
  base?: number | null;
  /** The bars do not start from one line. */
  floating?: boolean;
  /** Most of the bars stand on others, or hang from them, as in stacked columns. */
  resting?: boolean;
  /** Where each of these bars starts, along the axis of its values, in the order of the points. */
  feet?: readonly number[];
  /** What such a bar is worth: its length, or the place where it ends. Left out, it is what the picture suggests. */
  measure?: "length" | "end";
  /** How far the middle of its group lies from each bar, in pixels, where several bars for one name stand side by side. Left out when that could not be seen. */
  aside?: number;
  /** Radius of the dots, in pixels. */
  radius?: number;
  /** What the reader was not sure of among the dots. */
  doubts?: readonly DotsDoubt[];
  /** The doubts that somebody has settled by comparing the series with the picture. A pin that is moved later can raise others. In older files it is `true`, for all of them. */
  checked?: true | readonly string[];
  /** More of its colour lies outside of the part of the picture that was read. */
  beyond?: boolean;
  /** Points were moved, added or deleted by hand. They are then left alone when the axes change. */
  edited?: boolean;
  /** Points set by hand that belong to a line are joined up. */
  joined?: boolean;
};

export type Digits = number | "auto";
/** Both axes, and the names along one of them. */
export type Scales = { x: Scale | NoScale; y: Scale | NoScale; names?: Names };

export function scalesOf(axes: Axes): Scales {
  const { names } = foundAt(axes);
  return { x: scaleOf(axes, "x"), y: scaleOf(axes, "y"), ...(names && { names }) };
}

export const emptyAxes: Axes = { pins: [null, null, null, null], values: ["", "", "", ""], logs: [false, false], tilted: false, frame: null };

let counter = 0;
export function newSeries(kind: Kind = "line"): Series {
  counter += 1;
  return { id: `s${Date.now().toString(36)}${counter}`, name: "", kind, points: [], tolerance: null, spacing: { by: "units", step: 0 } };
}

/** One row of the table. A value is null while its axis has no scale. */
export type Reading = { x: number | null; y: number | null; label: string | null };

const valueAt = (scale: Scale | NoScale, place: Point, digits: Digits): number | null => (scale.ok ? tidyOn(scale, place, digits) : null);

/** A value of an axis the way it stands in a file. */
export const valueText = (scale: Scale | NoScale, value: number): string => (scale.ok && scale.dates ? writeDay(value) : String(value));

/**
 * Bars stand on round numbers: 2019, 2020, 2021. What the places in the picture
 * add to that, as in 2020.03, was never in the chart. `pixel` is the worth of
 * one pixel. `apart`: they may be one series of several, side by side for each
 * year, and it is not known how far they stand from its middle. Null for bars
 * that stand on no round numbers.
 */
export function roundNames(values: readonly number[], pixel: number, apart = true): number[] | null {
  const sorted = [...values].sort((a, b) => a - b);
  const gap = median(sorted.slice(1).map((value, index) => value - sorted[index]));
  if (!(gap > 0)) return null;
  const power = 10 ** Math.floor(Math.log10(gap) + 0.02);
  // Years, ages and hours come in any whole step, such as every third one.
  const step = [...[1, 2, 2.5, 5, 10].map((times) => times * power), ...(gap > 2.5 && gap < 100 ? [Math.round(gap)] : [])].reduce((best, one) => (Math.abs(one - gap) < Math.abs(best - gap) ? one : best));
  if (Math.abs(step - gap) > Math.max(step * 0.06, pixel)) return null;
  const whole = (value: number, unit: number) => Number((Math.round(value / unit) * unit).toPrecision(12)) + 0;
  // Several bars for each year stand to the left and to the right of its middle.
  const offs = values.map((value) => value - Math.round(value));
  const off = median(offs);
  const shared = apart && step === 1 && Math.abs(off) < 0.42 && offs.every((one) => Math.abs(one - off) <= pixel * 2.5);
  const units = [...[1, 2, 5, 10].map((part) => step / part), ...(Number.isInteger(step) ? [1] : [])].sort((a, b) => b - a);
  for (const unit of units) {
    // Steps this fine cannot be told apart in the picture.
    if (unit < pixel * 8) break;
    // Where it is known which place belongs to which bar, a pin that is a little off does not matter.
    const near = Math.max(pixel * 2.5, !apart && unit === step ? step * 0.12 : 0);
    if (values.every((value) => Math.abs(value - whole(value, unit)) <= near)) return values.map((value) => whole(value, unit));
    if (shared && unit < step) return values.map((value) => Math.round(value - off) + 0);
  }
  return null;
}

/** What bars are called that have no other names: the numbers they stand on. */
export const namesOfBars = (values: readonly number[], pixel: number, apart = true): number[] => roundNames(values, pixel, apart) ?? [...values];

/** The place on the axis where the name of a bar stands: below the middle of its group. */
export function nameSpot({ kind, aside = 0, lying }: Series, { x, y }: Point): Point {
  if (kind !== "bars") return { x, y };
  return lying ? { x, y: y + aside } : { x: x + aside, y };
}

/** Where a bar starts, as a place in the picture. */
function footOf(series: Series, index: number): Point {
  const { x, y } = series.points[index];
  const at = series.feet?.[index] ?? series.base;
  return at === undefined || at === null ? { x, y } : series.lying ? { x: at, y } : { x, y: at };
}

/**
 * Whether bars are worth their length and not the place where they end. So it
 * is in stacked columns, where most of them stand on others. A series that
 * starts from one line may be a part of such a stack as well: then other bars
 * lie between that line and the beginning of the axis.
 */
export function areLengths(series: Series, scales: Scales): boolean {
  const scale = scales[valueSide(series)];
  if (series.kind !== "bars" || !series.feet || !series.points.length || !scale.ok || scale.log || scale.dates) return false;
  if (series.measure) return series.measure === "length";
  if (series.floating) return true;
  const part = scale.part(footOf(series, 0));
  return Math.abs(scale.valueOf(part)) > 3 * scale.worth(part) && Math.abs(part) * Math.hypot(scale.along.x, scale.along.y) > 3;
}

/** How long a bar is, in values of its axis. Below zero it counts down. */
function lengthOf(series: Series, scale: Scale, index: number): number {
  const [from, to] = [readValue(scale, footOf(series, index)), readValue(scale, series.points[index])];
  return Math.abs(to - from) * (from + to < 0 ? -1 : 1);
}

/** Where on its axis a bar has to end to be worth this much. */
export function endFor(series: Series, scales: Scales, index: number, value: number): number {
  const scale = scales[valueSide(series)];
  if (!scale.ok || !areLengths(series, scales)) return value;
  const [from, to] = [readValue(scale, footOf(series, index)), readValue(scale, series.points[index])];
  // It stays where it is and grows or shrinks at its end.
  return from === to ? from + value : from + Math.sign(to - from) * Math.abs(value);
}

/**
 * Which name each point of a series belongs to, counted from 1 on. Null for a
 * point between two names, and where the axis has none.
 */
export function placesOf(series: Series, scales: Pick<Scales, "x" | "y">, side: Side): (number | null)[] {
  const scale = scales[side];
  if (!scale.ok || scale.log || scale.dates) return series.points.map(() => null);
  const along = series.points.map((place) => readValue(scale, nameSpot(series, place)));
  // Points every few pixels are no points at names, even where one of them happens to be there.
  if (series.kind === "line" && series.spacing.by === "pixels") return along.map(() => null);
  // Where the picture did not show how far the bars of a series stand beside the middle of their names, all of them stand equally far from it.
  const off = series.kind === "bars" && series.aside === undefined ? median(along.map((value) => value - Math.round(value))) : 0;
  const slack = { bars: 0.5, line: 0.12, dots: 0.3, hand: 0.3 }[series.kind];
  return along.map((value) => {
    const place = Math.round(value - off);
    return place > 0 && Math.abs(value - off - place) <= slack ? place : null;
  });
}

/** What the points of a series are worth. */
export function readingsOf(series: Series, scales: Scales, digits: Digits): Reading[] {
  const { x, y, names: named } = scales;
  const [valued, lengths] = [valueSide(series, named), areLengths(series, scales)];
  const places = named && named.side !== valued ? placesOf(series, scales, named.side) : null;
  /** The name at a point, as far as it was typed in. */
  const nameAt = (index: number): string | null => (places?.[index] && named?.list[places[index] - 1]) || null;
  const readings = series.points.map((place, index): Reading => {
    const reading = { x: valueAt(x, place, digits), y: valueAt(y, place, digits), label: null };
    const own = scales[valued];
    return lengths && own.ok ? { ...reading, [valued]: tidy(lengthOf(series, own, index), digits, own.worth(own.part(place))) } : reading;
  });
  // Where the names stand on the left, a row begins with one of them, or with its number.
  if (series.kind !== "bars") return places ? readings.map((reading, index) => ({ ...reading, label: nameAt(index) ?? (valued === "x" && reading.y !== null ? String(places[index] ?? reading.y) : null) })) : readings;
  const scale = series.lying ? y : x;
  const along = series.points.map((place) => valueAt(scale, nameSpot(series, place), digits) ?? 0);
  const names = scale.ok && !scale.dates && !scale.log ? namesOfBars(along, scale.worth(0.5), series.aside === undefined) : along;
  return readings.map((reading, index) => ({ ...reading, label: series.labels?.[index] ?? nameAt(index) ?? (scale.ok ? String(places?.[index] ?? valueText(scale, names[index])) : String(index + 1)) }));
}

/** The side on which a series has its values: Y, except for bars that lie, and for dots beside names. */
export const valueSide = ({ kind, lying }: Series, names?: Names): Side => (kind === "bars" ? (lying ? "x" : "y") : kind !== "line" && names?.side === "y" ? "x" : "y");

/** Whether a series can be read: bars only need the axis their values are on. */
export const isReady = (series: Series, scales: Scales): boolean => (series.kind === "bars" ? scales[valueSide(series)].ok : scales.x.ok && scales.y.ok);

/** The places on a line where X has certain values, also when the axes are tilted. They may lie up to `slack` pixels beyond its ends. */
function pointsAtValues(path: Path, scale: Scale, values: readonly number[], slack: number): Point[] {
  const low = pathStart(path);
  const high = pathEnd(path);
  const partAt = (x: number) => scale.part({ x, y: heightAt(path, clamp(x, low, high)) ?? 0 });
  return values.flatMap((value) => {
    const wanted = scale.partOf(value);
    // The scale runs evenly from one end of the line to the other, but for the tilt.
    let [a, b] = [low - slack, high + slack];
    const rising = partAt(b) > partAt(a);
    if (wanted < Math.min(partAt(a), partAt(b)) || wanted > Math.max(partAt(a), partAt(b))) return [];
    for (let round = 0; round < 40 && b - a > 1e-4; round += 1) {
      const middle = (a + b) / 2;
      if (partAt(middle) < wanted === rising) a = middle;
      else b = middle;
    }
    const x = (a + b) / 2;
    return pointsAt(path, [clamp(x, low - reachOf(path), high + reachOf(path))]).map(({ y }) => ({ x, y }));
  });
}

/** How far beyond the ends of a line a value still counts, in pixels. Never as far as another point would be. */
const roomBeyond = (path: Path, distance: number) => clamp(distance * 0.5, 1.5, reachOf(path));

/** Whether a line runs straight from each of these points to the next one. */
function isStraight({ left, centres, thickness }: Path, points: readonly Point[]): boolean {
  if (points.length < 2) return false;
  let [at, bent] = [1, 0];
  centres.forEach((y, index) => {
    const x = left + index + 0.5;
    while (at < points.length - 1 && points[at].x < x) at += 1;
    const [a, b] = [points[at - 1], points[at]];
    const slope = (b.y - a.y) / (b.x - a.x);
    if (Math.abs(a.y + slope * (x - a.x) - y) / Math.hypot(1, slope) > Math.max(1, thickness / 2)) bent += 1;
  });
  // The corners of a thick line are round.
  return bent <= centres.length * 0.03;
}

/**
 * The step that a line was drawn with, such as one point for each year. Its
 * marks show it, or its corners, or it is the step of the printed numbers.
 * Without marks the line has to run straight from each of these points to the
 * next one, and it always has to begin and to end at one of them. Null where
 * the picture does not tell.
 */
function drawnStep(path: Path, scale: Scale): number | null {
  if (path.steps || scale.log || scale.dates) return null;
  const ends = [pathStart(path), pathEnd(path)].map((x) => ({ x, y: heightAt(path, x) ?? 0 }));
  const own = path.marks?.length ? path.marks : [ends[0], ...path.bends, ends[1]];
  const long = Math.hypot(scale.along.x, scale.along.y);
  // The corners of a thick line are less exact, and its round ends go beyond its last points.
  const near = Math.max(1.2, path.thickness * 0.35);
  const row = rowOf(own.map((point) => scale.part(point) * long), near);
  const pixel = Math.abs(scale.worth(0.5));
  const off = (value: number, step: number) => Math.abs(value - Math.round(value / step) * step) / pixel;
  /** The largest round step not above another one. */
  const roundBelow = (each: number, fits: (step: number) => boolean) => {
    const power = 10 ** Math.floor(Math.log10(each) + 0.02);
    return [...(each > 2.6 && each < 100 ? [Math.round(each)] : []), ...[5, 2.5, 2, 1, 0.5].map((times) => times * power)].find((one) => one <= each * 1.03 && fits(one));
  };
  const each = row ? row.step * pixel : 0;
  const steps = [
    row && roundBelow(each, (one) => off(each, one) * (row.count - 1) <= 3 * near && [0, row.count - 1].every((order) => off(scale.valueOf((row.start + order * row.step) / long), one) <= 2 * near)),
    !path.marks?.length && scale.every && roundBelow(scale.every, (one) => off(scale.every ?? 0, one) < 0.1),
  ];
  const step = steps.find((one) => {
    if (!one) return false;
    const room = roomBeyond(path, one / pixel);
    if (ends.some((end) => off(readValue(scale, end), one) > room)) return false;
    const [from, to] = ends.map((end) => Math.round(readValue(scale, end) / one) * one);
    return Boolean(path.marks?.length) || isStraight(path, pointsAtValues(path, scale, multiples(from, to, one), room).sort((a, b) => a.x - b.x));
  });
  return step || null;
}

/** A handy distance between points on this line, in units of X: the one it was drawn with. Where that cannot be seen, about two dozen of them on round values, or a step of the calendar. */
export function handyStep(path: Path, scale: Scale): number {
  const drawn = drawnStep(path, scale);
  if (drawn) return drawn;
  const ends = [pathStart(path), pathEnd(path)].map((x) => readValue(scale, { x, y: heightAt(path, x) ?? 0 }));
  // Three years come out in months, thirty in years.
  if (scale.dates) return daysIn(stepNear(Math.abs(ends[1] - ends[0]) / 45, pointSteps));
  const rough = Math.abs(ends[1] - ends[0]) / 25;
  const above = roundStep(rough);
  const below = roundStep(above / 2.6);
  return above / rough < rough / below ? above : below;
}

/**
 * Sets points along a traced line. Falls back to pixels while X has no scale. A
 * value right beyond an end counts as well, up to `slack` pixels off: the line
 * was drawn to it, and only its last pixels cannot be seen.
 */
export function samplePath(path: Path, spacing: Spacing, x: Scale | NoScale, through: number, slack?: number): Point[] {
  if (spacing.by === "corners") return corners(path);
  if (spacing.by === "units" && x.ok) {
    const roomFor = (distance: number) => slack ?? roomBeyond(path, distance);
    const endsAt = (room: number) => [pathStart(path) - room, pathEnd(path) + room].map((at) => readValue(x, { x: at, y: heightAt(path, clamp(at, pathStart(path), pathEnd(path))) ?? 0 }));
    if (x.log) {
      // Equal steps would crowd one end of a logarithmic axis: points at 1, 2, 5, 10, 20, 50 …
      const [low, high] = endsAt(0).map((end) => Math.log10(end));
      const room = roomFor((0.15 * (pathEnd(path) - pathStart(path))) / Math.max(1e-9, Math.abs(high - low)));
      const ends = endsAt(room).sort((a, b) => a - b);
      const places = [1, 1.5, 2, 3, 5, 7];
      const values: number[] = [];
      for (let power = Math.floor(Math.log10(ends[0])); power <= Math.log10(ends[1]) && values.length < 5000; power += 1) for (const one of places) values.push(Number((one * 10 ** power).toPrecision(6)));
      return pointsAtValues(path, x, values, room);
    }
    const step = spacing.step > 0 ? spacing.step : handyStep(path, x);
    const room = roomFor(step / Math.abs(x.worth(0.5)));
    const ends = endsAt(room);
    const values = x.dates ? daysBetween(ends[0], ends[1], stepNear(step, pointSteps)) : multiples(ends[0], ends[1], step);
    if (values.length) return pointsAtValues(path, x, values, room).sort((a, b) => a.x - b.x);
  }
  return pointsEvery(path, spacing.by === "pixels" ? spacing.step : 12, through);
}

/** Whether some bars stand on others. On a page that is a little askew all of them stand on one line, though not at one height. */
function areFloating({ bars, base, upright }: Bars): boolean {
  const feet = bars.map(({ foot }) => (upright ? foot : { x: foot.y, y: foot.x }));
  if (base !== null && feet.every(({ y }) => Math.abs(y - base) <= 6)) return false;
  const line = polynomial(feet.map(({ x }) => x), feet.map(({ y }) => y), 1);
  const [first, last] = [feet[0], feet[feet.length - 1]];
  return !line || feet.length < 4 || feet.some(({ x, y }) => Math.abs(line.at(x) - y) > 2.5) || Math.abs(line.at(last.x) - line.at(first.x)) > 0.07 * Math.abs(last.x - first.x);
}

/** Turns found bars into the points of a series. Bars that stand where another series has bars take over their names. */
export function barPoints(found: Bars, others: readonly Series[]): Pick<Series, "points" | "labels" | "lying" | "error" | "widths" | "base" | "floating" | "resting" | "feet" | "aside"> {
  const points = found.bars.map((bar) => bar.end);
  const along = (point: Point) => (found.upright ? point.x : point.y);
  const gap = points.length > 1 ? Math.min(...points.slice(1).map((point, index) => Math.abs(along(point) - along(points[index])))) : 40;
  const known = others.filter((one) => one.kind === "bars" && Boolean(one.lying) === !found.upright && one.labels);
  const labels = points.map((point) => {
    for (const one of known) {
      const near = one.points.findIndex((other) => Math.abs(along(other) - along(point)) < gap * 0.6);
      if (near >= 0 && one.labels?.[near]) return one.labels[near];
    }
    return null;
  });
  const [floating, { resting }] = [areFloating(found), found];
  // Both ends of a length are read, each a little off.
  const error = barError(found.softness) * (floating ? Math.SQRT2 : 1);
  const feet = found.bars.map(({ foot }) => (found.upright ? foot.y : foot.x));
  return { points, labels, lying: !found.upright, error, widths: found.bars.map((bar) => bar.width), base: found.base, ...(floating && { floating }), ...(resting && { resting }), ...((floating || resting) && { feet }), ...(found.aside !== undefined && { aside: found.aside }) };
}

/** Gives all bars of a series their names, in their order. */
export const nameBars = (all: readonly Series[], id: string, names: readonly string[]): Series[] =>
  (all.find((one) => one.id === id)?.points ?? []).reduce<Series[]>((now, _, index) => nameBar(now, id, index, names[index] || null), [...all]);

/** Gives a bar a name. Bars of other series with the same place in the row follow. */
export function nameBar(all: readonly Series[], id: string, index: number, label: string | null): Series[] {
  const own = all.find((one) => one.id === id);
  if (!own) return [...all];
  const place = own.points[index];
  const along = (one: Series, point: Point) => (one.lying ? point.y : point.x);
  const spread = own.points.length > 1 ? Math.min(...own.points.flatMap((point, at) => (at ? [Math.abs(along(own, point) - along(own, own.points[at - 1]))] : []))) : 40;
  return all.map((one) => {
    if (one.kind !== "bars" || Boolean(one.lying) !== Boolean(own.lying)) return one;
    const labels = one.points.map((point, at) => ((one.id === id ? at === index : Math.abs(along(one, point) - along(own, place)) < spread * 0.6) ? label : (one.labels?.[at] ?? null)));
    return { ...one, labels };
  });
}
