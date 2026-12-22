import { expect, test } from "vitest";
import { drawBox, sheet } from "./drawing";
import { findAxes } from "./frame";
import { findLaw, type Glyph, glyphCells, readNumbers } from "./labels";
import type { Pixels } from "./types";

// Digits on a grid of 3 × 5 stand in for a typeface.
const shapes: Record<string, string> = { "0": "111101101101111", "1": "110010010010111", "2": "111001111100111", "3": "111001011001111", "4": "101101111001001", "5": "111100111001111", "6": "111100111101111", "7": "111001010010010", "8": "111101111101111", "9": "111101111001111" };
const unit = 3;
function write(pixels: Pixels, text: string, centre: number, top: number) {
  const widths = [...text].map((sign) => (sign === "." ? 1 : 3) * unit + 3);
  let x = Math.round(centre - (widths.reduce((sum, width) => sum + width, 0) - 3) / 2);
  [...text].forEach((sign, index) => {
    if (sign === ".") drawBox(pixels, x, top + 4 * unit, x + unit, top + 5 * unit, [30, 30, 34]);
    else if (sign === "-") drawBox(pixels, x, top + 2 * unit, x + 3 * unit, top + 3 * unit, [30, 30, 34]);
    else [...shapes[sign]].forEach((on, cell) => on === "1" && drawBox(pixels, x + (cell % 3) * unit, top + Math.floor(cell / 3) * unit, x + ((cell % 3) + 1) * unit, top + (Math.floor(cell / 3) + 1) * unit, [30, 30, 34]));
    x += widths[index];
  });
}
const glyphs: Glyph[] = Object.entries(shapes).map(([sign, shape]) => ({ sign, aspect: 3 / 5, cells: glyphCells({ left: 0, top: 0, right: 3 * unit, bottom: 5 * unit }, (x, y) => Number(shape[Math.min(4, Math.floor(y / unit)) * 3 + Math.min(2, Math.floor(x / unit))])) }));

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
  return readNumbers(pixels, axes, glyphs);
};

test("reads the numbers on both axes", () => {
  const { x, y } = read(chart(["1890", "1895", "1900", "1905", "1910"], ["-20", "0", "20", "40", "60"]));
  expect(x).toEqual({ from: "1890", to: "1910", log: false, agree: 5, legible: 5 });
  expect(y).toEqual({ from: "-20", to: "60", log: false, agree: 5, legible: 5 });
});

test("reads decimals, and notices a logarithmic axis", () => {
  const { x, y } = read(chart(["0.0", "0.5", "1.0", "1.5", "2.0"], ["1", "10", "100", "1000"]));
  expect(x).toEqual({ from: "0.0", to: "2.0", log: false, agree: 5, legible: 5 });
  expect(y).toEqual({ from: "1", to: "1000", log: true, agree: 4, legible: 4 });
});

test("a misread number at the end is put right by the others", () => {
  const { x } = read(chart(["1", "2", "3", "4", "8"], ["0", "1", "2"]));
  expect([x?.from, x?.to, x?.log]).toEqual(["1", "5", false]);
});

test("numbers that follow no scale are left to the visitor", () => {
  expect(read(chart(["7", "2", "9", "1", "4"], ["0", "1", "2"])).x).toBeNull();
  expect(findLaw([])).toBeNull();
});
