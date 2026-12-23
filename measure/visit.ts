// A visitor with a chart: opens it in the editor, types what the app asks for,
// clicks every series once and saves the table. Everything goes through the
// page, so that what is measured is what people get.
import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Sheet } from "./charts";
import type { Drawn, Print, Spot } from "./draw";

/**
 * Where the pins come from. `found`: from the app, and set by hand where it
 * finds none. `moved`: the visitor drags them on to other numbers. `words`: the
 * visitor puts them onto the printed words, outside of the chart. `clicked`: as
 * found, and the visitor clicks into the chart without choosing a tool first.
 */
export type Way = "found" | "moved" | "words" | "clicked";
export type SeenSeries = {
  /** What the series is called in the table. Null when nothing was read. */
  name: string | null;
  /** The warning beside it. */
  doubt: string | null;
  /** The line above the picture after the click. */
  note: string;
};
export type Seen = {
  /** The four values as the app read them, and as they were in the end. */
  found: string[];
  values: string[];
  series: SeenSeries[];
  /** The warning at the save button. */
  warning: string | null;
  /** The saved file. Null when the app had nothing to save. */
  table: string | null;
};

const pinNames = ["X₁", "X₂", "Y₁", "Y₂"];

declare global {
  interface Window {
    /** How often the editor has finished something. */
    measured?: number;
  }
}

/** Opens the editor and prepares it for many charts, one after the other. */
export async function openDesk(page: Page): Promise<void> {
  await page.goto("/editor/");
  await page.locator(".series-count").first().waitFor();
  await page.waitForFunction(() => document.querySelector(".note")?.getAttribute("data-tone") === "done");
  // Messages about files that were saved would lie over the picture.
  await page.addStyleTag({ content: ".k-toasts { display: none !important }" });
  await page.evaluate(() => {
    window.measured = 0;
    const desk = document.querySelector(".desk");
    if (!desk) throw Error("no desk");
    new MutationObserver(() => {
      if (!desk.hasAttribute("data-busy")) window.measured = (window.measured ?? 0) + 1;
    }).observe(desk, { attributeFilter: ["data-busy"] });
  });
}

/** Does something and waits until the editor has dealt with it. A chart that takes longer counts as a fault. */
async function settled(page: Page, act: () => Promise<unknown>, patience = 60_000): Promise<void> {
  const state = () => [window.measured, document.querySelector(".note")?.textContent, [...document.querySelectorAll(".series li")].findIndex((one) => one.hasAttribute("data-active"))].join();
  const before = await page.evaluate(state);
  await act();
  await page
    .waitForFunction(
      (before) => {
        const now = [window.measured, document.querySelector(".note")?.textContent, [...document.querySelectorAll(".series li")].findIndex((one) => one.hasAttribute("data-active"))].join();
        return now !== before && !document.querySelector(".desk")?.hasAttribute("data-busy");
      },
      before,
      { timeout: patience, polling: 30 },
    )
    .catch(() => undefined);
  if (await page.locator(".desk[data-busy]").count()) throw Error("still busy after a minute");
}

/** The pins in pixels of the picture. */
const pinsOn = (page: Page): Promise<(Spot | null)[]> =>
  page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>(".sheet");
    const canvas = sheet?.querySelector("canvas");
    if (!sheet || !canvas) throw Error("no picture");
    const scale = Number.parseFloat(sheet.style.width) / canvas.width;
    const pins = [...document.querySelectorAll<HTMLElement>(".pin")];
    return ["X₁", "X₂", "Y₁", "Y₂"].map((name) => {
      const pin = pins.find((one) => one.querySelector("b")?.textContent === name);
      return pin ? { x: (Number.parseFloat(pin.style.left) - Number.parseFloat(sheet.style.left)) / scale, y: (Number.parseFloat(pin.style.top) - Number.parseFloat(sheet.style.top)) / scale } : null;
    });
  });

/** Puts one pin on an exact place, with the button beside its value and the form for pixels. */
async function putPin(page: Page, index: number, place: Spot): Promise<void> {
  const button = page.getByRole("button", { name: `Place ${pinNames[index]} with a click on the picture` });
  if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
  const form = page.locator("details.exact");
  if (!(await form.evaluate((one: HTMLDetailsElement) => one.open))) await form.locator("summary").click();
  await form.getByLabel("X").fill(place.x.toFixed(2));
  await form.getByLabel("Y").fill(place.y.toFixed(2));
  await form.getByRole("button", { name: "Select pixel" }).click();
}

/** Types a value the way it is printed. Where the app does not know such a print, the plain number. */
async function typeAt(page: Page, index: number, print: Print, names: boolean): Promise<void> {
  const field = page.locator(`#value-${index}`);
  // Names are counted, from 1 on. Such a field is only marked as long as the other pin still has the same number.
  const counted = names && !/^\d+$/.test(print.text);
  await field.fill(counted ? String(print.value + 1) : print.text);
  if (!counted && (await field.getAttribute("aria-invalid")) === "true") await field.fill(String(print.value));
}

/** The printed word next to a place. Behind the ends of an axis with names people take its first and its last word. */
function printAt(prints: Print[], side: "x" | "y", place: Spot, first: boolean): Print {
  const best = prints.reduce((one, other) => (Math.abs(other[side] - place[side]) < Math.abs(one[side] - place[side]) ? other : one));
  const gap = prints.length > 1 ? Math.abs(prints[1][side] - prints[0][side]) : 100;
  return Math.abs(best[side] - place[side]) > gap * 0.3 ? (first ? prints[0] : prints[prints.length - 1]) : best;
}

/** Where a place of the picture is on the table. A photo that lay askew has been turned there, around its middle. */
async function placesOn(page: Page, { width, height }: Drawn, tilt = 0): Promise<(spot: Spot) => Spot> {
  const now = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>(".sheet canvas");
    return { width: canvas?.width ?? 0, height: canvas?.height ?? 0 };
  });
  if (now.width === width && now.height === height) return (spot) => spot;
  const words = (await page.locator(".k-toast").filter({ hasText: "Turned the picture" }).last().textContent()) ?? "";
  const turn = (-Math.sign(tilt) * Number(/(\d+(?:\.\d+)?)°/.exec(words)?.[1]) * Math.PI) / 180;
  if (!Number.isFinite(turn)) throw Error(`The picture has another size, and nobody says why: ${words}`);
  return ({ x, y }) => {
    const [dx, dy] = [x - width / 2, y - height / 2];
    return { x: now.width / 2 + dx * Math.cos(turn) - dy * Math.sin(turn), y: now.height / 2 + dx * Math.sin(turn) + dy * Math.cos(turn) };
  };
}

/** Where to click a series, the best places first: in its largest bar, on the dot that is furthest from others, or on a line where no other one is near. */
function seedsOf(sheet: Sheet, { spots }: Pick<Drawn, "spots">, index: number): Spot[] {
  const [row, own] = [sheet.series[index], spots[index]];
  const others = spots.filter((_, at) => at !== index);
  const sorted = (list: { spot: Spot; good: number }[]) => list.sort((a, b) => b.good - a.good).map(({ spot }) => spot);
  if (sheet.kind === "lying" || row.type === "bar") return sorted(own.map((spot, at) => ({ spot, good: Math.abs(Number(row.data[at])) })));
  if (row.type === "dot") return sorted(own.map((spot, at) => ({ spot, good: Math.min(...[...others.flat(), ...own.filter((_, other) => other !== at)].map((other) => Math.hypot(other.x - spot.x, other.y - spot.y))) })));
  return sorted(
    own.slice(1).map((to, before) => {
      const [from, at] = [own[before], before + 1];
      const spot = { x: (from.x + to.x) / 2, y: row.step ? from.y : (from.y + to.y) / 2 };
      const near = others.map((list) => Math.abs((list[Math.min(at, list.length - 1)].y + list[Math.min(at, list.length) - 1].y) / 2 - spot.y));
      return { spot, good: Math.min(1e9, ...near) - Math.abs(to.y - from.y) * 0.2 };
    }),
  );
}

export async function visit(page: Page, name: string, sheet: Sheet, drawn: Drawn, way: Way, two: boolean): Promise<Seen> {
  const { type, bytes } = drawn;
  const file = `${name}.${type === "image/png" ? "png" : "jpg"}`;
  await settled(page, () => page.locator("input[type=file]").setInputFiles({ name: file, mimeType: type, buffer: Buffer.from(bytes, "base64") }));
  await page.waitForFunction((title) => document.querySelector(".title-field")?.getAttribute("placeholder") === title && !document.querySelector(".desk")?.hasAttribute("data-busy"), name);

  const valuesNow = async () => Promise.all([0, 1, 2, 3].map((index) => page.locator(`#value-${index}`).inputValue()));
  const found = await valuesNow();
  const place = await placesOn(page, drawn, sheet.tilt);
  const moved = (list: Print[]) => list.map((print) => ({ ...print, ...place(print), word: place(print.word) }));
  const prints = { x: moved(drawn.prints.x), y: moved(drawn.prints.y) };
  const [top, foot] = drawn.frame.map(place);
  const pins = await pinsOn(page);
  // On a page with two charts, the app may have found the axes of the other one.
  if (two && pins.some((pin) => pin && (pin.x < top.x - 20 || pin.x > foot.x + 20 || pin.y < top.y - 20 || pin.y > foot.y + 20))) pins.fill(null);
  const sides = ["x", "x", "y", "y"] as const;
  for (const [index, side] of sides.entries()) {
    const [list, first] = [prints[side], index % 2 === 0];
    const { names } = sheet[side];
    const pin = pins[index];
    let print: Print | null = null;
    if (!pin || way === "words") {
      print = first ? list[0] : list[list.length - 1];
      await putPin(page, index, way === "words" ? print.word : print);
    } else if (way === "moved" && !names && list.length >= 4) {
      print = first ? list[1] : list[list.length - 2];
      await putPin(page, index, print);
    } else if (!found[index].trim()) print = printAt(list, side, pin, first);
    if (print) await typeAt(page, index, print, names);
  }
  // "8.000 can mean 8 or 8000": who looks at the chart knows it.
  const question = page.locator(".options .doubts");
  if (await question.count()) {
    const now = await valuesNow();
    const meant = now.flatMap((text) => [...prints.x, ...prints.y].filter((print) => print.text === text).map(({ value }) => value));
    for (const button of await question.getByRole("button").all()) {
      const number = Number((await button.innerText()).replace("−", "-").replace(/[^\d.-]/g, ""));
      if (!meant.includes(number)) continue;
      await button.click();
      break;
    }
  }
  const values = await valuesNow();

  const series: SeenSeries[] = [];
  const active = () => page.evaluate(() => [...document.querySelectorAll(".series li")].findIndex((one) => one.hasAttribute("data-active") && !/^0 /.test(one.querySelector(".series-count")?.textContent ?? "")));
  for (const [index, row] of sheet.series.entries()) {
    const tool = sheet.kind === "lying" || row.type === "bar" ? "Bars" : row.type === "dot" ? "Dots" : "Line";
    if (way !== "clicked") await page.getByRole("radio", { name: tool, exact: true }).check();
    const before = await page.locator(".series li").count();
    const empty = (await active()) < 0;
    // Nobody clicks what he cannot see, because the label of a pin lies over it.
    const at = await page.evaluate((spots) => {
      const box = document.querySelector(".sheet")?.getBoundingClientRect();
      const canvas = document.querySelector<HTMLCanvasElement>(".sheet canvas");
      if (!box || !canvas) throw Error("no picture");
      const list = spots.map((spot) => ({ x: box.left + (spot.x * box.width) / canvas.width, y: box.top + (spot.y * box.height) / canvas.height }));
      return list.find(({ x, y }) => !document.elementFromPoint(x, y)?.closest(".pin")) ?? list[0];
    }, seedsOf(sheet, drawn, index).map(place));
    const said = async () => (await page.locator(".note").innerText()).trim();
    await settled(page, () => page.mouse.click(at.x, at.y));
    // Taken for a line of the grid: the visitor knows better, and clicks once more as he is told.
    if (/^That looks like an axis/.test(await said())) await settled(page, () => page.mouse.click(at.x, at.y));
    const note = await said();
    const now = await active();
    // A click that only chose another series has read nothing.
    const fresh = now >= 0 && (empty || (await page.locator(".series li").count()) > before);
    series.push({ name: fresh ? `${now}` : null, doubt: null, note });
  }

  const list = await page.evaluate(() => [...document.querySelectorAll(".series li")].map((one) => ({ name: one.querySelector<HTMLInputElement>(".series-name")?.placeholder ?? "", doubt: one.querySelector(".series-doubt")?.getAttribute("title") ?? null })));
  for (const one of series) if (one.name !== null) Object.assign(one, list[Number(one.name)]);
  const warning = page.locator(".export-doubt");
  const save = page.getByRole("button", { name: "Save CSV" });
  let table: string | null = null;
  if (await save.isEnabled()) {
    const [download] = await Promise.all([page.waitForEvent("download"), save.click()]);
    table = readFileSync(await download.path(), "utf8");
    await download.delete();
  }
  return { found, values, series, warning: (await warning.count()) ? (await warning.innerText()).replace(/\s+/g, " ").trim() : null, table };
}
