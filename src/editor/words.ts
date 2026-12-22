// Words that several parts of the editor share.
import type { Kind, Series } from "@/engine/document";
import { writeDay } from "@/engine/dates";
import type { NoScale, Scale, ScaleProblem } from "@/engine/scale";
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
    same: t("{a} and {b} need two different values.", { a, b }),
    positive: t("A logarithmic axis needs values above zero at {a} and {b}.", { a, b }),
    range: t("The values at {a} and {b} are too far apart.", { a, b }),
    dates: t("An axis with dates cannot be logarithmic."),
  }[problem];
}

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
