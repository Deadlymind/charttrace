// A photo of a page is rarely straight. A tilt of up to three degrees is read
// as it is. More than that is measured here, so that the picture can be turned
// before anything is looked for.
import type { Pixels } from "./types";

/** The largest tilt that is looked for, in degrees. */
const most = 20;

/** Edges in one direction: how strong they are, and where. */
type Edges = { x: Float32Array; y: Float32Array; weight: Float32Array };

/** The strongest edges that run more or less across the picture, or down. No more than are needed. */
function edgesOf({ data, width, height }: Pixels, level: boolean): Edges {
  const grey = new Uint8Array(width * height);
  for (let at = 0; at < grey.length; at += 1) grey[at] = (data[at * 4] * 77 + data[at * 4 + 1] * 150 + data[at * 4 + 2] * 29) >> 8;
  const [across, along] = level ? [width, 1] : [1, width];
  const found: number[] = [];
  for (let y = 2; y < height - 2; y += 1) {
    for (let x = 2; x < width - 2; x += 1) {
      const at = y * width + x;
      const steep = Math.abs(grey[at + across] - grey[at - across]);
      // An edge that turns with the page is still far steeper across than along.
      if (steep >= 14 && steep > 1.7 * Math.abs(grey[at + along] - grey[at - along])) found.push(at, Math.min(60, steep));
    }
  }
  const step = Math.max(1, Math.floor(found.length / 2 / 60_000));
  const count = Math.floor(found.length / 2 / step);
  const edges: Edges = { x: new Float32Array(count), y: new Float32Array(count), weight: new Float32Array(count) };
  for (let index = 0; index < count; index += 1) {
    const at = found[index * step * 2];
    edges.x[index] = at % width;
    edges.y[index] = Math.floor(at / width);
    edges.weight[index] = found[index * step * 2 + 1];
  }
  return edges;
}

/** How well the edges fall into lines when the page is turned back by an angle. */
function sharpness({ x, y, weight }: Edges, degrees: number, level: boolean, size: number): number {
  const angle = (degrees * Math.PI) / 180;
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const bins = new Float32Array(size * 3);
  for (let index = 0; index < x.length; index += 1) {
    const place = level ? y[index] * cos - x[index] * sin : x[index] * cos + y[index] * sin;
    bins[Math.floor(place + size)] += weight[index];
  }
  let total = 0;
  for (const bin of bins) total += bin * bin;
  return total;
}

/**
 * How far the page in a picture is turned, in degrees clockwise. Null when the
 * lines across it and those down it do not agree on an angle: a chart without
 * axes can hold a long straight line of its own.
 */
export function turnOf(pixels: Pixels): number | null {
  const size = Math.max(pixels.width, pixels.height);
  if (Math.min(pixels.width, pixels.height) < 60) return null;
  const both = [true, false].map((level) => {
    const edges = edgesOf(pixels, level);
    return { level, edges, at: (degrees: number) => sharpness(edges, degrees, level, size) };
  });
  if (both.some(({ edges }) => edges.x.length < 100)) return null;
  const angles = Array.from({ length: most * 8 + 1 }, (_, index) => index / 4 - most);
  const scores = both.map(({ at }) => angles.map(at));
  const usual = scores.map((list) => [...list].sort((a, b) => a - b)[list.length >> 1]);
  const together = angles.map((_, index) => Math.min(...scores.map((list, side) => list[index] / usual[side])));
  const best = together.indexOf(Math.max(...together));
  if (together[best] < 1.25) return null;
  let found = { angle: angles[best], score: 0 };
  for (let angle = angles[best] - 0.3; angle <= angles[best] + 0.3; angle += 0.05) {
    const score = both.reduce((sum, { at }, side) => sum + at(angle) / usual[side], 0);
    if (score > found.score) found = { angle, score };
  }
  return Math.round(found.angle * 100) / 100;
}
