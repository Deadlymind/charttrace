import { expect, test } from "vitest";
import { drawBox, sheet } from "./drawing";
import { findAxes, greyOf } from "./frame";
import { findLaw, readLabels } from "./labels";
import { panelOf } from "./panel";
import { type Glyph, glyphCells, numbersIn, readWord, signsOf } from "./signs";
import { suggestAxes } from "./suggest";
import type { Pixels, Rgb } from "./types";

// Signs on a grid of 3 × 5 stand in for a typeface. Like its models, the per cent sign is wider and falls into three pieces.
const shapes: Record<string, string> = { "%": "11001001100100000100000100110010011", $: "011110011011110", "0": "111101101101111", "1": "110010010010111", "2": "111001111100111", "3": "111001011001111", "4": "101101111001001", "5": "111100111001111", "6": "111100111101111", "7": "111001010010010", "8": "111101111101111", "9": "111101111001111" };
const unit = 3;
const wideOf = (sign: string) => (".,".includes(sign) ? 1 : shapes[sign] ? shapes[sign].length / 5 : 3);
/** Writes a text around a place, or to the left (-1) or to the right (1) of it. */
function write(pixels: Pixels, text: string, at: number, top: number, { side = 0, gap = 3, ink = [30, 30, 34] as Rgb } = {}) {
  const widths = [...text].map((sign) => wideOf(sign) * unit + gap);
  const width = widths.reduce((sum, one) => sum + one, 0) - gap;
  let x = Math.round(side < 0 ? at - width : side > 0 ? at : at - width / 2);
  [...text].forEach((sign, index) => {
    if (sign === ".") drawBox(pixels, x, top + 4 * unit, x + unit, top + 5 * unit, ink);
    else if (sign === ",") drawBox(pixels, x, top + 4 * unit, x + unit, top + 6 * unit, ink);
    else if (sign === "-") drawBox(pixels, x, top + 2 * unit, x + 3 * unit, top + 3 * unit, ink);
    else [...shapes[sign]].forEach((on, cell) => on === "1" && drawBox(pixels, x + (cell % wideOf(sign)) * unit, top + Math.floor(cell / wideOf(sign)) * unit, x + ((cell % wideOf(sign)) + 1) * unit, top + (Math.floor(cell / wideOf(sign)) + 1) * unit, ink));
    x += widths[index];
  });
}
const glyphs: Glyph[] = Object.entries(shapes).map(([sign, shape]) => ({
  sign,
  aspect: wideOf(sign) / 5,
  cells: glyphCells({ left: 0, top: 0, right: wideOf(sign) * unit, bottom: 5 * unit }, (x, y) => Number(shape[Math.min(4, Math.floor(y / unit)) * wideOf(sign) + Math.min(wideOf(sign) - 1, Math.floor(x / unit))])),
}));

/** A chart with a full grid, the numbers of X below its lines and those of Y beside them. */
function chart(x: string[], y: string[]): Pixels {
  const pixels = sheet(900, 520);
  x.forEach((text, index) => {
    const at = 100 + (index * 720) / (x.length - 1);
    drawBox(pixels, at - 0.5, 40, at + 0.5, 440, [226, 230, 238]);
    write(pixels, text, at, 454);
  });
  y.forEach((text, index) => {
    const at = 440 - (index * 400) / (y.length - 1);
    drawBox(pixels, 100, at - 0.5, 820, at + 0.5, [226, 230, 238]);
    write(pixels, text, 60, Math.round(at - 2.5 * unit));
  });
  return pixels;
}
const read = (pixels: Pixels) => {
  const axes = findAxes(pixels);
  if (!axes) throw Error("no axes");
  const page = { grey: greyOf(pixels), width: pixels.width, height: pixels.height };
  return { x: readLabels(page, axes, glyphs, "x"), y: readLabels(page, axes, glyphs, "y") };
};

test("reads the numbers on both axes", () => {
  const { x, y } = read(chart(["1890", "1895", "1900", "1905", "1910"], ["-20", "0", "20", "40", "60"]));
  expect(x).toMatchObject({ from: "1890", to: "1910", log: false, agree: 5, words: 5, far: false });
  expect(y).toMatchObject({ from: "-20", to: "60", log: false, agree: 5, words: 5, far: false });
});

test("reads decimals, and notices a logarithmic axis", () => {
  const { x, y } = read(chart(["0.0", "0.5", "1.0", "1.5", "2.0"], ["1", "10", "100", "1000"]));
  expect(x).toMatchObject({ from: "0.0", to: "2.0", log: false, agree: 5 });
  expect(y).toMatchObject({ from: "1", to: "1000", log: true, agree: 4 });
});

test("a number that does not fit the others is left out", () => {
  const { x } = read(chart(["1", "2", "3", "4", "8"], ["0", "1", "2"]));
  expect(x).toMatchObject({ from: "1", to: "4", agree: 4, words: 5 });
  expect(x?.at.map(Math.round)).toEqual([100, 640]);
});

test("units and thousands", () => {
  const { x, y } = read(chart(["$5", "$10", "$15", "$20"], ["0%", "25%", "50%", "75%", "100%"]));
  expect(x).toMatchObject({ from: "5", to: "20", agree: 4 });
  expect(y).toMatchObject({ from: "0", to: "100", agree: 5 });
  expect(read(chart(["0", "1", "2"], ["0", "2,000", "4,000", "6,000"])).y).toMatchObject({ from: "0", to: "6000" });
});

test("one text can be more than one number, the likely one first", () => {
  const values = (text: string) => numbersIn(text).map(({ value }) => value);
  expect([values("14"), values("0.25"), values("1.5M"), values("20k"), values("-3%"), values("$-7")]).toEqual([[14], [0.25], [1500000], [20000], [-3], [-7]]);
  expect([values("2,000"), values("2.000"), values("1.250"), values("0.125"), values("1,234,567.8")]).toEqual([[2000, 2], [2000, 2], [1.25, 1250], [0.125], [1234567.8]]);
  expect([values("1.2.3"), values("%"), values("5%5"), values("")]).toEqual([[], [], [], []]);
});

test("touching digits are cut apart, and the dot inside a zero belongs to it", () => {
  const pixels = sheet(200, 60);
  write(pixels, "250", 100, 20, { gap: 0 });
  const inkAt = (x: number, y: number) => (255 - pixels.data[(y * 200 + x) * 4]) / 225;
  expect(readWord([{ left: 87, top: 20, right: 114, bottom: 35 }], inkAt, glyphs)[0]).toMatchObject({ text: "250", value: 250 });
  const zero = { left: 10, top: 10, right: 19, bottom: 25 };
  const point = { left: 21, top: 22, right: 24, bottom: 25 };
  expect(signsOf([zero, { left: 13, top: 16, right: 16, bottom: 19 }, point])).toEqual([zero, point]);
});

test("numbers without marks of their own, as below the columns of a spreadsheet", () => {
  const pixels = sheet(900, 520);
  for (let y = 40; y <= 440; y += 100) drawBox(pixels, 100, y - 0.5, 820, y + 0.5, [217, 217, 217]);
  ["2016", "2017", "2018", "2019", "2020", "2021"].forEach((text, index) => write(pixels, text, 160 + index * 120, 454));
  ["40", "30", "20", "10", "0"].forEach((text, index) => write(pixels, text, 90, 33 + index * 100, { side: -1 }));
  const { x, y } = read(pixels);
  expect(x).toMatchObject({ from: "2016", to: "2021", agree: 6 });
  expect(Math.abs((x?.at[0] ?? 0) - 160) + Math.abs((x?.at[1] ?? 0) - 760)).toBeLessThan(1.5);
  expect(y).toMatchObject({ from: "0", to: "40", agree: 5 });
});

test("short marks beside the numbers are no signs, and the numbers may stand on the right", () => {
  const pixels = sheet(900, 520);
  for (let index = 0; index < 5; index += 1) {
    drawBox(pixels, 60, 439.5 - index * 100, 780, 440.5 - index * 100, [217, 217, 217]);
    drawBox(pixels, 780, 439.5 - index * 100, 788, 440.5 - index * 100, [30, 30, 34]);
    write(pixels, String(150 + index * 5), 792, 433 - index * 100, { side: 1 });
  }
  drawBox(pixels, 779.5, 40, 780.5, 440, [30, 30, 34]);
  expect(read(pixels).y).toMatchObject({ from: "150", to: "170", agree: 5, far: true });
  const axes = suggestAxes(pixels, glyphs);
  expect(axes?.values).toEqual(["", "", "150", "170"]);
  for (const [index, y] of [440, 40].entries()) expect(Math.hypot((axes?.pins[index + 2]?.x ?? 0) - 780, (axes?.pins[index + 2]?.y ?? 0) - y)).toBeLessThan(1.5);
});

test("the marks of axes without numbers are no words", () => {
  const pixels = sheet(720, 400);
  const ink: Rgb = [40, 40, 40];
  drawBox(pixels, 80, 40, 82, 322, ink);
  drawBox(pixels, 80, 320, 682, 322, ink);
  for (let index = 0; index < 7; index += 1) drawBox(pixels, 80 + index * 100, 322, 82 + index * 100, 330, ink);
  for (let index = 0; index < 5; index += 1) drawBox(pixels, 72, 40 + index * 70, 80, 42 + index * 70, ink);
  const axes = suggestAxes(pixels, glyphs);
  expect([axes?.values, axes?.names]).toEqual([["", "", "", ""], undefined]);
  expect(axes?.pins.map((pin) => pin && [Math.round(pin.x), Math.round(pin.y)])).toEqual([[81, 321], [681, 321], [81, 321], [81, 41]]);
});

test("an old page that is darker along its edges is not the field of a chart", () => {
  const [border, page, field]: Rgb[] = [[225, 207, 163], [233, 216, 172], [226, 232, 240]];
  const pixels = sheet(900, 520, border);
  drawBox(pixels, 16, 16, 884, 504, page);
  drawBox(pixels, 99.5, 40, 100.5, 440, [40, 40, 40]);
  drawBox(pixels, 100, 439.5, 820, 440.5, [40, 40, 40]);
  expect(panelOf(pixels)).toBeNull();
  // A field with room for numbers beside it is one.
  const chart = sheet(900, 520, page);
  drawBox(chart, 100, 40, 820, 440, field);
  expect(panelOf(chart)).toMatchObject({ left: 100, top: 40, right: 820, bottom: 440 });
});

test("the pins stand where a number is printed, not at the edge of the box", () => {
  const pixels = chart(["", "20", "40", "60", ""], ["", "5", "10", "15", ""]);
  const axes = suggestAxes(pixels, glyphs);
  expect(axes?.values).toEqual(["20", "60", "5", "15"]);
  expect(axes?.pins.map((pin) => pin && [Math.round(pin.x), Math.round(pin.y)])).toEqual([[280, 440], [640, 440], [100, 340], [100, 140]]);
  expect([axes?.tilted, axes?.logs]).toEqual([false, [false, false]]);
});

test("two numbers are too few to be sure of a scale, but the pins stand at them", () => {
  for (const [tick, foot, head] of [[5, 330, 181], [0, 330, 181]]) {
    const pixels = chart(["0", "2", "4", "6", "8"], []);
    for (const [left, top, right, bottom] of [[100, 40, 820, 41], [100, 439, 820, 440], [100, 40, 101, 440], [819, 40, 820, 440]]) drawBox(pixels, left, top, right, bottom, [30, 30, 34]);
    for (const [at, text] of [[foot, "15"], [head, "20"]] as const) {
      if (tick) drawBox(pixels, 100, at, 100 + tick, at + 1, [30, 30, 34]);
      write(pixels, text, 60, Math.round(at + 0.5 - 2.5 * unit));
    }
    const axes = suggestAxes(pixels, glyphs);
    // What they say is left to the visitor.
    expect(axes?.values).toEqual(["0", "8", "", ""]);
    // Where a mark is drawn, it is exact. Otherwise the middle of the number has to do.
    const limit = tick ? 0.05 : 1;
    expect(Math.abs((axes?.pins[2]?.y ?? 0) - foot - 0.5)).toBeLessThan(limit);
    expect(Math.abs((axes?.pins[3]?.y ?? 0) - head - 0.5)).toBeLessThan(limit);
  }
});

test("a rounded number may stand for a third, but not for its neighbour", () => {
  const guess = (text: string) => ({ text, value: Number(text), room: text.includes(".") ? 0.05 : 0.5, cost: 0.1 });
  const labels = (texts: string[]) => texts.map((text, order) => ({ order, guesses: [guess(text)] }));
  const law = findLaw([...labels(["0.0", "0.2", "0.4", "0.6", "0.8", "1.0"]), { order: 6, guesses: [guess("1"), guess("1.2")] }]);
  expect(law?.fits.get(6)?.text).toBe("1.2");
  expect(findLaw(labels(["0", "33", "67", "100"]))?.fits.size).toBe(4);
});

test("numbers that the edge of the picture cuts through are left to the visitor", () => {
  const numbers = (width: number) => {
    const pixels = sheet(width, 520);
    drawBox(pixels, 99.5, 40, 100.5, 440, [30, 30, 34]);
    for (let index = 0; index < 5; index += 1) {
      drawBox(pixels, 100, 439.5 - index * 100, 780, 440.5 - index * 100, [217, 217, 217]);
      write(pixels, `${20 + index * 20},000`, 792, 433 - index * 100, { side: 1 });
    }
    return read(pixels).y;
  };
  expect(numbers(900)).toMatchObject({ from: "20000", to: "100000", agree: 5 });
  // Without their last signs they would say 20.0 to 80.0, or 20 to 80.
  for (const width of [792 + 38, 792 + 37, 792 + 22]) {
    const cut = numbers(width);
    expect([cut?.from ?? "", cut?.to ?? ""]).toEqual(["", ""]);
  }
  /** The numbers 1500 to 1900 beside an axis, right up to a place. Their first sign is gone when that is too close to the edge. */
  const years = (right: number) => {
    const pixels = sheet(900, 520);
    drawBox(pixels, 99.5, 40, 100.5, 440, [30, 30, 34]);
    for (let index = 0; index < 5; index += 1) {
      drawBox(pixels, 100, 439.5 - index * 100, 780, 440.5 - index * 100, [217, 217, 217]);
      write(pixels, String(1500 + index * 100), right, 433 - index * 100, { side: -1 });
    }
    return read(pixels).y;
  };
  expect(years(80)).toMatchObject({ from: "1500", to: "1900" });
  for (const right of [30, 34, 37, 39, 42]) expect(years(right)?.from ?? "").toBe("");
});

test("what the edge of the picture leaves of some numbers does not make a scale of its own", () => {
  // 0, 1250, 2500, 3750 and 5000 without their first digits: 0, 250, 500 and 750 would go up evenly.
  const numbers = (right: number) => {
    const pixels = sheet(900, 520);
    drawBox(pixels, 99.5, 40, 100.5, 440, [30, 30, 34]);
    for (let index = 0; index < 5; index += 1) {
      drawBox(pixels, 100, 439.5 - index * 100, 780, 440.5 - index * 100, [217, 217, 217]);
      write(pixels, String(index * 1250), right, 433 - index * 100, { side: -1 });
    }
    return read(pixels).y;
  };
  expect(numbers(80)).toMatchObject({ from: "0", to: "5000" });
  for (const right of [35, 36]) expect(numbers(right)?.from ?? "").toBe("");
});

test("zeros that could just be something else do not make a logarithmic axis", () => {
  const guess = (text: string, cost: number) => ({ text, value: Number(text), room: 0.0005, cost });
  const zeros = ["9", "0.9", "0.09", "0.009"].map((text, order) => ({ order, guesses: [guess("0.000", 0.18), guess(text, 0.29)] }));
  expect(findLaw(zeros)).toBeNull();
  expect(findLaw(zeros.map((label) => ({ ...label, guesses: label.guesses.slice(1) })))?.log).toBe(true);
});

test("the names below the chart beside this one are not its own", () => {
  const pixels = sheet(1100, 520);
  /** Slim blots stand for names: they cannot be read, but they stand in a row. */
  const half = (left: number, names: number, name: number) => {
    for (let index = 0; index < 6; index += 1) {
      drawBox(pixels, left, 439.5 - index * 80, left + 440, 440.5 - index * 80, [217, 217, 217]);
      write(pixels, String(index * 10), left - 8, 433 - index * 80, { side: -1 });
    }
    for (let index = 0; index < names; index += 1) for (let sign = 0; sign < 3; sign += 1) drawBox(pixels, left + ((index + 0.5) * 440) / names + (sign - 1) * 9 - name, 454, left + ((index + 0.5) * 440) / names + (sign - 1) * 9 + name, 466, [30, 30, 34]);
  };
  half(60, 11, 2.5);
  half(620, 11, 2.5);
  const found = findAxes(pixels);
  const left = found?.box.left ?? 0;
  const x = found && readLabels({ grey: greyOf(pixels), width: 1100, height: 520 }, found, glyphs, "x");
  expect(x).toMatchObject({ from: "1", to: "11", names: true, words: 11 });
  expect(Math.abs((x?.at[0] ?? 0) - left - 20)).toBeLessThan(1);
});

test("numbers right beside the marks count, and not the title behind them", () => {
  const pixels = sheet(900, 520);
  for (let index = 0; index < 4; index += 1) {
    drawBox(pixels, 100, 39.5 + index * 100, 820, 40.5 + index * 100, [217, 217, 217]);
    write(pixels, String(40 - index * 10), 97, 33 + index * 100, { side: -1 });
  }
  // A title that runs upwards, in three pieces.
  for (const [top, bottom] of [[150, 171], [176, 200], [206, 221]]) drawBox(pixels, 20, top, 34, bottom, [30, 30, 34]);
  expect(read(pixels).y).toMatchObject({ from: "10", to: "40", agree: 4, words: 4 });
});

test("of two charts on one page, both axes get their pins from the same one", () => {
  const pixels = sheet(700, 800);
  const [pale, dark]: Rgb[] = [[179, 179, 179], [0, 0, 0]];
  // Columns in the manner of a spreadsheet above, without marks beside the axis.
  for (let index = 0; index < 7; index += 1) {
    drawBox(pixels, 60, 48 + index * 43, 636, 49 + index * 43, pale);
    write(pixels, String(300 - index * 50), 52, 41 + index * 43, { side: -1 });
  }
  drawBox(pixels, 60, 48, 61, 307, pale);
  for (const [index, top] of [97, 92, 268, 228, 262, 271].entries()) drawBox(pixels, 85 + index * 96, top, 133 + index * 96, 307, [0, 69, 134]);
  // Below it a chart whose marks reach out to the left.
  drawBox(pixels, 60, 408, 61, 705, dark);
  drawBox(pixels, 60, 704, 555, 705, dark);
  for (let index = 0; index < 5; index += 1) {
    drawBox(pixels, 55, 408 + index * 74, 60, 409 + index * 74, dark);
    write(pixels, String(20 - index * 5), 52, 401 + index * 74, { side: -1 });
  }
  for (let index = 0; index < 6; index += 1) {
    drawBox(pixels, 60 + index * 99, 705, 61 + index * 99, 710, dark);
    write(pixels, String(index), 60.5 + index * 99, 714);
  }
  const { pins, values } = suggestAxes(pixels, glyphs) ?? { pins: [], values: [] };
  expect(values).toEqual(["0", "5", "0", "20"]);
  expect(pins.map((pin) => Math.round(pin?.y ?? 0))).toEqual([705, 705, 705, 409]);
});

test("numbers that cannot be read still show where the pins belong", () => {
  const pixels = sheet(700, 450);
  // The upper edge of the field stands in a row with the lines of the grid, but has no number.
  drawBox(pixels, 60, 40, 640, 380, [229, 236, 246]);
  for (const y of [140, 240, 340]) {
    drawBox(pixels, 60, y - 0.5, 640, y + 0.5, [255, 255, 255]);
    // Blots of nobody's typeface.
    for (const x of [32, 42]) drawBox(pixels, x, y - 5, x + 7, y + 5, [40, 40, 44]);
  }
  const [, , low, high] = suggestAxes(pixels, glyphs)?.pins ?? [];
  expect([low?.y, high?.y].map((y) => Math.round((y ?? 0) * 2) / 2)).toEqual([340, 140]);
});

test("the end of a leaning name next to the axis says where it belongs", () => {
  const pixels = sheet(900, 560);
  for (let y = 40; y <= 440; y += 100) drawBox(pixels, 100, y - 0.5, 820, y + 0.5, [217, 217, 217]);
  for (let index = 0; index < 6; index += 1) {
    // Five strokes beside each other, as in a word that leans by 45 degrees and ends below its place.
    for (let sign = 0; sign < 5; sign += 1) for (let step = 0; step < 5; step += 1) drawBox(pixels, 158 + index * 120 - sign * 7 - step * 2, 460 + sign * 7 - step * 2, 161 + index * 120 - sign * 7 - step * 2, 463 + sign * 7 - step * 2, [30, 30, 34]);
  }
  const { x } = read(pixels);
  expect(x).toMatchObject({ from: "1", to: "6", names: true });
  expect(Math.abs((x?.at[0] ?? 0) - 160) + Math.abs((x?.at[1] ?? 0) - 760)).toBeLessThan(1);
});

test("where all marks that can be seen have a number, they count more than the edges of the field", () => {
  const pixels = chart(["0", "5", "10", "15", "20", "25", "30"], ["0", "1", "2"]);
  const axes = findAxes(pixels);
  if (!axes) throw Error("no axes");
  // The sides of a pale field are hard to see in a JPEG file, and some of the lines on it cannot be seen at all.
  const at = (x: number) => ({ x, y: 440 });
  const blurred = { ...axes, box: { ...axes.box, left: 101.7, right: 818.6 }, marks: { ...axes.marks, x: [at(220), at(460), at(580), at(700)] } };
  const x = readLabels({ grey: greyOf(pixels), width: 900, height: 520 }, blurred, glyphs, "x");
  expect(x).toMatchObject({ from: "0", to: "30" });
  expect(Math.abs((x?.at[0] ?? 0) - 100) + Math.abs((x?.at[1] ?? 0) - 820)).toBeLessThan(0.5);
});

test("numbers that follow no scale are left to the visitor", () => {
  // The pins still stand at the first and the last of them, but nothing is typed in.
  const { x } = read(chart(["7", "2", "9", "1", "4"], ["0", "1", "2"]));
  expect(x).toMatchObject({ from: "", to: "" });
  expect(findLaw([])).toBeNull();
});
