// Several bars for one name stand side by side, and the name is below the
// middle of all of them. The bars of one colour alone do not show that: it takes
// a look at what else stands on the axis from one of them to the next.
import { median } from "./types";

type Run = { from: number; to: number };

/** The stretches of a ring of places where something holds. A stretch may run over the end, back to the start. */
function runsAround(ring: readonly boolean[]): Run[] {
  const first = ring.indexOf(false);
  if (first < 0) return [];
  const runs: Run[] = [];
  for (let step = 1; step <= ring.length; step += 1) {
    const at = first + step;
    if (!ring[at % ring.length]) continue;
    const last = runs[runs.length - 1];
    if (last?.to === at) last.to += 1;
    else runs.push({ from: at, to: at + 1 });
  }
  return runs;
}

/**
 * How far the middle of its group lies from a bar, along the axis of the names
 * and in pixels: 0 when it stands alone. `middles` are the middles of the bars of
 * one series, `width` is their usual thickness, and `inked` tells whether
 * something stands on the axis at a place near one of them. Null when no gap
 * tells the groups apart, as in a histogram.
 */
export function asideOf(middles: readonly number[], width: number, inked: (bar: number, at: number) => boolean): number | null {
  if (middles.length < 3) return null;
  const sorted = [...middles].sort((a, b) => a - b);
  const period = Math.round(median(sorted.slice(1).map((at, index) => at - sorted[index])));
  if (period < Math.max(6, width)) return null;
  // What stands around these bars, from the middle of one to the middle of the next. The last group may lack a bar, or a number may stand somewhere.
  const half = (width - 1) / 2;
  const ring = Array.from({ length: period }, (_, step) => {
    const off = step <= period / 2 ? step : step - period;
    return Math.abs(off) <= half || middles.filter((middle, bar) => inked(bar, middle + off)).length > middles.length * 0.3;
  });
  const fill = (from: number, to: number, on: boolean) => {
    for (let at = from; at < to; at += 1) ring[((at % period) + period) % period] = on;
  };
  const gapsIn = () => runsAround(ring.map((one) => !one));
  // Between a bar and the line around it there may be one pixel of neither.
  for (const { from, to } of gapsIn()) if (to - from === 1) fill(from, to, true);
  const slim = Math.max(2, width * 0.2);
  const runs = runsAround(ring);
  runs.forEach(({ from, to }, index) => {
    if (to - from > slim) return;
    // A thin stroke as far from the next ink as a bar is wide is the side of one that is only outlined. Any other belongs to the grid.
    const before = runs[index - 1]?.to ?? runs[runs.length - 1].to - period;
    const after = runs[index + 1]?.from ?? runs[0].from + period;
    if (Math.abs(to - before - width) <= slim) fill(before, from, true);
    else if (Math.abs(after - from - width) <= slim) fill(to, after, true);
    else fill(from, to, false);
  });
  const gaps = gapsIn().sort((a, b) => b.to - b.from - (a.to - a.from));
  const [widest, second] = gaps.map(({ from, to }) => to - from);
  // Where the bars of a group are as far from each other as from the next group, nothing tells which of them belong together.
  if (!(widest >= 2) || second > widest * 0.7) return null;
  // The group lies between the end of one gap and the start of the next.
  const middle = (gaps[0].to + gaps[0].from + period - 1) / 2;
  const columns = middles.reduce((sum, one) => sum + Math.floor(one) + 0.5 - one, 0) / middles.length;
  const aside = ((((middle + period / 2) % period) + period) % period) - period / 2 + columns;
  return Math.abs(aside) < 1 ? 0 : aside;
}
