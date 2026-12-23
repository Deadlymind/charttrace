import { expect, test } from "vitest";
import { chance, drawBox, drawDot, drawLine, sheet } from "./drawing";
import { markAt, onGrid } from "./kind";
import { turnOf } from "./turn";
import { type Pixels, type Point, type Rgb, wholeArea } from "./types";

// What happens before a tool was chosen: the page is turned straight, and a
// click tells for itself whether it was meant for a line, for bars or for dots.
const [blue, grey]: Rgb[] = [[68, 114, 196], [205, 205, 205]];
const values = [30, 80, 55, 120, 90, 150, 60, 110];
const area = { left: 40, top: 40, right: 610, bottom: 301 };

/** A chart with an axis on two sides and a line of the grid every 40 pixels. */
function board(): Pixels {
  const pixels = sheet(640, 340);
  for (let y = 60; y < 300; y += 40) drawBox(pixels, 40, y, 610, y + 1, grey);
  drawBox(pixels, 40, 299, 610, 301, [90, 90, 90]);
  drawBox(pixels, 40, 40, 42, 301, [90, 90, 90]);
  return pixels;
}
const line = values.map((value, index) => ({ x: 80 + index * 70, y: 300 - value }));

test("a click tells for itself what it was meant for", () => {
  const drawn = board();
  drawLine(drawn, line, 2.5, blue);
  expect(markAt(drawn, { x: 115, y: 245 }, area)).toBe("line");
  const dotted = board();
  for (let x = 80; x < 560; x += 6) drawDot(dotted, x, 200 - (x - 80) * 0.2, 1.5, blue);
  expect(markAt(dotted, { x: 302, y: 155.6 }, area)).toBe("line");
  const bars = board();
  values.forEach((value, index) => drawBox(bars, 60 + index * 65, 299 - value, 95 + index * 65, 299, blue));
  expect(markAt(bars, { x: 75, y: 285 }, area)).toBe("bars");
  const dots = board();
  const random = chance(7);
  const places = Array.from({ length: 24 }, (_, index) => ({ x: 60 + index * 22, y: 60 + random() * 220 }));
  for (const { x, y } of places) drawDot(dots, x, y, 4, blue);
  expect(markAt(dots, places[5], area)).toBe("dots");
  // A field under a line reaches from one side to the other.
  const field = board();
  for (let x = 42; x < 610; x += 1) drawBox(field, x, 180 - 60 * Math.sin(x / 90), x + 1, 299, blue);
  expect(markAt(field, { x: 300, y: 250 }, area)).toBe("line");
  expect(markAt(board(), { x: 300, y: 120 }, area)).toBeNull();
  // Narrow bars that are only outlined, and rings: the click falls on the paper inside of them.
  const outlined = board();
  const heights = [60, 120, 90, 150, 80, 130, 100, 70];
  heights.forEach((height, index) => {
    drawBox(outlined, 70 + index * 40, 299 - height, 82 + index * 40, 299, [31, 78, 121]);
    drawBox(outlined, 71.5 + index * 40, 300.5 - height, 80.5 + index * 40, 299, [255, 255, 255]);
  });
  expect(markAt(outlined, { x: 196, y: 220 }, area)).toBe("bars");
  const rings = board();
  heights.forEach((height, index) => {
    drawDot(rings, 70 + index * 40, 280 - height, 6, [31, 78, 121]);
    drawDot(rings, 70 + index * 40, 280 - height, 4, [255, 255, 255]);
  });
  expect(markAt(rings, { x: 190, y: 130 }, area)).toBe("dots");
});

test("a click that only hit the grid or an axis is no line", () => {
  const drawn = board();
  drawLine(drawn, line, 2.5, blue);
  for (const place of [{ x: 330, y: 60 }, { x: 330, y: 63 }, { x: 330, y: 299 }, { x: 41, y: 150 }]) expect(onGrid(drawn, place, area)).toBe(true);
  for (const place of [line[1], { x: 115, y: 245 }, { x: 330, y: 75 }]) expect(onGrid(drawn, place, area)).toBe(false);
  // The only line across the whole chart may well be the one that was meant.
  const flat = sheet(640, 340);
  drawBox(flat, 40, 180, 610, 183, blue);
  expect(onGrid(flat, { x: 300, y: 181 }, wholeArea(flat))).toBe(false);
});

test("how far a page is turned is measured on its axes and its grid", () => {
  const turned = (degrees: number, lines: readonly (readonly Point[])[]) => {
    const [sin, cos] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)];
    const pixels = sheet(700, 460);
    for (const one of lines) drawLine(pixels, one.map(({ x, y }) => ({ x: 350 + (x - 320) * cos - (y - 170) * sin, y: 230 + (x - 320) * sin + (y - 170) * cos })), 2, [70, 70, 70]);
    return pixels;
  };
  const grid = [...[60, 100, 140, 180, 220, 260, 300].map((y) => [{ x: 40, y }, { x: 610, y }]), [{ x: 40, y: 40 }, { x: 40, y: 300 }]];
  for (const degrees of [0, 1, 6, -11]) expect(Math.abs((turnOf(turned(degrees, [...grid, line])) ?? 99) - degrees)).toBeLessThan(0.2);
  // A long straight line in a chart without axes says nothing about the page.
  expect(turnOf(turned(0, [[{ x: 60, y: 280 }, { x: 600, y: 90 }]]))).toBeNull();
});
