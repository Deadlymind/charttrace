// Words that several parts of the editor share.
import { areLengths, type Kind, type Scales, scalesOf, type Series } from "@/engine/document";
import { type Doubt, doubtsOf, namesAlong } from "@/engine/doubts";
import { writeDay } from "@/engine/dates";
import { type Axes, type NoScale, type Scale, type ScaleProblem, unclearIn } from "@/engine/scale";
import type { Side } from "@/engine/types";
import { t } from "@/i18n";
import type { Work } from "./work";

export type Tool = "axes" | Kind;
export const tools: readonly Tool[] = ["axes", "line", "bars", "dots", "hand"];
export const pinNames = ["X₁", "X₂", "Y₁", "Y₂"] as const;

export const toolName = (tool: Tool): string => ({ axes: t("Axes"), line: t("Line"), bars: t("Bars"), dots: t("Dots"), hand: t("By hand") })[tool];

export const seriesName = (series: Series, index: number): string => series.name || t("Series {number}", { number: index + 1 });

export const titleOf = (work: Work): string => work.title || ("print" in work.picture.source ? t(work.picture.name) : work.picture.name.replace(/\.[a-z0-9]{2,5}$/i, ""));

/** What an axis still needs. */
export function axisProblem(side: Side, problem: ScaleProblem): string {
  const [a, b] = side === "x" ? pinNames.slice(0, 2) : pinNames.slice(2);
  return {
    pins: t("Put the pins {a} and {b} on the axis.", { a, b }),
    close: t("The pins {a} and {b} are too close together.", { a, b }),
    number: side === "x" ? t("Enter the values printed at {a} and {b}: numbers, or dates such as 2024-03-31.", { a, b }) : t("Enter the values printed at {a} and {b}.", { a, b }),
    units: t("The values at {a} and {b} have different units. Type both of them the way they are printed.", { a, b }),
    same: t("{a} and {b} need two different values.", { a, b }),
    positive: t("A logarithmic axis needs values above zero at {a} and {b}.", { a, b }),
    range: t("The values at {a} and {b} are too far apart.", { a, b }),
    dates: t("An axis with dates cannot be logarithmic."),
  }[problem];
}

/** 8.000 can be eight or eight thousand. Null when all four values are clear. */
export function unclearText(axes: Axes): string | null {
  const unclear = unclearIn(axes);
  return unclear && t("{text} at {pin} can mean {one} or {other}.", { text: unclear.text.trim(), pin: pinNames[unclear.index], one: figure(unclear.value), other: figure(unclear.other) });
}

/** What the reader is not sure of, and what to compare with the picture. */
export function doubtText(doubt: Doubt, series: Series, { axes }: Work): string {
  return {
    early: t("The line may go on beyond the last point. Compare its ends with the picture."),
    hidden: t("A part of this line lies behind something else. Compare that part with the picture."),
    grid: t("The grid has almost the same colour as this line, and a part of the line runs along it. Compare that part with the picture."),
    steps: t("This line goes in steps. Where it jumps, the table holds the value after the jump."),
    jagged: t("This line has bends only a few pixels apart. Its tips may be a little off."),
    beyond: t("It is not known where this chart ends, and there is more of this colour beyond the pins. Compare the picture with the table."),
    beside: namesAlong(axes, series.lying ? "y" : "x") ? t("This series does not stand at the names on the axis. Check where the pins of that axis stand.") : t("The points of this series are evenly spaced, but not at round numbers of the axis. Check where its pins stand, and their values."),
    steep: t("Some values lie where the line is very steep. Half a pixel to the side already changes them. Compare them with the picture."),
    short: t("Names on the axis: {names}. This line has a value at {points} of them. Compare its ends with the picture.", { names: namesAlong(axes, "x"), points: series.points.length }),
    upper: t("This area lies on top of another one. Its upper edge was read, which is the sum of both."),
    floating: areLengths(series, scalesOf(axes)) ? t("These bars do not start from one line. The values say how long each bar is, not where it ends.") : t("These bars do not start from one line. The values say where each bar ends, not how long it is."),
    count: t("Names on the axis: {names}. Bars found: {bars}. A bar of zero has no ink, and a key can look like a bar.", { names: namesAlong(axes, series.lying ? "y" : "x"), bars: series.points.length }),
    gap: t("There is a gap in the row of bars. A bar of zero has no ink: add it by hand."),
    ground: t("These bars do not start at zero. Compare their ends with the picture."),
    touching: t("Some dots touch or cover each other. Count them in the picture."),
    hollow: t("Some rings are partly hidden or run into each other. Count them in the picture."),
    key: t("A dot with a word beside it was left out, because it looks like the key of the chart."),
    number: unclearText(axes) ?? "",
  }[doubt];
}

/** The first series that somebody should look at again, with the reason. */
export function firstDoubt(work: Work): { id: string; name: string; text: string } | null {
  for (const [index, series] of work.series.entries()) {
    const [doubt] = doubtsOf(series, work.axes);
    if (doubt) return { id: series.id, name: seriesName(series, index), text: doubtText(doubt, series, work) };
  }
  return null;
}

/** What the values of stacked bars mean. Null when every bar starts at the axis, where its end says it all. */
export const measureText = (series: Series, scales: Scales): string | null => (series.resting && areLengths(series, scales) ? t("These bars stand on others. Each value is the length of one bar.") : null);

/** A value for people: no more digits than it has, and a real minus sign. */
export function figure(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "–";
  const size = Math.abs(value);
  const text = size !== 0 && (size >= 1e9 || size < 1e-5) ? value.toExponential() : String(value);
  return text.replace(/^-/, "−").replace("e+", "e");
}

/** A value of an axis for people: a figure, or a date. */
export const figureOn = (scale: Scale | NoScale, value: number | null): string => (scale.ok && scale.dates && value !== null ? writeDay(value) : figure(value));

/** A distance or an error: two digits are enough. */
export const rough = (value: number): string => figure(Number(value.toPrecision(2)));
