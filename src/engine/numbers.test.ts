import { expect, test } from "vitest";
import { blur, shrink } from "./damage";
import { dayOf, writeDay } from "./dates";
import { barPoints, emptyAxes, handyStep, isReady, nameBar, namesOfBars, newSeries, readingsOf, samplePath, scalesOf, type Series } from "./document";
import { drawBox, drawDot, drawLine, sheet } from "./drawing";
import { equation, fitCurve, type Fit, formula, inWords } from "./fit";
import { followLine } from "./line";
import type { Axes } from "./scale";
import { columnsOf, type Named, tableText } from "./table";
import { type Point, wholeArea } from "./types";

const years = Array.from({ length: 20 }, (_, index) => 1894 + index);
const fit = (...input: Parameters<typeof fitCurve>): Fit => {
  const found = fitCurve(...input);
  if (typeof found === "string") throw Error(found);
  return found;
};

test("fits lines and polynomials, also far from zero", () => {
  const line = fit(years.map((x) => [x, 3 * (x - 1894) + 7]), "line");
  expect(line.r2).toBeCloseTo(1, 12);
  expect(line.at(1900)).toBeCloseTo(25, 9);
  expect(equation(line)).toBe("y = 3t + 7, t = x − 1894");
  expect(formula(line)).toBe("=7+3*(A2-1894)");
  const cubic = fit(years.map((x) => [x, 0.5 * (x - 1900) ** 3 - 2 * (x - 1900) + 1]), "polynomial", 3);
  expect(cubic.at(1910)).toBeCloseTo(481, 6);
  expect(equation(fit([0, 1, 2, 3].map((x) => [x, x * x - 0.4 * x + 12]), "polynomial", 2))).toBe("y = x² − 0.4x + 12");
});

test("fits exponentials to all points alike, and on a logarithmic axis", () => {
  const halves = fit([0, 1, 2, 3].map((x) => [x, 100 / 2 ** x]), "exponential");
  expect(halves.terms[1]).toBeCloseTo(-Math.LN2, 9);
  const rough = years.map((x) => [x, 12 * Math.exp(0.21 * (x - 1894)) + ((x * 7) % 3) - 1] as const);
  const plain = fit(rough, "exponential");
  expect(plain.terms[1]).toBeCloseTo(0.21, 2);
  expect(plain.r2).toBeGreaterThan(0.9999);
  expect(fit(rough, "exponential", 2, true).error).toBeGreaterThanOrEqual(plain.error);
  expect(fit([1, 2, 4, 8].map((x) => [x, 5 * x ** -1.5]), "power").terms[1]).toBeCloseTo(-1.5, 9);
  expect(fit([1, 2, 4, 8].map((x) => [x, 5 - 2 * Math.log(x)]), "logarithm").terms[1]).toBeCloseTo(-2, 9);
});

test("says why a curve cannot be fitted", () => {
  expect(fitCurve([[0, 1]], "line")).toBe("few");
  expect(fitCurve([[1, 1], [1, 2]], "line")).toBe("same");
  expect(fitCurve([[0, 1], [1, 2]], "polynomial", 2)).toBe("few");
  expect(fitCurve([[0, 1], [1, -2]], "exponential")).toBe("positive");
  expect(fitCurve([[0, 1], [1, 2]], "power")).toBe("positive-x");
  expect(fit([[0, 5], [1, 5], [2, 5]], "line").r2).toBe(1);
  expect(inWords(0.0000123)).toBe("1.23 × 10⁻⁵");
});

const row = (x: number, y: number) => ({ x, y, label: null });

test("exports numeric points and quotes dangerous series names for spreadsheets", () => {
  const first: Named = { name: "Series 1", unnamed: true, rows: [row(1, -2)] };
  const second: Named = { name: '=SUM(1,2)"', rows: [row(3, 4)] };
  expect(tableText([first], "csv")).toBe("x,y\r\n1,-2");
  expect(tableText([first, second], "csv")).toBe('series,x,y\r\n"Series 1",1,-2\r\n"\'=SUM(1,2)""",3,4');
  expect(tableText([first], "tsv")).toBe("x\ty\r\n1\t-2");
  expect(JSON.parse(tableText([second], "json"))).toEqual([{ name: second.name, points: [{ x: 3, y: 4 }] }]);
});

test("with a comma for the decimals, a CSV file parts its cells by semicolons", () => {
  const depths: Named = { name: "Depth", rows: [row(0.5, -12.25), row(1000, 3)] };
  const months: Named = { name: "Rain", rows: [{ x: null, y: 4.5, label: "1.5" }, { x: null, y: 7, label: "2026-01-31" }, { x: null, y: 8, label: "v1.2" }] };
  expect(tableText([depths], "csv", "rows", true)).toBe('series;x;y\r\n"Depth";0,5;-12,25\r\n"Depth";1000;3');
  expect(tableText([months], "csv", "columns", true)).toBe('x;"Rain"\r\n1,5;4,5\r\n2026-01-31;7\r\n"v1.2";8');
  expect(tableText([depths], "tsv", "rows", true)).toBe('series\tx\ty\r\n"Depth"\t0,5\t-12,25\r\n"Depth"\t1000\t3');
  expect(JSON.parse(tableText([depths], "json", "rows", true))[0].points[0]).toEqual({ x: 0.5, y: -12.25 });
});

test("a translated default name does not change the columns", () => {
  const sample: Named = { name: "Série 1", unnamed: true, rows: [row(1, 2)] };
  const custom: Named = { name: "Series 1", rows: [row(3, 4)] };
  expect(tableText([sample], "csv")).toBe("x,y\r\n1,2");
  expect(tableText([custom], "csv")).toBe('series,x,y\r\n"Series 1",3,4');
  expect(tableText([sample, custom], "tsv")).toBe('series\tx\ty\r\n"Série 1"\t1\t2\r\n"Series 1"\t3\t4');
});

test("one column for each series, joined where X is the same", () => {
  const a: Named = { name: "A", rows: [row(2, 20), row(1, 10)] };
  const b: Named = { name: "B, too", rows: [row(2, 5), row(3, 6)] };
  expect(tableText([a, b], "csv", "columns")).toBe('x,"A","B, too"\r\n1,10,\r\n2,20,5\r\n3,,6');
  const bars: Named = { name: "Biscuits", rows: [{ x: null, y: 4, label: "Mon" }, { x: null, y: 7, label: "Mon" }] };
  expect(columnsOf([bars])).toEqual([["x", "Biscuits"], ["Mon", 4], ["Mon", 7]]);
  expect(tableText([bars], "json")).toContain('"label": "Mon"');
});

const axes: Axes = { pins: [{ x: 50, y: 250 }, { x: 450, y: 250 }, { x: 50, y: 250 }, { x: 50, y: 50 }], values: ["1900", "1920", "0", "100"], logs: [false, false], tilted: false, frame: null };

test("points on round values of X, whatever the pixels are", () => {
  const pixels = sheet(500, 300);
  drawLine(pixels, [{ x: 50, y: 250 }, { x: 450, y: 50 }], 3, [20, 60, 160]);
  const path = followLine(pixels, { x: 200, y: 175 }, { area: wholeArea(pixels) });
  if (!path) throw Error("no line");
  const scales = scalesOf(axes);
  if (!scales.x.ok) throw Error("no scale");
  expect(handyStep(path, scales.x)).toBe(1);
  const points = samplePath(path, { by: "units", step: 5 }, scales.x, 200);
  const series: Series = { ...newSeries(), points };
  const readings = readingsOf(series, scales, "auto");
  expect(readings.map((one) => one.x)).toEqual([1900, 1905, 1910, 1915, 1920]);
  readings.forEach((one, index) => {
    expect(Math.abs((one.y ?? 0) - index * 25)).toBeLessThan(0.4);
  });
  expect(samplePath(path, { by: "units", step: 5 }, scalesOf(emptyAxes).x, 200).length).toBeGreaterThan(30);
});

test("a line that was drawn from year to year gives one point for each year", () => {
  const counted = [14, 20, 27, 33, 41, 46, 55, 62, 40, 48, 30];
  const line = counted.map((value, index) => ({ x: 50 + index * 40, y: 250 - value * 2 }));
  const read = (points: readonly Point[], marks: readonly Point[] = [], parts = 0, width = 2.5) => {
    const pixels = sheet(500, 300);
    drawLine(pixels, points, width, [20, 60, 160]);
    for (const { x, y } of marks) drawDot(pixels, x, y, 4.5, [20, 60, 160]);
    const path = followLine(pixels, { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 }, { area: wholeArea(pixels) });
    const scales = scalesOf({ ...axes, parts: [parts, 0] });
    if (!path || !scales.x.ok) throw Error("no line");
    return readingsOf({ ...newSeries(), points: samplePath(path, { by: "units", step: 0 }, scales.x, 200) }, scales, "auto");
  };
  for (const [marks, width] of [[[], 2.5], [line, 2.5], [[], 7]] as const) {
    const table = read(line, marks, 0, width);
    expect(table.map(({ x }) => x)).toEqual(counted.map((_, index) => 1900 + index * 2));
    table.forEach(({ y }, index) => {
      expect(Math.abs((y ?? 0) - counted[index])).toBeLessThan(0.4);
    });
  }
  // Something happens between these years, or the line ends between two of them: then the table shows more of it.
  const waves = line.flatMap((point, index) => (index ? [{ x: point.x - 20, y: (point.y + line[index - 1].y) / 2 - 7 }, point] : [point]));
  expect(read(waves)).toHaveLength(21);
  expect(read([...line.slice(0, 10), { x: line[10].x - 14, y: line[10].y }]).length).toBeGreaterThan(18);
  // Hardly any corners are to be seen here. Then the numbers below the axis tell where the points are.
  const steady = [14, 20, 27, 33, 41, 46, 55, 62, 68, 75, 81].map((value, index) => ({ x: 50 + index * 40, y: 250 - value * 2 }));
  expect(read(steady)).toHaveLength(21);
  expect(read(steady, [], 10)).toHaveLength(11);
  expect(read(waves, [], 10)).toHaveLength(21);
});

test("dates in a table: in order, without quotes, and as text in JSON", () => {
  const a: Named = { name: "A", unnamed: true, rows: [{ x: "2024-02-01", y: 2, label: null }, { x: "2023-12-01", y: 1, label: null }] };
  const b: Named = { name: "B", rows: [{ x: "2024-01-01", y: 5, label: null }] };
  expect(tableText([a], "csv")).toBe("x,y\r\n2024-02-01,2\r\n2023-12-01,1");
  expect(tableText([a, b], "tsv", "columns")).toBe('x\t"A"\t"B"\r\n2023-12-01\t1\t\r\n2024-01-01\t\t5\r\n2024-02-01\t2\t');
  expect(JSON.parse(tableText([b], "json"))[0].points).toEqual([{ x: "2024-01-01", y: 5 }]);
});

test("points between dates stand on the first of each month, or wherever the calendar says", () => {
  const pixels = sheet(500, 300);
  drawLine(pixels, [{ x: 50, y: 250 }, { x: 450, y: 50 }], 3, [20, 60, 160]);
  const path = followLine(pixels, { x: 200, y: 175 }, { area: wholeArea(pixels) });
  const scales = scalesOf({ ...axes, values: ["2023-01-01", "2025-01-01", "0", "100"] });
  if (!path || !scales.x.ok) throw Error("no line");
  const days = (step: number) => readingsOf({ ...newSeries(), points: samplePath(path, { by: "units", step }, scales.x, 200) }, scales, "auto").map(({ x }) => writeDay(x ?? 0));
  const monthly = days(0);
  expect(monthly).toHaveLength(25);
  expect([monthly[0], monthly[1], monthly[14], monthly[24]]).toEqual(["2023-01-01", "2023-02-01", "2024-03-01", "2025-01-01"]);
  expect(days(91)).toEqual(["2023-01-01", "2023-04-01", "2023-07-01", "2023-10-01", "2024-01-01", "2024-04-01", "2024-07-01", "2024-10-01", "2025-01-01"]);
  expect(days(365)).toEqual(["2023-01-01", "2024-01-01", "2025-01-01"]);
  // The value is read on the very day, not on an average month.
  const [march] = readingsOf({ ...newSeries(), points: samplePath(path, { by: "units", step: 30 }, scales.x, 200).slice(14, 15) }, scales, 12);
  expect(march.y).toBeCloseTo((100 * (dayOf(2024, 3) - dayOf(2023))) / 731, 0);
});

test("bars need only their own axis, and share their names", () => {
  const found = { bars: [10, 20, 30].map((x) => ({ end: { x: x * 10, y: 100 }, foot: { x: x * 10, y: 250 }, width: 20 })), upright: true, base: 250, resting: false, softness: 1, look: { ink: [0, 0, 0] as const, paper: [255, 255, 255] as const, tolerance: 60 } };
  const a: Series = { ...newSeries("bars"), ...barPoints(found, []) };
  const scales = scalesOf({ ...axes, values: ["", "", "0", "100"] });
  expect(isReady(a, scales)).toBe(true);
  expect(isReady({ ...a, lying: true }, scales)).toBe(false);
  expect(readingsOf(a, scales, "auto")).toEqual([{ x: null, y: 75, label: "1" }, { x: null, y: 75, label: "2" }, { x: null, y: 75, label: "3" }]);
  const named = nameBar([a], a.id, 1, "February");
  const b: Series = { ...newSeries("bars"), ...barPoints({ ...found, bars: found.bars.slice(1).map((bar) => ({ ...bar, end: { x: bar.end.x + 12, y: 90 } })) }, named) };
  expect(b.labels).toEqual(["February", null]);
  const both = nameBar([named[0], b], b.id, 0, "Feb");
  expect(both[0].labels?.[1]).toBe("Feb");
});

test("bars are named by the round numbers they stand on", () => {
  expect(namesOfBars([2018.98, 2020.01, 2020.99], 0.02)).toEqual([2019, 2020, 2021]);
  expect(namesOfBars([2003.02, 2012.97, 2023], 0.05)).toEqual([2003, 2013, 2023]);
  // The bins of a histogram, and two bars for every year.
  expect(namesOfBars([2.52, 7.49, 12.5], 0.03)).toEqual([2.5, 7.5, 12.5]);
  expect(namesOfBars([2009.79, 2010.81, 2011.8], 0.02)).toEqual([2010, 2011, 2012]);
  // Nothing round about these, or the picture is too coarse to say so.
  expect(namesOfBars([1.31, 2.05, 4.4], 0.01)).toEqual([1.31, 2.05, 4.4]);
  expect(namesOfBars([3, 13, 23], 2)).toEqual([3, 13, 23]);
  expect(namesOfBars([7.3], 0.01)).toEqual([7.3]);
});

test("damage: blur keeps the amount of ink, shrinking keeps the shape", () => {
  const pixels = sheet(80, 60);
  drawBox(pixels, 30, 0, 34, 60, [0, 0, 0]);
  const ink = (one: typeof pixels) => {
    let sum = 0;
    for (let x = 0; x < one.width; x += 1) sum += 255 - one.data[(30 * one.width + x) * 4];
    return sum;
  };
  const soft = blur(pixels, 2);
  expect(Math.abs(ink(soft) - ink(pixels))).toBeLessThan(12);
  expect(soft.data[(30 * 80 + 32) * 4]).toBeGreaterThan(40);
  expect(blur(pixels, 0)).toBe(pixels);
  const small = shrink(pixels, 0.5);
  expect([small.width, small.height]).toEqual([40, 30]);
  expect(small.data[(15 * 40 + 15) * 4]).toBe(0);
  expect(small.data[(15 * 40 + 20) * 4]).toBe(255);
});
