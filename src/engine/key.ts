// The key of a chart shows a short piece of every line with its name beside it.
// Where the key lies over the chart, a line ends at its box, and the next ink
// of the same colour is the piece in the key. That piece is no part of the line.
import { straight } from "./bends";
import { colourAt, difference, rulesIn } from "./colour";
import type { Inked } from "./hollows";
import type { Path } from "./path";
import { heightOf, regionsIn, widthOf } from "./regions";
import { type Area, fitArea, median, type Pixels } from "./types";

/** Whether letters stand right beside a place, at its height. */
function hasWord(pixels: Pixels, area: Area, path: Path, x: number, y: number, way: 1 | -1, reach: number): boolean {
  const high = Math.max(14, Math.min(30, 3 * path.thickness + 12));
  const strip = fitArea({ left: way > 0 ? x + 2 : x - 1 - reach, right: way > 0 ? x + 2 + reach : x - 1, top: Math.floor(y) - 2 * high, bottom: Math.floor(y) + 2 * high }, pixels);
  const ruled = rulesIn(pixels, area, path.paper);
  return regionsIn(strip, (px, py) => difference(colourAt(pixels, px, py), path.paper) > 90 && !ruled(px, py)).some((one) => {
    const tall = heightOf(one);
    return tall >= 5 && tall <= 2 * high && widthOf(one) <= 2.5 * high && one.size >= 6 && one.top > strip.top && one.bottom < strip.bottom && Math.abs((one.top + one.bottom) / 2 - y) <= tall / 2 + 3;
  });
}

/**
 * The piece in the key that a line was followed into at one of its ends. It is
 * short and flat, stands all alone beside a word, and does not lie where the
 * line was heading. The line may even have been followed on into the word.
 * `gap` is how wide the gaps of a dashed line are. The answer is "perhaps"
 * where the line would hit the piece, but then has to turn sharply just where
 * nobody can see it.
 */
export function pieceInKey(pixels: Pixels, area: Area, path: Path, own: Inked, gap: number): Area | "perhaps" | null {
  let perhaps = false;
  const last = path.left + path.centres.length - 1;
  const heightAt = (x: number) => path.centres[x - path.left];
  const width = area.right - area.left;
  const most = Math.max(40, width * 0.14);
  /** From where to where the ink reaches in a column, right at a height or next to it. */
  const inkAt = (x: number, y: number) => {
    const at = [0, -1, 1].map((step) => Math.floor(y) + step).find((one) => own(x, one));
    if (at === undefined) return null;
    let [top, bottom] = [at, at + 1];
    while (own(x, top - 1)) top -= 1;
    while (own(x, bottom)) bottom += 1;
    return { top, bottom };
  };
  const inside = (x: number) => x >= path.left && x <= last;
  const ruled = rulesIn(pixels, area, path.paper);
  for (const way of [1, -1] as const) {
    const end = way > 0 ? last : path.left;
    let from = end;
    while (inside(from) && way * (end - from) <= most) {
      while (inside(from) && !inkAt(from, heightAt(from))) from -= way;
      if (!inside(from)) break;
      // As far as its ink goes: the line may have reached the piece just at its end, and the way there was filled in.
      const inked = Array.from({ length: 9 }, (_, step) => from - way * step);
      const bare = inked.findIndex((x) => !inside(x) || !inkAt(x, heightAt(x)));
      const level = median(inked.slice(0, bare < 0 ? 9 : bare).map(heightAt));
      const seen: { x: number; top: number; bottom: number }[] = [];
      let start = from;
      for (let x = from; way * (from - x) <= most && way * (start - x) <= gap + 1 && inside(x); x -= way) {
        const ink = inkAt(x, level);
        if (!ink) continue;
        seen.push({ x, ...ink });
        start = x;
      }
      const piece = lies(start, from, level, seen, way);
      if (piece) return piece;
      from = start - way;
      // The next piece begins behind the next gap.
      while (inside(from) && inkAt(from, heightAt(from))) from -= way;
    }
  }
  return perhaps ? "perhaps" : null;

  function lies(start: number, from: number, level: number, seen: { x: number; top: number; bottom: number }[], way: 1 | -1): Area | null {
    const long = way * (from - start) + 1;
    // The ink of the line would touch it. Ink far above or below its height does not: the line may end at the box while the piece begins further back.
    const touches = (x: number) => {
      const ink = inside(x) ? inkAt(x, heightAt(x)) : null;
      return ink !== null && ink.top - 3 <= level && ink.bottom + 3 >= level;
    };
    const lone = !Array.from({ length: gap + 2 }, (_, step) => start - way * (step + 1)).some(touches);
    if (long < 8 || long > most || !lone || seen.filter(({ top, bottom }) => Math.abs((top + bottom) / 2 - level) <= 1.5).length < seen.length * 0.85) return null;
    // Where the line goes straight on behind something, that is the line.
    let before = start - way * (gap + 2);
    while (before > path.left + 4 && before < last - 4 && !inkAt(before, heightAt(before))) before -= way;
    const [one, other] = [Math.max(path.left, Math.min(before - way * 2, before - way * 12)), Math.min(last, Math.max(before - way * 2, before - way * 12))];
    if (other - one < 4) return null;
    // Unless it stopped at the side of a box: what is seen inside of it is not what the box hides.
    const boxed = stopsAtBox(pixels, path, before, way, ruled);
    const heading = straight(path.centres, one - path.left, other - path.left);
    const goesOn = !boxed && Math.abs(heading.at(start - path.left) - level) <= 1.5 + 0.15 * Math.abs(before - start);
    if (goesOn && Math.abs(heading.slope) < 0.5) return null;
    const [low, high] = [Math.min(start, from), Math.max(start, from)];
    const reach = Math.max(30, Math.round(1.5 * long));
    if (!hasWord(pixels, area, path, high, level, 1, reach) && !hasWord(pixels, area, path, low, level, -1, reach)) return null;
    if (goesOn) {
      perhaps = true;
      return null;
    }
    const box = { left: low - 2, right: high + 3, top: Math.min(...seen.map(({ top }) => top)) - 2, bottom: Math.max(...seen.map(({ bottom }) => bottom)) + 2 };
    return way > 0 ? { ...box, right: Math.max(box.right, last + 3) } : { ...box, left: Math.min(box.left, path.left - 2) };
  }
}

/** Whether a thin stroke of another colour crosses the way of a line right behind its end, as the border of a box does. `ruled` knows the axes and the grid. */
export function stopsAtBox(pixels: Pixels, path: Path, end: number, way: 1 | -1, ruled: Inked): boolean {
  const from = Math.max(0, Math.min(path.centres.length - 1, end - path.left));
  const back = Math.max(0, Math.min(path.centres.length - 1, from - way * 6));
  const slope = from === back ? 0 : (path.centres[from] - path.centres[back]) / Math.abs(from - back);
  const height = path.centres[from] + slope * Math.abs(end - path.left - from);
  const seen = (x: number, y: number) => (x < 0 || y < 0 || x >= pixels.width || y >= pixels.height ? path.paper : colourAt(pixels, x, y));
  /** Whether a stroke runs on both sides of a place, in the direction of a step, with nothing but paper beside it. */
  const crosses = (x: number, y: number, dx: number, dy: number) => {
    const shade = seen(x, y);
    const strong = difference(shade, path.paper);
    if (strong < 24 || difference(shade, path.ink) < 60 || ruled(x, y)) return false;
    const like = (step: number) => difference(seen(x + dx * step, y + dy * step), shade) < Math.min(24, strong * 0.4);
    const long = (side: number) => {
      let step = 0;
      while (step < 24 && like(side * (step + 1))) step += 1;
      return step;
    };
    const [one, other] = [long(-1), long(1)];
    const bare = (step: number) => [-4, 4].every((far) => difference(seen(x + dx * step + dy * far, y + dy * step + dx * far), shade) > 15);
    return one > 5 && other > 5 && one + other > 13 && (bare(-5) || bare(5));
  };
  return [1, 2, 3, 4, 5].some((far) => crosses(end + way * far, Math.floor(height + slope * far), 0, 1) || (Math.abs(slope) > 0.5 && crosses(end + way * Math.round(far / Math.abs(slope)), Math.floor(height) + Math.sign(slope) * far, 1, 0)));
}
