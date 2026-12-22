// The work on one chart and everything that can be done to it. Each step
// returns a new value and leaves the old one alone, so that it can be undone.
import type { Bars } from "@/engine/bars";
import { dotError, lineError } from "@/engine/check";
import { type Digits, emptyAxes, barPoints, newSeries, samplePath, scalesOf, type Series } from "@/engine/document";
import type { Dots } from "@/engine/dots";
import { heightAt, type Path } from "@/engine/path";
import { type Axes, readValue } from "@/engine/scale";
import { clamp, type Point } from "@/engine/types";
import type { PrintId } from "@/prints/prints";

export type Picture = {
  /** Names the pixels to the reader. */
  id: string;
  /** Name of the file, or of the print. */
  name: string;
  /** Size in pixels, as it is worked on. */
  width: number;
  height: number;
  source: { print: PrintId } | { file: Blob };
};

export type Work = {
  /** Empty until someone writes a title. The name of the picture stands in for it. */
  title: string;
  picture: Picture;
  axes: Axes;
  series: readonly Series[];
  /** The series that clicks and settings belong to. */
  active: string;
  digits: Digits;
};

export const mostSeries = 6;

export function newWork(picture: Picture, axes: Axes = emptyAxes, series: readonly Series[] = []): Work {
  const all = series.length ? series : [newSeries()];
  return { title: "", picture, axes, series: all, active: all[0].id, digits: "auto" };
}

export const activeOf = (work: Work): Series => work.series.find((one) => one.id === work.active) ?? work.series[0];

export function changeSeries(work: Work, id: string, change: (series: Series) => Series): Work {
  return { ...work, series: work.series.map((one) => (one.id === id ? change(one) : one)) };
}

/** Adds an empty series that keeps the settings of the one before. */
export function addSeries(work: Work): Work {
  if (work.series.length >= mostSeries) return work;
  const { spacing, kind } = activeOf(work);
  const added = { ...newSeries(kind), spacing };
  return { ...work, series: [...work.series, added], active: added.id };
}

export function removeSeries(work: Work, id: string): Work {
  const at = work.series.findIndex((one) => one.id === id);
  if (at < 0) return work;
  const left = work.series.filter((one) => one.id !== id);
  const series = left.length ? left : [newSeries(work.series[at].kind)];
  return { ...work, series, active: work.active === id ? series[clamp(at, 0, series.length - 1)].id : work.active };
}

/** Sets the points of a traced line anew, wherever its settings say. */
export function resample(series: Series, axes: Axes): Series {
  if (!series.path) return series;
  // An axis with names has one value for each of them, and nothing in between.
  const { x } = scalesOf(axes);
  const named = axes.names?.side === "x" && series.spacing.by === "units" && x.ok;
  // The middle of a word is not exactly where its point is.
  const points = samplePath(series.path, named ? { by: "units", step: 1 } : series.spacing, x, series.seed?.x ?? series.path.left, named ? Math.max(1.5, 0.15 / Math.abs(x.worth(0.5))) : undefined);
  return { ...series, points, labels: undefined, edited: false };
}

/** Changes the axes. Points that stand on round values of X move along with them. */
export function withAxes(work: Work, axes: Axes): Work {
  const series = work.series.map((one) => (one.kind === "line" && one.path && one.spacing.by === "units" && !one.edited ? resample(one, axes) : one));
  return { ...work, axes, series };
}

export function setPin(work: Work, index: number, place: Point | null): Work {
  const spot = place && { x: clamp(place.x, 0, work.picture.width), y: clamp(place.y, 0, work.picture.height) };
  // Pins that were set by hand know better than the frame that was found.
  return withAxes(work, { ...work.axes, pins: work.axes.pins.map((pin, at) => (at === index ? spot : pin)), frame: null });
}

/** Takes over axes that were found in the picture. Where a number could not be read, the one that was typed in stays, but only if its pin does. */
export function takeAxes(work: Work, found: Axes): Work {
  const values = found.values.map((value, index) => {
    const [before, now] = [work.axes.pins[index], found.pins[index]];
    // The reader may have put the same pin a little more exactly, or higher up on the same mark.
    const moved = before && now && Math.abs(index < 2 ? before.x - now.x : before.y - now.y) > 8;
    return value || (moved ? "" : work.axes.values[index]);
  });
  return withAxes(work, { ...found, values });
}

export const setValue = (work: Work, index: number, text: string): Work => withAxes(work, { ...work.axes, values: work.axes.values.map((value, at) => (at === index ? text : value)) });

type Found = { kind: "line"; seed: Point; path: Path } | { kind: "bars"; seed: Point; bars: Bars } | { kind: "dots"; seed: Point; dots: Dots };

/** Whether two traced lines are the same one, clicked twice. */
function sameLine(a: Path, b: Path): boolean {
  let [shared, close] = [0, 0];
  for (let index = 0; index < b.centres.length; index += 1) {
    const other = heightAt(a, b.left + index + 0.5);
    if (other === null) continue;
    shared += 1;
    if (Math.abs(other - b.centres[index]) < 1.5) close += 1;
  }
  return shared > 0 && close > shared * 0.6 && shared > Math.min(a.centres.length, b.centres.length) * 0.5;
}

/** Whether most of the points were already there. */
function samePoints(old: readonly Point[], fresh: readonly Point[]): boolean {
  if (!old.length || !fresh.length) return false;
  const near = fresh.filter((point) => old.some((other) => Math.hypot(other.x - point.x, other.y - point.y) < 3)).length;
  return near > Math.min(old.length, fresh.length) * 0.6;
}

const alreadyRead = (series: Series, found: Found): boolean =>
  series.kind === found.kind && (found.kind === "line" ? Boolean(series.path && sameLine(series.path, found.path)) : samePoints(series.points, found.kind === "bars" ? found.bars.bars.map((bar) => bar.end) : found.dots.points));

/**
 * Puts what the reader found into the table: into the series that already had
 * it, into the active one while that is empty, or into a new one. Null when
 * there is no room for another series. With `into`, that series is read anew.
 */
export function take(work: Work, found: Found, tolerance: number | null, into?: string): Work | null {
  const active = activeOf(work);
  const known = work.series.find((one) => (into ? one.id === into : alreadyRead(one, found)));
  let target = known ?? (active.points.length ? null : active);
  let next = work;
  if (!target) {
    if (work.series.length >= mostSeries) return null;
    next = addSeries(work);
    target = activeOf(next);
  }
  const { id, name, spacing } = target;
  const base: Series = { id, name, spacing, kind: found.kind, points: [], seed: found.seed, tolerance };
  const others = next.series.filter((one) => one.id !== id);
  let fresh: Series;
  if (found.kind === "line") fresh = resample({ ...base, path: found.path, error: lineError(found.path), ink: found.path.ink, used: found.path.tolerance }, next.axes);
  else if (found.kind === "dots") {
    const { points, parted, radius, look, doubts } = found.dots;
    fresh = { ...base, points, radius, ...(doubts.length ? { doubts } : {}), error: dotError(points.length, parted), ink: look.ink, used: look.tolerance };
  } else {
    const read = barPoints(found.bars, others);
    // Names that were already typed in stay with their bars.
    const kept = target.kind === "bars" ? target : null;
    const labels = read.points.map((point, at) => {
      const old = kept?.points.findIndex((other) => Math.hypot(other.x - point.x, other.y - point.y) < 3) ?? -1;
      return (old >= 0 ? kept?.labels?.[old] : null) ?? read.labels?.[at] ?? null;
    });
    fresh = { ...base, ...read, labels, ink: found.bars.look.ink, used: found.bars.look.tolerance };
  }
  return { ...changeSeries(next, id, () => fresh), active: id };
}

const without = <T>(list: readonly T[] | undefined, gone: ReadonlySet<number>): T[] | undefined => list?.filter((_, index) => !gone.has(index));

export function removePoints(work: Work, id: string, indexes: Iterable<number>): Work {
  const gone = new Set(indexes);
  if (!gone.size) return work;
  return changeSeries(work, id, (one) => ({ ...one, points: without(one.points, gone) ?? [], labels: without(one.labels, gone), widths: without(one.widths, gone), edited: true }));
}

export const movePoint = (work: Work, id: string, index: number, place: Point): Work =>
  changeSeries(work, id, (one) => ({ ...one, points: one.points.map((point, at) => (at === index ? { x: clamp(place.x, 0, work.picture.width), y: clamp(place.y, 0, work.picture.height) } : point)), edited: true }));

/** Adds a point by hand. On a line it takes its place between its neighbours, elsewhere it comes last. */
export function addPoint(work: Work, id: string, place: Point): { work: Work; index: number } {
  const spot = { x: clamp(place.x, 0, work.picture.width), y: clamp(place.y, 0, work.picture.height) };
  let index = 0;
  const next = changeSeries(work, id, (one) => {
    const kind = one.points.length ? one.kind : "hand";
    const later = kind === "line" ? one.points.findIndex((point) => point.x > spot.x) : -1;
    index = later < 0 ? one.points.length : later;
    const put = <T>(list: readonly T[], item: T) => [...list.slice(0, index), item, ...list.slice(index)];
    return {
      ...one,
      kind,
      points: put(one.points, spot),
      labels: one.labels && put<string | null>(one.labels, null),
      widths: one.widths && put(one.widths, one.widths[Math.max(0, index - 1)] ?? 12),
      edited: true,
      ...(kind === "hand" && one.joined === undefined ? { joined: true } : {}),
    };
  });
  return { work: next, index };
}

export const clearPoints = (work: Work, id: string): Work => changeSeries(work, id, ({ id: same, name, kind, spacing, tolerance }) => ({ id: same, name, kind, spacing, tolerance, points: [] }));

/** Puts the points of a series into the order of the axis: by X, or from top to bottom for bars that lie. */
export function sortPoints(work: Work, id: string): Work {
  return changeSeries(work, id, (one) => {
    const { x } = scalesOf(work.axes);
    // The value decides, so that an axis that runs backwards is sorted by its numbers.
    const rank = one.points.map((point) => (one.lying ? point.y : x.ok ? readValue(x, point) : point.x));
    const order = rank.map((_, index) => index).sort((a, b) => rank[a] - rank[b] || a - b);
    const sorted = <T>(list: readonly T[]) => order.map((index) => list[index]);
    return { ...one, points: sorted(one.points), labels: one.labels && sorted(one.labels), widths: one.widths && sorted(one.widths) };
  });
}

/** Names for the file: every series has one, and no two are the same. */
export function uniqueNames(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    let one = name;
    for (let count = 2; used.has(one); count += 1) one = `${name} (${count})`;
    used.add(one);
    return one;
  });
}
