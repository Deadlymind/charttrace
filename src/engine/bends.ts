// The middle of the ink is not everywhere the line. At a sharp corner most of
// the ink lies inside of it, and at both ends the last columns hold only a part
// of the stroke, which is cut off square. This puts the columns there back onto
// the strokes they belong to.
import { polynomial } from "./squares";

/** A straight line through some columns. `rest` is how far they lie from it, measured square to it. */
export type Stroke = { slope: number; at: (column: number) => number; rest: number };

/** Two strokes and the place where they meet, counted in columns: 2.5 lies between the columns 2 and 3. */
type Corner = { before: Stroke; after: Stroke; at: number };

/** A corner as the line has it. */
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

/** What counts as long and as straight. All of it grows with the stroke: a large scan is read like a small one. */
type Measure = {
  /** Columns around a corner that say nothing about the line. */
  margin: number;
  /** One pixel in a picture whose strokes are up to five pixels thick. */
  unit: number;
  /** Columns that are looked at on one side. */
  lengths: readonly number[];
  /** Strokes that leave more over than this are not straight. */
  uneven: number;
  /** How far a middle may be off by the dust in the picture alone. */
  play: number;
  thickness: number;
};

function measureFor(thickness: number): Measure {
  const unit = Math.max(1, thickness / 5);
  return { margin: Math.ceil(thickness / 2 + 1), unit, lengths: [36, 26, 18, 13, 9, 6].map((long) => Math.round(long * unit)), uneven: 0.4 * unit, play: 0.35 * unit, thickness };
}

const span = (from: number, count: number) => Array.from({ length: count }, (_, index) => from + index);

/** How far off a stroke is likely to be where it leaves its columns: many of them help, a neighbouring corner among them does not. */
const doubt = (rest: number, long: number, unit: number) => Math.hypot(rest, 0.04 * unit) / Math.sqrt(long);

/** The corner at a column, if two straight strokes meet there. */
function cornerAt(heights: readonly number[], column: number, { margin, unit, lengths, uneven }: Measure): Corner | null {
  let best: Corner | null = null;
  let least = Number.POSITIVE_INFINITY;
  for (const long of lengths) {
    const [from, to] = [column - margin - long, column + margin + long];
    if (from < 0 || to >= heights.length) continue;
    const before = straight(heights, from, column - margin - 1);
    const after = straight(heights, column + margin + 1, to);
    if (before.rest > uneven || after.rest > uneven) continue;
    const turn = before.slope - after.slope;
    if (Math.abs(turn) < 0.15) continue;
    const at = column + (after.at(column) - before.at(column)) / turn;
    if (Math.abs(at - column) > margin + 2 * unit) continue;
    // A round curve is followed as it is.
    const round = curve(heights, [...span(from, long), ...span(column + margin + 1, long)], 3);
    if (!round || leftBy(before, long) + leftBy(after, long) >= 0.4 * round.left) continue;
    const loose = doubt(Math.hypot(before.rest, after.rest), long, unit);
    if (loose >= least) continue;
    least = loose;
    best = { before, after, at };
  }
  return best;
}

/** Whether the heights are the edge of a filled area, whether a column lies on a line of the grid, and whether something else hides the line there. */
type Kind = { area?: boolean; stuck?: (column: number, height: number) => boolean; dim?: (column: number) => boolean };

/** Puts the columns at the first or the last end of a line where the columns further in are heading. The first column of an area is often covered in part only, and then its edge says nothing. */
function mendEnd(heights: number[], { margin: least, unit, lengths, uneven, play, thickness }: Measure, way: 1 | -1, corner: number, { area, stuck, dim }: Kind): void {
  const edge = way > 0 ? 0 : heights.length - 1;
  // The end of a steep stroke is slanted, and takes more columns until all of the stroke is there.
  const inner = [edge + way * 2 * least, edge + way * (2 * least + 8)];
  const { slope } = straight(heights, Math.min(...inner), Math.max(...inner));
  let margin = area ? least : Math.max(least, Math.ceil((thickness * (1 + Math.abs(slope) / Math.hypot(1, slope))) / 2 + 1));
  // An end that lies under another line is where the part that can be seen is heading.
  for (let step = 0; dim && step < 24 * unit && step < margin + 2; step += 1) if (dim(edge + way * step)) margin = Math.max(margin, step + 2);
  const room = Math.floor(Math.abs(corner - edge)) - margin;
  const reach = (count: number) => {
    const [near, far] = [edge + way * margin, edge + way * (margin + count - 1)];
    return [Math.min(near, far), Math.max(near, far)] as const;
  };
  let line: { at: (column: number) => number } | null = null;
  let loosest = Number.POSITIVE_INFINITY;
  // A steep stroke says enough in a few columns.
  for (const long of Math.abs(slope) > 1 ? [...lengths, Math.round(4 * unit)] : lengths) {
    if (long > room) continue;
    const [from, to] = reach(long);
    const stroke = straight(heights, from, to);
    if (stroke.rest > uneven) continue;
    const round = curve(heights, span(from, long), 2);
    if (round && leftBy(stroke, long) > 1.6 * round.left + 0.003 * unit ** 2 * long) continue;
    const loose = doubt(stroke.rest, long, unit);
    if (loose >= loosest) continue;
    loosest = loose;
    line = stroke;
  }
  if (!line && room >= 9 * unit) {
    const long = Math.min(Math.round(12 * unit), room);
    line = curve(heights, span(reach(long)[0], long), 2);
  }
  if (!line) return;
  const { at } = line;
  // What is missing at the end is always on the side the line is heading for.
  const heading = at(edge - way) - at(edge);
  const outward = Math.sign(heading);
  const most = play + 0.55 * thickness * Math.hypot(1, heading);
  const fresh = span(0, margin).map((step) => ({ column: edge + way * step, height: at(edge + way * step) }));
  const wrong = ({ column, height }: { column: number; height: number }) => {
    const off = outward * (height - heights[column]);
    return area ? Math.abs(off) > 4 * Math.hypot(1, heading) : off > most || off < -play;
  };
  // Where the line begins beside a line of the grid, that one can catch the first columns.
  if (fresh.some((one) => wrong(one) && !stuck?.(one.column, heights[one.column]) && !dim?.(one.column))) return;
  for (const { column, height } of fresh) heights[column] = height;
}

/**
 * Finds the corners of a traced line, and corrects the columns around them and
 * at both ends in place. `thickness` is that of the stroke: so far around a
 * corner its middle says nothing about the line.
 */
export function sharpen(heights: number[], thickness: number, kind: Kind = {}): Bend[] {
  const measure = measureFor(thickness);
  const { margin, unit, lengths, play } = measure;
  const reach = margin + lengths[lengths.length - 1];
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
    let found = cornerAt(heights, place, measure);
    for (let round = 0; round < 3 && found && Math.round(found.at) !== place; round += 1) {
      place = Math.round(found.at);
      found = cornerAt(heights, place, measure);
    }
    if (!found || Math.abs(found.at - place) > unit) continue;
    const { before, after, at } = found;
    if (bends.length && at - bends[bends.length - 1].at < margin) continue;
    const from = Math.max(0, Math.ceil(at - margin));
    const fresh = span(from, Math.min(heights.length - 1, Math.floor(at + margin)) - from + 1).map((one) => ({ column: one, height: (one < at ? before : after).at(one) }));
    // The middle of the ink lies inside of the corner, and no further than the thickness of the stroke allows.
    const steep = Math.hypot(1, Math.max(Math.abs(before.slope), Math.abs(after.slope)));
    const most = 0.32 * thickness * (steep - 1 / steep);
    const outward = before.slope < after.slope ? -1 : 1;
    const wrong = ({ column: one, height }: { column: number; height: number }) => {
      // Dust moves a stroke to its side. A steep one is then further off, measured upwards.
      const { slope, rest } = one < at ? before : after;
      const dust = Math.max(play, 2.5 * rest) * Math.hypot(1, slope);
      const off = outward * (height - heights[one]);
      return off > most + dust || off < -dust;
    };
    if (fresh.some(wrong)) continue;
    for (const one of fresh) heights[one.column] = one.height;
    bends.push({ at, height: before.at(at) });
  }
  if (heights.length > 2 * reach) {
    mendEnd(heights, measure, 1, bends[0]?.at ?? heights.length, kind);
    mendEnd(heights, measure, -1, bends[bends.length - 1]?.at ?? -1, kind);
  }
  return bends;
}
