// The numbers as files: CSV, TSV and JSON, one row for each point or one
// column for each series.
import type { Reading } from "./document";

export type Named = {
  name: string;
  /** Still called "Series 1", in whatever language. A single one of these needs no name column. */
  unnamed?: boolean;
  rows: readonly Reading[];
};
export type Layout = "rows" | "columns";
export type Format = "csv" | "tsv" | "json";

const first = (row: Reading): string | number => row.label ?? row.x ?? "";
const second = (row: Reading): number | string => row.y ?? "";

/** Text for a table. Spreadsheets would run a name that starts like a formula, so it gets an apostrophe. */
function quoted(text: string): string {
  const line = text.replace(/[\r\n\t]+/g, " ").trim();
  const safe = /^[=+@-]/.test(line) ? `'${line}` : line;
  return `"${safe.replaceAll('"', '""')}"`;
}

const cell = (value: string | number): string => (typeof value === "number" ? String(value) : value === "" || /^[+-]?\d+([.]\d+)?$/.test(value) ? value : quoted(value));

/** All series side by side: the first column holds X or the names of the bars, then one column for each series. */
export function columnsOf(series: readonly Named[], corner = "x"): (string | number)[][] {
  const keys = new Map<string | number, (string | number)[]>();
  series.forEach(({ rows }, column) => {
    const seen = new Set<string | number>();
    for (const row of rows) {
      let key = first(row);
      // Two points of one series at the same X need two rows.
      while (seen.has(key)) key = `${key} `;
      seen.add(key);
      const line = keys.get(key) ?? [first(row), ...series.map(() => "")];
      line[column + 1] = second(row);
      keys.set(key, line);
    }
  });
  const lines = [...keys.values()];
  if (lines.every(([key]) => typeof key === "number")) lines.sort((a, b) => (a[0] as number) - (b[0] as number));
  return [[corner, ...series.map(({ name }) => name)], ...lines];
}

/** Writes the table of values. */
export function tableText(series: readonly Named[], format: Format, layout: Layout = "rows"): string {
  if (format === "json") {
    return JSON.stringify(
      series.map(({ name, rows }) => ({ name, points: rows.map((row) => (row.label === null ? { x: row.x, y: row.y } : { label: row.label, value: row.y })) })),
      null,
      2,
    );
  }
  const delimiter = format === "csv" ? "," : "\t";
  const write = (lines: (string | number)[][]) => lines.map((line) => line.map(cell).join(delimiter)).join("\r\n");
  if (layout === "columns") {
    const [head, ...body] = columnsOf(series);
    return [head.map((name, index) => (index ? quoted(String(name)) : name)).join(delimiter), ...(body.length ? [write(body)] : [])].join("\r\n");
  }
  const named = series.length > 1 || !series[0]?.unnamed;
  const lines = [(named ? ["series", "x", "y"] : ["x", "y"]).join(delimiter)];
  for (const { name, rows } of series) for (const row of rows) lines.push([...(named ? [quoted(name)] : []), cell(first(row)), cell(second(row))].join(delimiter));
  return lines.join("\r\n");
}
