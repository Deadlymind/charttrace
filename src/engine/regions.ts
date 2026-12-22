// Groups of touching pixels of one colour: a bar, a dot, a digit.
import type { Area } from "./types";

export type Region = Area & {
  /** Number of pixels. */
  size: number;
  /** Rows of touching pixels, as y, first x and last x + 1, three numbers for each. */
  runs: number[];
};

/** Finds all groups of touching pixels for which `matches` is true. Corners touching is enough. */
export function regionsIn(area: Area, matches: (x: number, y: number) => boolean): Region[] {
  // Every stretch of pixels in a row gets a number. Stretches that touch are joined.
  const stretches: number[] = [];
  const parent: number[] = [];
  const root = (one: number): number => {
    let at = one;
    while (parent[at] !== at) {
      parent[at] = parent[parent[at]];
      at = parent[at];
    }
    return at;
  };
  let above = [0, 0];
  for (let y = area.top; y < area.bottom; y += 1) {
    const begin = parent.length;
    let look = above[0];
    for (let x = area.left; x < area.right; x += 1) {
      if (!matches(x, y)) continue;
      const from = x;
      while (x < area.right && matches(x, y)) x += 1;
      const own = parent.length;
      parent.push(own);
      stretches.push(y, from, x);
      while (look < above[1] && stretches[look * 3 + 2] < from) look += 1;
      for (let other = look; other < above[1] && stretches[other * 3 + 1] <= x; other += 1) {
        const a = root(own);
        const b = root(other);
        if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
      }
    }
    above = [begin, parent.length];
  }
  const found = new Map<number, Region>();
  for (let one = 0; one < parent.length; one += 1) {
    const [y, from, to] = [stretches[one * 3], stretches[one * 3 + 1], stretches[one * 3 + 2]];
    const key = root(one);
    const region = found.get(key);
    if (!region) found.set(key, { left: from, top: y, right: to, bottom: y + 1, size: to - from, runs: [y, from, to] });
    else {
      region.left = Math.min(region.left, from);
      region.right = Math.max(region.right, to);
      region.bottom = y + 1;
      region.size += to - from;
      region.runs.push(y, from, to);
    }
  }
  return [...found.values()];
}

export const widthOf = (area: Area): number => area.right - area.left;
export const heightOf = (area: Area): number => area.bottom - area.top;
/** The share of its box that a region fills: 1 for a bar, 0.79 for a dot, less for a ring or a letter. */
export const fillOf = (region: Region): number => region.size / (widthOf(region) * heightOf(region));

export function containsPixel(region: Region, x: number, y: number): boolean {
  if (x < region.left || x >= region.right || y < region.top || y >= region.bottom) return false;
  for (let at = 0; at < region.runs.length; at += 3) if (region.runs[at] === y && x >= region.runs[at + 1] && x < region.runs[at + 2]) return true;
  return false;
}
