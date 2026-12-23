// What a reading is not sure of. A wrong number that nobody questions is the
// worst result, so everything that is known to go wrong is looked for and said.
import { areLengths, scalesOf, type Series, valueSide } from "./document";
import type { DotsDoubt } from "./dots";
import { standsBeside } from "./evenly";
import { type LineDoubt, pathEnd, pathStart } from "./path";
import { type Axes, foundAt, readValue, scaleOf, unclearIn } from "./scale";
import { median, type Point } from "./types";

/**
 * `beyond`: more of the same colour lies outside of the pins, and it is not
 * known how far the chart goes. `upper`: the edge of an area that lies on
 * another one. `floating`: bars that do not start from one line, and stand on
 * nothing. `count`: more or fewer bars
 * than names. `gap`: a place in the row without a bar. `ground`: bars that start
 * neither at zero nor at the axis. `short`: a line that has no value at some of
 * the names. `beside`: the points are evenly spaced, but not at the numbers or
 * names of the axis. `number`: a value of the axes can be read in two ways.
 */
export type Doubt = LineDoubt | DotsDoubt | "beyond" | "beside" | "upper" | "floating" | "count" | "gap" | "ground" | "short" | "number";

/** How many words stand along an axis, or 0 when it has numbers. */
export function namesAlong(axes: Axes, side: "x" | "y"): number {
  const { names, parts } = foundAt(axes);
  return names?.side === side && parts ? parts[side === "x" ? 0 : 1] + 1 : 0;
}

/** Whether the corners of a line, or the bars of a row, stand beside the places on the axis where they should be. */
function isBeside(series: Series, axes: Axes): boolean {
  const side = series.kind === "bars" && series.lying ? "y" : "x";
  const scale = scaleOf(axes, side);
  if (!scale.ok || scale.log || scale.dates || series.edited) return false;
  const { path } = series;
  const points = series.kind === "bars" ? series.points : !path || path.steps ? [] : path.marks?.length ? path.marks : path.bends;
  const long = Math.hypot(scale.along.x, scale.along.y);
  const along = (point: Point) => scale.part(point) * long;
  const ends = series.kind === "line" && path ? [along({ x: pathStart(path), y: path.centres[0] }), along({ x: pathEnd(path), y: path.centres[path.centres.length - 1] })] : [];
  const known = { named: foundAt(axes).names?.side === side, apart: series.kind === "bars", ...(ends.length && { from: Math.min(...ends), to: Math.max(...ends) }) };
  return standsBeside(points.map(along), (place) => scale.valueOf(place / long), known);
}

function barDoubts(series: Series, axes: Axes): Doubt[] {
  const doubts: Doubt[] = [];
  const side = series.lying ? "y" : "x";
  const scales = scalesOf(axes);
  const lengths = areLengths(series, scales);
  // In stacked columns nearly every bar stands on another one. Then its length is what counts.
  if (series.floating && !series.measure && !(lengths && series.resting)) doubts.push("floating");
  const row = series.points.map((point) => point[side]).sort((a, b) => a - b);
  const gaps = row.slice(1).map((at, index) => at - row[index]);
  const names = namesAlong(axes, side);
  if (names && names !== row.length) doubts.push("count");
  else if (gaps.length > 2 && Math.max(...gaps) > 1.6 * median(gaps)) doubts.push("gap");
  const scale = scales[valueSide(series)];
  const { base, points } = series;
  if (scale.ok && !scale.log && !series.floating && !lengths && typeof base === "number") {
    const foot = series.lying ? { x: base, y: points[0].y } : { x: points[0].x, y: base };
    const atZero = Math.abs(readValue(scale, foot)) < Math.abs(scale.worth(scale.part(foot))) * 3;
    // An axis that does not begin at zero is cut off at the frame, or at the first number.
    const [one, two] = axes.pins.slice(series.lying ? 0 : 2);
    const first = one && two && (series.lying ? Math.min(one.x, two.x) : Math.max(one.y, two.y));
    const { frame } = foundAt(axes);
    const starts = [first, series.lying ? frame?.left : frame?.bottom];
    if (!atZero && !starts.some((start) => typeof start === "number" && Math.abs(start - base) < 3)) doubts.push("ground");
  }
  return doubts;
}

/** What can be doubted about a series by itself. */
function ownDoubts(series: Series, axes: Axes): Doubt[] {
  const beyond: Doubt[] = series.beyond ? ["beyond"] : [];
  // A bar too many or a line that ends too early can be the reason. Those come first.
  const beside: Doubt[] = series.kind !== "dots" && isBeside(series, axes) ? ["beside"] : [];
  if (series.kind === "bars") return [...beyond, ...barDoubts(series, axes), ...beside];
  if (series.kind === "dots") return [...beyond, ...(series.doubts ?? [])];
  if (series.kind !== "line" || !series.path) return [];
  const { field, doubts = [] } = series.path;
  const names = namesAlong(axes, "x");
  const short = names > 0 && series.spacing.by === "units" && !series.edited && series.points.length !== names;
  return [...beyond, ...(field === "stacked" ? (["upper"] as const) : []), ...(short ? (["short"] as const) : []), ...doubts, ...beside];
}

/** All doubts about a series that nobody has settled yet. */
export function doubtsOf(series: Series, axes: Axes): Doubt[] {
  if (!series.points.length) return [];
  // Comparing a series with the picture does not tell what 8.000 means at the axis. That takes an answer of its own.
  return [...(unclearIn(axes) ? (["number"] as const) : []), ...(series.checked ? [] : ownDoubts(series, axes))];
}
