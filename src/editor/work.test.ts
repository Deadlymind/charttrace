import { describe, expect, test } from "vitest";
import { drawBox, drawLine, sheet } from "@/engine/drawing";
import { findBars } from "@/engine/bars";
import { newSeries, readingsOf, scalesOf } from "@/engine/document";
import { followLine } from "@/engine/line";
import type { Axes } from "@/engine/scale";
import { type Point, wholeArea } from "@/engine/types";
import { activeOf, addPoint, addSeries, changeSeries, mostSeries, movePoint, namePoint, namesIn, newWork, type Picture, placesAt, removePoints, removeSeries, setBarNames, setNames, setPin, setValue, sortPoints, take, takeAxes, uniqueNames, type Work } from "./work";

const picture: Picture = { id: "p", name: "test.png", width: 400, height: 300, source: { file: new Blob([]) } };
// 1 unit of X is 30 pixels, 1 unit of Y is 2 pixels.
const axes: Axes = { pins: [{ x: 50, y: 250 }, { x: 350, y: 250 }, { x: 50, y: 250 }, { x: 50, y: 50 }], values: ["0", "10", "0", "100"], logs: [false, false], tilted: false, frame: null };
const pixels = sheet(400, 300);
drawLine(pixels, [{ x: 50, y: 230 }, { x: 200, y: 90 }, { x: 350, y: 170 }], 3, [20, 60, 180]);
drawLine(pixels, [{ x: 50, y: 60 }, { x: 350, y: 240 }], 3, [180, 40, 30]);
const read = (seed: Point) => {
  const path = followLine(pixels, seed, { area: wholeArea(pixels) });
  if (!path) throw Error("no line");
  return { kind: "line" as const, seed, path };
};
const blue = read({ x: 80, y: 202 });
const red = read({ x: 300, y: 210 });
const must = <T>(value: T | null): T => {
  if (value === null) throw Error("nothing there");
  return value;
};

describe("reading into the table", () => {
  test("fills the empty series first and then adds one", () => {
    const one = must(take(newWork(picture, axes), blue, null));
    expect(one.series).toHaveLength(1);
    expect(one.series[0].points).toHaveLength(21);
    const two = must(take(one, red, null));
    expect(two.series).toHaveLength(2);
    expect(two.active).toBe(two.series[1].id);
    expect(one.series).toHaveLength(1);
  });

  test("reads the same line anew instead of adding it twice", () => {
    const one = must(take(newWork(picture, axes), blue, null));
    const again = must(take(must(take(one, red, null)), read({ x: 330, y: 160 }), null));
    expect(again.series).toHaveLength(2);
    expect(again.active).toBe(one.series[0].id);
  });

  test("keeps the name when a series is read again", () => {
    const start = newWork(picture, axes);
    const named = changeSeries(start, start.active, (one) => ({ ...one, name: "Tides" }));
    expect(must(take(named, blue, null)).series[0].name).toBe("Tides");
  });

  test("says no when six series are full", () => {
    let work = newWork(picture, axes);
    for (let count = 0; count < mostSeries; count += 1) {
      work = addPoint(work, work.active, { x: 10 * count, y: 10 }).work;
      work = addSeries(work);
    }
    expect(work.series).toHaveLength(mostSeries);
    expect(take(work, blue, null)).toBeNull();
  });

  test("keeps the names of bars that are measured again", () => {
    const board = sheet(400, 300);
    for (let index = 0; index < 4; index += 1) drawBox(board, 70 + index * 70, 200 - index * 30, 100 + index * 70, 250, [30, 120, 90]);
    const bars = findBars(board, { x: 85, y: 230 }, { area: wholeArea(board) });
    if (typeof bars === "string") throw Error(bars);
    const found = { kind: "bars" as const, seed: { x: 85, y: 230 }, bars };
    const work = must(take(newWork(picture, axes), found, null));
    expect(work.series[0].widths).toHaveLength(4);
    const named = changeSeries(work, work.active, (one) => ({ ...one, labels: ["a", "b", "c", "d"] }));
    expect(must(take(named, found, 20)).series[0].labels).toEqual(["a", "b", "c", "d"]);
  });

  test("the parts of a stack are series of their own, and each bar keeps its foot", () => {
    const board = sheet(400, 300);
    const [lower, upper] = [[30, 50, 20, 45], [40, 15, 35, 25]];
    lower.forEach((value, index) => {
      drawBox(board, 70 + index * 70, 250 - 2 * value, 100 + index * 70, 250, [30, 120, 90]);
      drawBox(board, 70 + index * 70, 250 - 2 * (value + upper[index]), 100 + index * 70, 250 - 2 * value, [230, 120, 40]);
    });
    const measure = (seed: Point) => {
      const bars = findBars(board, seed, { area: wholeArea(board) });
      if (typeof bars === "string") throw Error(bars);
      return { kind: "bars" as const, seed, bars };
    };
    const values = (work: Work) => readingsOf(activeOf(work), scalesOf(work.axes), 2).map(({ y }) => y);
    const one = must(take(newWork(picture, axes), measure({ x: 85, y: 240 }), null));
    const both = must(take(one, measure({ x: 85, y: 180 }), null));
    expect(both.series).toHaveLength(2);
    expect(values(both)).toEqual(upper);
    expect(values(removePoints(both, both.active, [1]))).toEqual([40, 35, 25]);
    expect(values(movePoint(both, both.active, 0, { x: 85, y: 90 }))).toEqual([50, 15, 35, 25]);
    // A part of zero has no ink. Set by hand, it is worth nothing until somebody types a value.
    expect(values(addPoint(both, both.active, { x: 380, y: 200 }).work)).toEqual([...upper, 0]);
  });
});

describe("axes", () => {
  const work = must(take(newWork(picture, axes), blue, null));

  test("keeps points on round values when a pin moves", () => {
    const moved = setPin(work, 1, { x: 320, y: 250 });
    const values = readingsOf(moved.series[0], scalesOf(moved.axes), "auto").map(({ x }) => x);
    expect(values[0]).toBe(0);
    expect(values[1]).toBe(0.5);
    expect(moved.axes.pins[1]).toEqual({ x: 320, y: 250 });
  });

  test("leaves points alone that were moved by hand", () => {
    const edited = movePoint(work, work.active, 3, { x: 101, y: 180 });
    const moved = setValue(edited, 1, "20");
    expect(moved.series[0].points[3]).toEqual({ x: 101, y: 180 });
    expect(moved.series[0].points).toHaveLength(21);
  });

  test("keeps a typed value when its pin is found again, and drops it when the pin moves to another mark", () => {
    const found: Axes = { ...axes, pins: [{ x: 51, y: 290 }, { x: 290, y: 250 }, { x: 50, y: 250 }, { x: 50, y: 52 }], values: ["", "", "5", ""] };
    expect(takeAxes(work, found).axes.values).toEqual(["0", "", "5", "100"]);
    // Values that were typed in before there were pins.
    const early = setValue(newWork(picture), 1, "12");
    expect(takeAxes(early, found).axes.values).toEqual(["", "12", "5", ""]);
  });

  test("keeps pins inside the picture", () => {
    expect(setPin(work, 0, { x: -40, y: 900 }).axes.pins[0]).toEqual({ x: 0, y: 300 });
  });
});

describe("names along an axis", () => {
  // Four words below the axis: the first pin stands at the first of them, the second at the last.
  const months: Axes = { ...axes, values: ["1", "4", "0", "100"], frame: { left: 40, top: 40, right: 360, bottom: 250 }, parts: [3, 5], names: { side: "x", list: [] } };
  const labels = (work: Work) => readingsOf(activeOf(work), scalesOf(work.axes), "auto").map(({ label }) => label);

  test("are typed, or pasted from a spreadsheet", () => {
    expect(namesIn("Jan\nFeb\r\n\nApr\n")).toEqual(["Jan", "Feb", "", "Apr"]);
    expect(namesIn("Jan\tFeb\tMar")).toEqual(["Jan", "Feb", "Mar"]);
    expect(namesIn("Jan\t12\nFeb\t15")).toEqual(["Jan", "Feb"]);
    expect(namesIn("North, South,West")).toEqual(["North", "South", "West"]);
    expect(namesIn("Oslo; Rome, Lazio")).toEqual(["Oslo", "Rome, Lazio"]);
    expect(namesIn("One name only")).toEqual(["One name only"]);
    expect(namesIn(" \n\t")).toEqual([]);
  });

  test("belong to the places on the axis, and with them to every series", () => {
    const one = must(take(newWork(picture, months), blue, null));
    expect(placesAt(one, activeOf(one))).toEqual([1, 2, 3, 4]);
    expect(labels(one)).toEqual([null, null, null, null]);
    const both = must(take(namePoint(one, one.active, 1, " Feb "), red, null));
    expect(labels(both)).toEqual([null, "Feb", null, null]);
    expect(labels(setNames(both, "x", ["Jan", "", "Mar"]))).toEqual(["Jan", null, "Mar", null]);
    expect(labels(namePoint(both, both.active, 1, ""))).toEqual([null, null, null, null]);
  });

  test("stay when the axes are found again, as long as there are as many words", () => {
    const work = setNames(newWork(picture, months), "x", ["Jan", "Feb", "Mar", "Apr"]);
    expect(takeAxes(work, months).axes.names?.list).toEqual(["Jan", "Feb", "Mar", "Apr"]);
    expect(takeAxes(work, { ...months, parts: [6, 5] }).axes.names?.list).toEqual([]);
    expect(takeAxes(work, axes).axes.names).toBeUndefined();
  });

  test("of bars without words below them are given in their order", () => {
    const board = sheet(400, 300);
    for (let index = 0; index < 4; index += 1) drawBox(board, 70 + index * 70, 200 - index * 30, 100 + index * 70, 250, [30, 120, 90]);
    const bars = findBars(board, { x: 85, y: 230 }, { area: wholeArea(board) });
    if (typeof bars === "string") throw Error(bars);
    const work = must(take(newWork(picture, axes), { kind: "bars", seed: { x: 85, y: 230 }, bars }, null));
    const named = setBarNames(work, work.active, ["Tea", "Milk", "", "Cocoa"]);
    expect(labels(named).filter((_, index) => index !== 2)).toEqual(["Tea", "Milk", "Cocoa"]);
    expect(labels(namePoint(named, named.active, 1, "Coffee"))[1]).toBe("Coffee");
  });
});

describe("points", () => {
  const work = must(take(newWork(picture, axes), blue, null));
  const id = work.active;

  test("puts a new point of a line between its neighbours", () => {
    const { work: next, index } = addPoint(work, id, { x: 72, y: 100 });
    expect(index).toBe(2);
    expect(next.series[0].points[2]).toEqual({ x: 72, y: 100 });
  });

  test("starts a series by hand when it is empty", () => {
    const empty = newWork(picture, axes);
    const { work: next } = addPoint(empty, empty.active, { x: 1, y: 2 });
    expect(activeOf(next).kind).toBe("hand");
    expect(activeOf(next).joined).toBe(true);
  });

  test("removes several points, with the names of their bars", () => {
    const named = changeSeries(work, id, (one) => ({ ...one, kind: "bars", points: one.points.slice(0, 3), labels: ["a", "b", "c"], widths: [1, 2, 3] }));
    const [left] = removePoints(named, id, [0, 2]).series;
    expect(left.points).toHaveLength(1);
    expect(left.labels).toEqual(["b"]);
    expect(left.widths).toEqual([2]);
  });

  test("sorts by the value of X, also on an axis that runs backwards", () => {
    const start = newWork(picture, { ...axes, values: ["10", "0", "0", "100"] }, [{ ...newSeries("hand"), points: [{ x: 200, y: 1 }, { x: 60, y: 2 }, { x: 300, y: 3 }] }]);
    expect(sortPoints(start, start.active).series[0].points.map(({ x }) => x)).toEqual([300, 200, 60]);
  });

  test("always leaves one series", () => {
    const none = removeSeries(work, id);
    expect(none.series).toHaveLength(1);
    expect(none.series[0].points).toHaveLength(0);
    expect(none.active).toBe(none.series[0].id);
  });
});

test("gives every series its own name", () => {
  expect(uniqueNames(["Rain", "Rain", "Rain (2)", "Sun"])).toEqual(["Rain", "Rain (2)", "Rain (2) (2)", "Sun"]);
});
