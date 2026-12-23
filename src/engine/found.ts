// What a reader found, as a series of the table. The editor and the prints on
// the home page both go through here, so that neither of them says less about
// a reading than the other.
import type { Bars } from "./bars";
import { dotError, lineError } from "./check";
import { barPoints, samplePath, scalesOf, type Series } from "./document";
import type { Dots } from "./dots";
import type { Path } from "./path";
import { type Axes, foundAt } from "./scale";
import type { Area, Point } from "./types";

export type Found = ({ kind: "line"; path: Path } | { kind: "bars"; bars: Bars } | { kind: "dots"; dots: Dots }) & {
  seed: Point;
  /** More of the same colour lies outside of the part of the picture that was read. */
  beyond?: boolean;
};

/** The part of the picture that a reading covers: where it was looked for, and as far as its marks reach. */
export function coveredBy(found: Found, area: Area): Area {
  const spread = found.kind === "line" ? found.path.thickness : found.kind === "dots" ? found.dots.radius + 2 : Math.max(...found.bars.bars.map(({ width }) => width / 2)) + 2;
  const points = found.kind === "line" ? found.path.centres.map((y, index) => ({ x: found.path.left + index, y })) : found.kind === "dots" ? found.dots.points : found.bars.bars.flatMap(({ end, foot }) => [end, foot]);
  return points.reduce((all, { x, y }) => ({ left: Math.min(all.left, x - spread), top: Math.min(all.top, y - spread), right: Math.max(all.right, x + spread), bottom: Math.max(all.bottom, y + spread) }), area);
}

/** Sets the points of a traced line anew, wherever its settings say. */
export function resample(series: Series, axes: Axes): Series {
  if (!series.path) return series;
  // An axis with names has one value for each of them, and nothing in between.
  const { x } = scalesOf(axes);
  const named = foundAt(axes).names?.side === "x" && series.spacing.by === "units" && x.ok;
  // The middle of a word is not exactly where its point is.
  const points = samplePath(series.path, named ? { by: "units", step: 1 } : series.spacing, x, series.seed?.x ?? series.path.left, named ? Math.max(1.5, 0.15 / Math.abs(x.worth(0.5))) : undefined);
  return { ...series, points, labels: undefined, edited: false };
}

/** Fills a series with what was found. From the `others`, bars take over the names that stand at the same places. */
export function filled(series: Series, found: Found, axes: Axes, others: readonly Series[]): Series {
  const base: Series = { ...series, kind: found.kind, seed: found.seed, ...(found.beyond && { beyond: true }) };
  if (found.kind === "line") return resample({ ...base, path: found.path, error: lineError(found.path), ink: found.path.ink, used: found.path.tolerance }, axes);
  if (found.kind === "dots") {
    const { points, parted, radius, look, doubts } = found.dots;
    return { ...base, points, radius, ...(doubts.length ? { doubts } : {}), error: dotError(points.length, parted), ink: look.ink, used: look.tolerance };
  }
  return { ...base, ...barPoints(found.bars, others), ink: found.bars.look.ink, used: found.bars.look.tolerance };
}
