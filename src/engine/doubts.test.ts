import { expect, test } from "vitest";
import { barPoints, newSeries, type Series } from "./document";
import { doubtsOf } from "./doubts";
import { findBars } from "./bars";
import { difference, probe } from "./colour";
import { findDots } from "./dots";
import { addNoise, drawBox, drawDot, drawLine, sheet } from "./drawing";
import { followLine } from "./line";
import { heightAt, type Path } from "./path";
import type { Axes } from "./scale";
import { type Pixels, type Point, type Rgb, wholeArea } from "./types";

// Charts as a spreadsheet draws them, with everything that has led a reader astray.
const [blue, orange, grey, green]: Rgb[] = [[68, 114, 196], [237, 125, 49], [165, 165, 165], [112, 173, 71]];
const axisLine: Rgb = [217, 217, 217];
const values = [30, 80, 55, 120, 90, 150, 60, 110];
const places = (list: readonly number[]): Point[] => list.map((value, index) => ({ x: 80 + index * 70, y: 300 - value }));
const heightOn = (points: readonly Point[], x: number) => {
  const next = Math.max(1, points.findIndex((point) => point.x >= x));
  const [a, b] = [points[next - 1], points[next]];
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
};
const between = (points: readonly Point[], index: number): Point => ({ x: (points[index].x + points[index + 1].x) / 2, y: (points[index].y + points[index + 1].y) / 2 });
const follow = (pixels: Pixels, seed: Point): Path => {
  const path = followLine(pixels, seed, { area: wholeArea(pixels) });
  if (!path) throw Error("nothing found");
  return path;
};
const misses = (path: Path, points: readonly Point[]) => points.map(({ x, y }) => Math.abs((heightAt(path, x) ?? 1e9) - y));
/** Eight names below the axis, and 0 to 200 beside it. */
const axes: Axes = { pins: [{ x: 80, y: 300 }, { x: 570, y: 300 }, { x: 40, y: 300 }, { x: 40, y: 100 }], values: ["1", "8", "0", "200"], logs: [false, false], tilted: false, frame: { left: 40, top: 40, right: 610, bottom: 300 }, parts: [7, 4], names: { side: "x", list: [] } };

test("filled and hollow marks do not pull the line off its points", () => {
  for (const hollow of [false, true]) {
    for (const [width, radius] of [[2, 3.5], [3, 5], [1.5, 5]]) {
      const pixels = sheet(640, 340);
      const line = places(values);
      drawLine(pixels, line, width, blue);
      for (const { x, y } of line) {
        drawDot(pixels, x, y, radius, blue);
        if (hollow) drawDot(pixels, x, y, radius - 1.2, [255, 255, 255]);
      }
      const path = follow(pixels, between(line, 2));
      expect(path.marks).toHaveLength(line.length);
      expect(Math.max(...misses(path, line))).toBeLessThan(0.5);
    }
  }
});

test("two lines of similar colours are told apart where they cross", () => {
  for (const [one, other] of [[blue, [91, 155, 213]], [[5, 99, 193], [68, 84, 106]], [green, [84, 130, 53]]] as [Rgb, Rgb][]) {
    const pixels = sheet(640, 340);
    const [first, second] = [places(values), places([140, 100, 70, 60, 130, 40, 95, 20])];
    drawLine(pixels, second, 3, other);
    drawLine(pixels, first, 3, one);
    for (const line of [first, second]) for (const miss of misses(follow(pixels, between(line, 4)), line)) expect(miss).toBeLessThan(1.6);
  }
});

test("a filled area counts at its edge, on whichever side of the edge the click was", () => {
  const pixels = sheet(640, 340);
  const line = places(values);
  for (let x = 80; x < 570; x += 1) drawBox(pixels, x, heightOn(line, x + 0.5), x + 1, 300, orange);
  for (const off of [-2, 6]) {
    const { x, y } = between(line, 4);
    const path = follow(pixels, { x, y: y + off });
    expect(path.field).toBe("ground");
    for (const miss of misses(path, line)) expect(miss).toBeLessThan(1);
  }
  // Another area on top of it has no straight foot.
  const upper = line.map(({ x, y }, index) => ({ x, y: y - 30 - index * 6 }));
  for (let x = 80; x < 570; x += 1) drawBox(pixels, x, heightOn(upper, x + 0.5), x + 1, heightOn(line, x + 0.5), blue);
  const path = follow(pixels, { x: 430, y: heightOn(line, 430) - 20 });
  expect(path.field).toBe("stacked");
  expect(doubtsOf({ ...newSeries("line"), points: line, path }, axes)).toEqual(["upper"]);
});

test("a finger may reach a part of a pixel further", () => {
  const pixels = sheet(640, 340);
  drawLine(pixels, places(values), 3, blue);
  const { x, y } = places(values)[3];
  const ink = probe(pixels, { x: x + 0.4, y: y - 8.7 }, wholeArea(pixels), 9.3)?.ink;
  expect(ink && difference(ink, blue)).toBeLessThan(5);
});

/** Three series side by side. A value of 0 leaves no ink. */
const columns = (lists: readonly (readonly number[])[], colours: readonly Rgb[]): Pixels => {
  const pixels = sheet(640, 340);
  drawBox(pixels, 45, 299.5, 605, 300.5, axisLine);
  lists.forEach((list, series) => list.forEach((value, index) => value && drawBox(pixels, 60 + index * 70 + series * 14, 300 - value, 60 + index * 70 + series * 14 + 12, 300, colours[series])));
  return pixels;
};
const barsAt = (pixels: Pixels, seed: Point): Series => {
  const bars = findBars(pixels, seed, { area: { left: 40, top: 40, right: 610, bottom: 301 } });
  if (typeof bars === "string") throw Error(bars);
  return { ...newSeries("bars"), ...barPoints(bars, []) };
};

test("a piece of the axis is no bar, and neither is a bar of a similar colour", () => {
  const pixels = columns([values, [...values].reverse(), values.map((value) => value + 15)], [blue, [91, 155, 213], grey]);
  for (const series of [0, 1, 2]) {
    const bars = barsAt(pixels, { x: 60 + 5 * 70 + series * 14 + 6, y: 280 });
    expect(bars.points).toHaveLength(8);
    expect(doubtsOf(bars, axes)).toEqual([]);
  }
});

test("a grid line behind the soft edge of a bar does not let another colour in", () => {
  const pixels = sheet(640, 340);
  for (let y = 60; y < 300; y += 40) drawBox(pixels, 40, y, 610, y + 1, axisLine);
  values.forEach((value, index) => {
    // So much of the first pixel is covered that it only matches the bar where the line darkens it.
    const left = 60.13 + index * 70;
    drawBox(pixels, left, 300 - value, left + 7.87, 300, orange);
    drawBox(pixels, left + 12, 330 - value, left + 19.87, 300, [255, 192, 0]);
  });
  const found = findBars(pixels, { x: 274.5, y: 290 }, { area: wholeArea(pixels) });
  if (typeof found === "string") throw Error(found);
  expect(found.bars).toHaveLength(8);
  found.bars.forEach((bar, index) => expect(bar.end.y).toBeCloseTo(300 - values[index], 0));
});

test("a missing bar, bars that stand on nothing, and bars from the top are said to be uncertain", () => {
  const zero = barsAt(columns([values.map((value, index) => (index === 3 ? 0 : value))], [blue]), { x: 66, y: 290 });
  expect(doubtsOf(zero, axes)).toEqual(["count"]);
  const { names: _, ...numbers } = axes;
  expect(doubtsOf(zero, numbers)).toEqual(["gap"]);
  expect(doubtsOf({ ...zero, checked: true }, axes)).toEqual([]);

  // What counts may be how long they are, or where they end. Only the visitor knows.
  const pixels = sheet(640, 340);
  values.forEach((value, index) => drawBox(pixels, 60 + index * 70, 300 - value - 40 - index, 72 + index * 70, 300 - value, orange));
  const free = barsAt(pixels, { x: 66, y: 255 });
  expect(free.points).toHaveLength(8);
  expect(doubtsOf(free, axes)).toEqual(["floating"]);
  expect(doubtsOf({ ...free, measure: "end" }, axes)).toEqual([]);

  // The last part of columns that all reach 100 % has its foot at the top.
  const full = sheet(640, 340);
  values.forEach((value, index) => drawBox(full, 60 + index * 70, 60, 72 + index * 70, 300 - value, green));
  expect(doubtsOf(barsAt(full, { x: 66, y: 100 }), axes)).toEqual(["ground"]);
});

test("a line that disappears behind another one, or stops too early, is said to be uncertain", () => {
  const pixels = sheet(640, 340);
  const line = places(values);
  drawLine(pixels, line, 2, blue);
  drawBox(pixels, 300, 100, 380, 290, green);
  const path = follow(pixels, between(line, 0));
  expect(path.doubts).toContain("hidden");
  const broken = sheet(640, 340);
  drawLine(broken, line.slice(0, 3), 2, blue);
  drawLine(broken, line.slice(5).map(({ x, y }) => ({ x, y: y - 40 })), 2, blue);
  expect(follow(broken, between(line, 0)).doubts).toContain("early");
  const whole = sheet(640, 340);
  drawLine(whole, line, 2, blue);
  addNoise(whole, 8);
  expect(follow(whole, between(line, 0)).doubts).toBeUndefined();
});

test("a pale line is followed across a grid of nearly the same colour, and in the same colour that is said", () => {
  const level = [30, 80, 83, 81, 90, 150, 60, 110];
  const board = (line: Rgb, grid: Rgb) => {
    const pixels = sheet(640, 340);
    for (let y = 60; y < 300; y += 40) drawBox(pixels, 40, y, 610, y + 1, grid);
    drawLine(pixels, places(level), 2.5, line);
    return pixels;
  };
  const close = follow(board([200, 200, 200], axisLine), between(places(level), 5));
  expect(Math.max(...misses(close, places(level)))).toBeLessThan(1);
  expect(close.doubts).toBeUndefined();
  // Between the third and the fifth point it lies on a line of the grid.
  expect(follow(board(axisLine, axisLine), between(places(level), 5)).doubts).toContain("grid");
});

test("evenly spaced points that stand beside the numbers of the axis say that a pin is wrong", () => {
  const { names: _, ...numbers } = axes;
  const followed = (list: readonly Point[]): Series => {
    const pixels = sheet(640, 340);
    drawLine(pixels, list, 2, blue);
    return { ...newSeries("line"), path: follow(pixels, between(list, 0)), points: [...list] };
  };
  const bars = barsAt(columns([values], [blue]), { x: 66, y: 290 });
  const middles = bars.points.map(({ x }) => x);
  const barAxes = (scales: Axes, off = 0): Axes => ({ ...scales, pins: [{ x: middles[0], y: 300 }, { x: middles[7] + off, y: 300 }, scales.pins[2], scales.pins[3]] });
  const line = followed(places(values));
  const moved = (scales: Axes, off: number): Axes => ({ ...scales, pins: [scales.pins[0], { x: 570 + off, y: 300 }, scales.pins[2], scales.pins[3]] });
  for (const scales of [axes, numbers]) {
    expect(doubtsOf(line, scales)).toEqual([]);
    expect(doubtsOf(line, moved(scales, 1.5))).toEqual([]);
    expect(doubtsOf(line, moved(scales, 12))).toEqual(["beside"]);
    expect(doubtsOf(bars, barAxes(scales))).toEqual([]);
    expect(doubtsOf(bars, barAxes(scales, 12))).toEqual(["beside"]);
  }
  // The years are right with one value, and not with another one that was mistyped.
  const years = (last: string): Axes => ({ ...numbers, values: ["2010", last, "0", "200"] });
  for (const last of ["2017", "2024", "2045"]) expect(doubtsOf(line, years(last))).toEqual([]);
  for (const last of ["2021", "2027", "2071"]) expect(doubtsOf(line, years(last))).toEqual(["beside"]);
  // From 0 to 10 in seven parts, as a program divides it, is all right as well.
  expect(doubtsOf(line, { ...numbers, values: ["0", "10", "0", "200"] })).toEqual([]);
  // Corners that are not evenly spaced say nothing.
  const wild = followed([80, 131, 217, 260, 388, 431, 570].map((x, index) => ({ x, y: 300 - values[index] })));
  expect(doubtsOf(wild, moved(numbers, 12))).toEqual([]);
});

test("the dot in the key is left out, and dots that hide each other are said to be uncertain", () => {
  const pixels = sheet(640, 340);
  const dots = Array.from({ length: 14 }, (_, index) => ({ x: 70 + index * 35, y: 120 + ((index * 53) % 150) }));
  for (const { x, y } of dots) drawDot(pixels, x, y, 5, blue);
  const seen = () => {
    const found = findDots(pixels, dots[3], { area: wholeArea(pixels) });
    if (typeof found === "string") throw Error(found);
    return found;
  };
  expect(seen().doubts).toEqual([]);
  // A row of dots beside a dot is no word.
  for (let index = 0; index < 5; index += 1) drawDot(pixels, 90 + index * 16, 40, 5, blue);
  expect(seen().points).toHaveLength(19);
  expect(seen().doubts).toEqual([]);
  drawBox(pixels, 70, 30, 170, 50, [255, 255, 255]);
  drawDot(pixels, 540, 60, 5, blue);
  for (let letter = 0; letter < 6; letter += 1) drawBox(pixels, 551 + letter * 6, 56, 554 + letter * 6, 64, [89, 89, 89]);
  expect(seen().points).toHaveLength(14);
  expect(seen().doubts).toEqual(["key"]);
  drawDot(pixels, dots[6].x + 6, dots[6].y, 5, orange);
  expect(seen().doubts).toEqual(["touching", "key"]);
});
