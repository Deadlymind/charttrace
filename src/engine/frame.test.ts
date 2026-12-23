import { expect, test } from "vitest";
import { addNoise, drawBox, drawDot, drawLine, sheet } from "./drawing";
import { findAxes } from "./frame";
import type { Pixels, Point, Rgb } from "./types";

const ink: Rgb = [40, 40, 44];
const pale: Rgb = [224, 229, 237];
const curve = (pixels: Pixels) => drawLine(pixels, Array.from({ length: 200 }, (_, index) => ({ x: 90 + index * 4.2, y: 260 - 110 * Math.sin(index / 25) })), 4, [5, 134, 117]);
const expectPins = (pixels: Pixels, wanted: [number, number][], limit = 1.2) => {
  const found = findAxes(pixels);
  if (!found) throw Error("no axes found");
  found.pins.forEach((pin, index) => {
    expect(Math.hypot(pin.x - wanted[index][0], pin.y - wanted[index][1])).toBeLessThan(limit);
  });
  return found;
};

test("a full grid: first and last line on each axis", () => {
  const pixels = sheet(1000, 540);
  for (let y = 60; y <= 460; y += 80) drawBox(pixels, 90, y - 0.5, 930, y + 0.5, pale);
  for (let x = 90; x <= 930; x += 70) drawBox(pixels, x - 0.5, 60, x + 0.5, 460, pale);
  curve(pixels);
  const found = expectPins(pixels, [[90, 460], [930, 460], [90, 460], [90, 60]]);
  expect(found.marks.x).toHaveLength(13);
  expect(found.marks.y).toHaveLength(6);
  expect(found.tilt).toBe(0);
});

test("a box with ticks inside: the long ones count, the curve does not", () => {
  const pixels = sheet(1000, 540);
  drawBox(pixels, 89, 40, 90, 461, ink);
  drawBox(pixels, 89, 460, 950, 461, ink);
  drawBox(pixels, 89, 40, 950, 41, ink);
  drawBox(pixels, 949, 40, 950, 461, ink);
  for (let index = 0; index <= 5; index += 1) {
    drawBox(pixels, 119.5 + index * 150, 453, 120.5 + index * 150, 461, ink);
    drawBox(pixels, 89, 439.5 - index * 70, 97, 440.5 - index * 70, ink);
  }
  for (let index = 0; index <= 25; index += 1) drawBox(pixels, 119.5 + index * 30, 457, 120.5 + index * 30, 461, ink);
  curve(pixels);
  expectPins(pixels, [[120, 460.5], [870, 460.5], [89.5, 440], [89.5, 90]]);
});

test("a crooked, dusty page with a border around it", () => {
  for (const degrees of [0.4, 1.2, -2.3]) {
    const angle = (degrees * Math.PI) / 180;
    const pixels = sheet(1000, 640, [240, 228, 196]);
    const turn = (x: number, y: number): Point => ({ x: 500 + (x - 500) * Math.cos(angle) - (y - 320) * Math.sin(angle), y: 320 + (x - 500) * Math.sin(angle) + (y - 320) * Math.cos(angle) });
    const line = (x1: number, y1: number, x2: number, y2: number, width: number, colour: Rgb) => drawLine(pixels, [turn(x1, y1), turn(x2, y2)], width, colour);
    for (let y = 120; y <= 520; y += 80) line(110, y, 910, y, 1.2, [200, 170, 120]);
    for (let x = 110; x <= 910; x += 100) line(x, 120, x, 520, 1.2, [200, 170, 120]);
    line(110, 520, 910, 520, 2.5, [70, 50, 30]);
    line(110, 120, 110, 520, 2.5, [70, 50, 30]);
    for (const [x1, y1, x2, y2] of [[40, 40, 960, 40], [40, 600, 960, 600], [40, 40, 40, 600], [960, 40, 960, 600]]) line(x1, y1, x2, y2, 2, [70, 50, 30]);
    addNoise(pixels, 12);
    const found = findAxes(pixels);
    expect(found?.tilt).toBeCloseTo(degrees, 0);
    const wanted = [turn(110, 520), turn(910, 520)];
    found?.pins.slice(0, 2).forEach((pin, index) => {
      expect(Math.hypot(pin.x - wanted[index].x, pin.y - wanted[index].y)).toBeLessThan(1.6);
    });
  }
});

test("bars in front of the grid, and a chart with lines in one direction only", () => {
  const pixels = sheet(1000, 540);
  for (let y = 60; y <= 440; y += 76) drawBox(pixels, 60, y - 0.5, 860, y + 0.5, [215, 215, 222]);
  [320, 210, 156, 402, 90, 260, 300, 180].forEach((top, index) => drawBox(pixels, 80 + index * 95, top, 140 + index * 95, 440, [30, 110, 180]));
  drawBox(pixels, 60, 439, 860, 441, ink);
  const found = expectPins(pixels, [[60, 440], [860, 440], [60, 440], [60, 60]], 3);
  expect(found.marks.y).toHaveLength(6);
});

test("bars that are only outlined stand one row lower than the axis between them", () => {
  for (const count of [4, 5]) {
    const pixels = sheet(640, 360);
    for (let y = 60; y < 296; y += 47) drawBox(pixels, 60, y, 580, y + 1, [217, 217, 217]);
    drawBox(pixels, 60, 60, 61, 296, [0, 0, 0]);
    drawBox(pixels, 60, 295, 580, 296, [0, 0, 0]);
    [183, 145, 27, 90, 57].slice(0, count).forEach((value, index) => {
      const x = 60 + Math.round((520 / count) * (index + 0.5) - 22.5);
      drawBox(pixels, x, 296 - value, x + 45, 297, [31, 56, 100]);
      drawBox(pixels, x + 1, 297 - value, x + 44, 296, [255, 255, 255]);
    });
    expectPins(pixels, [[60.5, 295.5], [580, 295.5], [60.5, 295.5], [60.5, 60.5]]);
  }
});

test("no straight lines, no axes", () => {
  const pixels = sheet(800, 500);
  curve(pixels);
  expect(findAxes(pixels)).toBeNull();
  expect(findAxes(sheet(500, 400))).toBeNull();
  expect(findAxes(sheet(20, 20))).toBeNull();
});

test("long numbers beside the grid lines are not part of them", () => {
  const paper: Rgb = [238, 243, 234];
  const pixels = sheet(1120, 880, paper);
  const rows = [140, 293, 446, 599, 752];
  for (const y of rows) drawBox(pixels, 148, y - 1.3, 1048, y + 1.3, [126, 171, 134]);
  for (let x = 148; x <= 1048; x += 90) drawBox(pixels, x - 0.7, 140, x + 0.7, 752, [159, 195, 164]);
  // Five zeros at the top, one at the foot. They end sixteen pixels before the line.
  rows.forEach((y, index) => {
    for (let digit = 0; digit < 5 - index; digit += 1) {
      drawDot(pixels, 124 - digit * 16, y, 7.5, [37, 48, 43]);
      drawDot(pixels, 124 - digit * 16, y, 4, paper);
    }
  });
  addNoise(pixels, 4.5);
  const marks = findAxes(pixels)?.marks.y.map((mark) => mark.y) ?? [];
  expect(marks).toHaveLength(5);
  rows.forEach((y, index) => {
    expect(Math.abs(marks[4 - index] - y)).toBeLessThan(0.7);
  });
});

test("numbers that almost touch the grid lines do not separate them from the axis", () => {
  const pixels = sheet(880, 440);
  drawBox(pixels, 78, 391, 840, 393, ink);
  for (let y = 72; y <= 392; y += 64) {
    drawBox(pixels, 78, y - 0.5, 840, y + 0.5, pale);
    // Three digits, their strokes at the height of the line.
    for (const x of [50, 59, 68]) for (const [left, top, right, bottom] of [[0, -6, 7, -5], [0, 5, 7, 6], [0, -6, 1.5, 6], [5.5, -6, 7, 6]]) drawBox(pixels, x + left, y + top, x + right, y + bottom, [110, 110, 114]);
  }
  curve(pixels);
  expectPins(pixels, [[78, 392], [840, 392], [78, 392], [78, 72]]);
});

test("a grid without drawn axes: the pins stand at its edge", () => {
  const pixels = sheet(800, 500, [235, 235, 235]);
  const white: Rgb = [255, 255, 255];
  for (const [index, y] of [70, 150, 230, 310, 390].entries()) drawBox(pixels, 60, y - (index === 2 ? 1.2 : 1), 760, y + 1, white);
  for (const [index, x] of [100, 230, 360, 490, 620, 750].entries()) drawBox(pixels, x - 1, 40, x + (index === 3 ? 1.2 : 1), 440, white);
  drawLine(pixels, Array.from({ length: 150 }, (_, index) => ({ x: 70 + index * 4.5, y: 260 - 110 * Math.sin(index / 25) })), 2, ink);
  expectPins(pixels, [[100, 440], [750, 440], [60, 390], [60, 70]], 2.5);
});

test("close grid lines keep their places", () => {
  // Four decades: the light gaps between the lines must not pull them together.
  const pixels = sheet(1120, 880, [238, 243, 234]);
  const values = [1, 10, 100, 1000].flatMap((ten) => [1, 2, 3, 4, 5, 6, 7, 8, 9].map((times) => ten * times));
  const rows = [...values, 10000].map((value) => 752 - Math.log10(value) * 153);
  for (const y of rows) drawBox(pixels, 148, y - 0.5, 1048, y + 0.5, [159, 195, 164]);
  for (let x = 148; x <= 1048; x += 90) drawBox(pixels, x - 0.7, 140, x + 0.7, 752, [159, 195, 164]);
  const marks = findAxes(pixels)?.marks.y.map((mark) => mark.y) ?? [];
  expect(marks.length).toBeGreaterThan(24);
  // Lines seven pixels apart are taken for one. All others stay where they are.
  for (const mark of marks) expect(Math.min(...rows.map((y) => Math.abs(y - mark)))).toBeLessThan(2.1);
});
