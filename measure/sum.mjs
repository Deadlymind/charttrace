// Adds up what all parts of the measurement found: node measure/sum.mjs <folder with the reports>
// Fails when a wrong number would leave the app without a warning.
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const folder = process.argv[2] ?? path.join(import.meta.dirname, ".report");
const rows = readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && path.basename(entry.parentPath) === "rows" && entry.name.endsWith(".json"))
  .flatMap((entry) => JSON.parse(readFileSync(path.join(entry.parentPath, entry.name), "utf8")));
const verdictOf = (row) => (row.crash ? "crashed" : row.verdict);
const share = (part, all) => `${((100 * part) / Math.max(1, all)).toFixed(1)} %`;
const at = (list, part) => list.toSorted((a, b) => a - b)[Math.floor(part * (list.length - 1))] ?? 0;
const lines = [];
const table = (head, body) => lines.push(`| ${head.join(" | ")} |`, `|${head.map(() => " --- |").join("")}`, ...body.map((cells) => `| ${cells.join(" | ")} |`), "");
const count = (list) => {
  const by = (verdict) => list.filter((row) => verdictOf(row) === verdict).length;
  return [list.length, by("right") + by("doubted"), by("doubted"), by("warned"), by("silent"), by("crashed"), share(by("right") + by("doubted"), list.length)];
};
const groups = (key) => [...Map.groupBy(rows, key)];

lines.push("## Charts with known numbers, read with one click for each series", "");
table(["Set and pins", "Charts", "Right", "of them doubted", "Wrong with a warning", "Wrong without one", "Crashed", "Right"], [...groups((row) => `${row.set}, ${row.way}`), ["all", rows]].map(([name, list]) => [name, ...count(list)]));
const good = rows.filter(({ verdict }) => verdict === "right" || verdict === "doubted");
lines.push(`Of the right ones a value is off by ${(good.reduce((sum, { mean }) => sum + mean, 0) / Math.max(1, good.length)).toFixed(3)} pixels on average. The worst value of a chart: half of them below ${at(good.map(({ worst }) => worst), 0.5).toFixed(2)}, 99 % below ${at(good.map(({ worst }) => worst), 0.99).toFixed(2)} pixels. A chart takes ${Math.round(at(rows.map(({ ms }) => ms), 0.5))} ms, the slowest ${Math.round(Math.max(...rows.map(({ ms }) => ms)))} ms.`, "");
table(["Style", "Charts", "Right", "of them doubted", "Wrong with a warning", "Wrong without one", "Crashed", "Right"], groups((row) => row.style).map(([name, list]) => [name, ...count(list)]).filter(([, all, right, doubted, , , crashed]) => right < all || doubted || crashed));
for (const verdict of ["silent", "crashed", "warned", "doubted"]) {
  const some = rows.filter((row) => verdictOf(row) === verdict);
  if (!some.length) continue;
  lines.push(`### ${verdict}: ${some.length}`, "");
  for (const row of some) {
    const faults = (row.faults ?? []).flatMap((list, index) => (list.length ? [`${index + 1}: ${list.slice(0, 3).join("; ")}${list.length > 3 ? ` and ${list.length - 3} more` : ""}`] : []));
    const doubts = (row.seen?.series ?? []).flatMap(({ doubt }, index) => (doubt ? [`${index + 1}: “${doubt}”`] : []));
    const notes = (row.seen?.series ?? []).flatMap(({ name, note }, index) => (name === null ? [`${index + 1}: “${note}”`] : []));
    lines.push(`- ${row.set}, ${row.way}, **${row.name}** [${(row.seen?.values ?? []).join(" / ")}] ${[row.crash ?? "", ...faults, ...doubts, ...notes].filter(Boolean).join(" · ").replace(/\s+/g, " ").slice(0, 700)}`);
  }
  lines.push("");
}
const text = lines.join("\n");
writeFileSync(path.join(folder, "summary.md"), text);
writeFileSync(path.join(folder, "all.json"), JSON.stringify(rows));
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, text.slice(0, 900_000));
console.log(text.slice(0, 60_000));
const bad = rows.filter((row) => ["silent", "crashed"].includes(verdictOf(row))).length;
if (!rows.length || bad) {
  console.error(rows.length ? `${bad} charts came out wrong without a warning.` : "No charts were measured.");
  process.exitCode = 1;
}
