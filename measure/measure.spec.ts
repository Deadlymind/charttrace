// Draws charts with known numbers, has them read in the editor and compares
// what is saved. sets.json says which charts, and how the pins are set.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { test } from "@playwright/test";
import { type Named, setOf, sheetOf } from "./charts";
import { draw } from "./draw";
import { type Judged, judge } from "./judge";
import sets from "./sets.json";
import { openDesk, type Seen, visit, type Way } from "./visit";

export type Row = Pick<Named, "style" | "name"> & { set: string; way: string; ms: number } & Partial<Judged> & { seen?: Seen; crash?: string };

const report = path.join(__dirname, ".report");
/** So many charts are opened one after the other in the same editor. */
const portion = 12;

for (const set of sets.sets) {
  const [kind, seed] = set.split(" ");
  const charts = setOf(kind as "known" | "other", Number(seed));
  for (const way of sets.ways as Way[]) {
    for (let from = 0; from < charts.length; from += portion) {
      test(`${set}, ${way}, from ${from}`, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const rows: Row[] = [];
        await openDesk(page);
        for (const { style, name, chart } of charts.slice(from, from + portion)) {
          const sheet = sheetOf(chart);
          const drawn = await page.evaluate(draw, sheet);
          const began = Date.now();
          const row: Row = { set, way, style, name, ms: 0 };
          try {
            row.seen = await visit(page, name.replace(/\W+/g, "-"), sheet, drawn, way);
            Object.assign(row, judge(sheet, drawn, row.seen));
          } catch (error) {
            // An editor that hangs or breaks is a fault of its own. The next chart gets a fresh one.
            row.crash = error instanceof Error ? error.message.slice(0, 600) : String(error);
            await openDesk(page);
          }
          row.ms = Date.now() - began;
          rows.push(row);
          // Two pictures of each style show what was measured. The others are kept when something was wrong or doubted.
          const kept = row.verdict !== "right" ? "charts" : way === "found" && /-[12]$/.test(name) ? "looks" : null;
          if (!kept) continue;
          const file = path.join(report, kept, [set, way, name].join(" ").replace(/\W+/g, "-"));
          mkdirSync(path.dirname(file), { recursive: true });
          const { bytes, ...truth } = drawn;
          writeFileSync(`${file}.${drawn.type === "image/png" ? "png" : "jpg"}`, Buffer.from(bytes, "base64"));
          writeFileSync(`${file}.json`, JSON.stringify({ row, chart, truth }));
        }
        mkdirSync(path.join(report, "rows"), { recursive: true });
        writeFileSync(path.join(report, "rows", `${[set, way, from].join("-").replace(/\W+/g, "-")}.json`), JSON.stringify(rows));
      });
    }
  }
}
