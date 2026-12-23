// A check from inside of the picture. The points of a line and the bars of a
// row mostly stand at round numbers of their axis, or at its names. Where they
// are evenly spaced, but beside those places, a pin stands wrong, or one of the
// values was mistyped.

/** The steps from one point to the next that people choose, in any power of ten, and the parts of a year. */
const usual = [1, 1.2, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 7.5, 8];
const partsOfYear = [1 / 12, 1 / 6, 1 / 3];

type Row = { start: number; step: number; count: number };

/** The row that most of the places keep to, in pixels, each of them `near` its own. Null when they are not evenly spaced, or when that could be a chance. */
export function rowOf(places: readonly number[], near = 1.2): Row | null {
  const sorted = [...places].sort((a, b) => a - b).filter((place, index, all) => !index || place - all[index - 1] > 3);
  if (sorted.length < 4) return null;
  let best: (Row & { good: number }) | null = null;
  const gaps = new Map(sorted.slice(1).map((place, index) => [Math.round(place - sorted[index]), place - sorted[index]]));
  for (const gap of gaps.values()) {
    for (const parts of [1, 2, 3]) {
      let [start, step] = [sorted[0], gap / parts];
      if (step < 12) break;
      let good: (readonly [order: number, place: number])[] = [];
      for (let round = 0; round < 3; round += 1) {
        good = sorted.map((place) => [Math.round((place - start) / step), place] as const).filter(([order, place]) => Math.abs(place - start - order * step) <= (round ? near : 2.5 * near));
        if (good.length < 4) break;
        const mean = (pick: (one: readonly [number, number]) => number) => good.reduce((sum, one) => sum + pick(one), 0) / good.length;
        const [order, place] = [mean((one) => one[0]), mean((one) => one[1])];
        const spread = mean((one) => (one[0] - order) ** 2);
        if (!spread) break;
        step = mean((one) => (one[0] - order) * (one[1] - place)) / spread;
        start = place - order * step;
      }
      if (good.length < 4 || good.length < sorted.length * 0.8 || step < 12) continue;
      // How likely that many places would fall into a row by chance.
      if ((2 * near) ** (good.length - 2) > 1e-4 * step ** (good.length - 2)) continue;
      if (best && (good.length < best.good || (good.length === best.good && step <= best.step))) continue;
      const orders = good.map(([order]) => order);
      const first = Math.min(...orders);
      best = { start: start + first * step, step, count: Math.max(...orders) - first + 1, good: good.length };
    }
  }
  return best && { start: best.start, step: best.step, count: best.count };
}

/** What is known about the places: that the axis has names, so that every point belongs to a whole number; that bars stand beside each other in groups, so that only the way from one to the next counts; and from where to where the line goes. It has no corners at its ends. */
type Known = { named?: boolean; apart?: boolean; from?: number; to?: number };

/** Whether evenly spaced places stand beside the round numbers of an axis. `valueAt` tells the value at a place. */
export function standsBeside(places: readonly number[], valueAt: (place: number) => number, { named = false, apart = false, from, to }: Known = {}): boolean {
  const row = rowOf(places);
  if (!row) return false;
  const worth = Math.abs(valueAt(row.start + 1) - valueAt(row.start));
  if (!(worth > 0)) return false;
  const { step: way } = row;
  const before = from === undefined ? 0 : Math.max(0, Math.round((row.start - from) / way));
  const after = to === undefined ? 0 : Math.max(0, Math.round((to - row.start) / way) - row.count + 1);
  const count = before + row.count + after;
  const start = row.start - before * way;
  // A pin that was put down by hand may be off by a pixel.
  const near = Math.max(2, way * 0.04);
  const [low, high] = [valueAt(start), valueAt(start + way * (count - 1))];
  const each = (high - low) / (count - 1);
  const off = (value: number, step: number) => Math.abs(value - Math.round(value / step) * step) / worth;
  /** Whether the whole row keeps to the multiples of a step. */
  const keeps = (step: number) => (apart || Math.max(off(low, step), off(high, step)) <= near) && off(each, step) * (count - 1) <= 2 * near;
  if (named) return !keeps(1);
  const steps = [...partsOfYear];
  const [least, most] = [4 * near * worth, Math.abs(high - low)];
  for (let power = 10 ** Math.floor(Math.log10(least)); power <= most; power *= 10) steps.push(...usual.map((one) => one * power));
  // Whoever divides the way from 0 to 10 into eleven parts gets no round numbers in between.
  const divides = (step: number) => step >= Math.max(20 * near * worth, most / 12) && Math.max(off(low, step), off(high, step)) <= near;
  return !steps.some((step) => step >= least && step <= most && ((step <= Math.abs(each) + near * worth && keeps(step)) || divides(step)));
}
