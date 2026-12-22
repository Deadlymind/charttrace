// What the editor works on: the axes, the series and what their points are worth.
import type { Bars } from "./bars";
import { daysBetween, daysIn, pointSteps, stepNear, writeDay } from "./dates";
import { heightAt, type Path, corners, pathEnd, pathStart, pointsAt, pointsEvery } from "./line";
import { type Axes, multiples, readValue, roundStep, type Scale, type NoScale, scaleOf, tidyOn } from "./scale";
import { clamp, type Point, type Rgb, type Side } from "./types";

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
  /** How soft the edges in the picture are, in pixels. */
  softness?: number;
  /** Thickness of each bar, in the order of the points, and the line they all stand on. */
  widths?: readonly number[];
  base?: number | null;
  /** Radius of the dots, in pixels. */
  radius?: number;
  /** Points were moved, added or deleted by hand. They are then left alone when the axes change. */
  edited?: boolean;
  /** Points set by hand that belong to a line are joined up. */
  joined?: boolean;
};

export type Digits = number | "auto";
export type Scales = { x: Scale | NoScale; y: Scale | NoScale };

export const scalesOf = (axes: Axes): Scales => ({ x: scaleOf(axes, "x"), y: scaleOf(axes, "y") });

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

/** What the points of a series are worth. */
export function readingsOf(series: Series, { x, y }: Scales, digits: Digits): Reading[] {
  return series.points.map((place, index) => {
    const reading = { x: valueAt(x, place, digits), y: valueAt(y, place, digits), label: null as string | null };
    if (series.kind !== "bars") return reading;
    const along = series.lying ? reading.y : reading.x;
    return { ...reading, label: series.labels?.[index] ?? (along === null ? String(index + 1) : valueText(series.lying ? y : x, along)) };
  });
}

/** The side on which a series has its values: Y, except for lying bars. */
export const valueSide = (series: Series): Side => (series.kind === "bars" && series.lying ? "x" : "y");

/** Whether a series can be read: bars only need the axis their values are on. */
export const isReady = (series: Series, scales: Scales): boolean => (series.kind === "bars" ? scales[valueSide(series)].ok : scales.x.ok && scales.y.ok);

/** The places on a line where X has certain values, also when the axes are tilted. */
export function pointsAtValues(path: Path, scale: Scale, values: readonly number[]): Point[] {
  const low = pathStart(path);
  const high = pathEnd(path);
  const partAt = (x: number) => scale.part({ x, y: heightAt(path, clamp(x, low, high)) ?? 0 });
  return values.flatMap((value) => {
    const wanted = scale.partOf(value);
    // The scale runs evenly from one end of the line to the other, but for the tilt.
    let [a, b] = [low - 1.5, high + 1.5];
    const rising = partAt(b) > partAt(a);
    if (wanted < Math.min(partAt(a), partAt(b)) || wanted > Math.max(partAt(a), partAt(b))) return [];
    for (let round = 0; round < 40 && b - a > 1e-4; round += 1) {
      const middle = (a + b) / 2;
      if (partAt(middle) < wanted === rising) a = middle;
      else b = middle;
    }
    const x = (a + b) / 2;
    return pointsAt(path, [x]);
  });
}

/** A handy distance between points on this line, in units of X: about two dozen of them, on round values, or a step of the calendar. */
export function handyStep(path: Path, scale: Scale): number {
  const ends = [pathStart(path), pathEnd(path)].map((x) => readValue(scale, { x, y: heightAt(path, x) ?? 0 }));
  // Three years come out in months, thirty in years.
  if (scale.dates) return daysIn(stepNear(Math.abs(ends[1] - ends[0]) / 45, pointSteps));
  const rough = Math.abs(ends[1] - ends[0]) / 25;
  const above = roundStep(rough);
  const below = roundStep(above / 2.6);
  return above / rough < rough / below ? above : below;
}

/** Sets points along a traced line. Falls back to pixels while X has no scale. */
export function samplePath(path: Path, spacing: Spacing, x: Scale | NoScale, through: number): Point[] {
  if (spacing.by === "corners") return corners(path);
  if (spacing.by === "units" && x.ok) {
    if (x.log) {
      // Equal steps would crowd one end of a logarithmic axis: points at 1, 2, 5, 10, 20, 50 …
      const ends = [pathStart(path), pathEnd(path)].map((at) => readValue(x, { x: at, y: heightAt(path, at) ?? 0 })).sort((a, b) => a - b);
      const places = [1, 1.5, 2, 3, 5, 7];
      const values: number[] = [];
      for (let power = Math.floor(Math.log10(ends[0])); power <= Math.log10(ends[1]) && values.length < 5000; power += 1) for (const one of places) values.push(Number((one * 10 ** power).toPrecision(6)));
      return pointsAtValues(path, x, values);
    }
    const step = spacing.step > 0 ? spacing.step : handyStep(path, x);
    const ends = [pathStart(path) - 1, pathEnd(path) + 1].map((at) => readValue(x, { x: at, y: heightAt(path, clamp(at, pathStart(path), pathEnd(path))) ?? 0 }));
    const values = x.dates ? daysBetween(ends[0], ends[1], stepNear(step, pointSteps)) : multiples(ends[0], ends[1], step);
    if (values.length) return pointsAtValues(path, x, values).sort((a, b) => a.x - b.x);
  }
  return pointsEvery(path, spacing.by === "pixels" ? spacing.step : 12, through);
}

/** Turns found bars into the points of a series. Bars that stand where another series has bars take over their names. */
export function barPoints(found: Bars, others: readonly Series[]): Pick<Series, "points" | "labels" | "lying" | "softness" | "widths" | "base"> {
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
  return { points, labels, lying: !found.upright, softness: found.softness, widths: found.bars.map((bar) => bar.width), base: found.base };
}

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
