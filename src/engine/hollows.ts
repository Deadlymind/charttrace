// The insides of small closed outlines. A hollow mark on a line, a circle with
// a white middle, then counts as if it were filled.
import { type Grid, isGrid } from "./ground";
import { type Area, inArea, type Pixels, type Rgb } from "./types";

/** Whether a pixel belongs to something that is looked for. */
export type Inked = (x: number, y: number) => boolean;

/** Asks only once for each pixel of an area. A line and its marks are looked at from many sides. */
export function remembered(area: Area, ask: Inked): Inked {
  const rows: (Uint8Array | undefined)[] = [];
  const wide = area.right - area.left;
  return (x, y) => {
    if (!inArea(area, x, y)) return ask(x, y);
    const [line, at] = [y - area.top, x - area.left];
    const row = rows[line] ?? new Uint8Array(wide);
    rows[line] = row;
    if (!row[at]) row[at] = ask(x, y) ? 2 : 1;
    return row[at] === 2;
  };
}

/** The same for what is measured at a pixel. */
export function measured(area: Area, ask: (x: number, y: number) => number): (x: number, y: number) => number {
  const rows: (Float64Array | undefined)[] = [];
  const wide = area.right - area.left;
  return (x, y) => {
    if (!inArea(area, x, y)) return ask(x, y);
    const [line, at] = [y - area.top, x - area.left];
    const row = rows[line] ?? new Float64Array(wide).fill(Number.NaN);
    rows[line] = row;
    if (Number.isNaN(row[at])) row[at] = ask(x, y);
    return row[at];
  };
}

/** Whether a pixel holds some of an ink, down to a thin outline that never reaches its full colour, and little of any other. Where a thin line lies between two rows of pixels it looks paler than it is, so its ink may be darker elsewhere. The grid behind it does not count. */
export function tinted({ data, width }: Pixels, ink: Rgb, paper: Rgb, grid: Grid, least: number): Inked {
  const [r, g, b] = [ink[0] - paper[0], ink[1] - paper[1], ink[2] - paper[2]];
  const length = r * r + g * g + b * b;
  return (x, y) => {
    const at = (y * width + x) * 4;
    const [dr, dg, db] = [data[at] - paper[0], data[at + 1] - paper[1], data[at + 2] - paper[2]];
    const part = (dr * r + dg * g + db * b) / length;
    if (part < least) return false;
    if (isGrid(grid, x, y, [data[at], data[at + 1], data[at + 2]])) return false;
    const whole = Math.min(1.5, part);
    return (dr - whole * r) ** 2 + (dg - whole * g) ** 2 + (db - whole * b) ** 2 < 0.07 * length;
  };
}

/**
 * Tells which pixels are inside of a small closed outline. `largest` is how
 * wide and how tall the inside may be. It is looked up where it is asked for
 * and remembered, because most of a picture is never asked for. Some marks are
 * filled with a paler shade of their outline: with `shaded` only such insides
 * count, whatever their shape. The line runs through them and cuts them up.
 */
export function insides(area: Area, rim: Inked, largest: number, shaded?: Inked): Inked {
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
      closed = (!shaded || shaded(px, py)) && right - left < largest && bottom - top < largest && px > area.left && py > area.top && px < area.right - 1 && py < area.bottom - 1;
      for (const [nx, ny, next] of [[px - 1, py, at - 1], [px + 1, py, at + 1], [px, py - 1, at - width], [px, py + 1, at + width]]) {
        if (!closed || seen.has(next) || rim(nx, ny)) continue;
        if (known.get(next) === false) closed = false;
        seen.add(next);
        waiting.push(next);
      }
    }
    const [wide, tall] = [right - left + 1, bottom - top + 1];
    // The gap between two lines that cross twice is closed as well, but long and thin.
    const hollow = closed && (shaded !== undefined || (Math.max(wide, tall) <= 2 * Math.min(wide, tall) + 1 && seen.size >= 0.42 * wide * tall));
    for (const one of seen) known.set(one, hollow);
    return hollow;
  };
  const within = (x: number, y: number) => x > area.left && y > area.top && x < area.right - 1 && y < area.bottom - 1;
  // The half-covered pixels between the outline and its inside belong to the mark too.
  return (x, y) => within(x, y) && (rim(x, y) ? [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].some(([nx, ny]) => !rim(nx, ny) && look(nx, ny)) : look(x, y));
}
