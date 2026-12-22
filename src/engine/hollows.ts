// The insides of small closed outlines. A hollow mark on a line, a circle with
// a white middle, then counts as if it were filled.
import { type Area, type Pixels, type Rgb } from "./types";

/** Whether a pixel belongs to something that is looked for. */
export type Inked = (x: number, y: number) => boolean;

/** Whether a pixel holds some of an ink, down to a thin outline that never reaches its full colour, and little of any other. */
export function tinted({ data, width }: Pixels, ink: Rgb, paper: Rgb, least = 0.3): Inked {
  const [r, g, b] = [ink[0] - paper[0], ink[1] - paper[1], ink[2] - paper[2]];
  const length = r * r + g * g + b * b;
  return (x, y) => {
    const at = (y * width + x) * 4;
    const [dr, dg, db] = [data[at] - paper[0], data[at + 1] - paper[1], data[at + 2] - paper[2]];
    const part = (dr * r + dg * g + db * b) / length;
    if (part < least) return false;
    const whole = Math.min(1, part);
    return (dr - whole * r) ** 2 + (dg - whole * g) ** 2 + (db - whole * b) ** 2 < 0.07 * length;
  };
}

/**
 * Tells which pixels are inside of a small closed outline. `largest` is how
 * wide and how tall the inside may be. It is looked up where it is asked for
 * and remembered, because most of a picture is never asked for.
 */
export function insides(area: Area, rim: Inked, largest: number): Inked {
  const width = area.right - area.left;
  const known = new Map<number, boolean>();
  const look = (x: number, y: number): boolean => {
    const start = (y - area.top) * width + x - area.left;
    const before = known.get(start);
    if (before !== undefined) return before;
    const seen = new Set([start]);
    const waiting = [start];
    let [left, top, right, bottom] = [x, y, x, y];
    let closed = true;
    while (closed && waiting.length) {
      const at = waiting.pop() as number;
      const [px, py] = [(at % width) + area.left, Math.floor(at / width) + area.top];
      [left, top, right, bottom] = [Math.min(left, px), Math.min(top, py), Math.max(right, px), Math.max(bottom, py)];
      closed = right - left < largest && bottom - top < largest && px > area.left && py > area.top && px < area.right - 1 && py < area.bottom - 1;
      for (const [nx, ny, next] of [[px - 1, py, at - 1], [px + 1, py, at + 1], [px, py - 1, at - width], [px, py + 1, at + width]]) {
        if (!closed || seen.has(next) || rim(nx, ny)) continue;
        if (known.get(next) === false) closed = false;
        seen.add(next);
        waiting.push(next);
      }
    }
    const [wide, tall] = [right - left + 1, bottom - top + 1];
    // The gap between two lines that cross twice is closed as well, but long and thin.
    const hollow = closed && Math.max(wide, tall) <= 2 * Math.min(wide, tall) + 1 && seen.size >= 0.42 * wide * tall;
    for (const one of seen) known.set(one, hollow);
    return hollow;
  };
  const within = (x: number, y: number) => x > area.left && y > area.top && x < area.right - 1 && y < area.bottom - 1;
  // The half-covered pixels between the outline and its inside belong to the mark too.
  return (x, y) => within(x, y) && (rim(x, y) ? [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([nx, ny]) => !rim(nx, ny) && look(nx, ny)) : look(x, y));
}
