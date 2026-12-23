// Charts that once gave a wrong number without a word. Each of them is drawn
// here with known values, and has to be read closely, or said to be uncertain.
import { expect, test } from "vitest";
import { type Bars, findBars } from "./bars";
import { barPoints, endFor, newSeries, readingsOf, samplePath, scalesOf, type Series } from "./document";
import { findDots } from "./dots";
import { doubtsOf } from "./doubts";
import { chance, drawBox, drawDot, drawLine, sheet } from "./drawing";
import { filled } from "./found";
import { findAxes } from "./frame";
import { followLine } from "./line";
import { heightAt, type Path } from "./path";
import { type Axes, scaleOf } from "./scale";
import { type Area, type Pixels, type Point, type Rgb, wholeArea } from "./types";

const [blue, orange, grey, green, black]: Rgb[] = [[68, 114, 196], [237, 125, 49], [165, 165, 165], [112, 173, 71], [0, 0, 0]];
const [rule, white]: Rgb[] = [[217, 217, 217], [255, 255, 255]];
const plot: Area = { left: 40, top: 40, right: 610, bottom: 301 };
/** 0 to 200 beside the chart, one unit for each pixel, and eight names below it. */
const axes: Axes = { pins: [{ x: 80, y: 300 }, { x: 570, y: 300 }, { x: 40, y: 300 }, { x: 40, y: 100 }], values: ["1", "8", "0", "200"], logs: [false, false], tilted: false, frame: { left: 40, top: 40, right: 610, bottom: 300 }, parts: [7, 4], names: { side: "x", list: [] } };
const places = (values: readonly number[], left = 80, step = 70): Point[] => values.map((value, index) => ({ x: left + index * step, y: 300 - value }));
const follow = (pixels: Pixels, seed: Point, area: Area = wholeArea(pixels)): Path => {
  const path = followLine(pixels, seed, { area });
  if (!path) throw Error("nothing found");
  return path;
};
const between = (points: readonly Point[], index: number, part = 0.5): Point => ({ x: points[index].x + part * (points[index + 1].x - points[index].x), y: points[index].y + part * (points[index + 1].y - points[index].y) });
const worst = (path: Path, points: readonly Point[]) => Math.max(...points.map(({ x, y }) => Math.abs((heightAt(path, x) ?? 1e9) - y)));
const gridOf = (pixels: Pixels, colour = rule) => {
  for (let y = 60; y <= 300; y += 40) drawBox(pixels, 40, y, 610, y + 1, colour);
};
const barsAt = (pixels: Pixels, seed: Point, upright?: boolean): Bars => {
  const bars = findBars(pixels, seed, { area: plot, upright });
  if (typeof bars === "string") throw Error(bars);
  return bars;
};
const seriesAt = (pixels: Pixels, seed: Point): Series => ({ ...newSeries("bars"), ...barPoints(barsAt(pixels, seed), []) });
const valuesOf = (series: Series, all: Axes, side: "x" | "y" = "y") => readingsOf(series, scalesOf(all), "auto").map((one) => one[side]);

test("stacked bars are worth their length", () => {
  const parts = [[30, 60, 45, 70, 20, 55, 40, 65], [25, 30, 50, 12, 44, 38, 60, 20], [40, 22, 31, 18, 52, 26, 33, 47]];
  const [pixels, lying] = [sheet(640, 340), sheet(640, 640)];
  gridOf(pixels);
  const sideways: Axes = { pins: [{ x: 60, y: 620 }, { x: 260, y: 620 }, { x: 60, y: 580 }, { x: 60, y: 90 }], values: ["0", "200", "1", "8"], logs: [false, false], tilted: false, frame: { left: 60, top: 40, right: 610, bottom: 620 }, parts: [4, 7], names: { side: "y", list: [] } };
  for (let index = 0; index < 8; index += 1) {
    let up = 0;
    parts.forEach((list, series) => {
      drawBox(pixels, 60 + index * 70, 300 - up - list[index], 100 + index * 70, 300 - up, [blue, orange, grey][series]);
      drawBox(lying, 60 + up, 70 + index * 70, 60 + up + list[index], 110 + index * 70, [blue, orange, grey][series]);
      up += list[index];
    });
  }
  parts.forEach((list, series) => {
    const below = parts.slice(0, series).reduce((sum, one) => sum + one[0], 0);
    const upright = seriesAt(pixels, { x: 80, y: 300 - below - 10 });
    valuesOf(upright, axes).forEach((value, index) => expect(Math.abs((value ?? 0) - list[index])).toBeLessThan(0.8));
    expect(doubtsOf(upright, axes)).toEqual([]);
    const found = findBars(lying, { x: 60 + below + 10, y: 90 }, { area: { left: 60, top: 40, right: 610, bottom: 620 } });
    if (typeof found === "string") throw Error(found);
    valuesOf({ ...newSeries("bars"), ...barPoints(found, []) }, sideways, "x").forEach((value, index) => expect(Math.abs((value ?? 0) - list[index])).toBeLessThan(0.8));
  });
  // Whoever wants the running total can have it, and a value that is typed in is a length as well.
  const upper = seriesAt(pixels, { x: 80, y: 300 - 55 - 10 });
  expect(Math.abs((valuesOf({ ...upper, measure: "end" }, axes)[0] ?? 0) - 95)).toBeLessThan(0.8);
  expect(Math.abs(endFor(upper, scalesOf(axes), 0, 60) - 115)).toBeLessThan(0.8);
});

test("columns that fill up to 100, and bars that hang from zero, are worth their length too", () => {
  const share = [38, 62, 45, 20, 71, 55, 30, 49];
  const [full, hanging] = [sheet(640, 340), sheet(640, 340)];
  share.forEach((value, index) => {
    drawBox(full, 60 + index * 70, 300 - 2 * value, 100 + index * 70, 300, blue);
    drawBox(full, 60 + index * 70, 100, 100 + index * 70, 300 - 2 * value, orange);
    drawBox(hanging, 60 + index * 70, 100, 100 + index * 70, 100 + value, blue);
    drawBox(hanging, 60 + index * 70, 100 + value, 100 + index * 70, 190, orange);
  });
  const percent: Axes = { ...axes, values: ["1", "8", "0", "100"] };
  valuesOf(seriesAt(full, { x: 80, y: 110 }), percent).forEach((value, index) => expect(Math.abs((value ?? 0) - (100 - share[index]))).toBeLessThan(0.5));
  const below: Axes = { ...axes, values: ["1", "8", "-200", "0"] };
  valuesOf(seriesAt(hanging, { x: 80, y: 180 }), below).forEach((value, index) => expect(Math.abs((value ?? 0) + (90 - share[index]))).toBeLessThan(0.8));
  valuesOf(seriesAt(hanging, { x: 80, y: 105 }), below).forEach((value, index) => expect(Math.abs((value ?? 0) + share[index])).toBeLessThan(0.8));
});

test("a grid keeps out of the lines that cross it", () => {
  for (const [values, width] of [[[49, 170, 98, 88, 24, 208, 123, 58], 3], [[219, 25, 168, 60, 138, 55, 212, 148], 2]] as const) {
    const pixels = sheet(640, 340);
    gridOf(pixels, [191, 191, 191]);
    const line = places(values);
    drawLine(pixels, line, width, blue);
    expect(worst(follow(pixels, between(line, 2)), line)).toBeLessThan(0.3);
  }
  // A logarithmic grid, three lines of which are as close together as the line is wide.
  const pixels = sheet(640, 340);
  for (const ten of [1, 10, 100]) for (let times = 1; times < 10; times += 1) drawBox(pixels, 40, Math.floor(300 - 85 * Math.log10(ten * times)), 610, Math.floor(300 - 85 * Math.log10(ten * times)) + 1, [224, 224, 224]);
  const line = places([176, 205, 25, 194, 198, 88, 112, 48, 230, 85, 129, 38, 167, 116], 60, 40);
  drawLine(pixels, line, 2, blue);
  expect(worst(follow(pixels, between(line, 5)), line)).toBeLessThan(0.3);
});

/** The height of a line drawn from point to point. */
const heightOn = (points: readonly Point[], x: number) => {
  const next = Math.max(1, points.findIndex((point) => point.x >= x));
  const [a, b] = [points[next - 1], points[next]];
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
};

test("a line on its own pale fill, and an area with an outline", () => {
  const filledIn = sheet(640, 340);
  gridOf(filledIn);
  const line = places([127, 171, 127, 30, 186, 132, 218, 172]);
  const tint = blue.map((channel) => 255 - (255 - channel) * 0.25) as unknown as Rgb;
  for (let x = 80; x < 570; x += 1) drawBox(filledIn, x, heightOn(line, x + 0.5), x + 1, 300, tint);
  // The grid shows through the fill.
  for (let y = 100; y <= 300; y += 40) for (let x = 80; x < 570; x += 1) if (y > heightOn(line, x + 0.5)) drawBox(filledIn, x, y, x + 1, y + 1, [180, 189, 206]);
  drawLine(filledIn, line, 2, blue);
  expect(worst(follow(filledIn, between(line, 2)), line)).toBeLessThan(0.3);

  // The value of an area is in the middle of the outline that is drawn along its edge.
  const outlined = sheet(640, 340);
  const edge = places([133, 219, 45, 173, 76, 146, 72, 213]);
  for (let x = 80; x < 570; x += 1) drawBox(outlined, x, heightOn(edge, x + 0.5), x + 1, 300, orange);
  drawLine(outlined, edge, 3, orange);
  const path = follow(outlined, { x: 325, y: 183.5 });
  expect(path.field).toBe("ground");
  expect(worst(path, edge)).toBeLessThan(0.6);
});

/** A line made of strokes with gaps between them, all along its way. */
const drawDashes = (pixels: Pixels, points: readonly Point[], width: number, [on, off]: readonly [number, number], colour: Rgb) => {
  let [rest, drawing] = [on, true];
  points.slice(1).forEach((to, index) => {
    let from = points[index];
    const long = Math.hypot(to.x - from.x, to.y - from.y);
    const [dx, dy] = [(to.x - from.x) / long, (to.y - from.y) / long];
    for (let left = long; left > 1e-6; ) {
      const step = Math.min(rest, left);
      const next = { x: from.x + dx * step, y: from.y + dy * step };
      if (drawing) drawLine(pixels, [from, next], width, colour);
      from = next;
      left -= step;
      rest -= step;
      if (rest > 1e-6) continue;
      drawing = !drawing;
      rest = drawing ? on : off;
    }
  });
};

test("a dashed line is read at its corners and its ends, also where they fall into a gap", () => {
  for (const [values, x] of [[[159, 67, 131, 61, 47, 175, 84, 134], 241], [[158, 189, 172, 39, 109, 96, 44, 207], 242.4], [[42, 186, 42, 214, 46, 131, 44, 177], 241.7]] as const) {
    const pixels = sheet(640, 340);
    gridOf(pixels);
    const line = places(values);
    drawDashes(pixels, line, 2, [9, 5], blue);
    const path = follow(pixels, { x, y: heightOn(line, x) });
    // The points are set as in the app: one for each name, up to a few pixels beyond the last dash.
    const points = samplePath(path, { by: "units", step: 1 }, scaleOf(axes, "x"), x, 10);
    expect(points).toHaveLength(8);
    points.forEach((point, index) => expect(Math.abs(point.y - line[index].y)).toBeLessThan(0.6));
    expect(path.doubts).toBeUndefined();
  }
});

test("a line that goes in steps has two values where it jumps, and says so", () => {
  const pixels = sheet(640, 340);
  gridOf(pixels);
  const line = places([130, 30, 156, 68, 133, 43, 31, 205]);
  drawLine(pixels, line.flatMap((point, index) => (index ? [{ x: point.x, y: line[index - 1].y }, point] : [point])), 2, blue);
  const path = follow(pixels, { x: 250, y: line[2].y });
  expect(worst(path, line)).toBeLessThan(0.3);
  expect(path.doubts).toEqual(["steps"]);
});

test("a line behind another one is read as far as it can be seen, and the rest is a warning", () => {
  const drawBoth = (values: readonly number[], others: readonly number[], marks: boolean) => {
    const pixels = sheet(640, 340);
    gridOf(pixels);
    for (const [list, colour] of [[values, blue], [others, orange]] as const) {
      drawLine(pixels, places(list), marks ? 2 : 3, colour);
      if (marks) for (const { x, y } of places(list)) drawDot(pixels, x, y, 4, colour);
    }
    return pixels;
  };
  const values = [79, 135, 96, 144, 130, 114, 158, 89];
  const path = follow(drawBoth(values, [79, 117, 97, 127, 133, 103, 144, 107], false), { x: 479, y: 155.2 });
  expect(worst(path, places(values))).toBeLessThan(0.6);
  expect(path.doubts).toContain("hidden");
  // With marks: some of them lie half behind those of the other line.
  const marked = [150, 106, 132, 94, 111, 83, 147, 163];
  const found = follow(drawBoth(marked, [148, 117, 126, 86, 106, 84, 140, 156], true), { x: 269, y: 194.6 });
  expect(worst(found, places(marked))).toBeLessThan(0.6);
  expect(found.doubts).toContain("hidden");
  // Both run on together, and at the seventh point only one of them can be seen.
  const together = [128, 103, 68, 66, 64, 61, 71, 103];
  const lost = follow(drawBoth(together, [129, 112, 72, 72, 59, 53, 72, 100], true), { x: 171, y: 207.5 });
  expect(worst(lost, places(together))).toBeLessThan(2.5);
  expect(lost.doubts).toEqual(["hidden"]);
});

/** Two lines with the same kind of marks. The second one lies on top. */
const twoLines = (lists: readonly (readonly number[])[], width: number, step = 70): Pixels => {
  const pixels = sheet(640, 340);
  gridOf(pixels);
  lists.forEach((list, series) => {
    drawLine(pixels, places(list, 80, step), width, [blue, orange, green][series]);
    for (const { x, y } of places(list, 80, step)) drawDot(pixels, x, y, 4, [blue, orange, green][series]);
  });
  return pixels;
};

test("a mark that lies half behind another one is found by the part that can be seen", () => {
  // The last mark lies four pixels below that of the third line.
  const own = [65, 64, 107, 109, 81, 56, 97, 71, 97, 117, 125, 81];
  const step = 490 / 11;
  const three = twoLines([[74, 91, 115, 117, 92, 64, 97, 138, 139, 104, 120, 119], own, [154, 109, 133, 133, 138, 133, 116, 130, 163, 142, 130, 85]], 1.5, step);
  const path = follow(three, { x: 414, y: 216 });
  expect(worst(path, places(own, 80, step).slice(0, -1))).toBeLessThan(0.6);
  expect(Math.abs(path.centres[path.centres.length - 1] - 219)).toBeLessThan(0.8);
  expect(path.doubts).toBeUndefined();
  // Side by side all the way. Where neither the marks nor the strokes tell enough, that is said.
  const pairs: [values: number[], others: number[], width: number, at: number, limit: number][] = [
    [[74, 116, 72, 77, 128, 60, 136, 119], [70, 124, 66, 66, 127, 69, 138, 124], 1.5, 2, 3],
    [[104, 94, 101, 65, 107, 104, 65, 117], [111, 101, 108, 69, 116, 101, 57, 128], 2.25, 0, 3],
    [[63, 122, 101, 110, 144, 101, 66, 51], [58, 116, 90, 102, 137, 99, 58, 45], 2.25, 2, 3],
    [[102, 119, 108, 80, 93, 99, 132, 141], [102, 115, 102, 88, 96, 103, 135, 132], 1.5, 3, 3],
  ];
  for (const [values, others, width, at, limit] of pairs) {
    const found = follow(twoLines([values, others], width), between(places(values), at));
    const off = worst(found, places(values));
    if (!found.doubts) expect(off).toBeLessThan(1.5);
    else expect(found.doubts.includes("early") || off < limit).toBe(true);
  }
});

test("a point that is hidden with all that leads to it is a guess, and says so", () => {
  const [under, over] = [[31, 31, 31, 39, 31, 44, 36, 28, 35, 26, 30, 34], [44, 55, 48, 40, 32, 44, 56, 47, 55, 50, 45, 36]].map((list) => list.map((value, index) => ({ x: 66 + index * 35, y: 234.5 - value * 3.1 })));
  const pixels = sheet(520, 300);
  for (const [line, colour] of [[under, blue], [over, orange]] as const) {
    drawLine(pixels, line, 2, colour);
    for (const { x, y } of line) {
      drawBox(pixels, x - 5, y - 5, x + 5, y + 5, colour);
      drawBox(pixels, x - 3.5, y - 3.5, x + 3.5, y + 3.5, white);
    }
  }
  const path = follow(pixels, between(under, 8));
  expect(path.doubts).toContain("hidden");
  // Never beyond the points beside it, as it was when it fell to the top of the picture.
  const [low, high] = [under[3].y - 3, under[4].y + 3];
  const y = heightAt(path, under[4].x) ?? 0;
  expect(y).toBeGreaterThan(Math.min(low, under[5].y));
  expect(y).toBeLessThan(high);
  // All the others are read as they are.
  for (const [index, point] of under.entries()) if (index !== 4) expect(Math.abs((heightAt(path, point.x) ?? 0) - point.y)).toBeLessThan(1);
});

test("rings of another colour are found on the pixels as well as between them", () => {
  const line = [15, 13, 26, 30, 35, 25, 24, 31, 19, 8, 6, 6].map((value, index) => ({ x: 71 + index * 45, y: 308.5 - value * 6.5 }));
  const pixels = sheet(620, 350);
  drawLine(pixels, line, 1.5, green);
  // Two rings as a browser draws them: around the edge between two rows of pixels, and around the middle of one. The full colour is only seen in the first.
  const shares: Record<string, number> = { ".": 0, a: 0.04, b: 0.165, c: 0.3, d: 1 / 3, e: 0.44, f: 0.5, g: 0.565, h: 2 / 3, i: 0.7, j: 0.84, X: 1 };
  const rings = [
    ["...dd...", ".cXhhXc.", ".X....X.", "dh....hd", "dh....hd", ".X....X.", ".cXhhXc.", "...dd..."],
    [".afjjfa.", ".igbbgi.", "bj....jb", "ee....ee", "bj....jb", ".igbbgi.", ".afjjfa."],
  ];
  for (const { x, y } of line) {
    const ring = rings[y % 1 ? 1 : 0];
    const top = Math.ceil(y - 4);
    drawBox(pixels, x - 2, top + 1, x + 2, top + ring.length - 1, white);
    drawBox(pixels, x - 3, top + 2, x + 3, top + ring.length - 2, white);
    ring.forEach((row, down) => {
      [...row].forEach((share, across) => {
        const at = ((top + down) * pixels.width + x - 4 + across) * 4;
        [31, 78, 19].forEach((shade, channel) => {
          pixels.data[at + channel] += (shade - pixels.data[at + channel]) * shares[share];
        });
      });
    });
  }
  for (const at of [0, 2, 4, 7, 9]) {
    const path = follow(pixels, between(line, at));
    expect(path.marks).toHaveLength(12);
    for (const [index, point] of (path.marks ?? []).entries()) expect(Math.hypot(point.x - line[index].x, point.y - line[index].y)).toBeLessThan(0.3);
    expect(path.doubts).toBeUndefined();
  }
});

test("a line that is lost behind another one right after a mark says so", () => {
  const values = [95, 72, 143, 81, 142, 87, 58, 85];
  const path = follow(twoLines([values, [104, 76, 143, 85, 138, 93, 55, 92]], 1.5), { x: 115, y: 216.5 });
  if (path.left + path.centres.length < 560) expect(path.doubts).toContain("early");
  else expect(worst(path, places(values)) < 1.5 || path.doubts).toBeTruthy();
});

test("the value at the end of a line is not left out because another line hides its last pixels", () => {
  const pixels = sheet(640, 340);
  const under = [...places([30, 80, 55, 120, 90, 150]), { x: 500, y: 180.7 }, { x: 570, y: 130.4 }];
  const over = [...places([200, 190, 210, 180, 200, 210]), { x: 500, y: 61 }, { x: 570, y: 136.7 }];
  drawLine(pixels, under, 3, blue);
  drawLine(pixels, over, 3, orange);
  const { names: _, ...numbers } = axes;
  for (const line of [under, over]) {
    const path = follow(pixels, { x: 535, y: (line[6].y + line[7].y) / 2 });
    const points = samplePath(path, { by: "units", step: 0 }, scaleOf(numbers, "x"), 535);
    const last = points[points.length - 1];
    expect(last.x).toBeCloseTo(570, 0);
    expect(Math.abs(last.y - line[7].y)).toBeLessThan(1);
  }
});

test("a line that ends at the key is not followed into it, wherever its piece in the key begins", () => {
  for (const [from, level, end, width] of [[512, 111, 95, 3], [512, 95, 80, 2], [520, 80, 80, 3], [524, 95, 105, 3], [528, 111, 118, 3], [540, 80, 80, 2]]) {
    const pixels = sheet(640, 340);
    const line = [...places([20, 60, 40, 90, 60, 30]), { x: 500, y: 200 }, { x: 570, y: end }];
    drawLine(pixels, line, width, blue);
    // The key lies over the last of the way: a box, a piece of the line, and a letter.
    drawBox(pixels, 505, 60, 600, 130, [204, 204, 204]);
    drawBox(pixels, 506, 61, 599, 129, [255, 255, 255]);
    drawLine(pixels, [{ x: from, y: level }, { x: from + 40, y: level }], width, blue);
    for (const [x, y, wide, high] of [[0, 0, 2, 13], [2, 0, 5, 2], [2, 5, 5, 2], [2, 11, 6, 2], [6, 2, 2, 3], [7, 7, 2, 4]]) drawBox(pixels, from + 46 + x, level - 7 + y, from + 46 + x + wide, level - 7 + y + high, [20, 20, 20]);
    const path = follow(pixels, { x: 465, y: (line[5].y + line[6].y) / 2 });
    expect(path.doubts).toEqual(["early"]);
    const [x, y] = [path.left + path.centres.length - 0.5, path.centres[path.centres.length - 1]];
    expect(x).toBeLessThan(573);
    expect(Math.abs(y - (200 + ((Math.min(x, 570) - 500) * (end - 200)) / 70))).toBeLessThan(1.5);
  }
});

test("a number that touches a bar does not move its end, and a very low bar counts", () => {
  const pixels = sheet(640, 340);
  gridOf(pixels);
  const values = [120, 45, 160, 3, 88, 140, 2, 70];
  values.forEach((value, index) => {
    drawBox(pixels, 60 + index * 70, 300 - value, 100 + index * 70, 300, blue);
    // Three digits that stand right on the end of the bar, or reach a little way into it.
    const foot = 290 - value - (value < 5 ? 5 : index % 2);
    for (const x of [66, 76, 86]) for (const [left, top, right, bottom] of [[0, 0, 7, 1.4], [0, 4.6, 7, 6], [0, 10, 7, 11.4], [0, 0, 1.4, 6], [5.6, 0, 7, 11.4]]) drawBox(pixels, x + left + index * 70, foot + top, x + right + index * 70, foot + bottom, [64, 64, 64]);
  });
  const bars = barsAt(pixels, { x: 70, y: 250 }).bars;
  expect(bars).toHaveLength(8);
  bars.forEach((bar, index) => expect(Math.abs(300 - bar.end.y - values[index])).toBeLessThan(0.5));
});

const dotsAt = (pixels: Pixels, seed: Point, area: Area = plot) => {
  const dots = findDots(pixels, seed, { area });
  if (typeof dots === "string") throw Error(dots);
  return dots;
};
const away = (points: readonly Point[], places: readonly Point[]) => Math.max(...places.map((place) => Math.min(...points.map((point) => Math.hypot(point.x - place.x, point.y - place.y)))));

test("dots on the axis, at the edge of the chart and behind each other", () => {
  const pixels = sheet(640, 340);
  // The axes are as black as the dots.
  drawBox(pixels, 40, 300, 610, 301, black);
  drawBox(pixels, 40, 40, 41, 301, black);
  const next = chance(5);
  const dots = [{ x: 40.5, y: 200 }, { x: 40.5, y: 300.5 }, { x: 300, y: 300.5 }, { x: 610, y: 90 }, ...Array.from({ length: 16 }, () => ({ x: 70 + next() * 500, y: 60 + next() * 210 }))];
  for (const { x, y } of dots) drawDot(pixels, x, y, 4, black);
  const found = dotsAt(pixels, dots[6]);
  expect(found.points).toHaveLength(dots.length);
  expect(away(found.points, dots)).toBeLessThan(0.8);
});

test("rings, squares and dots that lie over each other are told apart, or said to be uncertain", () => {
  for (const seed of [2, 5, 7, 11, 22]) {
    const next = chance(seed);
    const free = Array.from({ length: 14 }, (_, index) => ({ x: 70 + index * 38, y: 70 + next() * 60 }));
    const pairs = [120, 260, 400, 520].flatMap((x) => {
      const [turn, far] = [2 * Math.PI * next(), 3 + 7 * next()];
      const y = 200 + 40 * next();
      return [{ x, y }, { x: x + far * Math.cos(turn), y: y + far * Math.sin(turn) }];
    });
    const [rings, squares, dots] = [sheet(640, 340), sheet(640, 340), sheet(640, 340)];
    for (const { x, y } of [...free, ...pairs]) {
      drawDot(rings, x, y, 5, green);
      drawDot(rings, x, y, 3.6, white);
      drawBox(squares, x - 5, y - 5, x + 5, y + 5, green);
      drawDot(dots, x, y, 5, green);
    }
    for (const [pixels, off] of [[rings, 4.4], [squares, 0], [dots, 0]] as const) {
      const found = dotsAt(pixels, { x: free[3].x + off, y: free[3].y });
      expect(away(found.points, free)).toBeLessThan(0.5);
      const right = found.points.length === free.length + pairs.length && away(found.points, pairs) < 1.6;
      expect(right || found.doubts.includes(pixels === rings ? "hollow" : "touching")).toBe(true);
    }
  }
});

test("the key is known by its word, also when that is a single letter or a year", () => {
  const next = chance(3);
  const dots = Array.from({ length: 12 }, () => ({ x: 70 + next() * 380, y: 90 + next() * 190 }));
  for (const letters of [1, 4]) {
    const pixels = sheet(640, 340);
    for (const { x, y } of dots) drawDot(pixels, x, y, 4, orange);
    drawDot(pixels, 540, 60, 4, orange);
    for (let letter = 0; letter < letters; letter += 1) for (const [left, top, right, bottom] of [[0, 0, 1.4, 9], [0, 0, 5, 1.4], [0, 4, 5, 5.4], [4, 0, 5.4, 9]]) drawBox(pixels, 550 + letter * 8 + left, 55.5 + top, 550 + letter * 8 + right, 55.5 + bottom, [64, 64, 64]);
    const found = dotsAt(pixels, dots[2]);
    expect(found.points).toHaveLength(12);
    expect(found.doubts).toEqual(["key"]);
  }
});

test("a chart on a grey ground has its axes at the sides of it", () => {
  const pixels = sheet(640, 400);
  drawBox(pixels, 60, 40, 600, 340, [235, 235, 235]);
  for (let y = 70; y < 340; y += 60) drawBox(pixels, 60, y, 600, y + 1, white);
  for (let x = 90; x < 600; x += 80) drawBox(pixels, x, 40, x + 1, 340, white);
  // The line runs nearly straight, and the numbers stand close to the ground.
  drawLine(pixels, [{ x: 90, y: 186 }, { x: 250, y: 176 }, { x: 410, y: 167 }, { x: 570, y: 156 }], 2, blue);
  for (let y = 70; y < 340; y += 60) for (const x of [38, 46]) for (const [left, top, right, bottom] of [[0, -5, 6, -4], [0, 4, 6, 5], [0, -5, 1, 5], [5, -5, 6, 5]]) drawBox(pixels, x + left, y + top, x + right, y + bottom, [77, 77, 77]);
  const found = findAxes(pixels);
  expect(found?.tilt).toBe(0);
  for (const [index, [x, y]] of [[90.5, 340], [570.5, 340], [60, 310.5], [60, 70.5]].entries()) expect(Math.hypot((found?.pins[index].x ?? 0) - x, (found?.pins[index].y ?? 0) - y)).toBeLessThan(0.6);
});

test("a click on the grid beside a line means the line", () => {
  const pixels = sheet(640, 340);
  gridOf(pixels, [120, 120, 120]);
  const line = places([126, 118, 124, 116, 127, 119, 125, 117]);
  drawLine(pixels, line, 2, blue);
  const path = follow(pixels, { x: 218, y: 180.5 });
  expect(worst(path, line)).toBeLessThan(0.6);
});

test("bends a few pixels apart are said to be uncertain", () => {
  const pixels = sheet(640, 340);
  const next = chance(4);
  const line = Array.from({ length: 98 }, (_, index) => ({ x: 80 + index * 5, y: 170 + 120 * (next() - 0.5) }));
  drawLine(pixels, line, 2, blue);
  expect(follow(pixels, between(line, 40)).doubts).toContain("jagged");
});

test("what a reader doubts is still known in the table", () => {
  const pixels = sheet(640, 340);
  const dots = Array.from({ length: 12 }, (_, index) => ({ x: 70 + index * 40, y: 120 + ((index * 53) % 90) }));
  for (const { x, y } of dots) drawDot(pixels, x, y, 5, blue);
  drawDot(pixels, dots[4].x + 5, dots[4].y + 2, 5, orange);
  const series = filled(newSeries("dots"), { kind: "dots", seed: dots[1], dots: dotsAt(pixels, dots[1]) }, axes, []);
  expect(doubtsOf(series, axes)).toEqual(["touching"]);
});
