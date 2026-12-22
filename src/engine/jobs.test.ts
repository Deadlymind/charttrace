import { expect, test } from "vitest";
import { drawLine, sheet } from "./drawing";
import { perform } from "./jobs";
import { wholeArea } from "./types";

test("a picture stays readable after its pixels were handed to the page", () => {
  const board = sheet(300, 200);
  drawLine(board, [{ x: 20, y: 150 }, { x: 280, y: 40 }], 3, [40, 40, 40]);
  perform({ name: "open", picture: "board", pixels: board });
  const read = () => perform({ name: "damage", picture: "board", blur: 0, scale: 1, seed: { x: 150, y: 95 }, area: wholeArea(board), at: [60, 150, 240] });
  const first = read();
  expect(first.heights).not.toContain(null);
  // What the worker does: the pixels move over, and on this side they are gone.
  structuredClone(first.pixels, { transfer: [first.pixels.data.buffer as ArrayBuffer] });
  expect(first.pixels.data).toHaveLength(0);
  expect(read().heights).toEqual(first.heights);
});

test("a picture that is not known is an error, not an empty result", () => {
  expect(() => perform({ name: "line", picture: "never opened", seed: { x: 1, y: 1 }, area: { left: 0, top: 0, right: 9, bottom: 9 } })).toThrow("unknown picture");
});
