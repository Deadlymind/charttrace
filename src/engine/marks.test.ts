import { expect, test } from "vitest";
import { type Bars, findBars } from "./bars";
import { findDots } from "./dots";
import { addNoise, chance, drawBox, drawDot, drawLine, sheet } from "./drawing";
import { type Area, type Pixels, type Point, type Rgb, wholeArea } from "./types";

const blue: Rgb = [30, 110, 180];
const orange: Rgb = [230, 120, 40];
const tops = [320.4, 210, 156.7, 402.2, 90.5, 260, 300.9, 180.3];
const bars = (pixels: Pixels, seed: Point, area: Area = wholeArea(pixels)): Bars => {
  const found = findBars(pixels, seed, { area });
  if (typeof found === "string") throw Error(found);
  return found;
};
const near = (found: readonly number[], wanted: readonly number[], limit = 0.35) => {
  expect(found).toHaveLength(wanted.length);
  found.forEach((value, index) => {
    expect(Math.abs(value - wanted[index])).toBeLessThan(limit);
  });
};

test("bars: reads the tops between pixels and leaves the key alone", () => {
  const pixels = sheet(900, 500);
  for (let y = 50; y < 450; y += 50) drawBox(pixels, 60, y - 0.5, 860, y + 0.5, [220, 220, 226]);
  tops.forEach((top, index) => drawBox(pixels, 80 + index * 95, top, 140 + index * 95, 440, blue));
  drawBox(pixels, 60, 440, 860, 441, [60, 60, 60]);
  drawBox(pixels, 800, 20, 814, 34, blue);
  const found = bars(pixels, { x: 100, y: 400 });
  near(found.bars.map((bar) => bar.end.y), tops);
  expect(found.upright).toBe(true);
  expect(found.base).toBeCloseTo(440, 0);
  expect(found.bars[0].end.x).toBe(110);
});

test("bars: cut by grid lines, on dusty old paper", () => {
  const paper: Rgb = [236, 220, 180];
  const pixels = sheet(900, 500, paper);
  tops.forEach((top, index) => drawBox(pixels, 80 + index * 95, top, 140 + index * 95, 440, [150, 50, 40]));
  for (let y = 50; y < 450; y += 50) drawBox(pixels, 60, y - 0.5, 860, y + 0.5, paper);
  addNoise(pixels, 12);
  near(bars(pixels, { x: 100, y: 400 }).bars.map((bar) => bar.end.y), tops, 0.6);
});

test("bars: below zero, lying, outlined, stacked and shoulder to shoulder", () => {
  const below = sheet(900, 500);
  const ends = [100, 180.5, 300, 254.2, 90, 330];
  ends.forEach((end, index) => drawBox(below, 80 + index * 95, Math.min(end, 250), 140 + index * 95, Math.max(end, 250), blue));
  near(bars(below, { x: 100, y: 200 }).bars.map((bar) => bar.end.y), ends);

  const lying = sheet(900, 500);
  const sides = [300.3, 520, 710.8, 250, 640.5];
  sides.forEach((side, index) => drawBox(lying, 100, 40 + index * 90, side, 90 + index * 90, blue));
  const found = bars(lying, { x: 150, y: 60 });
  expect(found.upright).toBe(false);
  near(found.bars.map((bar) => bar.end.x), sides);

  const outlined = sheet(900, 500);
  tops.forEach((top, index) => {
    drawBox(outlined, 80 + index * 95, top, 140 + index * 95, 440, [20, 20, 20]);
    drawBox(outlined, 82 + index * 95, top + 2, 138 + index * 95, 438, [240, 190, 90]);
  });
  // The value is in the middle of the outline, one pixel below its upper edge.
  near(bars(outlined, { x: 100, y: 400 }).bars.map((bar) => bar.end.y), tops.map((top) => top + 1), 0.5);

  const stacked = sheet(900, 500);
  tops.forEach((top, index) => {
    drawBox(stacked, 80 + index * 95, top, 140 + index * 95, 440, blue);
    drawBox(stacked, 80 + index * 95, top - 40 - index * 4, 140 + index * 95, top, orange);
  });
  near(bars(stacked, { x: 90, y: tops[0] - 20 }).bars.map((bar) => bar.end.y), tops.map((top, index) => top - 40 - index * 4));
  near(bars(stacked, { x: 90, y: 430 }).bars.map((bar) => bar.end.y), tops);

  const histogram = sheet(900, 500);
  const heights = [420.5, 380.2, 300, 210.7, 120.4, 120.4, 170, 260.8, 350, 410];
  heights.forEach((top, index) => drawBox(histogram, 100 + index * 60, top, 160 + index * 60, 440, blue));
  near(bars(histogram, { x: 330, y: 400 }).bars.map((bar) => bar.end.y), heights);
});

test("bars: an axis of nearly the same colour does not reach into the gaps", () => {
  // Two bars for each month, with a gap before the first: the axis shows in the gap, and its soft edge looks like the bars.
  const teal: Rgb = [46, 142, 149];
  const grouped = sheet(1280, 880, [247, 241, 226]);
  tops.forEach((top, index) => {
    drawBox(grouped, 150 + index * 130, top, 184 + index * 130, 700, teal);
    drawBox(grouped, 184 + index * 130, top - 60, 218 + index * 130, 700, orange);
  });
  drawBox(grouped, 110, 698.4, 1200, 701.6, [32, 50, 56]);
  addNoise(grouped, 4.5);
  const found = findBars(grouped, { x: 165, y: 650 }, { area: { left: 110, top: 40, right: 1200, bottom: 701 } });
  if (typeof found === "string") throw Error(found);
  near(found.bars.map((bar) => bar.width), tops.map(() => 34), 2.1);
  near(found.bars.map((bar) => bar.end.x), tops.map((_, index) => 167 + index * 130), 1.1);
  near(found.bars.map((bar) => bar.end.y), tops, 0.5);

  for (const thick of [1, 2, 3]) {
    const black = sheet(900, 500);
    tops.forEach((top, index) => drawBox(black, 80 + index * 95, top, 140 + index * 95, 440, [20, 20, 20]));
    drawBox(black, 60, 440, 860, 440 + thick, [20, 20, 20]);
    const same = bars(black, { x: 100, y: 430 });
    near(same.bars.map((bar) => bar.end.y), tops);
    near(same.bars.map((bar) => bar.end.x), tops.map((_, index) => 110 + index * 95));
  }

  // A very low bar between two others stays one.
  const histogram = sheet(700, 500);
  const heights = [420, 380, 434, 300, 210, 260, 350, 410];
  heights.forEach((top, index) => drawBox(histogram, 100 + index * 60, top, 160 + index * 60, 440, blue));
  near(bars(histogram, { x: 330, y: 430 }).bars.map((bar) => bar.end.y), heights);
});

test("bars: paper and thin lines are not bars", () => {
  const pixels = sheet(300, 200);
  drawBox(pixels, 40, 40, 80, 180, blue);
  drawBox(pixels, 20, 180, 280, 182, [20, 20, 20]);
  const area = wholeArea(pixels);
  expect(findBars(pixels, { x: 200, y: 60 }, { area })).toBe("nothing");
  expect(findBars(pixels, { x: 200, y: 181 }, { area })).toBe("nothing");
  expect(findBars(pixels, { x: 900, y: 1 }, { area })).toBe("nothing");
});

test("bars: the paper between the lines of a grid is none, but an outline around it is", () => {
  const values = [30, 80, 55, 120, 90, 150, 60, 110];
  const area = { left: 40, top: 40, right: 610, bottom: 301 };
  const board = (upright: boolean, frame: boolean) => {
    const pixels = sheet(640, 340);
    for (let y = 60; y < 300; y += 40) drawBox(pixels, 40, y, 610, y + 1, [205, 205, 205]);
    if (upright) for (let x = 80; x <= 610; x += 70) drawBox(pixels, x, 40, x + 1, 300, [205, 205, 205]);
    if (frame) for (const x of [40, 609]) drawBox(pixels, x, 40, x + 1, 300, [205, 205, 205]);
    drawBox(pixels, 40, 299, 610, 301, [90, 90, 90]);
    return pixels;
  };
  for (const upright of [false, true]) {
    for (const frame of [false, true]) {
      const pixels = board(upright, frame);
      for (const seed of [{ x: 300, y: 120 }, { x: 300, y: 85 }, { x: 105, y: 270 }]) expect(findBars(pixels, seed, { area })).toBe("nothing");
      values.forEach((value, index) => drawBox(pixels, 60 + index * 65, 299 - value, 95 + index * 65, 299, blue));
      for (const seed of [{ x: 300, y: 120 }, { x: 110, y: 270 }]) expect(findBars(pixels, seed, { area })).toBe("nothing");
      near(bars(pixels, { x: 75, y: 285 }).bars.map((bar) => bar.end.y), values.map((value) => 299 - value));
    }
  }
  // Every second bar is filled, as in old prints. The value is in the middle of the outline.
  const outlined = board(false, false);
  values.forEach((value, index) => {
    drawBox(outlined, 60 + index * 65, 299 - value, 95 + index * 65, 299, [30, 30, 30]);
    drawBox(outlined, 62 + index * 65, 301 - value, 93 + index * 65, 297, index % 2 ? [150, 150, 150] : [255, 255, 255]);
  });
  near(bars(outlined, { x: 205, y: 280 }).bars.map((bar) => bar.end.y), [270, 245, 210, 240]);
});

test("bars: an outline counts, but not the paper between it and the axes", () => {
  const [black, navy]: Rgb[] = [[0, 0, 0], [31, 56, 100]];
  const area = { left: 40, top: 20, right: 610, bottom: 301 };
  for (const grid of [false, true]) {
    for (const wide of [35, 65]) {
      const pixels = sheet(640, 340);
      if (grid) for (let y = 60; y < 299; y += 40) drawBox(pixels, 40, y, 610, y + 1, [217, 217, 217]);
      drawBox(pixels, 40, 20, 41, 300, black);
      drawBox(pixels, 40, 299, 610, 300, black);
      // 115 and 75 end a few pixels below a line of the grid. Three bars of the same height share their outlines when there is no gap.
      const values = [30, 115, 115, 115, 75, 150, 60, 110];
      values.forEach((value, index) => {
        const x = 70 + index * 65;
        drawBox(pixels, x, 300 - value, x + wide + 1, 301, navy);
        drawBox(pixels, x + 1, 301 - value, x + wide, 300, [255, 255, 255]);
      });
      near(bars(pixels, { x: 70 + 65 + 17, y: 260 }, area).bars.map((bar) => bar.end.y), values.map((value) => 300.5 - value));
      expect(findBars(pixels, { x: 55, y: 200 }, { area })).toBe("nothing");
    }
  }
});

const dots = (pixels: Pixels, seed: Point) => {
  const found = findDots(pixels, seed, { area: wholeArea(pixels) });
  if (typeof found === "string") throw Error(found);
  return found;
};
const nearest = (points: readonly Point[], place: Point) => Math.min(...points.map((point) => Math.hypot(point.x - place.x, point.y - place.y)));

test("bars: a line of the grid that touches the end of one does not move it", () => {
  const styles: { ground: Rgb; grid: Rgb; ink: Rgb; line?: Rgb }[] = [
    { ground: [192, 192, 192], grid: [0, 0, 0], ink: [153, 153, 255], line: [0, 0, 0] },
    { ground: [229, 236, 246], grid: [255, 255, 255], ink: [99, 110, 250] },
    { ground: [255, 255, 255], grid: [60, 60, 60], ink: [68, 114, 196] },
  ];
  for (const { ground, grid, ink, line } of styles) {
    for (const half of [0, 0.5]) {
      for (let gap = 0; gap <= 8; gap += 1) {
        const pixels = sheet(640, 340);
        drawBox(pixels, 40, 40, 601, 301, ground);
        for (let y = 60; y < 300; y += 60) drawBox(pixels, 40, y + half, 601, y + 1 + half, grid);
        drawBox(pixels, 40, 300, 601, 301, [0, 0, 0]);
        const ends = [120 + gap, 200, 180 + gap, 230, 60 + gap];
        ends.forEach((end, index) => {
          const left = 70 + index * 100;
          drawBox(pixels, left, end + half, left + 30, 300.5, line ?? ink);
          if (line) drawBox(pixels, left + 1, end + 1 + half, left + 29, 300, ink);
        });
        // An outline belongs to a bar up to its middle.
        near(bars(pixels, { x: 185, y: 260 }, { left: 41, top: 41, right: 600, bottom: 301 }).bars.map((bar) => bar.end.y), ends.map((end) => end + half + (line ? 0.5 : 0)), 0.1);
      }
    }
  }
});

test("bars: tall ones are not lost where the page is a little askew, nor cut up where others cover a strip of them", () => {
  const heights = [60, 330, 90, 380, 80, 130, 350, 70];
  for (const lean of [0.026, -0.044]) {
    const askew = sheet(900, 500);
    const feet = heights.map((_, index) => ({ x: 90 + index * 95, y: 440 - (index - 4) * 95 * lean }));
    heights.forEach((height, index) => drawLine(askew, [feet[index], { x: feet[index].x - height * lean, y: feet[index].y - height }], 9, blue));
    const found = bars(askew, { x: feet[0].x - 30 * lean, y: feet[0].y - 30 });
    near(found.bars.map((bar) => bar.end.x), feet.map((foot, index) => foot.x - heights[index] * lean), 1.3);
  }
  const covered = sheet(900, 500);
  tops.forEach((top, index) => {
    drawBox(covered, 80 + index * 95, top, 112 + index * 95, 440, blue);
    drawBox(covered, 108 + index * 95, 440 - (440 - top) * 0.7, 140 + index * 95, 440, orange);
  });
  near(bars(covered, { x: 90, y: 430 }).bars.map((bar) => bar.end.y), tops);
});

test("dots: every one of them, to a fraction of a pixel", () => {
  const pixels = sheet(900, 560);
  const next = chance(2);
  for (let x = 80; x <= 860; x += 78) drawBox(pixels, x - 0.5, 40, x + 0.5, 500, [225, 228, 235]);
  const truth = Array.from({ length: 60 }, () => ({ x: 100 + next() * 740, y: 60 + next() * 420 }));
  for (const { x, y } of truth) drawDot(pixels, x, y, 6, [200, 60, 50]);
  addNoise(pixels, 8);
  const found = dots(pixels, truth[3]);
  expect(found.points).toHaveLength(60);
  expect(found.radius).toBeCloseTo(6, 0);
  const misses = truth.map((place) => nearest(found.points, place));
  expect(misses.reduce((sum, miss) => sum + miss, 0) / misses.length).toBeLessThan(0.12);
});

test("dots: pulls apart the ones that touch", () => {
  const pixels = sheet(900, 300);
  const truth: Point[] = [{ x: 60, y: 60 }];
  for (let index = 0; index < 8; index += 1) {
    const angle = (index * Math.PI) / 8;
    for (const side of [-5, 5]) truth.push({ x: 100 + index * 95 + side * Math.cos(angle), y: 150 + side * Math.sin(angle) });
  }
  for (const { x, y } of truth) drawDot(pixels, x, y, 7, blue);
  const found = dots(pixels, truth[0]);
  expect(found.points).toHaveLength(17);
  expect(found.parted).toBe(16);
  for (const place of truth) expect(nearest(found.points, place)).toBeLessThan(1.6);
});

test("dots: hollow ones, and lines that are none", () => {
  const pixels = sheet(300, 200);
  const truth = [{ x: 60, y: 60 }, { x: 150, y: 90.5 }, { x: 240, y: 120 }];
  for (const { x, y } of truth) {
    drawDot(pixels, x, y, 7, [30, 30, 30]);
    drawDot(pixels, x, y, 5, [255, 255, 255]);
  }
  drawBox(pixels, 20, 180, 280, 182, [30, 30, 30]);
  const found = dots(pixels, { x: 66, y: 60 });
  expect(found.points).toHaveLength(3);
  for (const place of truth) expect(nearest(found.points, place)).toBeLessThan(0.2);
  expect(findDots(pixels, { x: 150, y: 181 }, { area: wholeArea(pixels) })).toBe("not-a-dot");
  expect(findDots(pixels, { x: 110, y: 20 }, { area: wholeArea(pixels) })).toBe("nothing");
});
