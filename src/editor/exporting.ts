// The table as text: what is saved, copied and sent.
import { isReady, readingsOf, scalesOf, valueSide, valueText } from "@/engine/document";
import { type Format, type Layout, type Named, type Row, tableText } from "@/engine/table";
import { seriesName } from "./words";
import { uniqueNames, type Work } from "./work";

export const mimeTypes = { csv: "text/csv", tsv: "text/tab-separated-values", json: "application/json" } as const;

/** What the table looks like in a file. */
export type Look = {
  format: Format;
  layout: Layout;
  /** Write 12,5 instead of 12.5. Left out, it is the way this visitor's part of the world does it. */
  comma?: boolean;
};

/** Whether numbers are written with a comma, for spreadsheets that expect one. */
export const hasComma = ({ comma }: Look): boolean => comma ?? new Intl.NumberFormat(navigator.language).format(1.5).includes(",");

export type Obstacle = "points" | "axes";
/** Why there is nothing to save yet, or null. */
export function obstacle(work: Work): Obstacle | null {
  const filled = work.series.filter((one) => one.points.length > 0);
  if (!filled.length) return "points";
  const scales = scalesOf(work.axes);
  return filled.every((one) => isReady(one, scales)) ? null : "axes";
}

function namedRows(work: Work): Named[] {
  const scales = scalesOf(work.axes);
  const names = uniqueNames(work.series.map(seriesName));
  return work.series.flatMap((series, index) => {
    if (!series.points.length) return [];
    // Bars that lie have their value on X. In the table a value is always the last column.
    const own = valueSide(series, scales.names);
    const rows = readingsOf(series, scales, work.digits).map((row): Row => {
      const written = (side: "x" | "y") => {
        const scale = scales[side];
        const value = row[side];
        return scale.ok && scale.dates && value !== null ? valueText(scale, value) : value;
      };
      return { label: row.label, x: written(own === "x" ? "y" : "x"), y: written(own) };
    });
    return [{ name: names[index], unnamed: !series.name, rows }];
  });
}

export const countRows = (work: Work): number => work.series.reduce((sum, { points }) => sum + points.length, 0);

export const tableOf = (work: Work, format: Format, layout: Layout, comma = false): string => tableText(namedRows(work), format, layout, comma);
