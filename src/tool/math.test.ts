import { expect, test } from "vitest";
import { convert, trace } from "./math";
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
