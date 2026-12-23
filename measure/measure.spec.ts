// Draws charts with known numbers, has them read in the editor and compares
// what is saved. sets.json says which charts, and how the pins are set.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { type Page, test } from "@playwright/test";
import { type Chart, type Kind, type Named, setOf, sheetOf } from "./charts";
import { type Drawn, draw, onePage, type Spot } from "./draw";
import { type Judged, judge } from "./judge";
import sets from "./sets.json";
import { openDesk, type Seen, visit, type Way } from "./visit";

export type Row = Pick<Named, "style" | "name"> & { set: string; way: string; ms: number } & Partial<Judged> & { seen?: Seen; crash?: string };

const report = path.join(__dirname, ".report");
/** So many charts are opened one after the other in the same editor. */
const portion = 12;

/** The picture of a chart, and where everything is in it. A second chart on the same page moves the first one. */
async function pictureOf(page: Page, chart: Chart): Promise<Drawn> {
  const own = await page.evaluate(draw, sheetOf(chart));
  if (!chart.other) return own;
  const { below, first } = chart.other;
  const next = await page.evaluate(draw, sheetOf(chart.other.chart));
  const whole = await page.evaluate(onePage, { pictures: (first ? [own, next] : [next, own]).map(({ bytes }) => bytes), below });
  const off = first ? { x: 0, y: 0 } : below ? { x: 0, y: next.height } : { x: next.width, y: 0 };
  const move = <T extends Spot>(spot: T): T => ({ ...spot, x: spot.x + off.x, y: spot.y + off.y });
  const moved = (prints: Drawn["prints"]["x"]) => prints.map((print) => ({ ...move(print), word: move(print.word) }));
  return { ...own, ...whole, frame: [move(own.frame[0]), move(own.frame[1])], spots: own.spots.map((list) => list.map(move)), prints: { x: moved(own.prints.x), y: moved(own.prints.y) } };
}

for (const [set, ways] of Object.entries(sets) as [string, Way[]][]) {
  const [kind, seed] = set.split(" ");
  const charts = setOf(kind as Kind, Number(seed));
  for (const way of ways) {
    for (let from = 0; from < charts.length; from += portion) {
      test(`${set}, ${way}, from ${from}`, async ({ page }) => {
        await page.setViewportSize({ width: 1440, height: 900 });
        const rows: Row[] = [];
        await openDesk(page);
        for (const { style, name, chart } of charts.slice(from, from + portion)) {
          const sheet = sheetOf(chart);
          const drawn = await pictureOf(page, chart);
          const began = Date.now();
          const row: Row = { set, way, style, name, ms: 0 };
          try {
            row.seen = await visit(page, name.replace(/\W+/g, "-"), sheet, drawn, way, chart.other !== undefined);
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
