// A small drawing board for the tests: smooth-edged shapes straight into
// pixels, so that every reader can be checked against a picture whose numbers
// are known. Not used by the app itself.
import type { Pixels, Point, Rgb } from "./types";

export function sheet(width: number, height: number, colour: Rgb = [255, 255, 255]): Pixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let at = 0; at < data.length; at += 4) data.set([...colour, 255], at);
  return { data, width, height };
}

function blend(pixels: Pixels, x: number, y: number, colour: Rgb, part: number): void {
  if (part <= 0 || x < 0 || y < 0 || x >= pixels.width || y >= pixels.height) return;
  const at = (y * pixels.width + x) * 4;
  const share = Math.min(1, part);
  for (let channel = 0; channel < 3; channel += 1) pixels.data[at + channel] = pixels.data[at + channel] * (1 - share) + colour[channel] * share;
}

function paint(pixels: Pixels, box: [number, number, number, number], colour: Rgb, part: (x: number, y: number) => number): void {
  const [left, top, right, bottom] = box;
  for (let y = Math.max(0, Math.floor(top)); y < Math.min(pixels.height, Math.ceil(bottom)); y += 1) {
    for (let x = Math.max(0, Math.floor(left)); x < Math.min(pixels.width, Math.ceil(right)); x += 1) blend(pixels, x, y, colour, part(x + 0.5, y + 0.5));
  }
}

function distance(x: number, y: number, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  const t = length ? Math.min(1, Math.max(0, ((x - a.x) * dx + (y - a.y) * dy) / length)) : 0;
  return Math.hypot(x - a.x - t * dx, y - a.y - t * dy);
}

/** A line through all points, with round ends and corners. */
export function drawLine(pixels: Pixels, points: readonly Point[], width: number, colour: Rgb): void {
  const reach = width / 2 + 1;
  const parts = new Map<number, number>();
  for (let index = 1; index < points.length; index += 1) {
    const [a, b] = [points[index - 1], points[index]];
    for (let y = Math.max(0, Math.floor(Math.min(a.y, b.y) - reach)); y < Math.min(pixels.height, Math.max(a.y, b.y) + reach); y += 1) {
      for (let x = Math.max(0, Math.floor(Math.min(a.x, b.x) - reach)); x < Math.min(pixels.width, Math.max(a.x, b.x) + reach); x += 1) {
        const part = Math.min(1, width / 2 + 0.5 - distance(x + 0.5, y + 0.5, a, b));
        const key = y * pixels.width + x;
        if (part > (parts.get(key) ?? 0)) parts.set(key, part);
      }
    }
  }
  for (const [key, part] of parts) blend(pixels, key % pixels.width, Math.floor(key / pixels.width), colour, part);
}

export function drawBox(pixels: Pixels, left: number, top: number, right: number, bottom: number, colour: Rgb): void {
  const along = (at: number, from: number, to: number) => Math.max(0, Math.min(at + 0.5, to) - Math.max(at - 0.5, from));
  paint(pixels, [left, top, right, bottom], colour, (x, y) => along(x, left, right) * along(y, top, bottom));
}

export function drawDot(pixels: Pixels, x: number, y: number, radius: number, colour: Rgb): void {
  paint(pixels, [x - radius - 1, y - radius - 1, x + radius + 1, y + radius + 1], colour, (px, py) => radius + 0.5 - Math.hypot(px - x, py - y));
}

/** Always the same "random" numbers from 0 to 1. */
export function chance(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function addNoise(pixels: Pixels, strength: number, seed = 1): void {
  const next = chance(seed);
  for (let at = 0; at < pixels.data.length; at += 4) {
    const change = (next() - 0.5) * 2 * strength;
    for (let channel = 0; channel < 3; channel += 1) pixels.data[at + channel] += change;
  }
}
