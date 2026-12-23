// The main journeys through ChartTrace: the loupe on the home page, and the
// editor from a picture to the saved numbers. The charts are made up, so every
// reading is compared with the numbers it was drawn from.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { type Download, expect, type Page, test } from "@playwright/test";
import { png } from "./samples";
import { overflow, settle, shoot, sizes, watch } from "./site";

const hats = [96, 128, 117, 164, 203, 188, 241, 276, 318, 437, 352, 298, 331, 284, 262, 215, 227, 174, 139, 158];
const black = [62, 71, 68, 80, 92, 87, 101, 96, 84, 77, 66, 58];
const red = [18, 22, 31, 29, 42, 55, 61, 74, 88, 97, 104, 99];

const textOf = async (download: Download) => readFileSync(await download.path(), "utf8");
const near = (read: number[], truth: number[], slack: number) => {
  expect(read).toHaveLength(truth.length);
  read.forEach((value, index) => {
    expect(Math.abs(value - truth[index]), `value ${index + 1} is ${value} instead of ${truth[index]}`).toBeLessThanOrEqual(slack);
  });
};
const readings = async (page: Page) => (await page.locator(".readings tbody td:nth-child(2)").allTextContents()).map(Number);

/** Whether one part of the page lies over another. */
async function covers(page: Page, upper: string, lower: string): Promise<boolean> {
  const [a, b] = await Promise.all([upper, lower].map((one) => page.locator(one).first().boundingBox()));
  if (!a || !b) throw Error(`${upper} or ${lower} is not there`);
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/** Opens the home page and waits until the loupe can be moved. */
async function openHome(page: Page) {
  await page.goto("/");
  await expect(page.locator(".print[data-ready]")).toBeVisible();
  await settle(page);
}

/** Opens the editor and waits until the sample has been read. */
async function openEditor(page: Page) {
  await page.goto("/editor/");
  await expect(page.locator(".series-count").first()).toHaveText("12 points");
  await expect(page.locator(".sheet-pixels canvas")).toBeVisible();
  await settle(page);
}
/** Turns a year and a value on the sample print into a place on screen. */
async function umbrellaAt(page: Page, year: number, value: number) {
  const box = await page.locator(".sheet").boundingBox();
  if (!box) throw Error("no picture");
  const [x, y] = [64 + (484 * (year - 1925)) / 11, 380 - (296 * value) / 120];
  return { x: box.x + (x * box.width) / 640, y: box.y + (y * box.height) / 440 };
}
/** A pixel of the picture on the table as a place on screen. */
async function onSheet(page: Page, x: number, y: number) {
  const box = await page.locator(".sheet").boundingBox();
  const size = await page.locator(".sheet canvas").evaluate((canvas: HTMLCanvasElement) => ({ width: canvas.width, height: canvas.height }));
  if (!box) throw Error("no picture");
  return { x: box.x + (x * box.width) / size.width, y: box.y + (y * box.height) / size.height };
}
const clickSheet = async (page: Page, x: number, y: number) => {
  const at = await onSheet(page, x, y);
  await page.mouse.click(at.x, at.y);
};
const onPhone = (page: Page) => (page.viewportSize()?.width ?? 1440) < 620;
/** How many series there are. On a phone the list is folded, and their number stands on its button. */
const countSeries = (page: Page, count: number) => (onPhone(page) ? expect(page.locator(".series-fold")).toHaveText(String(count)) : expect(page.locator(".series li")).toHaveCount(count));
/** How many rows of the table can be read without scrolling, above the bar at the foot. */
const rowsInSight = (page: Page) =>
  page.evaluate(() => {
    const foot = document.querySelector(".export")?.getBoundingClientRect().top ?? 0;
    return [...document.querySelectorAll(".points tbody tr")].filter((row) => row.getBoundingClientRect().bottom <= foot).length;
  });
const note = (page: Page) => page.locator(".note");
const saved = async (page: Page, name: string | RegExp) => {
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name }).click()]);
  return download;
};

/** A chart as another program would draw it: axes with marks, no numbers, one blue line. */
const wave = (x: number) => 160 - 70 * Math.sin(x / 60);
const ownChart = () =>
  png(720, 400, (x, y) => {
    const axis = (x >= 80 && x < 82 && y >= 40 && y <= 321) || (y >= 320 && y < 322 && x >= 80 && x <= 681);
    const mark = (y >= 322 && y < 330 && (x - 80) % 100 < 2 && x >= 80 && x <= 681) || (x >= 72 && x < 80 && (y - 40) % 70 < 2 && y >= 40 && y <= 321);
    if (axis || mark) return [40, 40, 40, 255];
    const away = Math.abs(y + 0.5 - wave(x + 0.5)) / Math.hypot(1, (70 / 60) * Math.cos((x + 0.5) / 60));
    const ink = x >= 90 && x < 670 ? Math.min(1, Math.max(0, 2 - away)) : 0;
    return [255 - 225 * ink, 255 - 175 * ink, 255 - 55 * ink, 255];
  }, "tides.png");

/** A chart as an office program draws it: a pale grid, numbers without marks, a line of its own colour. */
const shares = [12, 18, 15, 27, 33, 30, 41, 38, 52, 47];
async function officeChart(page: Page, kind: "png" | "jpeg", { labels = [0, 10, 20, 30, 40, 50, 60].map((share) => `${share}%`), turn = 0 }: { labels?: string[]; turn?: number } = {}) {
  const data = await page.evaluate(
    ({ shares, kind, labels, turn }) => {
      // A camera has more pixels than a screen.
      const dense = turn ? 2 : 1;
      const [width, height] = [720 * dense, 330 * dense];
      const canvas = document.createElement("canvas");
      [canvas.width, canvas.height] = [width, height];
      const pen = canvas.getContext("2d");
      if (!pen) throw Error("no canvas");
      pen.scale(dense, dense);
      pen.fillStyle = "white";
      pen.fillRect(0, 0, 720, 330);
      pen.font = "12px Arial, sans-serif";
      pen.textBaseline = "middle";
      for (let share = 0; share <= 60; share += 10) {
        const y = 280 - share * 4;
        pen.fillStyle = share ? "#d9d9d9" : "#bfbfbf";
        pen.fillRect(80, y, 600, 1);
        pen.fillStyle = "#595959";
        pen.textAlign = "right";
        pen.fillText(labels[share / 10], 72, y + 1);
      }
      pen.textAlign = "center";
      shares.forEach((_, index) => {
        pen.fillText(String(2012 + index), 110 + index * 60, 296);
      });
      pen.strokeStyle = "#4472c4";
      pen.lineWidth = 2.25;
      pen.lineJoin = "round";
      pen.beginPath();
      shares.forEach((share, index) => {
        pen.lineTo(110 + index * 60, 280.5 - share * 4);
      });
      pen.stroke();
      if (!turn) return canvas.toDataURL(`image/${kind}`, 0.7).split(",")[1];
      // A photo of the sheet, which lies askew on a table.
      const [sin, cos] = [Math.sin((turn * Math.PI) / 180), Math.cos((turn * Math.PI) / 180)];
      const photo = document.createElement("canvas");
      [photo.width, photo.height] = [Math.ceil(width * cos + height * sin), Math.ceil(height * cos + width * sin)];
      const camera = photo.getContext("2d");
      if (!camera) throw Error("no canvas");
      camera.fillStyle = "#6b5a48";
      camera.fillRect(0, 0, photo.width, photo.height);
      camera.imageSmoothingQuality = "high";
      camera.translate(photo.width / 2, photo.height / 2);
      camera.rotate((turn * Math.PI) / 180);
      camera.drawImage(canvas, -width / 2, -height / 2);
      return photo.toDataURL(`image/${kind}`, 0.9).split(",")[1];
    },
    { shares, kind, labels, turn },
  );
  return { name: `shares.${kind}`, mimeType: `image/${kind}`, buffer: Buffer.from(data, "base64") };
}

/** Columns as a spreadsheet draws them: three series side by side, names below, and a year in which one of them is zero. */
const regions = { "#4472c4": [40, 25, 0, 35, 45], "#ed7d31": [22, 34, 18, 41, 12], "#a5a5a5": [31, 12, 27, 20, 38] };
async function columnChart(page: Page, stacked = false) {
  const data = await page.evaluate(({ regions, stacked }) => {
    const [most, tall] = stacked ? [100, 2.5] : [50, 5];
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [640, 340];
    const pen = canvas.getContext("2d");
    if (!pen) throw Error("no canvas");
    pen.fillStyle = "white";
    pen.fillRect(0, 0, 640, 340);
    pen.font = "12px Arial, sans-serif";
    pen.textBaseline = "middle";
    for (let value = 0; value <= most; value += most / 5) {
      pen.fillStyle = "#d9d9d9";
      pen.fillRect(60, 280 - value * tall, 550, 1);
      pen.fillStyle = "#595959";
      pen.textAlign = "right";
      pen.fillText(String(value), 50, 281 - value * tall);
    }
    pen.textAlign = "center";
    ["North", "South", "West", "East", "Centre"].forEach((name, index) => {
      pen.fillText(name, 115 + index * 110, 297);
    });
    const below = [0, 0, 0, 0, 0];
    Object.entries(regions).forEach(([colour, values], series) => {
      pen.fillStyle = colour;
      values.forEach((value, index) => {
        if (!value) return;
        if (!stacked) pen.fillRect(115 + index * 110 - 39 + series * 27, 280 - value * tall, 24, value * tall);
        else pen.fillRect(115 + index * 110 - 22, 280 - (below[index] + value) * tall, 44, value * tall);
        below[index] += value;
      });
    });
    return canvas.toDataURL("image/png").split(",")[1];
  }, { regions, stacked });
  return { name: "regions.png", mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

/** Reads two of the three series, one of them with a missing column, and settles the doubt about it. */
async function readColumns(page: Page, press: (x: number, y: number) => Promise<void>, picture: string) {
  await openEditor(page);
  await page.locator("input[type=file]").setInputFiles(await columnChart(page));
  // The five names are counted. They are no numbers that a value could be read from.
  await expect(note(page)).toContainText("counted from 1 to 5", { timeout: 20_000 });
  await expect(page.getByRole("textbox", { name: "Value at Y₂" })).toHaveValue("50");
  await page.getByRole("radio", { name: "Bars" }).check();
  const pressAt = async (x: number, y: number) => {
    const box = await page.locator(".sheet").boundingBox();
    if (!box) throw Error("no picture");
    await press(box.x + (x * box.width) / 640, box.y + (y * box.height) / 340);
  };
  const doubt = page.locator(".export-doubt");
  // Grey is close to the colour of the axis, which is no bar.
  await pressAt(142, 230);
  await expect(note(page)).toContainText("Measured 5 bars.");
  await expect(doubt).toHaveCount(0);
  await pressAt(88, 230);
  await expect(note(page)).toHaveAttribute("data-tone", "doubt");
  await expect(note(page)).toContainText("Read 4 points. Names on the axis: 5. Bars found: 4.");
  // On a phone the reason stands above the picture, and not a second time at the foot.
  await expect(doubt).toContainText(onPhone(page) ? "Compare it with the picture." : "Bars found: 4.");
  await settle(page);
  await shoot(page, picture);
  // What was said goes with the step that it was about.
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(note(page)).not.toContainText("Bars found");
  await expect(doubt).toHaveCount(0);
  await page.getByRole("button", { name: "Redo" }).click();
  await doubt.getByRole("button", { name: "Check" }).click();
  await page.getByRole("button", { name: "I have checked it" }).click();
  await expect(doubt).toHaveCount(0);
  const lines = (await textOf(await saved(page, "Save CSV"))).trim().split("\r\n");
  near(lines.slice(1).map((line) => Number(line.split(",").at(-1))), [...regions["#a5a5a5"], 40, 25, 35, 45], 0.2);
}

/** Reads the two upper parts of stacked columns. What counts is how long each part is, not where it ends. */
async function readStack(page: Page, press: (x: number, y: number) => Promise<void>, picture: string) {
  await openEditor(page);
  await page.locator("input[type=file]").setInputFiles(await columnChart(page, true));
  await expect(page.getByRole("textbox", { name: "Value at Y₂" })).toHaveValue("100", { timeout: 20_000 });
  await page.getByRole("radio", { name: "Bars" }).check();
  const pressAt = async (x: number, y: number) => {
    const box = await page.locator(".sheet").boundingBox();
    if (!box) throw Error("no picture");
    await press(box.x + (x * box.width) / 640, box.y + (y * box.height) / 340);
  };
  await pressAt(115, 280 - 50 * 2.5);
  await expect(note(page)).toContainText("Measured 5 bars.");
  await expect(note(page)).toContainText("Each value is the length of one bar.");
  await pressAt(115, 280 - 75 * 2.5);
  await countSeries(page, 2);
  await expect(page.locator(".export-doubt")).toHaveCount(0);
  await expect(page.locator(".export-stop")).toContainText("Each value is the length of one bar.");
  await settle(page);
  await shoot(page, picture);
  const values = async () => (await textOf(await saved(page, "Save CSV"))).trim().split("\r\n").slice(1).map((line) => Number(line.split(",").at(-1)));
  near(await values(), [...regions["#ed7d31"], ...regions["#a5a5a5"]], 0.45);
  // The running total is there as well, for whoever wants it.
  await page.getByRole("tab", { name: "Bars" }).click();
  await page.getByRole("combobox", { name: "Value of a bar" }).selectOption("end");
  near(await values(), [...regions["#ed7d31"], 93, 71, 45, 96, 95], 0.45);
}

test.describe("home", () => {
  test("the loupe reads the print and hands the points to the editor", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    const problems = watch(page);
    await openHome(page);
    const box = await page.locator(".print").boundingBox();
    if (!box) throw Error("no print");
    for (const [index, value] of hats.entries()) await page.mouse.move(box.x + 80 + index * 40, box.y + 392 - (value / 500) * 320, { steps: 4 });
    await expect(page.locator(".verdict")).toContainText("hats off on average");
    near(await readings(page), hats, 1);
    await shoot(page, "charttrace-home-read");
    await page.getByRole("button", { name: "Open this in the editor" }).click();
    await page.waitForURL("**/editor/");
    await expect(page.locator(".series-count")).toHaveText("20 points");
    await expect(page.locator(".series-name")).toHaveValue("Hats lost");
    await settle(page);
    await shoot(page, "charttrace-handed-over");
    expect(problems).toEqual([]);
  });

  test("the loupe stays on the print when the mouse goes on to a button", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openHome(page);
    const box = await page.locator(".print").boundingBox();
    const button = await page.getByRole("button", { name: "Read the rest" }).boundingBox();
    if (!box || !button) throw Error("no print");
    // In small steps, as a hand moves it.
    await page.mouse.move(box.x + box.width - 60, box.y + 300);
    await page.mouse.move(button.x + button.width / 2, button.y + button.height / 2, { steps: 80 });
    // It has gone back to the last year on the line, where it leaves the table free.
    await expect.poll(async () => Math.round(((await page.locator(".loupe").boundingBox())?.x ?? 0) + 86 - box.x)).toBe(840);
    // The button is not covered: a plain click reaches it.
    await page.mouse.down();
    await page.mouse.up();
    await expect(page.locator(".verdict")).toContainText("hats off on average");
  });

  test("a quick mouse and a slow device leave no year out", async ({ page }) => {
    // Four frames in a second.
    await page.addInitScript(() => {
      window.requestAnimationFrame = (callback) => window.setTimeout(() => callback(performance.now()), 250);
      window.cancelAnimationFrame = (id) => window.clearTimeout(id);
    });
    await page.setViewportSize(sizes.desktop);
    await openHome(page);
    const box = await page.locator(".print").boundingBox();
    if (!box) throw Error("no print");
    const at = (index: number) => [box.x + 80 + index * 40, box.y + 392 - (hats[index] / 500) * 320] as const;
    // Eight years in one step. The line between them lies under the glass.
    await page.mouse.move(...at(11));
    await page.mouse.move(...at(19));
    const cells = page.locator(".readings td:nth-child(2)");
    for (let index = 11; index < 20; index += 1) await expect(cells.nth(index)).toHaveText(/^\d+$/);
    await page.getByRole("button", { name: "Read the rest" }).click();
    await expect(page.locator(".verdict")).toContainText("hats off on average");
    near(await readings(page), hats, 1);
  });

  test("the loupe works with the keyboard alone", async ({ page }) => {
    await openHome(page);
    const loupe = page.getByRole("slider", { name: "Loupe" });
    await loupe.focus();
    await page.keyboard.press("Home");
    for (let year = 1895; year <= 1913; year += 1) {
      await page.keyboard.press("ArrowRight");
      await expect(loupe).toHaveAttribute("aria-valuenow", String(year));
    }
    await expect(loupe).toHaveAttribute("aria-valuetext", /^1913: 1\d\d hats$/);
    await expect(page.locator(".verdict")).toContainText("hats off on average");
    near(await readings(page), hats, 1);
    await page.getByRole("button", { name: "Start again" }).click();
    await expect(page.getByText("1 of 20 years read")).toBeVisible();
  });

  test("the prints in the drawer are read while one watches", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openHome(page);
    for (const [words, most] of [[/^36 points, (?:< )?([\d.]+) umbrellas/, 1], [/^3\d dots, (?:< )?([\d.]+) minutes/, 0.6], [/^24 bars, (?:< )?([\d.]+) biscuits/, 1], [/^11 points, (?:< )?([\d.]+) %/, 6]] as const) {
      const found = page.locator(".piece-result").filter({ hasText: words });
      await expect(found).toBeVisible({ timeout: 20_000 });
      expect(Number(words.exec((await found.textContent()) ?? "")?.[1])).toBeLessThan(most);
    }
    // One of the 38 dots lies behind another one. That is said where the result stands.
    await expect(page.locator(".piece-result").filter({ hasText: /^37 dots/ })).toContainText("Not found: 1.");
    await page.locator(".pieces").evaluate((pieces) => pieces.scrollIntoView());
    await shoot(page, "charttrace-drawer");
  });

  test("a poor picture is read worse, and that is said", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openHome(page);
    await page.locator(".damage").evaluate((part) => part.scrollIntoView());
    const verdict = page.locator(".damage-result");
    const blur = page.getByRole("spinbutton", { name: "Blur, pixels" });
    const average = async () => Number.parseFloat((await verdict.textContent()) ?? "");
    await blur.fill("0");
    await expect.poll(average, { timeout: 15_000 }).toBeLessThan(1.5);
    // A blur alone no longer leads the reader astray. Blurred and small does.
    await page.getByRole("spinbutton", { name: "Width of the picture, pixels" }).fill("200");
    await blur.fill("8");
    await expect.poll(average, { timeout: 15_000 }).toBeGreaterThan(3);
    await expect.poll(() => page.locator(".sweep.now").getAttribute("d").then((d) => d?.match(/[ML]/g)?.length), { timeout: 20_000 }).toBe(9);
    await shoot(page, "charttrace-damage");
    await shoot(page, "charttrace-home-full", true);
  });

  test("a number can be typed in peace", async ({ page }) => {
    await openHome(page);
    await page.locator(".damage").evaluate((part) => part.scrollIntoView());
    const width = page.getByRole("spinbutton", { name: "Width of the picture, pixels" });
    const pixels = () => page.locator(".damage-picture canvas").evaluate((canvas: HTMLCanvasElement) => canvas.width);
    await width.press("ControlOrMeta+a");
    // The first digit alone lies below the limit, and must not be turned into it.
    await width.pressSequentially("240", { delay: 40 });
    await expect(width).toHaveValue("240");
    await expect.poll(pixels, { timeout: 15_000 }).toBe(240);
    await width.press("ControlOrMeta+a");
    await width.press("Delete");
    await expect(width).toHaveValue("");
    await width.pressSequentially("5000");
    await expect(width).toHaveValue("5000");
    await width.blur();
    await expect(width).toHaveValue("880");
    await expect.poll(pixels, { timeout: 15_000 }).toBe(880);
  });

  test("the numbers can be taken away at once", async ({ page }) => {
    await openHome(page);
    await page.getByRole("button", { name: "Read the rest" }).click();
    await expect(page.locator(".verdict")).toContainText("hats off on average");
    const lines = (await textOf(await saved(page, "Save CSV"))).split("\r\n");
    expect(lines[0]).toBe("x,y");
    expect(lines).toHaveLength(21);
    near(lines.slice(1).map((line) => Number(line.split(",")[1])), hats, 1);
    await page.getByText("JSON", { exact: true }).click();
    const [series] = JSON.parse(await textOf(await saved(page, "Save JSON")));
    expect(series.points[0].x).toBe(1894);
  });
});

test.describe("editor", () => {
  test("reads another line, undoes and redoes it, and saves the true numbers", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    const problems = watch(page);
    await openEditor(page);
    const place = await umbrellaAt(page, 1926.5, 26.5);
    await page.mouse.move(place.x, place.y);
    await shoot(page, "charttrace-crosshair");
    await page.mouse.click(place.x, place.y);
    await expect(note(page)).toContainText("Read 12 points along the line");
    await expect(page.locator(".series li")).toHaveCount(2);
    // On a laptop the numbers need the room more than the loupe does.
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect.poll(() => rowsInSight(page)).toBeGreaterThanOrEqual(6);
    await page.setViewportSize(sizes.desktop);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.locator(".series li")).toHaveCount(1);
    await page.keyboard.press("ControlOrMeta+Shift+Z");
    await expect(page.locator(".series li")).toHaveCount(2);

    await page.getByRole("textbox", { name: "Series name" }).nth(1).fill("Red");
    // Looking at another series is no step of its own, and keeps what can be redone.
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByRole("radio", { name: "Black" }).check();
    await expect(page.locator(".points tbody tr").first().locator("td").nth(1)).toHaveText(/^6\d/);
    await page.getByRole("button", { name: "Redo" }).click();
    await expect(page.getByRole("textbox", { name: "Series name" }).nth(1)).toHaveValue("Red");
    const [download] = await Promise.all([page.waitForEvent("download"), page.keyboard.press("ControlOrMeta+S")]);
    expect(download.suggestedFilename()).toBe("Umbrellas left on the night train.csv");
    const lines = (await textOf(download)).split("\r\n");
    expect(lines[0]).toBe("series,x,y");
    const rows = lines.slice(1).map((line) => line.split(","));
    expect(rows.slice(0, 2).map(([name, x]) => `${name} ${x}`)).toEqual(['"Black" 1925', '"Black" 1926']);
    near(rows.filter(([name]) => name === '"Black"').map(([, , y]) => Number(y)), black, 0.4);
    near(rows.filter(([name]) => name === '"Red"').map(([, , y]) => Number(y)), red, 0.4);
    await expect(page.locator(".k-toast")).toBeVisible();
    await settle(page);
    for (const part of [".stage-bar", ".panel", ".export"]) expect(await covers(page, ".k-toast", part), `the message covers ${part}`).toBe(false);
    await shoot(page, "charttrace-saved");

    await page.getByRole("combobox", { name: "Arrangement of the table" }).selectOption("columns");
    const wide = (await textOf(await saved(page, "Save CSV"))).split("\r\n");
    expect(wide[0]).toBe('x,"Black","Red"');
    expect(wide).toHaveLength(13);
    // A double click makes one file, not two.
    let files = 0;
    page.on("download", () => {
      files += 1;
    });
    await page.getByRole("button", { name: "Save CSV" }).dblclick();
    await page.waitForTimeout(600);
    expect(files).toBe(1);
    await page.getByRole("button", { name: "Copy", exact: true }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('x\t"Black"\t"Red"');
    expect(problems).toEqual([]);
  });

  test("the distance between points can be typed", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.getByRole("tab", { name: "Line" }).click();
    const step = page.getByRole("spinbutton", { name: "Distance between points" });
    const count = page.locator(".series-count");
    await expect(step).toHaveValue("1");
    await step.press("ControlOrMeta+a");
    await step.pressSequentially("0.5", { delay: 60 });
    await expect(step).toHaveValue("0.5");
    await expect(count).toHaveText("23 points");
    // Undo changes the field too, although it still has the focus.
    await page.keyboard.press("ControlOrMeta+z");
    await expect(step).toHaveValue("1");
    await expect(count).toHaveText("12 points");
    await step.press("ControlOrMeta+a");
    await step.pressSequentially("3");
    await expect(count).toHaveText("4 points");
    // Left empty, ChartTrace chooses the distance itself: the years that the line was drawn from. It says which one.
    await step.press("Backspace");
    await expect(step).toHaveValue("");
    await expect(step).toHaveAttribute("placeholder", "1");
    await expect(count).toHaveText("12 points");
  });

  test("points can be dragged, nudged, typed and removed", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    const value = () => page.locator(".points tbody tr").nth(4).locator("td").nth(1).textContent().then(Number);
    const before = await value();
    const from = await umbrellaAt(page, 1929, 92);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 6, from.y + 60, { steps: 5 });
    await page.mouse.up();
    expect(await value()).toBeLessThan(before - 10);
    await expect(page.locator(".points tr[data-selected]")).toHaveCount(1);
    await shoot(page, "charttrace-point-moved");
    const dragged = await value();
    await page.keyboard.press("Shift+ArrowUp");
    await expect.poll(value).toBeGreaterThan(dragged);
    await page.keyboard.press("ControlOrMeta+Z");
    await page.keyboard.press("ControlOrMeta+Z");
    await expect.poll(value).toBe(before);

    await page.getByRole("button", { name: "Point 5", exact: true }).click();
    for (const name of ["X", "Y"]) expect((await page.locator(".point-form").getByRole("textbox", { name }).boundingBox())?.width ?? 0, `room for ${name}`).toBeGreaterThan(90);
    const field = page.locator(".point-form").getByRole("textbox", { name: "Y" });
    await field.fill("77.5");
    await field.press("Enter");
    await expect.poll(value).toBeCloseTo(77.5, 0);
    await page.locator(".surface").focus();
    await page.keyboard.press("Delete");
    await expect(page.locator(".series-count")).toHaveText("11 points");
  });

  test("finds the axes of a picture and reads its line", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    const problems = watch(page);
    await openEditor(page);
    await page.locator("input[type=file]").setInputFiles(ownChart());
    await expect(note(page)).toContainText("Type in the values printed at the four pins", { timeout: 20_000 });
    await expect(page.locator(".pin")).toHaveCount(4);
    await settle(page);
    await shoot(page, "charttrace-axes-found");
    // The marks are two pixels wide: their middles stand at 81 to 681 across and at 41 to 321 down.
    for (const [name, text] of [["X₁", "0"], ["X₂", "600"], ["Y₁", "0"], ["Y₂", "280"]]) await page.getByRole("textbox", { name: `Value at ${name}` }).fill(text);
    await expect(page.locator(".trouble")).toHaveCount(0);
    await page.getByRole("radio", { name: "Line" }).check();
    const box = await page.locator(".sheet").boundingBox();
    if (!box) throw Error("no picture");
    await page.mouse.click(box.x + (300 * box.width) / 720, box.y + (wave(300) * box.height) / 400);
    await expect(note(page)).toContainText("points along the line");
    await page.getByText("JSON", { exact: true }).click();
    const [{ name, points }] = JSON.parse(await textOf(await saved(page, "Save JSON")));
    expect(name).toBe("Series 1");
    expect(points.length).toBeGreaterThan(20);
    for (const { x, y } of points) expect(Math.abs(y - (321 - wave(x + 81))), `at ${x}`).toBeLessThan(0.8);
    expect(problems).toEqual([]);
  });

  test("fills in the numbers of a chart from an office program", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    for (const kind of ["png", "jpeg"] as const) {
      await page.locator("input[type=file]").setInputFiles(await officeChart(page, kind));
      await expect(note(page), kind).toContainText("read their numbers", { timeout: 20_000 });
      const found = [];
      for (const name of ["X₁", "X₂", "Y₁", "Y₂"]) found.push(await page.getByRole("textbox", { name: `Value at ${name}` }).inputValue());
      expect(found, kind).toEqual(["2012", "2021", "0", "60"]);
      await settle(page);
      await shoot(page, `charttrace-office-${kind}`);
      await page.getByRole("radio", { name: "Line" }).check();
      const box = await page.locator(".sheet").boundingBox();
      if (!box) throw Error("no picture");
      await page.mouse.click(box.x + (350 * box.width) / 720, box.y + ((280.5 - 33 * 4) * box.height) / 330);
      await expect(note(page), kind).toContainText("points along the line");
      await page.getByText("JSON", { exact: true }).click();
      const [{ points }] = JSON.parse(await textOf(await saved(page, "Save JSON")));
      // One row for each year, as in the table that this chart was drawn from.
      expect(points.map(({ x }: { x: number }) => x), kind).toEqual(shares.map((_, index) => 2012 + index));
      near(points.map(({ y }: { y: number }) => y), shares, 0.35);
    }
  });

  test("a click finds out what it was meant for, and the grid is only read when somebody insists", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.locator("input[type=file]").setInputFiles(await officeChart(page, "png"));
    await expect(note(page)).toContainText("read their numbers", { timeout: 20_000 });
    // Nobody has chosen a tool yet. Between two lines of the grid there is nothing to read.
    await clickSheet(page, 200, 62);
    await expect(note(page)).toContainText("Nothing found here.");
    await expect(page.getByRole("radio", { name: "Axes" })).toBeChecked();
    await clickSheet(page, 200, 120);
    await expect(note(page)).toContainText("That looks like an axis or a line of the grid.");
    await expect(page.locator(".series-count")).toHaveText("0 points");
    await clickSheet(page, 350, 280.5 - 33 * 4);
    await expect(note(page)).toContainText("points along the line");
    await expect(page.getByRole("radio", { name: "Line" })).toBeChecked();
    await countSeries(page, 1);
    for (let time = 0; time < 2; time += 1) {
      await clickSheet(page, 200, 120);
      await expect(note(page)).toContainText(time ? "a part of the line runs along it" : "That looks like an axis or a line of the grid.");
    }
    await countSeries(page, 2);
    await expect(page.locator(".series-doubt")).toHaveCount(1);
    await page.getByRole("button", { name: "Undo" }).click();
    await page.getByRole("radio", { name: "Bars" }).check();
    await clickSheet(page, 200, 62);
    await expect(note(page)).toContainText("No bar found here.");
    await countSeries(page, 1);
    await page.getByText("JSON", { exact: true }).click();
    const [{ points }] = JSON.parse(await textOf(await saved(page, "Save JSON")));
    near(points.filter(({ x }: { x: number }) => Number.isInteger(x)).map(({ y }: { y: number }) => y), shares, 0.35);
  });

  test("asks what 6.000 means before anybody counts on it", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.locator("input[type=file]").setInputFiles(await officeChart(page, "png", { labels: ["0", "1.000", "2.000", "3.000", "4.000", "5.000", "6.000"] }));
    await expect(note(page)).toContainText("read their numbers", { timeout: 20_000 });
    // Beside a plain 0 these are thousands: the whole axis shows it.
    const top = page.getByRole("textbox", { name: "Value at Y₂" });
    await expect(top).toHaveValue(/^6[.,]?000$/);
    await clickSheet(page, 350, 280.5 - 33 * 4);
    await expect(note(page)).toContainText("points along the line");
    await page.getByRole("radio", { name: "Axes" }).check();
    // Somebody types what is printed there. Without an answer the numbers can be saved, but not without a warning.
    await top.fill("6.000");
    await expect(page.locator(".export-doubt")).toContainText("6.000 at Y₂ can mean");
    await settle(page);
    await shoot(page, "charttrace-question");
    await page.getByRole("button", { name: "It means 6000" }).click();
    await expect(page.locator(".export-doubt")).toHaveCount(0);
    await page.getByText("JSON", { exact: true }).click();
    const [{ points }] = JSON.parse(await textOf(await saved(page, "Save JSON")));
    near(points.filter(({ x }: { x: number }) => Number.isInteger(x)).map(({ y }: { y: number }) => y), shares.map((share) => share * 100), 35);
  });

  test("a photo taken at an angle is turned straight, and going back shows it as it was", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.locator("input[type=file]").setInputFiles(await officeChart(page, "png", { turn: 5 }));
    await expect(page.getByText(/^Turned the picture by (4\.[89]|5|5\.[12])°\.$/)).toBeVisible({ timeout: 20_000 });
    await expect(note(page)).toContainText("read their numbers");
    const found = [];
    for (const name of ["X₁", "X₂", "Y₁", "Y₂"]) found.push(await page.getByRole("textbox", { name: `Value at ${name}` }).inputValue());
    expect(found).toEqual(["2012", "2021", "0", "60"]);
    await settle(page);
    await shoot(page, "charttrace-straightened");
    const middle = await page.locator(".sheet canvas").evaluate((canvas: HTMLCanvasElement) => ({ x: canvas.width / 2, y: canvas.height / 2 }));
    await clickSheet(page, middle.x + 2 * (350 - 360), middle.y + 2 * (280.5 - 33 * 4 - 165));
    await expect(note(page)).toContainText("points along the line");
    await page.getByText("JSON", { exact: true }).click();
    const [{ points }] = JSON.parse(await textOf(await saved(page, "Save JSON")));
    near(points.filter(({ x }: { x: number }) => Number.isInteger(x)).map(({ y }: { y: number }) => y), shares, 0.7);
    for (let step = 0; step < 2; step += 1) await page.locator(".desk-undo").getByRole("button", { name: "Undo" }).click();
    await expect(page.locator(".stage-size")).toHaveText("1493 × 783 px");
  });

  test("a second line of the same colour beyond the pins leaves a warning", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    // Neither axes nor numbers: only a line on an empty page, and a second one of the same colour beside it.
    await page.locator("input[type=file]").setInputFiles(
      png(720, 400, (x, y) => {
        const away = Math.abs(y + 0.5 - wave(x + 0.5)) / Math.hypot(1, (70 / 60) * Math.cos((x + 0.5) / 60));
        const ink = (x >= 90 && x < 330) || (x >= 430 && x < 670) ? Math.min(1, Math.max(0, 2 - away)) : 0;
        return [255 - 225 * ink, 255 - 175 * ink, 255 - 55 * ink, 255];
      }, "bare.png"),
    );
    await expect(note(page)).toContainText("Put the four pins on the axes", { timeout: 20_000 });
    for (const [x, y] of [[150, 360], [300, 360], [140, 321], [140, 41]]) await clickSheet(page, x, y);
    await expect(page.locator(".pin")).toHaveCount(4);
    for (const [name, text] of [["X₁", "150"], ["X₂", "300"], ["Y₁", "0"], ["Y₂", "280"]]) await page.getByRole("textbox", { name: `Value at ${name}` }).fill(text);
    await expect(page.locator(".trouble")).toHaveCount(0);
    await page.getByRole("radio", { name: "Line" }).check();
    await clickSheet(page, 250, wave(250));
    await expect(note(page)).toHaveAttribute("data-tone", "doubt");
    await expect(note(page)).toContainText("It is not known where this chart ends, and there is more of this colour beyond the pins.");
    await expect(page.locator(".series-doubt")).toHaveCount(1);
    await expect(page.locator(".export-doubt")).toContainText("beyond the pins");
    await settle(page);
    await shoot(page, "charttrace-beyond");
    const rows = (await textOf(await saved(page, "Save CSV"))).trim().split("\r\n").slice(1).map((line) => line.split(",").map(Number));
    expect(rows.length).toBeGreaterThan(5);
    for (const [x, y] of rows) expect(Math.abs(y - (321 - wave(x))), `at ${x}`).toBeLessThan(0.8);
  });

  test("names are pasted once and then stand at every series", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.locator("input[type=file]").setInputFiles(await columnChart(page));
    await expect(note(page)).toContainText("counted from 1 to 5", { timeout: 20_000 });
    const names = ["North", "South", "West", "East", "Centre"];
    await page.getByRole("textbox", { name: "Names on the X axis" }).fill(names.join("\t"));
    await settle(page);
    await shoot(page, "charttrace-names");
    await page.getByRole("radio", { name: "Bars" }).check();
    for (const x of [115, 142]) {
      await clickSheet(page, x, 230);
      await expect(note(page)).toContainText("Measured 5 bars.");
    }
    const table = async () => (await textOf(await saved(page, "Save CSV"))).trim().split("\r\n").slice(1).map((line) => line.split(","));
    expect((await table()).map(([, name]) => name)).toEqual([...names, ...names].map((name) => `"${name}"`));
    near((await table()).map((cells) => Number(cells[2])), [...regions["#ed7d31"], ...regions["#a5a5a5"]], 0.2);
    // One of them is put right in the table, for both series at once.
    await page.getByRole("button", { name: "Point 2", exact: true }).click();
    await page.getByRole("textbox", { name: "Name", exact: true }).fill("Far South");
    await page.keyboard.press("Enter");
    await page.getByRole("combobox", { name: "Arrangement of the table" }).selectOption("columns");
    const wide = await table();
    expect(wide.map(([name]) => name)).toEqual(['"North"', '"Far South"', '"West"', '"East"', '"Centre"']);
    near(wide.map((cells) => Number(cells[1])), regions["#ed7d31"], 0.2);
  });

  test("reads the columns of a spreadsheet, and says that one is missing until somebody has looked", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await readColumns(page, (x, y) => page.mouse.click(x, y), "charttrace-doubt");
  });

  test("reads stacked columns by the length of their parts", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await readStack(page, (x, y) => page.mouse.click(x, y), "charttrace-stacked");
  });

  test("finds the axes of every sample and reads the numbers beside them", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    for (const [title, values] of [
      ["Hats lost to the wind on Brinmouth Pier", ["1894", "1912", "0", "500"]],
      ["Umbrellas left on the night train", ["1925", "1936", "0", "120"]],
      ["Length of beard and length of sermon", ["0", "20", "0", "60"]],
      ["Rabbits on the vicarage lawn", ["1962", "1972", "1", "10000"]],
      ["Weight of the post office cat", ["1931", "1934", "6", "18"]],
    ] as const) {
      await page.getByRole("button", { name: "Samples" }).click();
      await page.getByRole("button", { name: title }).click();
      await expect(page.locator(".title-field")).toHaveAttribute("placeholder", title);
      await expect(note(page)).toContainText("read");
      // Only among the sermons a dot is hidden. Everywhere else a warning would be for nothing.
      await expect(page.locator(".series-doubt"), title).toHaveCount(title.startsWith("Length") ? 1 : 0);
      await page.getByRole("radio", { name: "Axes" }).check();
      // Without the values: they have to come from the picture.
      for (const name of ["X₁", "X₂", "Y₁", "Y₂"]) await page.getByRole("textbox", { name: `Value at ${name}` }).fill("");
      await page.getByRole("button", { name: "Find the axes" }).click();
      await expect(note(page), title).toContainText("read their numbers", { timeout: 20_000 });
      const found = [];
      for (const name of ["X₁", "X₂", "Y₁", "Y₂"]) found.push(await page.getByRole("textbox", { name: `Value at ${name}` }).inputValue());
      expect(found, title).toEqual(values);
      expect(await page.getByRole("checkbox", { name: "Logarithmic Y axis" }).isChecked(), title).toBe(title.startsWith("Rabbits"));
    }
  });

  test("an axis can carry dates", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.getByRole("button", { name: "Samples" }).click();
    await page.getByRole("button", { name: "Weight of the post office cat" }).click();
    await expect(page.locator(".series-count")).toHaveText("37 points");
    await expect(page.locator(".points tbody tr").nth(7)).toContainText("1931-08-01");
    const lines = (await textOf(await saved(page, "Save CSV"))).split("\r\n").map((line) => line.split(","));
    const table = new Map(lines.slice(1).map((line) => [line.at(-2), Number(line.at(-1))]));
    expect(table.size).toBe(37);
    for (const [day, weight] of [["1931-01-01", 8.4], ["1931-08-01", 8.7], ["1932-03-01", 11.9], ["1933-12-01", 17], ["1934-01-01", 17.8]] as const) expect(Math.abs((table.get(day) ?? 0) - weight), day).toBeLessThan(0.12);
    await settle(page);
    await shoot(page, "charttrace-dates");

    // The same line by quarters, and its trend in pounds a year.
    await page.getByRole("tab", { name: "Line" }).click();
    await page.getByRole("combobox", { name: "Distance between points" }).selectOption("Quarter");
    await expect(page.locator(".series-count")).toHaveText("13 points");
    await page.getByRole("tab", { name: "Curve" }).click();
    await expect(page.locator(".equation")).toContainText("x = years since 1931-01-01");
    await expect(page.locator(".equation")).toContainText(/^y = [23]\.\d+x \+ [89]/);
    await page.getByRole("textbox", { name: "Value of the curve at X" }).fill("Jul 1932");
    await expect(page.locator(".predict output")).toHaveText(/^y = 1[23]/);
    await shoot(page, "charttrace-dates-curve");

    // Typed at the pins, in whatever way.
    await page.getByRole("radio", { name: "Axes" }).check();
    await page.getByRole("textbox", { name: "Value at X₁" }).fill("3/4/1931");
    await expect(page.locator(".trouble")).toContainText("dates such as 2024-03-31");
    await page.getByRole("textbox", { name: "Value at X₁" }).fill("Jan 1931");
    await expect(page.locator(".trouble")).toHaveCount(0);
  });

  test("a picture that arrives while the sample is being read stays on the table", async ({ page }) => {
    // Slow fonts hold back the sample.
    await page.route("**/*.woff2", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1800));
      await route.continue();
    });
    await page.goto("/editor/", { waitUntil: "domcontentloaded" });
    await expect(note(page)).toContainText("Reading Umbrellas");
    await page.locator("input[type=file]").setInputFiles(ownChart());
    await expect(page.getByText("720 × 400 px")).toBeVisible();
    await page.waitForTimeout(3500);
    await expect(page.getByText("720 × 400 px")).toBeVisible();
    await expect(page.locator(".pin")).toHaveCount(4);
  });

  test("a picture from another app is on the table, not the sample", async ({ page, context, baseURL }) => {
    await page.goto(new URL("/privacy/", baseURL).href.replace(`//${new URL(baseURL ?? "").hostname}`, "//seedmill.localhost"));
    const chart = ownChart();
    const [opened] = await Promise.all([
      context.waitForEvent("page"),
      page.evaluate(
        ({ address, name, type, data }) => {
          const token = crypto.randomUUID();
          const file = new File([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], name, { type });
          const tab = window.open(`${address}?receive=seedmill.${token}`, "_blank");
          window.addEventListener("message", (event) => {
            if (event.source === tab && event.data?.token === token && event.data.loadout === "ready") tab?.postMessage({ loadout: "files", token, files: [file] }, new URL(address).origin);
          });
        },
        { address: new URL("/editor/", baseURL).href, name: chart.name, type: chart.mimeType, data: chart.buffer.toString("base64") },
      ),
    ]);
    await expect(opened.getByText("720 × 400 px")).toBeVisible({ timeout: 20_000 });
    await opened.waitForTimeout(2500);
    await expect(opened.getByText("720 × 400 px")).toBeVisible();
    await expect(note(opened)).toContainText("Type in the values");
  });

  test("says what is wrong with a file or a click", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.locator("input[type=file]").setInputFiles({ name: "holiday.png", mimeType: "image/png", buffer: Buffer.from("not a picture") });
    await expect(page.getByText("Unable to open this file.")).toBeVisible();
    await shoot(page, "charttrace-bad-file");
    await expect(page.locator(".series-count")).toHaveText("12 points");
    await page.locator("input[type=file]").setInputFiles({ name: "old.charttrace", mimeType: "application/json", buffer: Buffer.from('{"app":"other"}') });
    await expect(page.getByText("This is not a ChartTrace project.")).toBeVisible();
    const empty = await umbrellaAt(page, 1926.5, 110);
    await page.mouse.click(empty.x, empty.y);
    await expect(note(page)).toContainText("No line found here");
    await shoot(page, "charttrace-no-line");
  });

  test("keeps the work, also as a project file", async ({ page, browser, baseURL }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.locator("input[type=file]").setInputFiles(ownChart());
    await expect(note(page)).toContainText("Type in the values", { timeout: 20_000 });
    await page.getByRole("textbox", { name: "Value at X₂" }).fill("600");
    await page.getByRole("textbox", { name: "Title" }).fill("Tides at Low Wick");
    await page.getByRole("button", { name: "Project" }).click();
    await expect(page.locator("#project")).toContainText("Kept in this browser at");
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Title" })).toHaveValue("Tides at Low Wick");
    await expect(page.locator(".sheet-pixels canvas")).toBeVisible();
    await expect(page.locator(".pin")).toHaveCount(4);
    await expect(page.getByText("720 × 400 px")).toBeVisible();

    await page.getByRole("button", { name: "Project" }).click();
    const download = await saved(page, "Save project");
    expect(download.suggestedFilename()).toBe("Tides at Low Wick.charttrace");
    const project = await textOf(download);
    const elsewhere = await browser.newContext({ baseURL, viewport: sizes.desktop, serviceWorkers: "block" });
    const other = await elsewhere.newPage();
    await openEditor(other);
    await other.locator("input[type=file]").setInputFiles({ name: "tides.charttrace", mimeType: "application/json", buffer: Buffer.from(project) });
    await expect(other.getByRole("textbox", { name: "Title" })).toHaveValue("Tides at Low Wick");
    await expect(other.getByText("720 × 400 px")).toBeVisible();
    // Undo leads back to what was open before.
    await other.getByRole("button", { name: "Undo" }).click();
    await expect(other.getByRole("textbox", { name: "Title" })).toHaveValue("");
    await expect(other.getByText("1280 × 880 px")).toBeVisible();
    await elsewhere.close();
  });

  test("checks the reading and fits a curve", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.getByRole("tab", { name: "Check" }).click();
    await expect(page.getByText("One pixel is worth")).toBeVisible();
    await page.getByRole("button", { name: "Tracing paper" }).click();
    await page.waitForTimeout(200);
    await shoot(page, "charttrace-check");
    await page.getByRole("tab", { name: "Curve" }).click();
    await page.getByRole("combobox", { name: "Curve" }).selectOption("polynomial");
    await expect(page.locator(".equation")).toContainText("t²");
    await expect(page.locator(".equation")).toContainText("t = x − 1925");
    await page.getByRole("textbox", { name: "Value of the curve at X" }).fill("1930");
    await expect(page.locator(".predict output")).toHaveText(/^y = 9\d/);
    await page.getByRole("button", { name: "Tracing paper" }).click();
    await shoot(page, "charttrace-curve");
  });

  test("reads bars and dots from the samples", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.getByRole("button", { name: "Samples" }).click();
    await page.waitForTimeout(600);
    await shoot(page, "charttrace-samples");
    await page.getByRole("button", { name: "Biscuits eaten at council meetings" }).click();
    await expect(page.locator(".points tbody tr")).toHaveCount(12);
    await expect(page.locator(".points tbody tr").first()).toContainText("Jan");
    // All bars have their names, so it does not matter that they stand beside the numbers below them.
    await expect(page.locator(".series-doubt")).toHaveCount(0);
    await settle(page);
    await shoot(page, "charttrace-bars");
    await page.getByRole("button", { name: "Samples" }).click();
    await page.getByRole("button", { name: "Length of beard and length of sermon" }).click();
    // One of the 38 dots is hidden behind others. Every other one has to be found, and the missing one leaves a warning.
    await expect(page.locator(".series-count")).toHaveText("37 points");
    await expect(note(page)).toHaveAttribute("data-tone", "doubt");
    await expect(note(page)).toContainText("Some dots touch or cover each other.");
    await expect(page.locator(".export-doubt")).toContainText("Count them in the picture.");
    await settle(page);
    await shoot(page, "charttrace-dots");
    await page.getByRole("button", { name: "Samples" }).click();
    await page.getByRole("button", { name: "Rabbits on the vicarage lawn" }).click();
    await expect(page.locator(".series-count")).toHaveText("11 points");
    await page.getByRole("radio", { name: "Axes" }).check();
    await expect(page.getByRole("checkbox", { name: "Logarithmic Y axis" })).toBeChecked();
    await settle(page);
    await shoot(page, "charttrace-axes");
  });

  test("works with the keyboard alone", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    const surface = page.getByRole("application");
    await surface.focus();
    // From the middle of the picture down to the red line.
    for (const key of ["Shift+ArrowDown", "Shift+ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown", "ArrowDown"]) await page.keyboard.press(key);
    await page.keyboard.press("Enter");
    await expect(page.locator(".series li")).toHaveCount(2);
    await expect(note(page)).toContainText("Read 12 points");
    await page.getByRole("radio", { name: "Axes" }).check();
    const pin = page.getByRole("button", { name: "X₁ 1925", exact: true });
    const before = await pin.boundingBox();
    await pin.focus();
    await page.keyboard.press("Shift+ArrowRight");
    const after = await pin.boundingBox();
    expect((after?.x ?? 0) - (before?.x ?? 0)).toBeGreaterThan(3);
  });

  test("the keys of the picture stand in the list and work before it is clicked", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.locator("body").press("Shift+?");
    const list = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    await expect(list.getByRole("heading", { name: "On the picture" })).toBeVisible();
    await expect(list).toContainText("Click at the crosshair");
    await settle(page, 400);
    await shoot(page, "charttrace-keys");
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    // Enter without a crosshair only brings it out.
    await expect(page.locator(".cross")).toBeHidden();
    await page.keyboard.press("Enter");
    await expect(page.locator(".cross")).toBeVisible();
    await expect(page.getByRole("application")).toBeFocused();
    await expect(page.locator(".series li")).toHaveCount(1);
    const size = page.locator(".zoom output");
    const whole = (await size.textContent()) ?? "";
    await page.keyboard.press("+");
    await expect(size).not.toHaveText(whole);
    await page.keyboard.press("0");
    await expect(size).toHaveText(whole);
    // Between the table and the picture nothing has to be clicked: the arrow keys find the picture by themselves.
    await openEditor(page);
    await page.keyboard.press("ArrowRight");
    await expect(page.locator(".cross")).toBeVisible();
    await expect(page.getByRole("application")).toBeFocused();
    // But they stay with whatever has the focus.
    const tool = page.getByRole("radio", { name: "Line" });
    await tool.focus();
    await page.keyboard.press("ArrowDown");
    await expect(page.getByRole("radio", { name: "Bars" })).toBeChecked();
    await expect(page.getByRole("application")).not.toBeFocused();
  });

  for (const theme of ["light", "dark"] as const) {
    test(`every panel is accessible in ${theme}`, async ({ page }) => {
      test.slow();
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      const serious = async () => {
        const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
        return violations.filter(({ impact }) => impact === "serious" || impact === "critical").map((found) => `${found.id}: ${found.nodes[0]?.target.join(" ")} ${found.nodes[0]?.any[0]?.message ?? ""}`);
      };
      for (const size of ["desktop", "phone"] as const) {
        await page.setViewportSize(sizes[size]);
        await openEditor(page);
        for (const name of ["Line", "Check", "Curve"]) {
          await page.getByRole("tab", { name }).click();
          expect(await serious(), `${name}, ${size}`).toEqual([]);
        }
        for (const name of ["Samples", "Project"]) {
          await page.getByRole("button", { name }).click();
          expect(await serious(), `${name}, ${size}`).toEqual([]);
          if (size === "phone") await shoot(page, `charttrace-phone-${name.toLowerCase()}-${theme}`);
          await page.keyboard.press("Escape");
        }
        await page.getByRole("radio", { name: "Axes" }).check();
        expect(await serious(), `Axes, ${size}`).toEqual([]);
        if (size === "desktop") await shoot(page, `charttrace-axes-${theme}`);
        await page.getByRole("radio", { name: "Line" }).check();
        await page.getByRole("tab", { name: "Numbers" }).click();
      }
    });
  }
});

test.describe("where numbers have a comma", () => {
  test.use({ locale: "de-DE", viewport: sizes.desktop });

  test("the table is written the way spreadsheets there expect it", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("loadout.language", "en"));
    await openEditor(page);
    const german = (await textOf(await saved(page, "Save CSV"))).split("\r\n");
    expect(german[0]).toBe("series;x;y");
    expect(german[1]).toMatch(/^"Black";1925;\d/);
    expect(german.slice(1).join("\n")).toMatch(/;\d+,\d+$/m);
    expect(german.join("")).not.toContain(".");
    near(german.slice(1).map((line) => Number(line.split(";")[2].replace(",", "."))), black, 0.4);
    await page.getByRole("combobox", { name: "Decimals" }).selectOption("point");
    const plain = (await textOf(await saved(page, "Save CSV"))).split("\r\n");
    expect(plain[0]).toBe("series,x,y");
    near(plain.slice(1).map((line) => Number(line.split(",")[2])), black, 0.4);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: sizes.phone, hasTouch: true, isMobile: true });

  test("reads a line, shows every panel and saves", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    const sheet = await page.locator(".sheet").boundingBox();
    const place = await umbrellaAt(page, 1926.5, 26.5);
    await page.touchscreen.tap(place.x, place.y);
    await expect(note(page)).toContainText("Read 12 points");
    // What is said above the picture is longer now. The picture stays where it is.
    expect(await page.locator(".sheet").boundingBox()).toEqual(sheet);
    expect(await rowsInSight(page)).toBeGreaterThanOrEqual(1);
    await shoot(page, "charttrace-phone-numbers");
    await page.getByRole("button", { name: "Small picture" }).tap();
    await settle(page);
    expect(await rowsInSight(page)).toBeGreaterThanOrEqual(4);
    await shoot(page, "charttrace-phone-small");
    await page.getByRole("button", { name: "Small picture" }).tap();
    await countSeries(page, 2);
    await page.getByRole("button", { name: "All series" }).tap();
    await expect(page.locator(".series li")).toHaveCount(2);
    await shoot(page, "charttrace-phone-series");
    await page.getByRole("button", { name: "All series" }).tap();
    await expect(page.locator(".series li")).toHaveCount(1);
    for (const name of ["Line", "Check", "Curve"]) {
      await page.getByRole("tab", { name }).tap();
      expect(await overflow(page)).toEqual([]);
      await page.waitForTimeout(150);
      await shoot(page, `charttrace-phone-${name.toLowerCase()}`);
    }
    await page.getByRole("radio", { name: "Axes" }).check();
    await expect(page.locator(".pin")).toHaveCount(4);
    await shoot(page, "charttrace-phone-axes");
    const lines = (await textOf(await saved(page, "Save CSV"))).split("\r\n");
    near(lines.slice(13).map((line) => Number(line.split(",")[2])), red, 0.4);
    await settle(page);
    expect(await covers(page, ".k-toast", ".export")).toBe(false);
    await shoot(page, "charttrace-phone-saved");
    expect(problems).toEqual([]);
  });

  test("a doubt about the columns of a spreadsheet can be read and settled", async ({ page }) => {
    await readColumns(page, (x, y) => page.touchscreen.tap(x, y), "charttrace-phone-doubt");
  });

  test("stacked columns say what their values mean", async ({ page }) => {
    await readStack(page, (x, y) => page.touchscreen.tap(x, y), "charttrace-phone-stacked");
  });

  test("a finger beside a line means the line", async ({ page }) => {
    await openEditor(page);
    const place = await umbrellaAt(page, 1926.5, 26.5);
    // Ten pixels on the screen are more than thirty in the picture.
    await page.touchscreen.tap(place.x, place.y + 10);
    await expect(note(page)).toContainText("Read 12 points");
    await countSeries(page, 2);
    const lines = (await textOf(await saved(page, "Save CSV"))).split("\r\n");
    near(lines.slice(13).map((line) => Number(line.split(",")[2])), red, 0.4);
  });

  test("the first screen has its size before the scripts arrive", async ({ browser, baseURL }) => {
    const places: number[] = [];
    for (const javaScriptEnabled of [false, true]) {
      const context = await browser.newContext({ baseURL, viewport: sizes.phone, javaScriptEnabled, serviceWorkers: "block" });
      const page = await context.newPage();
      if (javaScriptEnabled) await openHome(page);
      else await page.goto("/");
      await expect(page.locator(".redrawn").filter({ visible: true })).toHaveCount(1);
      await expect(page.locator(".print .sketch").filter({ visible: true })).toHaveCount(1);
      places.push(...(await Promise.all([".print", ".hero-side", ".drawer"].map(async (part) => Math.round((await page.locator(part).boundingBox())?.y ?? 0)))));
      if (!javaScriptEnabled) await shoot(page, "charttrace-phone-no-scripts");
      await context.close();
    }
    const [before, after] = [places.slice(0, 3), places.slice(3)];
    for (const [index, place] of before.entries()) expect(Math.abs(place - after[index]), `${before} and ${after}`).toBeLessThan(3);
  });

  test("the loupe follows a finger along the line", async ({ page }) => {
    await openHome(page);
    const box = await page.locator(".print").boundingBox();
    if (!box) throw Error("no print");
    // A finger moves along the lower edge, where it hides nothing. The loupe stays on the line.
    const client = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", x: number) => client.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: box.y + box.height * 0.8 }] });
    const [from, to] = [box.x + (32 / 352) * box.width, box.x + (336 / 352) * box.width];
    await touch("touchStart", from);
    for (let step = 0; step <= 76; step += 1) await touch("touchMove", from + ((to - from) * step) / 76);
    await touch("touchEnd", to);
    await expect(page.locator(".verdict")).toContainText("hats off on average");
    near(await readings(page), hats, 2);
    // At the last year half of the loupe is outside of the screen. The page must not grow by that.
    expect(await overflow(page)).toEqual([]);
    await shoot(page, "charttrace-phone-home-read");
  });
});

test.describe("without a connection", () => {
  test.use({ serviceWorkers: "allow" });
  test("still reads a chart in the background", async ({ page, context }) => {
    await page.goto("/editor/");
    await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", undefined, { timeout: 50_000 });
    await context.setOffline(true);
    await openEditor(page);
    const place = await umbrellaAt(page, 1926.5, 26.5);
    await page.mouse.click(place.x, place.y);
    await expect(note(page)).toContainText("Read 12 points along the line");
    // Not by the page itself, which would stand still meanwhile.
    expect(page.workers()).toHaveLength(1);
  });
});

test("work that was changed in two tabs is not lost", async ({ page }) => {
  const name = (tab: Page) => tab.getByRole("textbox", { name: "Series name" }).first();
  await openEditor(page);
  const second = await page.context().newPage();
  await openEditor(second);
  await second.waitForTimeout(1300);
  await name(page).fill("First tab");
  await page.waitForTimeout(1300);
  await name(second).fill("Second tab");
  await second.waitForTimeout(1300);
  await second.close();
  // The next visit begins with the later one and offers the other.
  await openEditor(page);
  await expect(name(page)).toHaveValue("Second tab");
  await page.getByRole("button", { name: "Show the other one" }).click();
  await expect(name(page)).toHaveValue("First tab");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(name(page)).toHaveValue("Second tab");
  // Clearing leaves neither of them behind.
  await page.waitForTimeout(1300);
  await page.goto("/privacy/");
  await page.getByRole("button", { name: "Clear saved work" }).click();
  await expect(page.getByText("There is no saved chart in this browser.")).toBeVisible();
  await page.goto("/editor/");
  await expect(note(page)).toContainText("One series has been read");
  await expect(page.getByRole("button", { name: "Show the other one" })).toHaveCount(0);
});

test("the saved work can be cleared", async ({ page }) => {
  await openEditor(page);
  await page.waitForTimeout(1200);
  await page.goto("/privacy/");
  await expect(page.getByText(/^A chart is saved in this browser/)).toBeVisible();
  await page.getByRole("button", { name: "Clear saved work" }).click();
  await expect(page.getByText("There is no saved chart in this browser.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Clear saved work" })).toBeDisabled();
});

/** Every text on the page, two fifths longer, as if it were in another language. */
async function longerWords(page: Page): Promise<Record<string, string>> {
  const texts = await page.evaluate(() => {
    const found = new Set<string>();
    const add = (text: string | null) => found.add((text ?? "").replace(/\s+/g, " ").trim());
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) add(node.nodeValue);
    for (const one of document.querySelectorAll("[aria-label], [title], [placeholder]")) for (const name of ["aria-label", "title", "placeholder"]) add(one.getAttribute(name));
    return [...found];
  });
  const longer = (text: string) => text.replace(/\p{L}{4,}/gu, (word) => word + word.slice(-Math.ceil(word.length * 0.4)));
  return Object.fromEntries(texts.filter((text) => /\p{L}{4,}/u.test(text)).map((text) => [text, longer(text)]));
}

test("longer languages and other screens have room", async ({ page }) => {
  test.slow();
  const words: Record<string, string> = {};
  for (const route of ["/", "/guide/", "/faq/", "/privacy/"]) {
    await page.goto(route);
    await settle(page);
    Object.assign(words, await longerWords(page));
  }
  await openEditor(page);
  Object.assign(words, await longerWords(page));
  for (const name of ["Line", "Check", "Curve"]) {
    await page.getByRole("tab", { name }).click();
    Object.assign(words, await longerWords(page));
  }
  await page.getByRole("radio", { name: "Axes" }).check();
  Object.assign(words, await longerWords(page));
  await page.route("**/locales/de.json*", (route) => route.fulfill({ json: words }));
  const wide: string[] = [];
  const look = async (name: string, shot?: string) => {
    await page.waitForTimeout(150);
    for (const found of await overflow(page)) wide.push(`${name}: ${found}`);
    if (shot) await shoot(page, shot);
  };
  for (const [name, width, height] of [["small", 360, 740], ["tall", 768, 1024], ["low", 1280, 720], ["wide", 1024, 768]] as const) {
    await page.setViewportSize({ width, height });
    for (const [route, title] of [["/", "home"], ["/guide/", "guide"]] as const) {
      await page.goto(`${route}?lang=de`);
      await page.waitForFunction(() => document.documentElement.lang === "de");
      await settle(page);
      await look(`${title} ${name}`, route === "/" ? `charttrace-long-home-${name}` : undefined);
    }
    await page.goto("/editor/?lang=de");
    await expect(page.locator(".series-count").first()).toBeVisible();
    await settle(page);
    for (const index of [0, 1, 2, 3]) {
      await page.getByRole("tab").nth(index).click();
      await look(`editor ${name} ${index}`, index === 3 || (index === 0 && name === "small") ? `charttrace-long-editor-${name}-${index}` : undefined);
    }
    await page.locator(".rail input").first().check();
    await look(`axes ${name}`, name === "low" ? "charttrace-long-axes" : undefined);
  }
  expect(wide).toEqual([]);
});

test("reads from right to left", async ({ page }) => {
  // The old prints are written on a canvas, which does not know by itself which way Arabic runs.
  await page.addInitScript(() => {
    const written: [text: string, way: string][] = [];
    Object.assign(window, { written });
    const { fillText } = CanvasRenderingContext2D.prototype;
    CanvasRenderingContext2D.prototype.fillText = function (...all) {
      written.push([String(all[0]), this.direction]);
      return fillText.apply(this, all);
    };
  });
  for (const size of ["desktop", "phone"] as const) {
    await page.setViewportSize(sizes[size]);
    for (const [route, name] of [["/", "home"], ["/editor/", "editor"]] as const) {
      await page.goto(`${route}?lang=ar`);
      await page.waitForFunction(() => document.documentElement.dir === "rtl");
      if (route === "/editor/") await expect(page.locator(".points tbody tr")).toHaveCount(12);
      await settle(page);
      expect(await overflow(page), `${name} ${size}`).toEqual([]);
      const ways = await page.evaluate(() => (window as unknown as { written: [string, string][] }).written.flatMap(([text, way]) => (/[\u0600-\u06ff]/.test(text) ? [way] : [])));
      expect([...new Set(ways)], `words on the prints, ${name} ${size}`).toEqual(["rtl"]);
      await shoot(page, `charttrace-ar-${name}-${size}`);
    }
  }
});
