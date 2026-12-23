import { expect, test } from "vitest";
import { readDay, writeDay } from "./dates";
import { readNumber } from "./amounts";
import { type Axes, marksOn, movedTo, placeOf, plotArea, readOn, readValue, roundSteps, type Scale, scaleOf, tidy, tidyOn, tiltOf, unclearIn } from "./scale";
import type { Point } from "./types";

const base: Axes = {
  pins: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 0, y: 100 },
    { x: 0, y: 0 },
  ],
  values: ["1", "100", "0", "1"],
  logs: [true, false],
  tilted: false,
  frame: null,
};
const scale = (axes: Axes, side: "x" | "y") => {
  const found = scaleOf(axes, side);
  if (!found.ok) throw Error(found.problem);
  return found;
};
const read = (axes: Axes, place: Point) => [readValue(scale(axes, "x"), place), readValue(scale(axes, "y"), place)];
const problem = (axes: Axes, side: "x" | "y") => {
  const found = scaleOf(axes, side);
  return found.ok ? null : found.problem;
};

test("linear, inverted and logarithmic axes", () => {
  const [x, y] = read(base, { x: 50, y: 25 });
  expect(x).toBeCloseTo(10, 10);
  expect(y).toBeCloseTo(0.75, 10);
  expect(problem({ ...base, values: ["0", "100", "0", "1"] }, "x")).toBe("positive");
});

test("the values at the pins themselves are exact", () => {
  const axes: Axes = { ...base, values: ["0.1", "0.7", "-3", "1e-9"], logs: [false, false] };
  expect(read(axes, { x: 0, y: 100 })).toEqual([0.1, -3]);
  expect(read(axes, { x: 100, y: 0 })).toEqual([0.7, 1e-9]);
});

test("extreme logarithmic ranges do not overflow", () => {
  const axes: Axes = { ...base, values: ["1e-200", "1e200", "1", "2"] };
  expect(tidy(readValue(scale(axes, "x"), { x: 50, y: 0 }), 7, 1)).toBe(1);
});

test("says what is missing", () => {
  expect(problem({ ...base, values: ["1", "1", "1", "2"] }, "x")).toBe("same");
  expect(problem({ ...base, values: ["1", "", "1", "2"] }, "x")).toBe("number");
  expect(problem({ ...base, pins: [...base.pins.slice(0, 3), null] }, "y")).toBe("pins");
  expect(problem({ ...base, pins: [base.pins[0], { x: 0.4, y: 80 }, base.pins[2], base.pins[3]] }, "x")).toBe("close");
});

test("an axis with dates counts the days between them", () => {
  // 2024 has 366 days: one pixel for each.
  const axes: Axes = { ...base, pins: [{ x: 0, y: 0 }, { x: 366, y: 0 }, ...base.pins.slice(2)], values: ["Jan 2024", "2025", "0", "1"], logs: [false, false] };
  const x = scale(axes, "x");
  expect([x.dates, scale(axes, "y").dates]).toEqual([true, false]);
  expect(writeDay(readValue(x, { x: 60, y: 0 }))).toBe("2024-03-01");
  expect(tidyOn(x, { x: 60.3, y: 0 }, 3)).toBe(readDay("2024-03-01"));
  expect(tidyOn(x, { x: 1e7, y: 0 }, "auto")).toBeNull();
  expect(x.partOf(readOn(x, "31.12.2024"))).toBeCloseTo(365 / 366, 9);
  expect(marksOn(x, 4).map(({ text }) => text)).toEqual(["2024-01", "2024-04", "2024-07", "2024-10", "2025-01"]);
  expect(marksOn(scale(axes, "y"), 4).map(({ text }) => text)).toEqual(["0", "0.5", "1"]);
  // Two plain years stay numbers, and a date needs another date.
  expect(scale({ ...axes, values: ["2024", "2025", "0", "1"] }, "x").dates).toBe(false);
  expect(problem({ ...axes, values: ["Jan 2024", "12", "0", "1"] }, "x")).toBe("number");
  expect(problem({ ...axes, logs: [true, false] }, "x")).toBe("dates");
});

test("on a straight page only the distance along the axis counts", () => {
  const axes: Axes = { ...base, pins: [{ x: 0, y: 40 }, { x: 100, y: 7 }, { x: 60, y: 100 }, { x: 3, y: 0 }], values: ["0", "10", "0", "10"], logs: [false, false] };
  expect(read(axes, { x: 50, y: 20 })).toEqual([5, 8]);
});

test("a turned page is read along its own axes, and back", () => {
  const angle = 0.05;
  const turn = (x: number, y: number): Point => ({ x: 300 + x * Math.cos(angle) - y * Math.sin(angle), y: 200 + x * Math.sin(angle) + y * Math.cos(angle) });
  const axes: Axes = { pins: [turn(0, 0), turn(200, 0), turn(0, 0), turn(0, -100)], values: ["0", "20", "0", "10"], logs: [false, false], tilted: true, frame: null };
  const place = turn(50, -30);
  const [x, y] = read(axes, place);
  expect(x).toBeCloseTo(5, 9);
  expect(y).toBeCloseTo(3, 9);
  const back = placeOf(axes, scale(axes, "x"), scale(axes, "y"), 5, 3);
  expect(back.x).toBeCloseTo(place.x, 9);
  expect(back.y).toBeCloseTo(place.y, 9);
  expect(tiltOf(axes).x).toBeCloseTo((angle * 180) / Math.PI, 6);
  expect(tiltOf(axes).y).toBeCloseTo((angle * 180) / Math.PI, 6);
});

test("reads numbers the way people write them", () => {
  const cases: [string, number][] = [["12", 12], ["1,5", 1.5], ["1.5", 1.5], ["1,200", 1200], ["1 200", 1200], ["1.200.000", 1_200_000], ["1,200.5", 1200.5], ["−4", -4], ["10^3", 1000], ["2×10^-2", 0.02], ["5e6", 5e6], ["٣٫٥", 3.5], [".5", 0.5], ["0,5", 0.5], ["1.234,5", 1234.5], ["-1.234.567,8", -1_234_567.8]];
  for (const [text, value] of cases) expect(readNumber(text)).toBeCloseTo(value, 12);
  for (const text of ["", "abc", "1-2", "--3"]) expect(readNumber(text)).toBeNaN();
});

test("reads numbers with what is printed around them", () => {
  const cases: [string, number][] = [["70%", 70], ["70 %", 70], ["$70", 70], ["-$70", -70], ["€ 1.200,50", 1200.5], ["CHF 20", 20], ["12 km/h", 12], ["5m", 5], ["10^3 m", 1000], ["20k", 20_000], ["$1.1M", 1_100_000], ["70 Mio", 7e7], ["70 Mio. €", 7e7], ["US$5bn", 5e9], ["1,2 млн", 1_200_000]];
  for (const [text, value] of cases) expect(readNumber(text), text).toBe(value);
  for (const text of ["$", "%", "5 May", "Q1", "12 or 15", "5)", "10:30"]) expect(readNumber(text), text).toBeNaN();
  const ends = (...values: string[]) => problem({ ...base, values: ["1", "2", ...values] }, "y");
  expect([ends("0", "70%"), ends("20 %", "70%"), ends("500", "1k"), ends("20 %", "$70"), ends("5 kg", "5 m")]).toEqual([null, null, null, "units", "units"]);
});

test("1.234 is asked about, unless another value or a person tells what the point means", () => {
  const open = (values: string[], decimal?: Axes["decimal"]) => {
    const axes: Axes = { ...base, values, logs: [false, false], ...(decimal && { decimal }) };
    const unclear = unclearIn(axes);
    return [unclear && [unclear.index, unclear.value, unclear.other], [readValue(scale(axes, "y"), { x: 0, y: 100 }), readValue(scale(axes, "y"), { x: 0, y: 0 })]];
  };
  expect(open(["1", "2", "0", "8.000"])).toEqual([[3, 8, 8000], [0, 8]]);
  expect(open(["1", "2", "0", "$8,000"])).toEqual([[3, 8000, 8], [0, 8000]]);
  // 1.250.000 has two points, and 0,5 has its decimals behind a comma.
  expect(open(["1", "2", "250.000", "1.250.000"])).toEqual([null, [250_000, 1_250_000]]);
  expect(open(["0,5", "2", "0", "8.000"])).toEqual([null, [0, 8000]]);
  expect(open(["0.5", "2", "0", "8.250"])).toEqual([null, [0, 8.25]]);
  expect(open(["1", "2", "0", "8.000"], ",")).toEqual([null, [0, 8000]]);
  expect(open(["1", "2", "0", "8.000"], ".")).toEqual([null, [0, 8]]);
});

test("keeps the digits that the picture can show, and no more", () => {
  expect(tidy(41.96428, "auto", 0.25)).toBe(41.96);
  expect(tidy(411.63, "auto", 1.02)).toBe(411.6);
  expect(tidy(123456.7, "auto", 2500)).toBe(123500);
  expect(tidy(1999.99, "auto", 0.9)).toBe(2000);
  expect(Object.is(tidy(-0.001, "auto", 1), 0)).toBe(true);
  expect(tidy(0.6667, 3, 0.25)).toBe(0.667);
});

test("the reading area takes the pins in any order", () => {
  const axes: Axes = { ...base, pins: [{ x: 160, y: 0 }, { x: 40, y: 0 }, { x: 0, y: 30 }, { x: 0, y: 130 }] };
  const area = plotArea(axes, { width: 200, height: 140 });
  expect(area.left).toBeLessThan(40);
  expect(area.left).toBeGreaterThan(30);
  expect(area.top).toBeLessThan(30);
  expect(area.right).toBeLessThan(175);
  expect(area.bottom).toBeLessThanOrEqual(140);
  expect(plotArea({ ...axes, pins: [null, null, null, null] }, { width: 200, height: 140 })).toEqual({ left: 0, top: 0, right: 200, bottom: 140 });
});

test("round steps for scales and grids", () => {
  expect(roundSteps(0, 12, 6)).toEqual([0, 2, 4, 6, 8, 10, 12]);
  expect(roundSteps(1, 1000, 5, true)).toEqual([1, 10, 100, 1000]);
  expect(roundSteps(100, 0, 5)).toEqual([0, 20, 40, 60, 80, 100]);
  expect((scale(base, "x") as Scale).worth(1)).toBeGreaterThan((scale(base, "x") as Scale).worth(0));
});

test("a point can be moved by its value, also on a tilted page", () => {
  const turned: Axes = { pins: [{ x: 10, y: 200 }, { x: 208, y: 214 }, { x: 10, y: 200 }, { x: 24, y: 2 }], values: ["0", "10", "1", "1000"], logs: [false, true], tilted: true, frame: null };
  const from = { x: 90, y: 120 };
  const [x] = read(turned, from);
  const moved = movedTo(scale(turned, "y"), from, 250);
  expect(read(turned, moved)[1]).toBeCloseTo(250, 6);
  expect(read(turned, moved)[0]).toBeCloseTo(x, 9);
});
