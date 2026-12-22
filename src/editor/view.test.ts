import { describe, expect, test } from "vitest";
import { fitView, holdView, revealView, toPicture, toScreen, zoomView } from "./view";

const picture = { width: 1200, height: 800 };
const stage = { width: 900, height: 700 };

describe("view", () => {
  test("shows the whole picture in the middle", () => {
    const view = fitView(picture, stage);
    const a = toScreen(view, { x: 0, y: 0 });
    const b = toScreen(view, { x: 1200, y: 800 });
    expect(a.x).toBeGreaterThan(10);
    expect(b.x).toBeLessThan(890);
    expect(Math.abs(a.x - (900 - b.x))).toBeLessThanOrEqual(1);
    expect(Math.abs(a.y - (700 - b.y))).toBeLessThanOrEqual(1);
  });

  test("goes there and back", () => {
    const view = { scale: 0.37, x: 13, y: -40 };
    const place = toPicture(view, toScreen(view, { x: 321, y: 654 }));
    expect(place.x).toBeCloseTo(321, 9);
    expect(place.y).toBeCloseTo(654, 9);
  });

  test("leaves room for the buttons at the lower edge", () => {
    const view = fitView(picture, { width: 900, height: 500, foot: 52 });
    const [top, end] = [toScreen(view, { x: 0, y: 0 }).y, toScreen(view, { x: 0, y: 800 }).y];
    expect(top).toBeGreaterThan(10);
    expect(end).toBeLessThan(500 - 52 - 10);
    expect(Math.abs(top - (448 - end))).toBeLessThanOrEqual(1);
  });

  test("keeps the place under the pointer while zooming", () => {
    const view = fitView(picture, stage);
    const at = { x: 480, y: 300 };
    const near = zoomView(view, 3, at, picture, stage);
    expect(near.scale).toBeCloseTo(view.scale * 3, 9);
    expect(toPicture(near, at).x).toBeCloseTo(toPicture(view, at).x, 6);
    expect(toPicture(near, at).y).toBeCloseTo(toPicture(view, at).y, 6);
  });

  test("stops zooming at both ends", () => {
    const view = fitView(picture, stage);
    expect(zoomView(view, 1e6, { x: 0, y: 0 }, picture, stage).scale).toBe(40);
    expect(zoomView(view, 1e-6, { x: 0, y: 0 }, picture, stage).scale).toBeCloseTo(view.scale / 2, 9);
  });

  test("never loses the picture", () => {
    const far = holdView({ scale: 1, x: 5000, y: -5000 }, picture, stage);
    expect(far.x).toBeLessThan(stage.width);
    expect(far.y + picture.height).toBeGreaterThan(0);
  });

  test("moves only when a place is out of sight", () => {
    const view = { scale: 2, x: -300, y: -200 };
    expect(revealView(view, { x: 400, y: 300 }, picture, stage)).toBe(view);
    const place = { x: 1100, y: 300 };
    const seen = toScreen(revealView(view, place, picture, stage), place);
    expect(seen.x).toBeCloseTo(840, 6);
    expect(seen.y).toBeCloseTo(400, 6);
  });
});
