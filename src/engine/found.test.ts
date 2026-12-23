import { expect, test } from "vitest";
import { matcher } from "./colour";
import { newSeries, placesOf, readingsOf, scalesOf, type Series, valueSide } from "./document";
import { findDots } from "./dots";
import { doubtsOf } from "./doubts";
import { chance, drawBox, drawDot, drawLine, sheet } from "./drawing";
import { coveredBy, filled } from "./found";
import { findAxes } from "./frame";
import { followLine } from "./line";
import { panelOf } from "./panel";
import { heightAt, type Path, pathEnd, pathStart } from "./path";
import { inkBeyond } from "./room";
import { type Axes, foundAt, readValue, scaleOf } from "./scale";
import { type Pixels, type Point, type Rgb, wholeArea } from "./types";

// What only turned up on charts of many programs: names instead of numbers,
// keys that lie over the lines, marks that hide the ends, dots in nearly one place.
const [blue, orange, dark]: Rgb[] = [[68, 114, 196], [237, 125, 49], [32, 66, 128]];
const values = [30, 80, 55, 120, 90, 150, 60, 110];
const places = (list: readonly number[]): Point[] => list.map((value, index) => ({ x: 80 + index * 70, y: 300 - value }));
const between = (points: readonly Point[], index: number): Point => ({ x: (points[index].x + points[index + 1].x) / 2, y: (points[index].y + points[index + 1].y) / 2 });
const follow = (pixels: Pixels, seed: Point): Path => {
  const path = followLine(pixels, seed, { area: wholeArea(pixels) });
  if (!path) throw Error("nothing found");
  return path;
};
const misses = (path: Path, points: readonly Point[]) => points.map(({ x, y }) => Math.abs((heightAt(path, x) ?? 1e9) - y));
/** Eight names below the axis, and 0 to 200 beside it. */
const axes: Axes = { pins: [{ x: 80, y: 300 }, { x: 570, y: 300 }, { x: 40, y: 300 }, { x: 40, y: 100 }], values: ["1", "8", "0", "200"], logs: [false, false], tilted: false, frame: { left: 40, top: 40, right: 610, bottom: 300 }, parts: [7, 4], names: { side: "x", list: ["Jan", "Feb", "", "Apr"] } };

test("on an axis with names a line has one value for each of them", () => {
  const pixels = sheet(640, 340);
  const line = places(values);
  drawLine(pixels, line, 2.5, blue);
  const seed = between(line, 2);
  const read = (list: readonly Point[]) => {
    const own = sheet(640, 340);
    drawLine(own, list, 2.5, blue);
    return filled(newSeries(), { kind: "line", seed, path: follow(own, seed) }, axes, []);
  };
  const series = filled(newSeries(), { kind: "line", seed, path: follow(pixels, seed) }, axes, []);
  const rows = readingsOf(series, scalesOf(axes), "auto");
  expect(rows.map(({ x }) => x)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  // Where a name was not typed in yet, its number stands for it.
  expect(rows.map(({ label }) => label)).toEqual(["Jan", "Feb", null, "Apr", null, null, null, null]);
  rows.forEach(({ y }, index) => expect(Math.abs((y ?? 0) - values[index])).toBeLessThan(1));
  expect(doubtsOf(series, axes)).toEqual([]);
  // A line that has no value at the last two names may have ended too early.
  expect(doubtsOf(read(line.slice(0, 6)), axes)).toContain("short");
});

test("beside names on the left, dots have their value on X", () => {
  const list: Axes = { ...axes, values: ["0", "200", "1", "3"], pins: [{ x: 80, y: 300 }, { x: 480, y: 300 }, { x: 80, y: 60 }, { x: 80, y: 260 }], names: { side: "y", list: ["North", "South", "West"] } };
  const scales = scalesOf(list);
  const series: Series = { ...newSeries("dots"), points: [{ x: 180, y: 61 }, { x: 330, y: 159 }, { x: 280, y: 260 }] };
  expect(valueSide(series, scales.names)).toBe("x");
  expect(readingsOf(series, scales, "auto").map(({ x, label }) => [label, x])).toEqual([["North", 50], ["South", 125], ["West", 100]]);
  // Half way between two names there is no name.
  expect(placesOf({ ...series, points: [{ x: 180, y: 110 }] }, scales, "y")).toEqual([null]);
});

test("what was found counts as long as the pins stay with that chart", () => {
  expect(foundAt(axes)).toMatchObject({ frame: axes.frame, names: axes.names });
  // The printed numbers stand a little outside.
  const words = axes.pins.map((pin, index) => pin && (index < 2 ? { x: pin.x, y: 322 } : { x: 18, y: pin.y }));
  expect(foundAt({ ...axes, pins: words })).toMatchObject({ frame: axes.frame, names: axes.names });
  // The second chart of the picture, further down.
  const other = axes.pins.map((pin) => pin && { x: pin.x, y: pin.y + 420 });
  expect(foundAt({ ...axes, pins: other }).frame).toBeNull();
  expect(scalesOf({ ...axes, pins: other }).names).toBeUndefined();
});

test("ink of the same colour beyond the pins is a reason to look again, and the key below is none", () => {
  const pixels = sheet(640, 340);
  const line = places(values);
  drawLine(pixels, line, 2, blue);
  const path = follow(pixels, between(line, 2));
  const inked = matcher(pixels, path.ink, path.tolerance);
  const area = { left: 40, top: 40, right: 610, bottom: 280 };
  const covered = coveredBy({ kind: "line", seed: line[2], path }, area);
  expect(inkBeyond(pixels, covered, inked)).toBe(false);
  drawBox(pixels, 300, 325, 330, 328, blue);
  expect(inkBeyond(pixels, covered, inked)).toBe(false);
  drawLine(pixels, [{ x: 80, y: 20 }, { x: 200, y: 14 }], 2, blue);
  expect(inkBeyond(pixels, covered, inked)).toBe(true);
  expect(doubtsOf({ ...newSeries(), points: line, path, beyond: true }, { ...axes, names: undefined })).toEqual(["beyond"]);
});

test("on a tilted page, pins on the printed numbers do not turn the axes", () => {
  // Turned by one degree around the origin: X runs 400 pixels, and Y 200.
  const angle = Math.PI / 180;
  const at = (x: number, y: number): Point => ({ x: 100 + x * Math.cos(angle) + y * Math.sin(angle), y: 300 + x * Math.sin(angle) - y * Math.cos(angle) });
  const found = [at(0, 0), at(400, 0), at(0, 0), at(0, 200)];
  const page: Axes = { pins: found, values: ["0", "10", "0", "100"], logs: [false, false], tilted: true, frame: { left: 96, top: 96, right: 504, bottom: 312 }, found };
  // On the words: 20 pixels below the one axis, at uneven heights, and 30 beside the other.
  const typed: Axes = { ...page, pins: [at(0, -18), at(400, -24), at(-34, 0), at(-22, 200)] };
  for (const one of [page, typed]) {
    const [x, y] = (["x", "y"] as const).map((side) => scaleOf(one, side));
    if (!x.ok || !y.ok) throw Error("no scale");
    expect(readValue(x, at(300, 150))).toBeCloseTo(7.5, 6);
    expect(readValue(y, at(300, 150))).toBeCloseTo(75, 6);
  }
});

test("a line that ends at the key does not go on into the piece that is shown there", () => {
  const pixels = sheet(640, 340);
  const line = places(values).slice(0, 6);
  drawLine(pixels, line, 2, blue);
  drawBox(pixels, 436, 96, 560, 132, [255, 255, 255]);
  drawLine(pixels, [{ x: 446, y: 112 }, { x: 470, y: 112 }], 2, blue);
  for (let letter = 0; letter < 6; letter += 1) drawBox(pixels, 478 + letter * 8, 107, 482 + letter * 8, 117, [70, 70, 70]);
  const path = follow(pixels, between(line, 1));
  expect(Math.abs(pathEnd(path) - 430)).toBeLessThan(1.5);
  expect(misses(path, line).every((miss) => miss < 1)).toBe(true);
});

test("a line that is cut off by the box of the key is said to be uncertain", () => {
  for (const [border, left] of [[120, 540], [230, 540], [200, 480]]) {
    const pixels = sheet(640, 340);
    const line = places(values);
    drawLine(pixels, line, 2, blue);
    drawBox(pixels, left, 60, 636, 260, [border, border, border]);
    drawBox(pixels, left + 1, 61, 635, 259, [255, 255, 255]);
    expect(follow(pixels, between(line, 1)).doubts).toContain("early");
  }
});

test("a line of the grid that was followed instead of a line does not pass for one", () => {
  for (const [shade, thick] of [[0, 1], [0, 2], [128, 1], [205, 1]]) {
    const pixels = sheet(640, 340);
    for (let y = 40; y < 320; y += 50) drawBox(pixels, 40, y, 600, y + thick, [shade, shade, shade]);
    const line = places(values);
    drawLine(pixels, line, 2, blue);
    expect(follow(pixels, { x: 300, y: 140 + thick / 2 }).doubts).toContain("grid");
    expect(follow(pixels, between(line, 1)).doubts ?? []).toEqual([]);
  }
});

test("a line that runs right into its piece in the key is said to be uncertain", () => {
  const line = [401.5, 362.7, 361.4, 364.1, 390.8, 410.9, 266.3, 219.5, 228.8, 88.3, 74.9, 140.5].map((y, index) => ({ x: 103.05 + index * 40.99, y }));
  const pixels = sheet(640, 480);
  drawLine(pixels, line, 2, orange);
  // The steep stroke enters the box at its corner, and there the piece in the key begins.
  drawBox(pixels, 464, 66, 567.2, 108.9, [204, 204, 204]);
  drawBox(pixels, 465, 67.2, 566.2, 108, [255, 255, 255]);
  drawBox(pixels, 469.2, 95, 496.8, 97.2, orange);
  for (const [index, height] of [9, 7, 7, 9, 7].entries()) {
    const x = 502.5 + index * 8;
    drawLine(pixels, [{ x, y: 101 }, { x, y: 101 - height }], 1.5, [20, 20, 20]);
    drawLine(pixels, [{ x, y: 101 - height / 2 }, { x: x + 5, y: 101 - height / 2 }], 1.5, [20, 20, 20]);
  }
  expect(follow(pixels, between(line, 4)).doubts).toContain("hidden");
});

test("two dots in nearly one place are two, or a warning", () => {
  const random = chance(5);
  const truth = Array.from({ length: 22 }, (_, index) => ({ x: 70.3 + index * 24.37, y: 60 + random() * 220 }));
  for (const [dx, dy] of [[2.1, 0.9], [-1.4, 2.6], [3.2, -1.1]]) {
    const pixels = sheet(640, 340);
    const twin = { x: truth[9].x + dx, y: truth[9].y + dy };
    for (const { x, y } of [...truth, twin]) drawDot(pixels, x, y, 5, blue);
    const found = findDots(pixels, truth[3], { area: wholeArea(pixels) });
    if (typeof found === "string") throw Error(found);
    if (!found.doubts.length) {
      expect(found.points).toHaveLength(23);
      for (const dot of [truth[9], twin]) expect(Math.min(...found.points.map(({ x, y }) => Math.hypot(x - dot.x, y - dot.y)))).toBeLessThan(0.6);
    }
  }
});

test("dots that touch are parted to a fraction of a pixel", () => {
  const pixels = sheet(640, 340);
  const truth = Array.from({ length: 18 }, (_, index) => ({ x: 70.4 + index * 30.2, y: 100 + ((index * 67) % 140) }));
  const pairs = [2, 7, 12].map((index) => ({ x: truth[index].x + 6.3, y: truth[index].y + 4.6 }));
  for (const { x, y } of [...truth, ...pairs]) drawDot(pixels, x, y, 5, blue);
  const found = findDots(pixels, truth[4], { area: wholeArea(pixels) });
  if (typeof found === "string") throw Error(found);
  expect(found.points).toHaveLength(21);
  for (const dot of [...truth, ...pairs]) expect(Math.min(...found.points.map(({ x, y }) => Math.hypot(x - dot.x, y - dot.y)))).toBeLessThan(0.35);
});

test("a line reaches its last points also where marks of a darker shade cover them", () => {
  for (const [shade, width, radius] of [[[126, 162, 224], 2, 5], [[126, 162, 224], 3, 6], [[200, 200, 200], 2, 8]] as [Rgb, number, number][]) {
    const pixels = sheet(640, 340);
    const line = places(values);
    drawLine(pixels, line, width, shade);
    for (const { x, y } of line) drawDot(pixels, x, y, radius, dark);
    const path = follow(pixels, between(line, 3));
    expect(Math.abs(pathStart(path) - line[0].x)).toBeLessThan(1.1);
    expect(Math.abs(pathEnd(path) - line[7].x)).toBeLessThan(1.1);
    for (const miss of misses(path, line)) expect(miss).toBeLessThan(0.7);
  }
});

test("rings with a pale filling do not pull the line off its points", () => {
  const pixels = sheet(640, 340);
  const line = places(values);
  drawLine(pixels, line, 2, blue);
  for (const { x, y } of line) {
    drawDot(pixels, x, y, 6, blue);
    drawDot(pixels, x, y, 4.4, [188, 204, 234]);
  }
  const path = follow(pixels, between(line, 2));
  expect(path.marks).toHaveLength(line.length);
  for (const miss of misses(path, line)) expect(miss).toBeLessThan(0.5);
});

test("wide bars do not hide the field they stand on", () => {
  const pixels = sheet(640, 400);
  drawBox(pixels, 60, 40, 600, 340, [235, 235, 235]);
  for (let y = 60; y < 340; y += 50) drawBox(pixels, 60, y, 600, y + 1, [255, 255, 255]);
  [60, 95, 80, 48, 70].forEach((top, index) => drawBox(pixels, 72 + index * 106, top, 158 + index * 106, 340, orange));
  expect(panelOf(pixels)).toMatchObject({ left: 60, top: 40, right: 600, bottom: 340 });
});

test("the box around a key does not hide the field either, though it has the same colour", () => {
  const pixels = sheet(700, 450);
  const field: Rgb = [229, 236, 246];
  drawBox(pixels, 60, 60, 580, 390, field);
  // The topmost line of the grid lies close below the edge, where the end of the axis would be looked for.
  for (const y of [65, 148, 231, 314]) drawBox(pixels, 60, y, 580, y + 1, white);
  drawBox(pixels, 600, 184, 684, 222, field);
  drawBox(pixels, 601, 185, 683, 221, white);
  expect(panelOf(pixels)).toMatchObject({ left: 60, top: 60, right: 580, bottom: 390 });
  expect(findAxes(pixels)?.marks.y.map(({ y }) => Math.round(y * 10) / 10)).toEqual([314.5, 231.5, 148.5, 65.5]);
});

test("wide bars that leave little of the field do not hide it", () => {
  const pixels = sheet(700, 450);
  const field: Rgb = [229, 236, 246];
  drawBox(pixels, 60, 60, 580, 390, field);
  for (let y = 65; y < 390; y += 65.3) drawBox(pixels, 60, y, 580, y + 1, white);
  for (const [group, pair] of [[242, 313], [313, 150], [104, 202], [104, 124]].entries()) {
    // The gaps between the groups leave less than a tenth of the lowest rows.
    for (const [side, tall] of pair.entries()) drawBox(pixels, 66.5 + group * 130 + side * 58.5, 390 - tall, 125 + group * 130 + side * 58.5, 390, side ? orange : blue);
  }
  expect(panelOf(pixels)).toMatchObject({ left: 60, top: 60, right: 580, bottom: 390 });
});

test("a line from one edge of the field to the other goes nowhere else", () => {
  const pixels = sheet(700, 450);
  drawBox(pixels, 60.5, 60.5, 580.5, 390.5, [229, 236, 246]);
  for (const x of [60, 146.7, 233.3, 320, 406.7, 493.3, 580]) drawBox(pixels, x, 60.5, x + 1, 390.5, white);
  for (const y of [65, 133.2, 201.5, 269.7, 337.9]) drawBox(pixels, 60.5, y, 580.5, y + 1, white);
  const along = (heights: number[]): Point[] => heights.map((y, index) => ({ x: 60.5 + index * 34.667, y }));
  // Both begin a little to the left of the field, and the white between them looks like a stroke.
  const other = along([296.8, 347.3, 283.8, 276.3, 268.8, 213.6, 204.7, 215.6, 149.4, 121.5, 177.4, 161.7, 169.2, 131, 140.6, 77.1]);
  const line = along([305, 324.1, 373.9, 311.8, 267.5, 302.9, 315.9, 282.5, 272.9, 253.1, 281.8, 231.3, 202.6, 145.3, 213.6, 251.8]);
  drawLine(pixels, other, 2, [99, 110, 250]);
  drawLine(pixels, line, 2, [239, 85, 59]);
  const path = followLine(pixels, between(line, 6), { area: { left: 61, top: 60, right: 580, bottom: 391 } });
  expect(path && misses(path, line.slice(1, -1)).every((miss) => miss < 1)).toBe(true);
  expect(path?.doubts ?? []).toEqual([]);
});

const [red, grey, white, black]: Rgb[] = [[200, 40, 40], [165, 165, 165], [255, 255, 255], [20, 20, 20]];

test("a line ends in the middle of the mark at its end", () => {
  const line = places(values);
  for (const [ink, mark] of [[blue, blue], [grey, red], [black, blue]]) {
    for (const ring of [false, true]) {
      const pixels = sheet(660, 340);
      // One of the points lies on a line of the grid.
      drawBox(pixels, 40, 189.5, 610, 190.5, [150, 150, 150]);
      drawLine(pixels, line, 2.5, ink);
      drawDot(pixels, line[7].x, line[7].y, 5, mark);
      if (ring) drawDot(pixels, line[7].x, line[7].y, 3.5, white);
      const path = follow(pixels, between(line, 3));
      expect(Math.abs(pathEnd(path) - line[7].x)).toBeLessThan(1.1);
      for (const miss of misses(path, line)) expect(miss).toBeLessThan(0.7);
      expect(path.doubts).toBeUndefined();
    }
  }
});

test("marks of another colour than the line are its points", () => {
  const line = places(values);
  for (const [ink, mark, hole] of [[grey, red, null], [grey, red, white], [black, orange, null], [[160, 190, 230], dark, null]] as [Rgb, Rgb, Rgb | null][]) {
    for (const [width, radius] of [[2, 4], [2.5, 6]]) {
      const pixels = sheet(660, 340);
      drawLine(pixels, line, width, ink);
      for (const { x, y } of line) {
        drawDot(pixels, x, y, radius, mark);
        if (hole) drawDot(pixels, x, y, radius - 1.4, hole);
      }
      const path = follow(pixels, between(line, 3));
      expect(path.marks).toHaveLength(line.length);
      for (const miss of misses(path, line)) expect(miss).toBeLessThan(0.5);
      expect(path.doubts).toBeUndefined();
    }
  }
});

test("a mark here and there does not hide the bend under it, nor the bends between", () => {
  const line = places(values);
  for (const [ink, mark] of [[blue, blue], [orange, black]]) {
    const pixels = sheet(660, 340);
    drawLine(pixels, line, 2.5, ink);
    for (const at of [1, 3, 6]) drawDot(pixels, line[at].x, line[at].y, 7, mark);
    for (const miss of misses(follow(pixels, between(line, 4)), line)) expect(miss).toBeLessThan(0.7);
  }
});

test("dots around a fitted curve are none of its marks", () => {
  const random = chance(3);
  const pixels = sheet(660, 340);
  const curve = Array.from({ length: 60 }, (_, index) => ({ x: 70 + index * 9, y: 280 - 200 * (1 - Math.exp(-index / 18)) }));
  drawLine(pixels, curve, 2, red);
  for (let index = 0; index < 22; index += 1) {
    const { x, y } = curve[Math.floor(random() * 60)];
    drawDot(pixels, x, y + (random() - 0.5) * 22, 4.5, black);
  }
  const path = follow(pixels, curve[30]);
  for (const miss of misses(path, curve.slice(2, 58))) expect(miss).toBeLessThan(0.5);
});
