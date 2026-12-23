import { describe, expect, test } from "vitest";
import { newSeries } from "@/engine/document";
import { readProject, writeProject } from "./project";
import { newWork, type Work } from "./work";

const work: Work = {
  ...newWork(
    { id: "p1", name: "tides.png", width: 640, height: 480, source: { file: new Blob([], { type: "image/png" }) } },
    { pins: [{ x: 50.12345, y: 250 }, { x: 350, y: 250 }, null, { x: 50, y: 50 }], values: ["1,5", "10", "", "100"], logs: [false, true], tilted: true, frame: { left: 1, top: 2, right: 300, bottom: 200 } },
    [
      { ...newSeries("line"), name: "Tide; high", points: [{ x: 1.23456, y: 2 }], ink: [1, 2, 3], seed: { x: 4, y: 5 }, tolerance: 40, spacing: { by: "pixels", step: 12 }, path: { left: 3, centres: [1.98765, 2, 3], bends: [{ x: 4.56789, y: 2.5 }], steps: [4], gap: 5, doubts: ["steps", "jagged"], thickness: 2, ink: [1, 2, 3], paper: [255, 255, 255], tolerance: 33 } },
      { ...newSeries("bars"), points: [{ x: 1, y: 2 }, { x: 3, y: 4 }], labels: ["Jan", null], widths: [9, 9], feet: [200, 180.5], resting: true, measure: "end", checked: ["count"], base: 200, lying: false, spacing: { by: "corners" } },
    ],
  ),
  title: "Tides at “Low Wick”",
  digits: 4,
};
const look = { format: "tsv", layout: "columns" } as const;
type Loose = { [key: string]: Loose };
/** The saved file with one part of it exchanged: `put("picture.width", "640")`. */
const put = (place: string, value: unknown) => {
  const all = JSON.parse(writeProject(work, look, "aGF0")) as Loose;
  const keys = place.split(".");
  const last = keys.pop() ?? "";
  keys.reduce((part, key) => part[key], all)[last] = value as Loose;
  return readProject(JSON.stringify(all));
};

describe("project file", () => {
  test("comes back as it was saved", () => {
    const back = readProject(writeProject(work, look, "aGF0"));
    expect(back?.title).toBe("Tides at “Low Wick”");
    expect(back?.picture).toEqual({ name: "tides.png", width: 640, height: 480, type: "image/png", bytes: "aGF0" });
    expect(back?.axes).toEqual({ ...work.axes, pins: [{ x: 50.123, y: 250 }, { x: 350, y: 250 }, null, { x: 50, y: 50 }] });
    expect(back?.series[0].path?.centres).toEqual([1.988, 2, 3]);
    expect(back?.series[0].path?.bends).toEqual([{ x: 4.568, y: 2.5 }]);
    expect(back?.series[0].path).toMatchObject({ steps: [4], gap: 5, doubts: ["steps", "jagged"] });
    expect(back?.series[1]).toMatchObject({ feet: [200, 180.5], resting: true, measure: "end", checked: ["count"] });
    // Files from before doubts were settled one by one.
    expect(put("series.1.checked", true)?.series[1].checked).toBe(true);
    expect(back?.series[0].points).toEqual([{ x: 1.235, y: 2 }]);
    expect(back?.series[1].labels).toEqual(["Jan", null]);
    expect(back?.series[1].spacing).toEqual({ by: "corners" });
    expect(back?.digits).toBe(4);
    expect(back?.look).toEqual(look);
    expect(readProject(writeProject(work, { ...look, comma: true }, "aGF0"))?.look).toEqual({ ...look, comma: true });
    expect(back?.active).toBe(work.active);
  });

  test("names a print instead of storing it", () => {
    const sample = { ...work, picture: { ...work.picture, source: { print: "hats" } } } as Work;
    const text = writeProject(sample, look);
    expect(text.includes("bytes")).toBe(false);
    expect(readProject(text)?.picture).toEqual({ name: "tides.png", width: 640, height: 480, print: "hats" });
  });

  test("refuses what is not a project", () => {
    for (const text of ["", "hello", "[]", "null", "{}", '{"app":"charttrace"}', '{"app":"other","version":1}']) expect(readProject(text)).toBeNull();
  });

  test("refuses broken parts instead of passing them on", () => {
    expect(put("title", "Fine")?.title).toBe("Fine");
    const broken: [string, unknown][] = [
      ["version", 2],
      ["picture.width", "640"],
      ["picture.type", "text/html"],
      ["axes.pins", [null, null, null]],
      ["series.0.points.0", [1, null]],
      ["series.1.labels", ["Jan"]],
      ["series.1.feet", [200]],
      ["series.1.measure", "height"],
      ["series.1.checked", [1]],
      ["series.0.path.doubts", ["maybe"]],
      ["series.1.id", work.series[0].id],
      ["series", []],
      ["series.0.kind", "pie"],
      ["series.0.path.centres", []],
      ["series.0.path.bends", [[1, "2"]]],
    ];
    for (const [place, value] of broken) expect(put(place, value)).toBeNull();
  });
});
