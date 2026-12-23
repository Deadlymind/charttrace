// What lies behind the lines of a chart: paper or a pale fill, and the grid on
// it. Where a line crosses the grid, its soft edge mixes with the shade of the
// grid, and in a pale fill the grid can come close to the colour of the line.
import { difference } from "./colour";
import { type Area, median, type Pixels, type Rgb } from "./types";

/** The shades that a line of the grid has: one on the paper, and perhaps another one in a fill. */
type Shades = readonly { ground: Rgb; shade: Rgb }[];
/** The shades of the grid at a place. Empty where no line of it runs. */
export type Grid = (x: number, y: number) => Shades;

const none: Shades = [];
const alike = 14;
/** Two shades that are closer than this cannot be told apart. */
const least = 18;

/** The middle one of some colours, channel by channel. */
export const usualColour = (colours: readonly Rgb[]): Rgb => [median(colours.map(([red]) => red)), median(colours.map(([, green]) => green)), median(colours.map(([, , blue]) => blue))];

/**
 * A row or a column belongs to the grid when most of it is a thin line: other
 * than what lies on both sides of it, and of the same shade wherever that is
 * the same. A line as dark as the ink is none, and in an area that has the
 * colour of the ink itself, up to `tolerance`, the grid does not matter.
 * A line nearly as dark as the ink may be a level piece of the line that is
 * followed. Three of them in the same shade are the grid.
 */
export function gridBehind(pixels: Pixels, area: Area, { paper, ink, tolerance }: { paper: Rgb; ink: Rgb; tolerance: number }): Grid {
  const contrast = difference(paper, ink);
  const { data } = pixels;
  const colourOf = (one: number): Rgb => [data[one], data[one + 1], data[one + 2]];
  /** The square of the difference between two pixels. */
  const apart = (one: number, other: number) => (data[one] - data[other]) ** 2 + (data[one + 1] - data[other + 1]) ** 2 + (data[one + 2] - data[other + 2]) ** 2;
  const inky = (one: number) => (data[one] - ink[0]) ** 2 + (data[one + 1] - ink[1]) ** 2 + (data[one + 2] - ink[2]) ** 2 < (contrast * 0.3) ** 2;
  /** `across` and `onward` are the ways to the next line and to the next place on it, in the list of the pixels. */
  const seek = (from: number, to: number, low: number, high: number, across: number, onward: number) => {
    const step = Math.max(1, (to - from) / 160);
    const usual = Math.max(3, Math.round((high - low) * 0.008) + 1);
    /** Null where the two sides differ, so that nothing can be said. The shades of `close` come near to the ink. */
    const look = (at: number, reach: number): { shades: Shades; close: Shades } | null => {
      if (at < low || at >= high) return { shades: none, close: none };
      const groups: { ground: Rgb; seen: Rgb[] }[] = [];
      let [all, thin] = [0, 0];
      const [before, after] = [(at - reach < low ? at + reach : at - reach) * across, (at + reach >= high ? at - reach : at + reach) * across];
      for (let along = from; along < to; along += step) {
        const place = Math.floor(along) * onward;
        const [here, ground] = [at * across + place, before + place];
        if (apart(ground, after + place) > alike * alike) continue;
        const same = apart(here, ground) < 36;
        // Right beside the ink there is only its soft edge to be seen.
        if (!same && ((at - 2 >= low && inky(here - 2 * across)) || (at - 1 >= low && inky(here - across)) || (at + 1 < high && inky(here + across)) || (at + 2 < high && inky(here + 2 * across)))) continue;
        all += 1;
        if (same) continue;
        thin += 1;
        const group = groups.find((one) => difference(one.ground, colourOf(ground)) < alike);
        if (group) group.seen.push(colourOf(here));
        else groups.push({ ground: colourOf(ground), seen: [colourOf(here)] });
      }
      if (all < (to - from) / step / 3) return null;
      if (thin < all * 0.6) return { shades: none, close: none };
      const lines = groups.flatMap(({ ground, seen }) => {
        if (difference(ground, ink) <= tolerance) return [];
        const shade = usualColour(seen);
        const like = seen.filter((one) => difference(one, shade) < alike).length;
        const far = difference(shade, ink);
        const clear = far >= Math.min(contrast, difference(ground, ink)) * 0.45;
        return seen.length < 6 || like < seen.length * 0.6 || !(clear || far >= least) ? [] : [{ ground, shade, clear }];
      });
      return { shades: lines.filter(({ clear }) => clear), close: lines.filter(({ clear }) => !clear) };
    };
    const known = new Map<number, { shades: Shades; close: Shades }>();
    const seen = (at: number) => {
      const before = known.get(at);
      if (before) return before;
      // The next line of the grid may be just that far away.
      const found = look(at, usual) ?? look(at, usual + 1) ?? look(at, usual + 2) ?? { shades: none, close: none };
      known.set(at, found);
      return found;
    };
    /** The shades near to the ink that three lines or more have in common. */
    let common: Rgb[] | null = null;
    const isCommon = (shade: Rgb) => {
      if (!common) {
        const all: { at: number; shade: Rgb }[] = [];
        for (let at = low; at < high; at += 1) for (const { shade: one } of seen(at).close) all.push({ at, shade: one });
        common = all.filter(({ shade: one }) => {
          const same = all.filter((other) => difference(other.shade, one) < alike);
          return same.filter((other, index) => !index || other.at - same[index - 1].at > usual).length > 2;
        }).map((one) => one.shade);
      }
      return common.some((one) => difference(one, shade) < alike);
    };
    return (at: number): Shades => {
      const { shades, close } = seen(at);
      if (!close.length) return shades;
      const own = close.filter(({ shade }) => isCommon(shade));
      return own.length ? [...shades, ...own] : shades;
    };
  };
  const row = seek(area.left, area.right, area.top, area.bottom, 4 * pixels.width, 4);
  const column = seek(area.top, area.bottom, area.left, area.right, 4, 4 * pixels.width);
  return (x, y) => {
    const shades = row(y);
    return shades.length ? shades : column(x);
  };
}

/** What lies under the line at a place, when the ground around it is known. */
export const groundAt = (grid: Grid, x: number, y: number, ground: Rgb): Rgb => grid(x, y).find((one) => difference(one.ground, ground) < 2 * alike)?.shade ?? ground;

/** Whether a colour is that of the grid at this place. */
export const isGrid = (grid: Grid, x: number, y: number, colour: Rgb): boolean => grid(x, y).some(({ shade }) => difference(shade, colour) < alike);
