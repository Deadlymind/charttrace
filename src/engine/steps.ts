// Lines that go in steps, as prices and interest rates do: level from place to
// place, and straight up or down in between. And lines that turn so often that
// their tips run together.
import { clamp, median } from "./types";

/** Level parts, and the places where the line jumps from one to the next, in columns. */
export type Steps = { heights: number[]; at: number[] };

/** From this change between two columns on, a line is not level. */
const change = 0.45;

/**
 * Finds the steps of a line. Null when it is not made of them. `reach` tells
 * how far up and down the ink of the line goes in a column: where the line ends
 * with a jump, the last level is where that ink ends.
 */
export function stepsOf(centres: readonly number[], thickness: number, reach: (column: number) => { top: number; bottom: number } | null): Steps | null {
  const count = centres.length;
  if (count < 24) return null;
  /** The upright strokes: the first column of each, and the one after its last. */
  const strokes: { from: number; to: number }[] = [];
  for (let column = 1; column < count; column += 1) {
    if (Math.abs(centres[column] - centres[column - 1]) <= change) continue;
    const before = strokes[strokes.length - 1];
    if (before && column - before.to <= thickness + 2) before.to = column;
    else strokes.push({ from: column, to: column });
  }
  if (!strokes.length) return null;
  const [first, last] = [strokes[0], strokes[strokes.length - 1]];
  // At an end only one side of an upright stroke has a level part.
  if (first.from <= thickness + 2) first.from = 0;
  if (count - last.to <= thickness + 2) last.to = count;
  if (strokes.some(({ from, to }) => to - from > thickness + 4)) return null;
  const parts = [0, ...strokes.map(({ to }) => to)].map((from, index) => ({ from, to: strokes[index]?.from ?? count }));
  const levels = parts.map(({ from, to }) => (to > from ? median(centres.slice(from, to)) : Number.NaN));
  const level = parts.reduce((sum, { from, to }, index) => sum + centres.slice(from, to).filter((height) => Math.abs(height - levels[index]) < 0.6).length, 0);
  const all = parts.reduce((sum, { from, to }) => sum + to - from, 0);
  if (level < all * 0.95 || parts.filter(({ from, to }) => to > from).length < 2) return null;
  const middle = ({ from, to }: { from: number; to: number }) => Math.floor((from + to) / 2);
  const ending = (stroke: { from: number; to: number }, known: number) => {
    const ink = reach(clamp(middle(stroke), 0, count - 1));
    if (!ink) return known;
    return known - ink.top > ink.bottom - known ? ink.top + thickness / 2 : ink.bottom - thickness / 2;
  };
  if (Number.isNaN(levels[0])) levels[0] = ending(first, levels[1]);
  if (Number.isNaN(levels[levels.length - 1])) levels[levels.length - 1] = ending(last, levels[levels.length - 2]);
  // Two lines that cross leave a bump, and not a new level.
  const jumps = levels.slice(1).map((height, index) => Math.abs(height - levels[index]));
  if (Math.max(...jumps) < 4 || jumps.filter((jump) => jump < 1).length > jumps.length * 0.3) return null;
  const heights = [...centres];
  const at = strokes.map((stroke, index) => {
    // Every level keeps a column, also the one that a jump right at the end leads to.
    const jump = clamp((stroke.from + stroke.to) / 2, 1, count - 1);
    for (let column = stroke.from; column < stroke.to; column += 1) heights[column] = column + 0.5 < jump ? levels[index] : levels[index + 1];
    return jump;
  });
  return { heights, at };
}

/** The columns in which a line turns from up to down or back, by more than a little noise. */
function turnsOf(centres: readonly number[]): number[] {
  let [low, high] = [centres[0], centres[0]];
  let way = 0;
  let tip = 0;
  const turns: number[] = [];
  centres.forEach((height, column) => {
    if (way > 0 ? height >= high : way < 0 && height <= low) tip = column;
    low = Math.min(low, height);
    high = Math.max(high, height);
    const back = way >= 0 && high - height > 1.5 ? -1 : way <= 0 && height - low > 1.5 ? 1 : 0;
    if (!back) return;
    if (way) turns.push(tip);
    [way, low, high, tip] = [back, height, height, column];
  });
  return turns;
}

/** Whether a line turns so often that the thickness of its stroke hides how far its tips go, or has a short steep piece at one of its ends. */
export function isJagged(centres: readonly number[], thickness: number): boolean {
  const turns = turnsOf(centres);
  const last = centres.length - 1;
  const short = 4 * thickness + 10;
  if (turns.length >= 8 && centres.length / turns.length < short) return true;
  const steep = (from: number, to: number) => to - from < short && Math.abs(centres[to] - centres[from]) > 1.5 * Math.max(2, to - from);
  return turns.length > 0 && (steep(0, turns[0]) || steep(turns[turns.length - 1], last));
}
