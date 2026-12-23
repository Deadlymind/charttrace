import { expect, test } from "vitest";
import { sharpen } from "./bends";
import { checkLine, lineError } from "./check";
import { difference, probe } from "./colour";
import { addNoise, drawBox, drawDot, drawLine, sheet } from "./drawing";
import { better, followLine, readAt, strokeAt } from "./line";
import { corners, heightAt, type Path, pointsAt, pointsEvery } from "./path";
import { type Point, type Rgb, wholeArea } from "./types";

const ink: Rgb = [30, 30, 34];
const pale: Rgb = [224, 229, 237];
const values = [16, 24, 42, 36, 48, 61, 50, 41, 55, 75, 70, 80, 92];
const truth = values.map((value, index) => ({ x: 90 + index * 70, y: 460 - value * 4 }));
const heightOn = (points: readonly Point[], x: number) => {
  const next = Math.max(1, points.findIndex((point) => point.x >= x));
  const [a, b] = [points[next - 1], points[next]];
  return a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
};
const follow = (...input: Parameters<typeof followLine>): Path => {
  const path = followLine(...input);
  if (!path) throw Error("no line found");
  return path;
};
/** The largest distance between a path and the line it was drawn from, away from the corners. */
const worst = (path: Path, points: readonly Point[], margin = 4) => {
  let most = 0;
  for (let x = points[0].x + margin; x <= points[points.length - 1].x - margin; x += 1) {
    if (points.some((point) => Math.abs(point.x - x) < margin)) continue;
    most = Math.max(most, Math.abs((heightAt(path, x) ?? 1e9) - heightOn(points, x)));
  }
  return most;
};
const wave = (height: (x: number) => number) => Array.from({ length: 421 }, (_, index) => ({ x: 80 + index * 2, y: height(80 + index * 2) }));

test("finds the middle of a stroke between two pixels", () => {
  const pixels = sheet(60, 40);
  drawBox(pixels, 0, 17.3, 60, 21.3, ink);
  const path = follow(pixels, { x: 20, y: 19 }, { area: wholeArea(pixels) });
  expect(path.left).toBe(0);
  expect(path.centres).toHaveLength(60);
  for (const centre of path.centres) expect(centre).toBeCloseTo(19.3, 1);
});

test("follows lines of any thickness to a tenth of a pixel, over a grid", () => {
  for (const width of [1, 1.4, 2, 3, 5, 9]) {
    const pixels = sheet(1000, 540, [255, 253, 250]);
    for (let y = 60; y <= 460; y += 80) drawBox(pixels, 90, y - 0.5, 930, y + 0.5, pale);
    for (let x = 90; x <= 930; x += 70) drawBox(pixels, x - 0.5, 60, x + 0.5, 460, pale);
    drawLine(pixels, truth, width, [5, 134, 117]);
    const path = follow(pixels, { x: 300, y: heightOn(truth, 300) + 2 }, { area: wholeArea(pixels) });
    expect(worst(path, truth, width + 3)).toBeLessThan(0.15);
  }
});

test("a hairline has its full colour, wherever it is clicked", () => {
  const colour: Rgb = [31, 119, 180];
  // The level part lies between two rows of pixels, and neither of them is ever filled.
  const line = [98, 104, 111, 121.6, 150, 170.3, 174, 186, 236.04, 236.04, 246, 259, 258, 258.6].map((y, index) => ({ x: 48.5 + index * 31.85, y }));
  const pixels = sheet(500, 340);
  drawLine(pixels, line, 1.5, colour);
  for (let index = 0; index < line.length - 1; index += 1) {
    const x = line[index].x + 16;
    const path = follow(pixels, { x, y: heightOn(line, x) }, { area: wholeArea(pixels) });
    expect(difference(path.ink, colour)).toBeLessThan(20);
    expect(path.doubts).toBeUndefined();
    expect(worst(path, line)).toBeLessThan(0.4);
  }
});

test("a hairline goes on behind marks of another colour", () => {
  const line = [30, 73, 80, 87, 90, 150, 60, 110].map((value, index) => ({ x: 80 + index * 70, y: 300 - value }));
  const colours: Rgb[] = [[150, 150, 150], [120, 170, 220]];
  for (const width of [1, 1.5]) {
    for (const colour of colours) {
      for (const radius of [3, 5]) {
        const pixels = sheet(640, 340);
        for (let y = 60; y < 300; y += 40) drawBox(pixels, 40, y, 610, y + 1, [217, 217, 217]);
        drawLine(pixels, line, width, colour);
        for (const { x, y } of line) drawDot(pixels, x, y, radius, [31, 78, 121]);
        const path = follow(pixels, { x: 465, y: 195 }, { area: wholeArea(pixels) });
        expect(Math.max(...line.map(({ x, y }) => Math.abs((heightAt(path, x) ?? 1e9) - y)))).toBeLessThan(1);
        expect(path.doubts).toBeUndefined();
      }
    }
  }
});

test("dust on old paper costs little", () => {
  const pixels = sheet(1000, 540, [236, 220, 180]);
  drawLine(pixels, truth, 4, [60, 45, 30]);
  addNoise(pixels, 12);
  expect(worst(follow(pixels, { x: 300, y: heightOn(truth, 300) }, { area: wholeArea(pixels) }), truth, 7)).toBeLessThan(0.25);
});

test("the corners of a line are the points it was drawn from", () => {
  const pixels = sheet(1000, 540);
  drawLine(pixels, truth, 3, ink);
  const found = corners(follow(pixels, { x: 300, y: heightOn(truth, 300) }, { area: wholeArea(pixels) }));
  expect(found).toHaveLength(truth.length);
  found.slice(1, -1).forEach((point, index) => {
    expect(Math.abs(point.x - truth[index + 1].x)).toBeLessThan(0.3);
    expect(Math.abs(point.y - truth[index + 1].y)).toBeLessThan(0.3);
  });
});

test("reads the points a line was drawn from, not the rounded ink beside them", () => {
  const steep = [40, 60, 52, 150, 300, 430, 260, 210, 330, 300, 170, 90, 120].map((y, index) => ({ x: 90 + index * 70, y: 480 - y }));
  for (const [width, dust] of [[1.5, 0], [3, 0], [5, 0], [8, 0], [4, 10]]) {
    const pixels = sheet(1000, 540);
    drawLine(pixels, steep, width, ink);
    if (dust) addNoise(pixels, dust);
    const path = follow(pixels, { x: 300, y: heightOn(steep, 300) }, { area: wholeArea(pixels) });
    // Both ends too, where the stroke is cut off.
    for (const point of steep) expect(Math.abs((heightAt(path, point.x) ?? 1e9) - point.y)).toBeLessThan(dust ? 0.6 : 0.35);
    expect(path.bends.length).toBeGreaterThanOrEqual(8);
    // The loupe on the home page reads one place at a time and finds the same.
    for (const point of steep.slice(1, -1)) expect(Math.abs((readAt(pixels, point.x, 270, 260, path, wholeArea(pixels)) ?? 1e9) - point.y)).toBeLessThan(dust ? 0.6 : 0.35);
  }
});

test("reads a large scan as closely as a small one", () => {
  const steep = [40, 60, 52, 150, 300, 430, 260, 210, 330, 300, 170, 90, 120].map((y, index) => ({ x: (90 + index * 70) * 4, y: (480 - y) * 4 }));
  const pixels = sheet(4000, 2160);
  drawLine(pixels, steep, 16, ink);
  const path = follow(pixels, { x: 1200, y: heightOn(steep, 1200) }, { area: wholeArea(pixels) });
  expect(path.bends).toHaveLength(11);
  for (const point of steep) expect(Math.abs((heightAt(path, point.x) ?? 1e9) - point.y)).toBeLessThan(0.35 * 4);
});

test("a round curve has no corners", () => {
  for (const [height, long] of [[150, 120], [60, 20], [30, 9]]) {
    const pixels = sheet(1000, 540);
    const line = wave((x) => 270 - height * Math.sin(x / long));
    drawLine(pixels, line, 3, ink);
    const path = follow(pixels, { x: 200, y: heightOn(line, 200) }, { area: wholeArea(pixels) });
    expect(path.bends).toHaveLength(0);
  }
});

test("says honestly how far off a reading may be", () => {
  for (const [width, dust] of [[1.5, 0], [3, 0], [3, 20], [6, 0], [6, 30], [10, 40]]) {
    const pixels = sheet(1000, 540, [236, 220, 180]);
    drawLine(pixels, truth, width, [60, 45, 30]);
    if (dust) addNoise(pixels, dust);
    const path = follow(pixels, { x: 300, y: heightOn(truth, 300) }, { area: wholeArea(pixels) });
    const said = lineError(path);
    const off = truth.flatMap((point, index) => [point, ...(index ? [{ x: (point.x + truth[index - 1].x) / 2, y: (point.y + truth[index - 1].y) / 2 }] : [])]).map((point) => Math.abs((heightAt(path, point.x) ?? 1e9) - point.y));
    // Nine in ten readings are closer, but the estimate is no excuse either.
    expect(off.filter((one) => one <= said).length / off.length).toBeGreaterThanOrEqual(0.9);
    expect(said).toBeLessThan(0.75);
  }
});

test("bridges the gaps of a dashed line", () => {
  const pixels = sheet(1000, 540);
  const line = wave((x) => 270 - 150 * Math.sin(x / 120));
  for (let index = 0; index < line.length; index += 12) drawLine(pixels, line.slice(index, index + 7), 3, ink);
  const path = follow(pixels, { x: 200, y: heightOn(line, 200) }, { area: wholeArea(pixels) });
  expect(path.left).toBeLessThan(82);
  expect(path.left + path.centres.length).toBeGreaterThan(900);
  for (let x = 90; x < 900; x += 7) expect(Math.abs((heightAt(path, x) ?? 1e9) - heightOn(line, x))).toBeLessThan(0.4);
});

test("goes straight on where two lines of one colour cross", () => {
  const pixels = sheet(1000, 540);
  const falling = wave((x) => 120 + (x - 80) * 0.35);
  const rising = wave((x) => 420 - (x - 80) * 0.35);
  drawLine(pixels, falling, 4, ink);
  drawLine(pixels, rising, 4, ink);
  for (const line of [falling, rising]) expect(worst(follow(pixels, { x: 200, y: heightOn(line, 200) }, { area: wholeArea(pixels) }), line, 0)).toBeLessThan(0.8);
});

test("follows the one of two equal lines that was clicked, also where it goes on beyond the area", () => {
  const pixels = sheet(120, 90);
  drawBox(pixels, 0, 20, 120, 23, ink);
  drawBox(pixels, 0, 60, 120, 63, ink);
  const area = { left: 20, top: 0, right: 100, bottom: 90 };
  const path = follow(pixels, { x: 40, y: 61 }, { area });
  expect(path.left).toBe(0);
  expect(path.centres).toHaveLength(120);
  for (const centre of path.centres) expect(centre).toBeCloseTo(61.5, 5);
  expect(followLine(pixels, { x: 5, y: 61 }, { area })).toBeNull();
  expect(followLine(pixels, { x: 40, y: 41 }, { area })).toBeNull();
});

test("a click on the tint under an area chart counts for the line above it", () => {
  const pixels = sheet(1000, 540);
  const line = wave((x) => 270 - 150 * Math.sin(x / 140));
  for (let x = 80; x < 920; x += 1) drawBox(pixels, x, heightOn(line, x + 0.5), x + 1, 500, [190, 220, 215]);
  drawLine(pixels, line, 4, [5, 134, 117]);
  expect(worst(follow(pixels, { x: 200, y: heightOn(line, 200) + 6 }, { area: wholeArea(pixels) }), line, 2)).toBeLessThan(0.2);
});

test("empty paper, filled areas and places outside give nothing", () => {
  const pixels = sheet(200, 100);
  const area = wholeArea(pixels);
  for (const place of [{ x: 100, y: 50 }, { x: -1, y: 0 }, { x: Number.NaN, y: 3 }, { x: 200, y: 50 }]) expect(followLine(pixels, place, { area })).toBeNull();
  drawBox(pixels, 0, 0, 200, 100, ink);
  expect(probe(pixels, { x: 100, y: 50 }, area)).toBeNull();
});

test("a grid line from top to bottom is not a curve", () => {
  const pixels = sheet(200, 100);
  drawBox(pixels, 99, 0, 101, 100, ink);
  expect(followLine(pixels, { x: 100, y: 50 }, { area: wholeArea(pixels) })).toBeNull();
});

test("a grid as dark as the line does not lead it astray", () => {
  const pixels = sheet(1000, 520);
  // Dashed from top to bottom, and with the horizontal lines drawn over it in another shade.
  for (const { x } of truth) for (let y = 60; y < 460; y += 10) drawBox(pixels, x - 1, y, x + 1, y + 6, ink);
  for (let y = 60; y <= 460; y += 80) drawBox(pixels, 90, y - 1, 930, y + 1, [150, 150, 154]);
  drawBox(pixels, 90, 300, 930, 302, ink);
  drawLine(pixels, truth, 2, ink);
  const area = { left: 91, top: 61, right: 930, bottom: 459 };
  for (const x of [200, 477, 800]) expect(worst(follow(pixels, { x, y: heightOn(truth, x) }, { area }), truth)).toBeLessThan(1.6);
  // Where the line crosses the grid is where most people click.
  expect(worst(follow(pixels, { x: truth[6].x, y: truth[6].y }, { area }), truth)).toBeLessThan(1.6);
  // Between two dashes there is nothing but grid.
  expect(followLine(pixels, { x: truth[6].x, y: 130 }, { area })).toBeNull();
});

test("two lines of different colours that part again at a small angle", () => {
  const pixels = sheet(700, 400);
  const other = [{ x: 40, y: 180 }, { x: 660, y: 240 }];
  const own = [{ x: 40, y: 240 }, { x: 660, y: 170 }];
  drawLine(pixels, own, 3, [31, 119, 180]);
  drawLine(pixels, other, 3, [100, 100, 150]);
  for (const x of [60, 640]) {
    expect(worst(follow(pixels, { x, y: heightOn(own, x) }, { area: wholeArea(pixels), tolerance: 100 }), own)).toBeLessThan(2.2);
    expect(worst(follow(pixels, { x, y: heightOn(other, x) }, { area: wholeArea(pixels), tolerance: 100 }), other)).toBeLessThan(2.2);
  }
});

test("sets points at given places, every few pixels, and reads single columns", () => {
  const pixels = sheet(100, 60);
  drawLine(pixels, [{ x: 10, y: 50 }, { x: 90, y: 10 }], 3, ink);
  const path = follow(pixels, { x: 50, y: 30 }, { area: wholeArea(pixels) });
  expect(pointsAt(path, [30, 500])).toHaveLength(1);
  expect(pointsAt(path, [30])[0].y).toBeCloseTo(40, 1);
  const every = pointsEvery(path, 10, 50.2);
  expect(every.some((point) => point.x === 50.5)).toBe(true);
  expect(every[1].x - every[0].x).toBe(10);
  expect(strokeAt(pixels, 30, 38, 8, path, wholeArea(pixels))).toBeCloseTo(39.75, 1);
  expect(strokeAt(pixels, 30, 10, 5, path, wholeArea(pixels))).toBeNull();
});

test("dust on two steep strokes does not hide the corner between them", () => {
  // From a picture that was sent around: every second column is a little too high.
  const heights = [172, 168.7, 165.3, 162, 158.7, 155.8, 151.9, 148.6, 145.3, 141.8, 138.2, 134.4, 131.6, 129.8, 130.7, 131.3, 135.9, 137.6, 142, 143.9, 147.9, 149.5, 153, 155.5, 160.2];
  const [bend, ...more] = sharpen(heights, 2);
  expect(more).toEqual([]);
  expect(Math.abs(bend.at - 13.33)).toBeLessThan(0.2);
  expect(Math.abs(bend.height - 127.1)).toBeLessThan(0.6);
});

test("a few thick places on a line are no marks", () => {
  const heights = [77.1, 178.3, 169.4, 272.7, 373.9, 373.9, 373.9, 330.5, 217.2, 252.7, 212.7, 182.7, 289.4, 221.6, 229.4, 239.4];
  const line = heights.map((y, index) => ({ x: 60.5 + index * 34.667, y }));
  const pixels = sheet(700, 450);
  drawLine(pixels, line, 2, [239, 85, 59]);
  for (const [x, y, radius] of [[117.3, 172.5, 1.7], [297.7, 336.9, 1.7], [337.9, 218.6, 1.8], [441.8, 183.9, 1.8], [476.5, 286.7, 2.2]]) drawDot(pixels, x, y, radius, [239, 85, 59]);
  const path = follow(pixels, { x: 390, y: 232.5 }, { area: wholeArea(pixels) });
  expect(path.marks).toBe(undefined);
  for (const index of [2, 8, 11, 12]) expect(Math.abs((heightAt(path, line[index].x) ?? 0) - line[index].y), String(index)).toBeLessThan(0.6);
});

test("thick places that are hardly wider than the line are no marks either, however many there are", () => {
  const heights = [305.5, 225.5, 270.6, 229.4, 258.1, 288.4, 217.7, 208.4, 147, 220.8, 241, 283.8, 203.7, 196, 214.6, 254.2];
  const line = heights.map((y, index) => ({ x: 60.5 + index * 34.667, y }));
  const pixels = sheet(700, 450);
  drawLine(pixels, line, 2, [0, 204, 150]);
  // Beside nearly every corner, as in a picture that was sent around.
  for (const [x, y, radius] of [[95.4, 226.9, 1.8], [159.8, 234.7, 1.6], [173.7, 237.2, 1.7], [233.7, 287.3, 1.5], [263.6, 227.6, 1.6], [280.3, 214.3, 1.6], [313.5, 190.5, 1.5], [325.8, 168.5, 1.7], [337.7, 149.4, 2.1], [345.2, 161.7, 1.6], [441.5, 282.4, 1.7]]) drawDot(pixels, x, y, radius, [0, 204, 150]);
  const path = follow(pixels, { x: 112.5, y: 248 }, { area: wholeArea(pixels) });
  expect(path.marks).toBe(undefined);
  for (const [index, { x, y }] of line.entries()) expect(Math.abs((heightAt(path, x) ?? 0) - y), String(index)).toBeLessThan(0.4);
});

test("crossings with a line of a similar colour are no marks beside larger ones", () => {
  const pixels = sheet(640, 400);
  drawBox(pixels, 56, 56, 531, 352, [192, 192, 192]);
  for (let y = 56; y < 353; y += 59) drawBox(pixels, 56, y, 531, y + 1, [0, 0, 0]);
  const points = (heights: number[]) => heights.map((y, index) => ({ x: 96 + index * 79, y }));
  const [other, line] = [points([227.6, 221.7, 198.1, 245.3, 209.9, 156.8]), points([209.9, 233.5, 180.4, 115.5, 139.1, 198.1])];
  drawLine(pixels, other, 1.25, [0, 0, 128]);
  for (const { x, y } of other) drawDot(pixels, x, y, 2.5, [0, 0, 128]);
  drawLine(pixels, line, 1.25, [128, 0, 128]);
  // Triangles, as an old spreadsheet draws them.
  for (const { x, y } of line) for (let step = 0; step < 8; step += 0.25) drawBox(pixels, x - (step + 0.25) / 2, y - 4 + step, x + (step + 0.25) / 2, y - 3.75 + step, [128, 0, 128]);
  // Wherever the click hits it, it is the same line.
  for (const index of [1, 3, 4, 5]) {
    const [a, b] = [line[index - 1], line[index]];
    const path = follow(pixels, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, { area: { left: 57, top: 57, right: 530, bottom: 351 } });
    for (const { x, y } of line) expect(Math.abs((heightAt(path, x) ?? 0) - y), `clicked before ${index}, at ${x}`).toBeLessThan(0.5);
  }
});

test("of two ways to follow a line, the one with the marks of that line counts", () => {
  /** A level line from `left` to `right`. Around its marks the ink has another colour. */
  const way = (left: number, right: number, marks: number[]): Parameters<typeof better>[0] => ({
    path: { left, centres: Array.from({ length: right - left }, () => 100), bends: [], thickness: 1.5, ink, paper: [255, 255, 255], tolerance: 90, ...(marks.length ? { marks: marks.map((x) => ({ x, y: 100 })) } : {}) },
    off: Array.from({ length: right - left }, (_, index) => (marks.some((x) => Math.abs(x - left - index) < 12) ? 99 : 5)),
    mixed: 0,
    hidden: 0,
    veiled: 0,
    gaps: [],
    seen: [left, right - 1],
  });
  // A strict look may lose the dark squares at both ends, and stop in front of them.
  const whole = way(102, 530, [102, 209, 316, 423, 530]);
  expect(better(whole, way(115, 517, []))).toBe(whole);
  // A generous one takes the crossings with another line for marks.
  const even = way(110, 545, [110, 197, 284, 371, 458, 545]);
  expect(better(way(109, 549, [110, 162, 197, 237, 284, 371, 458, 494, 525]), even)).toBe(even);
});

test("a corner right beside a crossing with another line keeps its height", () => {
  const along = (heights: readonly number[]) => heights.map((y, index) => ({ x: 60.5 + index * 34.667, y }));
  const [line, other] = [along([213.8, 245, 127.1, 230.5, 251.6, 232.7, 252.7]), along([77.1, 178.3, 169.4, 272.7, 373.9, 373.9, 373.9])];
  for (const [width, x, y] of [[2.2, 216.5, 242.2], [3, 78, 229.5]]) {
    const pixels = sheet(300, 450, [229, 236, 246]);
    drawLine(pixels, line, width, [99, 110, 250]);
    drawLine(pixels, other, width, [239, 85, 59]);
    const path = follow(pixels, { x, y }, { area: wholeArea(pixels) });
    for (const index of [1, 2, 3]) expect(Math.abs((heightAt(path, line[index].x) ?? 0) - line[index].y), `${width}, ${index}`).toBeLessThan(0.8);
  }
});

test("wide bars of nearly the same colour do not hold it up", () => {
  const pixels = sheet(482, 630);
  const own: Rgb = [31, 119, 180];
  const line = [[70, 134], [110, 138], [150, 146], [190, 157], [230, 180], [270, 182], [310, 222], [350, 225], [390, 238], [430, 247], [470, 259]].map(([x, y]) => ({ x, y }));
  drawLine(pixels, line, 2.5, own);
  for (const [index, height] of [138, 246, 253, 253, 215].entries()) drawBox(pixels, 72 + index * 82, 588 - height, 122 + index * 82, 588, [68, 114, 196]);
  const began = performance.now();
  expect(worst(follow(pixels, { x: 210, y: heightOn(line, 210) }, { area: wholeArea(pixels) }), line)).toBeLessThan(0.5);
  // Every pixel of the bars used to be measured again and again, which took far longer.
  expect(performance.now() - began).toBeLessThan(5000);
});

test("the check finds the place that the points cut short", () => {
  const pixels = sheet(300, 200);
  const line = [{ x: 20, y: 150 }, { x: 150, y: 40 }, { x: 280, y: 150 }];
  drawLine(pixels, line, 3, ink);
  const path = follow(pixels, { x: 60, y: heightOn(line, 60) }, { area: wholeArea(pixels) });
  const good = checkLine(path, line);
  expect(good?.average).toBeLessThan(0.1);
  const bad = checkLine(path, [line[0], line[2]]);
  expect(bad?.largest).toBeGreaterThan(105);
  expect(bad?.worst.x).toBeCloseTo(150, -1);
  expect(checkLine(path, [line[0]])).toBeNull();
});
