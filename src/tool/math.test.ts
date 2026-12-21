import { expect, test } from "vitest";
import { convert, trace, exportData, inImage } from "./math";
const a = [
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 0, y: 100 },
  { x: 0, y: 0 },
];
test("linear, inverted and logarithmic axes", () => {
  expect(convert({ x: 50, y: 25 }, a, [1, 100, 0, 1], [true, false])).toEqual([
    10, 0.75,
  ]);
  expect(() => convert(a[0], a, [0, 100, 0, 1], [true, false])).toThrow();
});
test("samples the centre of a stroke", () => {
  const buffer = new Uint8ClampedArray(40);
  buffer[19] = 255;
  buffer[23] = 255;
  expect(trace(buffer, 1, 10, { x: 0, y: 4 }, 0, 1)).toEqual([
    { x: 0, y: 4.5 },
  ]);
});

test("preserves requested precision and handles extreme logarithmic ranges", () => {
  expect(convert({ x: 50, y: 67 }, a, [1e-200, 1e200, 0, 1], [true, false])).toEqual([1, 0.33]);
  expect(convert({ x: 33.333, y: 25 }, a, [1, 0, 0, 1], [], 3)).toEqual([0.667, 0.75]);
  expect(() => convert(a[0], a, [0, 0, 1, 2], [])).toThrow();
  expect(() => convert(a[0], a.slice(0, 3), [0, 1, 1, 2], [])).toThrow();
  expect(() => convert({ x: 200, y: 0 }, a, [1e100, 1e-150, 1, 2], [true])).toThrow();
});

test("follows one of two equal-colour lines and respects reversed crop bounds", () => {
  const buffer = new Uint8ClampedArray(8 * 12 * 4);
  for (let x = 0; x < 8; x++) {
    for (const y of [2, 8]) buffer[(y * 8 + x) * 4 + 3] = 255;
  }
  const limits = [{ x: 6, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 11 }, { x: 0, y: 0 }];
  expect(trace(buffer, 8, 12, { x: 3, y: 8 }, 5, 2, limits)).toEqual([
    { x: 1, y: 8 }, { x: 3, y: 8 }, { x: 5, y: 8 },
  ]);
  expect(trace(buffer, 8, 12, { x: 0, y: 8 }, 5, 1, limits)).toEqual([]);
  expect(trace(buffer, 8, 12, { x: 3, y: 5 }, 5, 1)).toEqual([]);
  expect(trace(buffer, 8, 12, { x: 3, y: 8 }, 5, 0)).toEqual([]);
});

test("rejects background fills, missing and out-of-range pixels", () => {
  expect(trace(new Uint8ClampedArray(40).fill(255), 1, 10, { x: 0, y: 3 }, 5, 1)).toEqual([]);
  expect(inImage({ x: -1, y: 0 }, 10, 10)).toBe(false);
  expect(inImage({ x: NaN, y: 0 }, 10, 10)).toBe(false);
  expect(inImage({ x: 10, y: 0 }, 10, 10)).toBe(false);
  expect(inImage({ x: 9.5, y: 0 }, 10, 10)).toBe(false);
});

test("exports numeric points and quotes dangerous series names for spreadsheets", () => {
  const first = { name: "Series 1", rows: [[1, -2]] };
  const second = { name: '=SUM(1,2)"', rows: [[3, 4]] };
  expect(exportData([first], "csv")).toBe("x,y\r\n1,-2");
  expect(exportData([first, second], "csv")).toBe('series,x,y\r\n"Series 1",1,-2\r\n"\'=SUM(1,2)""",3,4');
  expect(exportData([first], "tsv")).toBe("x\ty\r\n1\t-2");
  expect(JSON.parse(exportData([second], "json"))).toEqual([{ name: second.name, points: [{ x: 3, y: 4 }] }]);
});

test("localizes generated names independently of the export schema", () => {
  const sample = { name: "Série 1", rows: [[1, 2]], isDefault: true };
  const custom = { name: "Series 1", rows: [[3, 4]], isDefault: false };
  expect(exportData([sample], "csv")).toBe("x,y\r\n1,2");
  expect(exportData([sample], "tsv")).toBe("x\ty\r\n1\t2");
  expect(exportData([custom], "csv")).toBe('series,x,y\r\n"Series 1",3,4');
  expect(exportData([sample, custom], "tsv")).toBe(
    'series\tx\ty\r\n"Série 1"\t1\t2\r\n"Series 1"\t3\t4',
  );
  expect(JSON.parse(exportData([sample], "json"))).toEqual([
    { name: "Série 1", points: [{ x: 1, y: 2 }] },
  ]);
});
