// Compares a saved table with the numbers that the chart was drawn from.
import type { Sheet } from "./charts";
import type { Drawn } from "./draw";
import type { Seen } from "./visit";

/**
 * `right`: every value is there and right. `doubted`: so it is, but the app was
 * not sure. `warned`: something is wrong or missing, and the app says so at the
 * series itself, or read nothing. `silent`: something is wrong and nobody says so.
 */
export type Verdict = "right" | "doubted" | "warned" | "silent";
export type Judged = {
  verdict: Verdict;
  /** What is wrong, one list for each series. */
  faults: string[][];
  /** How far the values are off, in pixels: the worst one, and all of them on average. */
  worst: number;
  mean: number;
};

type Line = { x: string; y: number };

/** The table by series. A single series without a name has no column for it. */
function linesOf(table: string): Map<string, Line[]> {
  const [head, ...rows] = table.trim().split("\r\n").map((line) => [...line.matchAll(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g)].map(([, cell]) => cell.replace(/^"|"$/g, "").replaceAll('""', '"')));
  const named = head[0] === "series";
  const all = new Map<string, Line[]>();
  for (const cells of rows) {
    const [x, y] = cells.slice(named ? 1 : 0);
    const key = named ? cells[0] : "Series 1";
    all.set(key, [...(all.get(key) ?? []), { x, y: y === "" ? Number.NaN : Number(y) }]);
  }
  return all;
}

/** Dots that lie on each other cannot be told apart by anybody. */
function visible(dots: readonly (readonly [number, number])[], away: (a: readonly [number, number], b: readonly [number, number]) => number) {
  return dots.filter((one, index) => !dots.slice(0, index).some((other) => away(one, other) < 1.5));
}

export function judge(sheet: Sheet, drawn: Drawn, seen: Seen): Judged {
  const lying = sheet.kind === "lying";
  const [names, value, long] = lying ? [sheet.y, sheet.x, drawn.long.x] : [sheet.x, sheet.y, drawn.long.y];
  const f = (one: number) => (value.log ? Math.log10(one) : one);
  // Where "70 Mio" stands in a field, the table holds millions.
  const times = seen.values.some((text) => /Mio/.test(text)) ? 1e6 : 1;
  const pixels = (read: number, true_: number) => (Math.abs(f(read / times) - f(true_)) / Math.abs(f(value.max) - f(value.min))) * long;
  const limit = Math.max(1.3, long * 0.006) * (sheet.tilt || sheet.jpeg || sheet.resize ? 1.6 : 1);
  const table = seen.table === null ? new Map<string, Line[]>() : linesOf(seen.table);
  let [worst, sum, count] = [0, 0, 0];

  const faults = sheet.series.map((row, at): string[] => {
    const { name } = seen.series[at];
    if (name === null) return ["not read"];
    if (seen.table === null) return ["not saved"];
    const lines = table.get(name) ?? [];
    const wrong: string[] = [];
    const compare = (read: number | undefined, truth: number, what: string) => {
      if (read === undefined || !Number.isFinite(read) || (value.log && read <= 0)) {
        wrong.push(`${what}: nothing for ${truth}`);
        return;
      }
      const off = pixels(read, truth);
      worst = Math.max(worst, off);
      sum += off;
      count += 1;
      if (off > limit) wrong.push(`${what}: ${read} for ${Number(truth.toPrecision(4))}`);
    };
    const data = row.data as number[];
    /** What stands on the axis at the place of a name: the number that is printed there, or how many names there are up to it. */
    const counted = !names.names || !names.marks.every(({ text }) => /^\d+$/.test(text)) || !seen.values[lying ? 2 : 0].match(/^\d{4}$/);
    const nameOf = (index: number) => (counted ? index + 1 : Number(names.marks[index].text));

    if (lying || row.type === "bar") {
      if (lines.length !== data.length) return [`${lines.length} bars of ${data.length}: ${lines.slice(0, 6).map(({ y }) => y).join(" ")}`];
      // Bars that lie are read from the top, and drawn from the foot.
      lines.forEach(({ x, y }, index) => {
        const place = lying ? data.length - 1 - index : index;
        compare(y, data[place], `bar ${x}`);
        if (!lying && Number(x) !== nameOf(place)) wrong.push(`bar ${nameOf(place)} is called ${x}`);
      });
      return wrong;
    }
    if (row.type === "dot") {
      const across = drawn.long.x / (sheet.x.max - sheet.x.min);
      const away = (a: readonly [number, number], b: readonly [number, number]) => Math.hypot((a[0] - b[0]) * across, pixels(a[1] * times, b[1]));
      const dots = visible(row.data as readonly (readonly [number, number])[], away);
      const hit = new Set<number>();
      let odd = 0;
      for (const { x, y } of lines) {
        const far = dots.map((dot) => away([Number(x), y / times], dot));
        const least = Math.min(...far);
        if (least < 3) hit.add(far.indexOf(least));
        else odd += 1;
      }
      return [...(odd ? [`${odd} dots that are none`] : []), ...(hit.size < dots.length ? [`${hit.size} dots of ${dots.length}`] : [])];
    }
    const places = lines.map(({ x }) => Number(x));
    if (names.names) {
      data.forEach((truth, index) => {
        const wanted = nameOf(index);
        const line = lines.find((_, at) => Math.abs(places[at] - wanted) < 0.02);
        if (line) compare(line.y, truth, names.marks[index].text);
        else wrong.push(`${names.marks[index].text} is missing`);
      });
      return wrong;
    }
    const pairs = row.data as readonly (readonly [number, number])[];
    const [first, last] = [pairs[0][0], pairs[pairs.length - 1][0]];
    const room = (sheet.x.max - sheet.x.min) * 0.08;
    if (!lines.length || Math.min(...places) > first + room || Math.max(...places) < last - room) wrong.push(`only from ${Math.min(...places)} to ${Math.max(...places)}`);
    for (const [at, x] of places.entries()) {
      const held = Math.min(last, Math.max(first, x));
      const next = Math.max(1, pairs.findIndex(([place]) => place >= held));
      const [a, b] = [pairs[next - 1], pairs[next]];
      const part = (held - a[0]) / (b[0] - a[0]);
      compare(lines[at].y, value.log ? 10 ** (f(a[1]) + part * (f(b[1]) - f(a[1]))) : a[1] + part * (b[1] - a[1]), `at ${x}`);
    }
    return wrong;
  });

  const wrong = faults.flatMap((list, at) => (list.length ? [at] : []));
  const doubts = seen.series.some(({ doubt }) => doubt !== null);
  // Nothing was read, or nothing could be saved: that cannot be overlooked.
  const told = (at: number) => seen.series[at].doubt !== null || seen.series[at].name === null || seen.table === null;
  return { verdict: !wrong.length ? (doubts ? "doubted" : "right") : wrong.every(told) ? "warned" : "silent", faults, worst, mean: count ? sum / count : 0 };
}
