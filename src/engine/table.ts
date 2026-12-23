// The numbers as files: CSV, TSV and JSON, one row for each point or one
// column for each series.
/** One row of the table. A date is already written out, and null is an empty cell. */
export type Row = { x: number | string | null; y: number | string | null; label: string | null };

export type Named = {
  name: string;
  /** Still called "Series 1", in whatever language. A single one of these needs no name column. */
  unnamed?: boolean;
  rows: readonly Row[];
};
export type Layout = "rows" | "columns";
export type Format = "csv" | "tsv" | "json";

const first = (row: Row): string | number => row.label ?? row.x ?? "";
const second = (row: Row): number | string => row.y ?? "";

/** Text for a table. Spreadsheets would run a name that starts like a formula, so it gets an apostrophe. */
function quoted(text: string): string {
  const line = text.replace(/[\r\n\t]+/g, " ").trim();
  const safe = /^[=+@-]/.test(line) ? `'${line}` : line;
  return `"${safe.replaceAll('"', '""')}"`;
}

const isDate = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d\d-\d\d$/.test(value);
/** One cell. With a comma, 12.5 is written the way half of the world does it. */
function cell(value: string | number, comma: boolean): string {
  if (typeof value === "string" && (value === "" || isDate(value))) return value;
  if (typeof value === "string" && !/^[+-]?\d+([.]\d+)?$/.test(value)) return quoted(value);
  return comma ? String(value).replace(".", ",") : String(value);
}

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
  else if (lines.every(([key]) => isDate(key))) lines.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return [[corner, ...series.map(({ name }) => name)], ...lines];
}

/** Writes the table of values. With a comma for the decimals, the cells of a CSV file are parted by semicolons, as spreadsheets expect it there. JSON knows only the point. */
export function tableText(series: readonly Named[], format: Format, layout: Layout = "rows", comma = false): string {
  if (format === "json") {
    return JSON.stringify(
      series.map(({ name, rows }) => ({ name, points: rows.map((row) => (row.label === null ? { x: row.x, y: row.y } : { label: row.label, value: row.y })) })),
      null,
      2,
    );
  }
  const delimiter = format === "tsv" ? "\t" : comma ? ";" : ",";
  const write = (lines: (string | number)[][]) => lines.map((line) => line.map((value) => cell(value, comma)).join(delimiter)).join("\r\n");
  if (layout === "columns") {
    const [head, ...body] = columnsOf(series);
    return [head.map((name, index) => (index ? quoted(String(name)) : name)).join(delimiter), ...(body.length ? [write(body)] : [])].join("\r\n");
  }
  const named = series.length > 1 || !series[0]?.unnamed;
  const lines = [(named ? ["series", "x", "y"] : ["x", "y"]).join(delimiter)];
  for (const { name, rows } of series) for (const row of rows) lines.push([...(named ? [quoted(name)] : []), cell(first(row), comma), cell(second(row), comma)].join(delimiter));
  return lines.join("\r\n");
}
