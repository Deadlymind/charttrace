// Finds the dots of a scatter chart. The dot that was clicked shows what all
// the others look like: filled, hollow, square or crossed.
import { colourAt, cover, matcher, type Probe, probe } from "./colour";
import { containsPixel, fillOf, heightOf, type Region, regionsIn, widthOf } from "./regions";
import { type Area, clamp, type Pixels, type Point } from "./types";

export type DotsOptions = { area: Area; tolerance?: number };
export type Dots = {
  points: Point[];
  /** Radius of the dot that was clicked, in pixels. */
  radius: number;
  /** How many of the points were pulled out of dots that touch each other. */
  parted: number;
  look: Probe;
};
export type DotsProblem = "nothing" | "not-a-dot";

/** The middle of a region, with its half-covered rim weighed in. */
function centreOf(pixels: Pixels, region: Region, look: Probe): Point {
  let [sum, x, y] = [0, 0, 0];
  for (let py = Math.max(0, region.top - 1); py < Math.min(pixels.height, region.bottom + 1); py += 1) {
    for (let px = Math.max(0, region.left - 1); px < Math.min(pixels.width, region.right + 1); px += 1) {
      const part = cover(colourAt(pixels, px, py), look.paper, look.ink);
      if (part < 0.12) continue;
      sum += part;
      x += part * (px + 0.5);
      y += part * (py + 0.5);
    }
  }
  return sum ? { x: x / sum, y: y / sum } : { x: (region.left + region.right) / 2, y: (region.top + region.bottom) / 2 };
}

/**
 * Pulls apart dots that touch or overlap. The place where a dot of the known
 * size covers the most ink is a dot. Its ink is taken away, and so on until
 * too little is left for another one.
 */
export function part(region: Region, radius: number, single: number): Point[] {
  const width = widthOf(region);
  const height = heightOf(region);
  const ink = new Uint8Array(width * height);
  for (let at = 0; at < region.runs.length; at += 3) ink.fill(1, (region.runs[at] - region.top) * width + region.runs[at + 1] - region.left, (region.runs[at] - region.top) * width + region.runs[at + 2] - region.left);
  const left = ink.slice();
  const reach = Math.ceil(radius);
  const disc: [number, number][] = [];
  for (let dy = -reach; dy <= reach; dy += 1) for (let dx = -reach; dx <= reach; dx += 1) if (dx * dx + dy * dy <= radius * radius) disc.push([dx, dy]);
  const count = (from: Uint8Array, x: number, y: number) => {
    let found = 0;
    for (const [dx, dy] of disc) {
      const [px, py] = [x + dx, y + dy];
      if (px >= 0 && py >= 0 && px < width && py < height) found += from[py * width + px];
    }
    return found;
  };
  // Only places where nearly the whole dot fits onto the ink can be the middle of one.
  const places: [number, number][] = [];
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) if (ink[y * width + x] && count(ink, x, y) >= disc.length * 0.86) places.push([x, y]);
  const middle: Point = { x: width / 2, y: height / 2 };
  const points: Point[] = [];
  const most = Math.round((region.size / single) * 2) + 1;
  while (points.length < most) {
    const scores = places.map(([x, y]) => count(left, x, y));
    const best = scores.reduce((high, one) => Math.max(high, one), 0);
    if (best < disc.length * 0.34) break;
    // Of equally good places the outermost is right: between two dots a third would fit nearly as well.
    let chosen = -1;
    let far = -1;
    scores.forEach((score, index) => {
      if (score < best * 0.97) return;
      const away = Math.hypot(places[index][0] - middle.x, places[index][1] - middle.y);
      if (away > far) {
        far = away;
        chosen = index;
      }
    });
    const [x, y] = places[chosen];
    points.push({ x: region.left + x + 0.5, y: region.top + y + 0.5 });
    for (let dy = -reach - 1; dy <= reach + 1; dy += 1) {
      for (let dx = -reach - 1; dx <= reach + 1; dx += 1) {
        const [px, py] = [x + dx, y + dy];
        if (px >= 0 && py >= 0 && px < width && py < height && Math.hypot(dx, dy) <= radius + 0.8) left[py * width + px] = 0;
      }
    }
  }
  return points;
}

/** All dots that look like the one under the click. */
export function findDots(pixels: Pixels, seed: Point, { area, tolerance }: DotsOptions): Dots | DotsProblem {
  const look = probe(pixels, seed, area);
  if (!look) return "nothing";
  const matches = matcher(pixels, look.ink, tolerance ?? clamp(look.contrast * 0.45, 14, 150));
  const regions = regionsIn(area, matches);
  const model = regions.find((region) => containsPixel(region, look.x, look.y));
  if (!model) return "nothing";
  const long = Math.max(widthOf(model), heightOf(model));
  const short = Math.min(widthOf(model), heightOf(model));
  const room = Math.min(area.right - area.left, area.bottom - area.top);
  if (long > room * 0.2) return "not-a-dot";
  // The click may have hit two dots that touch. The usual size of its kind settles it.
  const alike = regions.filter((region) => region.size >= model.size * 0.3 && region.size <= model.size * 1.25 && Math.max(widthOf(region), heightOf(region)) <= 1.7 * Math.min(widthOf(region), heightOf(region)));
  const sizes = alike.map((region) => region.size).sort((a, b) => a - b);
  const usual = long > short * 1.35 && sizes.length >= 3 ? sizes[Math.floor(sizes.length * 0.6)] : model.size;
  const sample = alike.find((region) => region.size === usual) ?? model;
  if (Math.max(widthOf(sample), heightOf(sample)) > 3 * Math.min(widthOf(sample), heightOf(sample)) && sample.size > 12) return "not-a-dot";
  const solid = fillOf(sample) > 0.6;
  const wide = (widthOf(sample) + heightOf(sample)) / 2;
  const radius = solid ? Math.sqrt(usual / Math.PI) : wide / 2;
  const points: Point[] = [];
  let parted = 0;
  for (const region of regions) {
    // Dust, or a dot that is mostly hidden.
    if (region.size < usual * 0.42) continue;
    const big = region.size > usual * 1.5 || widthOf(region) > wide * 1.38 || heightOf(region) > wide * 1.38;
    if (!big) points.push(centreOf(pixels, region, look));
    else if (solid && region.size < usual * 60) {
      const several = part(region, radius, usual);
      points.push(...several);
      parted += several.length;
    }
  }
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  return points.length ? { points, radius, parted, look } : "nothing";
}
