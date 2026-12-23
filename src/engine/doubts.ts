// What a reading is not sure of. A wrong number that nobody questions is the
// worst result, so everything that is known to go wrong is looked for and said.
import { areLengths, scalesOf, type Series, valueSide } from "./document";
import type { DotsDoubt } from "./dots";
import type { LineDoubt } from "./path";
import { type Axes, readValue, unclearIn } from "./scale";
import { median } from "./types";

/**
 * `upper`: the edge of an area that lies on another one. `floating`: bars that
 * do not start from one line, and stand on nothing. `count`: more or fewer bars
 * than names. `gap`: a place in the row without a bar. `ground`: bars that start
 * neither at zero nor at the axis. `number`: a value of the axes can be read
 * in two ways.
 */
export type Doubt = LineDoubt | DotsDoubt | "upper" | "floating" | "count" | "gap" | "ground" | "number";

/** How many words stand along an axis, or 0 when it has numbers. */
export const namesAlong = (axes: Axes, side: "x" | "y"): number => (axes.names?.side === side && axes.parts ? axes.parts[side === "x" ? 0 : 1] + 1 : 0);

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
    const starts = [first, series.lying ? axes.frame?.left : axes.frame?.bottom];
    if (!atZero && !starts.some((start) => typeof start === "number" && Math.abs(start - base) < 3)) doubts.push("ground");
  }
  return doubts;
}

/** What can be doubted about a series by itself. */
function ownDoubts(series: Series, axes: Axes): Doubt[] {
  if (series.kind === "bars") return barDoubts(series, axes);
  if (series.kind === "dots") return [...(series.doubts ?? [])];
  if (series.kind === "line" && series.path) return [...(series.path.field === "stacked" ? (["upper"] as const) : []), ...(series.path.doubts ?? [])];
  return [];
}

/** All doubts about a series that nobody has settled yet. */
export function doubtsOf(series: Series, axes: Axes): Doubt[] {
  if (!series.points.length) return [];
  // Comparing a series with the picture does not tell what 8.000 means at the axis. That takes an answer of its own.
  return [...(unclearIn(axes) ? (["number"] as const) : []), ...(series.checked ? [] : ownDoubts(series, axes))];
}
