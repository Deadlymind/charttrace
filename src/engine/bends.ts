// The middle of the ink is not everywhere the line. At a sharp corner most of
// the ink lies inside of it, and at both ends the last columns hold only a part
// of the stroke, which is cut off square. This puts the columns there back onto
// the strokes they belong to.
import { polynomial } from "./squares";

/** A straight line through some columns. `rest` is how far they lie from it, measured square to it. */
type Stroke = { slope: number; at: (column: number) => number; rest: number };

/** A corner, counted in columns: 2.5 lies between the columns 2 and 3. */
type Bend = { at: number; height: number };

/** The straight line through the columns from `from` to `to`, by least squares. */
export function straight(heights: readonly number[], from: number, to: number): Stroke {
  const count = to - from + 1;
  const middle = (from + to) / 2;
  let [sum, product, square] = [0, 0, 0];
  for (let column = from; column <= to; column += 1) {
    sum += heights[column];
    product += (column - middle) * heights[column];
    square += (column - middle) ** 2;
  }
  const mean = sum / count;
  const slope = square ? product / square : 0;
  let off = 0;
  for (let column = from; column <= to; column += 1) off += (heights[column] - mean - slope * (column - middle)) ** 2;
  return { slope, at: (column) => mean + slope * (column - middle), rest: Math.sqrt(off / count) / Math.hypot(1, slope) };
}

/** The squares that a straight stroke leaves over, measured upwards. */
const leftBy = (stroke: Stroke, count: number) => count * (stroke.rest * Math.hypot(1, stroke.slope)) ** 2;

/** One smooth curve through some columns, with the squares it leaves over. */
function curve(heights: readonly number[], columns: readonly number[], degree: number): { at: (column: number) => number; left: number } | null {
  const found = polynomial(
    columns,
    columns.map((column) => heights[column]),
    degree,
  );
  return found && { at: found.at, left: columns.reduce((sum, column) => sum + (heights[column] - found.at(column)) ** 2, 0) };
}

/** Columns that are looked at on one side. The most that lie on a straight line win. */
const lengths = [36, 26, 18, 13, 9, 6];
const shortest = lengths[lengths.length - 1];
/** Strokes that leave more over than this are not straight. */
const uneven = 0.4;
/** How far a middle may be off by the dust in the picture alone. */
const play = 0.35;

const span = (from: number, count: number) => Array.from({ length: count }, (_, index) => from + index);

/** The corner at a column, if two straight strokes meet there. */
function cornerAt(heights: readonly number[], column: number, margin: number): { before: Stroke; after: Stroke; at: number } | null {
  for (const long of lengths) {
    const [from, to] = [column - margin - long, column + margin + long];
    if (from < 0 || to >= heights.length) continue;
    const before = straight(heights, from, column - margin - 1);
    const after = straight(heights, column + margin + 1, to);
    if (before.rest > uneven || after.rest > uneven) continue;
    const turn = before.slope - after.slope;
    if (Math.abs(turn) < 0.15) continue;
    const at = column + (after.at(column) - before.at(column)) / turn;
    if (Math.abs(at - column) > margin + 2) continue;
    // A round curve is followed as it is.
    const round = curve(heights, [...span(from, long), ...span(column + margin + 1, long)], 3);
    if (round && leftBy(before, long) + leftBy(after, long) < 0.4 * round.left) return { before, after, at };
  }
  return null;
}

/** Puts the columns at the first or the last end of a line where the columns further in are heading. */
function mendEnd(heights: number[], margin: number, thickness: number, way: 1 | -1, corner: number): void {
  const edge = way > 0 ? 0 : heights.length - 1;
  const room = Math.floor(Math.abs(corner - edge)) - margin;
  const reach = (count: number) => {
    const [near, far] = [edge + way * margin, edge + way * (margin + count - 1)];
    return [Math.min(near, far), Math.max(near, far)] as const;
  };
  let line: { at: (column: number) => number } | null = null;
  for (const long of lengths) {
    if (long > room) continue;
    const [from, to] = reach(long);
    const stroke = straight(heights, from, to);
    if (stroke.rest > uneven) continue;
    const round = curve(heights, span(from, long), 2);
    if (round && leftBy(stroke, long) > 1.6 * round.left + 0.003 * long) continue;
    line = stroke;
    break;
  }
  if (!line && room >= 9) {
    const [from] = reach(Math.min(12, room));
    line = curve(heights, span(from, Math.min(12, room)), 2);
  }
  if (!line) return;
  const { at } = line;
  // What is missing at the end is always on the side the line is heading for.
  const heading = at(edge - way) - at(edge);
  const outward = Math.sign(heading);
  const most = play + 0.3 * thickness * Math.hypot(1, heading);
  const fresh = span(0, margin).map((step) => ({ column: edge + way * step, height: at(edge + way * step) }));
  if (fresh.some(({ column, height }) => outward * (height - heights[column]) > most || outward * (height - heights[column]) < -play)) return;
  for (const { column, height } of fresh) heights[column] = height;
}

/**
 * Finds the corners of a traced line, and corrects the columns around them and
 * at both ends in place. `thickness` is that of the stroke: so far around a
 * corner its middle says nothing about the line.
 */
export function sharpen(heights: number[], thickness: number): Bend[] {
  const margin = Math.ceil(thickness / 2 + 1);
  const reach = margin + shortest;
  const turns = heights.map((_, column) => {
    if (column < reach || column + reach >= heights.length) return 0;
    return Math.abs(straight(heights, column - reach, column - margin - 1).slope - straight(heights, column + margin + 1, column + reach).slope);
  });
  const bends: Bend[] = [];
  for (let column = reach; column + reach < heights.length; column += 1) {
    const turn = turns[column];
    if (turn < 0.15 || span(1, margin).some((step) => turns[column - step] > turn || turns[column + step] >= turn)) continue;
    // The turn is steepest somewhere near the corner. The strokes tell where they really meet.
    let place = column;
    let found = cornerAt(heights, place, margin);
    for (let round = 0; round < 3 && found && Math.round(found.at) !== place; round += 1) {
      place = Math.round(found.at);
      found = cornerAt(heights, place, margin);
    }
    if (!found || Math.abs(found.at - place) > 1) continue;
    const { before, after, at } = found;
    if (bends.length && at - bends[bends.length - 1].at < margin) continue;
    const from = Math.max(0, Math.ceil(at - margin));
    const fresh = span(from, Math.min(heights.length - 1, Math.floor(at + margin)) - from + 1).map((one) => ({ column: one, height: (one < at ? before : after).at(one) }));
    // The middle of the ink lies inside of the corner, and no further than the thickness of the stroke allows.
    const steep = Math.hypot(1, Math.max(Math.abs(before.slope), Math.abs(after.slope)));
    const most = play + 0.32 * thickness * (steep - 1 / steep);
    const outward = before.slope < after.slope ? -1 : 1;
    if (fresh.some((one) => outward * (one.height - heights[one.column]) > most || outward * (one.height - heights[one.column]) < -play)) continue;
    for (const one of fresh) heights[one.column] = one.height;
    bends.push({ at, height: before.at(at) });
  }
  if (heights.length > 2 * reach) {
    mendEnd(heights, margin, thickness, 1, bends[0]?.at ?? heights.length);
    mendEnd(heights, margin, thickness, -1, bends[bends.length - 1]?.at ?? -1);
  }
  return bends;
}
