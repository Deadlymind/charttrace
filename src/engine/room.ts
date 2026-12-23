// A chart can reach further than its frame was found, or than the pins say.
// What is cut off at an edge of the reading area shows it: its ink goes on.
import type { Area, Pixels } from "./types";

type Inked = (x: number, y: number) => boolean;
export type Edge = "left" | "top" | "right" | "bottom";
/** Where the ink of a mark meets an edge: from one lane to another. Lanes are columns at the top and the foot, and rows at the sides. */
export type Crossing = { edge: Edge; from: number; to: number };

/**
 * How far ink goes on beyond an edge, in pixels. It is followed outwards, row
 * by row. Runs below `slim` do not count, and dashes may leave gaps of
 * `patience` rows. A colour that fills a whole row is a ground and no mark.
 */
function beyond({ width, height }: Pick<Pixels, "width" | "height">, inked: Inked, line: number, { edge, from, to }: Crossing, slim: number, patience: number): number {
  const upright = edge === "top" || edge === "bottom";
  const [lanes, room] = [upright ? width : height, { left: line, top: line, right: width - line, bottom: height - line }[edge]];
  const at = (lane: number, step: number) => {
    const across = edge === "top" || edge === "left" ? line - 1 - step : line + step;
    return upright ? inked(lane, across) : inked(across, lane);
  };
  let kept = new Uint8Array(lanes).fill(1, Math.max(0, from), Math.max(0, to));
  let [far, missed] = [0, 0];
  for (let step = 0; step < room; step += 1) {
    const next = new Uint8Array(lanes);
    let count = 0;
    for (let lane = 0; lane < lanes; lane += 1) {
      if (!(kept[lane] || kept[lane - 1] || kept[lane + 1]) || !at(lane, step)) continue;
      let [start, end] = [lane, lane + 1];
      while (start > 0 && !next[start - 1] && at(start - 1, step)) start -= 1;
      while (end < lanes && at(end, step)) end += 1;
      if (end - start >= slim) {
        next.fill(1, start, end);
        count += end - start;
      }
      lane = end;
    }
    if (count > lanes * 0.6) return 0;
    if (count) {
      [far, missed, kept] = [step + 1, 0, next];
      continue;
    }
    missed += 1;
    if (missed > patience) break;
  }
  return far;
}

/**
 * Whether ink of a series also lies outside of the part that was read: beside
 * it, above it, or right below. Further down stands the key of the chart, which
 * has the same colours.
 */
export function inkBeyond({ width, height }: Pick<Pixels, "width" | "height">, area: Area, inked: Inked, least = 12): boolean {
  const foot = Math.min(height, Math.round(area.bottom + (area.bottom - area.top) * 0.15));
  let count = 0;
  for (let y = 0; y < foot; y += 1) {
    const beside = y < area.top || y >= area.bottom;
    for (let x = 0; x < width; x += 1) {
      if (!beside && x >= area.left && x < area.right) continue;
      if (inked(x, y)) count += 1;
      if (count > least) return true;
    }
  }
  return false;
}

/** Makes an area larger, as far as the ink of its marks goes on. Null when nothing is cut off. `least` pixels beyond the edge are still the soft side of a mark, or a mark of the axis. */
export function widened(pixels: Pick<Pixels, "width" | "height">, area: Area, inked: Inked, crossings: readonly Crossing[], { least, slim = 1, patience = 0 }: { least: (edge: Edge) => number; slim?: number; patience?: number }): Area | null {
  const wider: Record<Edge, number> = { ...area };
  for (const crossing of crossings) {
    const { edge } = crossing;
    const far = beyond(pixels, inked, area[edge], crossing, slim, patience);
    if (far < least(edge)) continue;
    // A little paper around it, so that its end can be measured.
    if (edge === "left" || edge === "top") wider[edge] = Math.max(0, Math.min(wider[edge], area[edge] - far - 8));
    else wider[edge] = Math.min(edge === "right" ? pixels.width : pixels.height, Math.max(wider[edge], area[edge] + far + 8));
  }
  return (["left", "top", "right", "bottom"] as const).some((edge) => wider[edge] !== area[edge]) ? wider : null;
}
