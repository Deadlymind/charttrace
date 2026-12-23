// What lies under a click: the ink that was meant, and the paper around it.
import { type Area, clamp, inArea, median, type Pixels, type Point, type Rgb, wholeArea } from "./types";

export function colourAt(pixels: Pixels, x: number, y: number): Rgb {
  const at = (y * pixels.width + x) * 4;
  return [pixels.data[at], pixels.data[at + 1], pixels.data[at + 2]];
}

/** How far two colours are apart. Asked millions of times, so without the slow Math.hypot. */
export const difference = (a: Rgb, b: Rgb): number => Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);

/** Whether a pixel is close enough to a colour. The hot path of every reader. */
export function matcher(pixels: Pixels, ink: Rgb, tolerance: number): (x: number, y: number) => boolean {
  const { data, width } = pixels;
  const [red, green, blue] = ink;
  const limit = tolerance * tolerance;
  return (x, y) => {
    const at = (y * width + x) * 4;
    const r = data[at] - red;
    const g = data[at + 1] - green;
    const b = data[at + 2] - blue;
    return r * r + g * g + b * b <= limit;
  };
}

/** How much of a pixel is covered with ink, from 0 to 1, judged by where its colour lies between paper and ink. */
export function cover(colour: Rgb, paper: Rgb, ink: Rgb): number {
  const r = ink[0] - paper[0];
  const g = ink[1] - paper[1];
  const b = ink[2] - paper[2];
  const length = r * r + g * g + b * b;
  if (length < 144) return 1;
  return clamp(((colour[0] - paper[0]) * r + (colour[1] - paper[1]) * g + (colour[2] - paper[2]) * b) / length, 0, 1);
}

/** Colours closer than this are the same shade with a little noise. */
const shade = 30;

/** The most frequent colour in an area. Pixels close to `except` do not count. */
export function commonColour(pixels: Pixels, area: Area, step = 1, except?: Rgb): Rgb {
  const { data, width } = pixels;
  const counts = new Uint32Array(4096);
  const skip = except ? matcher(pixels, except, shade) : () => false;
  for (let y = area.top; y < area.bottom; y += step) {
    for (let x = area.left; x < area.right; x += step) {
      if (skip(x, y)) continue;
      const at = (y * width + x) * 4;
      counts[((data[at] >> 4) << 8) | ((data[at + 1] >> 4) << 4) | (data[at + 2] >> 4)] += 1;
    }
  }
  let best = 0xfff;
  for (let key = 0; key < counts.length; key += 1) if (counts[key] > counts[best]) best = key;
  // The average of the pixels in and around that step gives the exact shade.
  return averageNear(pixels, area, [((best >> 8) & 15) * 16 + 8, ((best >> 4) & 15) * 16 + 8, (best & 15) * 16 + 8], step);
}

/** The colour that lies all around a chart, along the four sides of the picture. Null when they differ, or when the chart reaches to the edge. */
export function pageAround(pixels: Pixels): Rgb | null {
  const { width, height } = pixels;
  const step = Math.max(1, Math.round(Math.min(width, height) / 300));
  const wide = Math.max(2, Math.round(Math.min(width, height) * 0.03));
  const bands = [
    { left: 0, top: 0, right: width, bottom: wide },
    { left: 0, top: height - wide, right: width, bottom: height },
    { left: 0, top: wide, right: wide, bottom: height - wide },
    { left: width - wide, top: wide, right: width, bottom: height - wide },
  ];
  const shades = bands.map((band) => commonColour(pixels, band, step));
  const [first] = shades;
  if (shades.some((one) => difference(one, first) > 12) || bands.some((band) => share(pixels, band, first, step) < 0.75)) return null;
  return share(pixels, wholeArea(pixels), first, step * 2) < 0.12 ? null : first;
}

/**
 * The paper, when it is not the commonest colour: a filled area can cover more
 * than half of a chart. Around the chart there is nothing but paper. A dark
 * band around a white page is the lid of a scanner, or a table. Null when the
 * commonest colour will do.
 */
export function paperAround(pixels: Pixels): Rgb | null {
  const step = Math.max(1, Math.round(Math.min(pixels.width, pixels.height) / 300));
  const common = commonColour(pixels, wholeArea(pixels), step);
  const first = pageAround(pixels);
  if (!first || difference(first, common) <= shade) return null;
  const lightness = ([red, green, blue]: Rgb) => red + green + blue;
  return Math.min(...common) > 200 && lightness(first) < lightness(common) ? null : first;
}

/** The average of all pixels in an area that are close to a colour. */
export function averageNear(pixels: Pixels, area: Area, colour: Rgb, step = 1, reach = 24): Rgb {
  const close = matcher(pixels, colour, reach);
  let [red, green, blue, total] = [0, 0, 0, 0];
  for (let y = area.top; y < area.bottom; y += step) {
    for (let x = area.left; x < area.right; x += step) {
      if (!close(x, y)) continue;
      const [r, g, b] = colourAt(pixels, x, y);
      red += r;
      green += g;
      blue += b;
      total += 1;
    }
  }
  return total ? [red / total, green / total, blue / total] : colour;
}

export type Probe = {
  /** The pixel that stands for the mark: in the core of the stroke, not on its soft edge. */
  x: number;
  y: number;
  ink: Rgb;
  /** The colour around the mark. */
  paper: Rgb;
  contrast: number;
  /** The shorter side of the mark at this pixel, in pixels. */
  thickness: number;
  /** How far a pixel may be from the ink and still count, judged from the contrast. */
  tolerance: number;
};

/** The whole pixels around one. How far a finger reaches is rarely a whole number. */
function around(area: Area, x: number, y: number, reach: number): Area {
  const far = Math.ceil(reach);
  return { left: Math.max(area.left, x - far), top: Math.max(area.top, y - far), right: Math.min(area.right, x + far + 1), bottom: Math.min(area.bottom, y + far + 1) };
}

/** How much of an area has this colour. */
function share(pixels: Pixels, area: Area, colour: Rgb, step: number): number {
  const close = matcher(pixels, colour, shade);
  let alike = 0;
  let count = 0;
  for (let y = area.top; y < area.bottom; y += step) {
    for (let x = area.left; x < area.right; x += step) {
      count += 1;
      if (close(x, y)) alike += 1;
    }
  }
  return count ? alike / count : 1;
}

/**
 * Tells the pixels of lines that run from one end of the area to the other, in
 * one shade of grey or in a pale colour: the grid and the axes. A hand that
 * lands on one of them mostly meant what is drawn right beside it.
 */
export function rulesIn(pixels: Pixels, area: Area, paper: Rgb): (x: number, y: number) => boolean {
  const known = new Map<string, Rgb | null>();
  const look = (from: number, to: number, colourOf: (along: number) => Rgb): Rgb | null => {
    const seen: Rgb[] = [];
    const step = Math.max(1, (to - from) / 120);
    let all = 0;
    for (let along = from; along < to; along += step) {
      all += 1;
      const colour = colourOf(Math.floor(along));
      if (difference(colour, paper) >= 24) seen.push(colour);
    }
    if (seen.length < all * 0.6) return null;
    const usual = [0, 1, 2].map((index) => median(seen.map((colour) => colour[index]))) as unknown as Rgb;
    if (Math.max(...usual) - Math.min(...usual) > 40 && difference(usual, paper) > 110) return null;
    return seen.filter((colour) => difference(colour, usual) < 40).length < all * 0.6 ? null : usual;
  };
  const at = (key: string, find: () => Rgb | null) => {
    if (!known.has(key)) known.set(key, find());
    return known.get(key) ?? null;
  };
  const row = (y: number) => (y < area.top || y >= area.bottom ? null : at(`y${y}`, () => look(area.left, area.right, (along) => colourAt(pixels, along, y))));
  const column = (x: number) => (x < area.left || x >= area.right ? null : at(`x${x}`, () => look(area.top, area.bottom, (along) => colourAt(pixels, x, along))));
  /** An area with a fill is as long, but not thin. */
  const thin = (line: (at: number) => Rgb | null, place: number) => {
    const shade = line(place);
    const same = (other: Rgb | null) => other !== null && shade !== null && difference(other, shade) < 40;
    return shade && !(same(line(place - 5)) && same(line(place - 6))) && !(same(line(place + 5)) && same(line(place + 6))) ? shade : null;
  };
  return (x, y) => {
    const colour = colourAt(pixels, x, y);
    return [thin(row, y), thin(column, x)].some((shade) => shade !== null && difference(shade, colour) < 40);
  };
}

/** Marks cover a small part of their surroundings. What covers more than this is paper, or a filled area. */
const paperShare = 0.33;

/**
 * The colour of a hairline. Where it lies between two rows of pixels, each of
 * them shows only a part of it. A little further along it lies on one row, and
 * there the whole colour can be seen. Marks on the line do not count: they are
 * thicker.
 */
function fullColour(pixels: Pixels, area: Area, from: Point, ink: Rgb, paper: Rgb, level: boolean): Rgb {
  const at = (along: number, across: number): Rgb | null => ((x, y) => (inArea(area, x, y) ? colourAt(pixels, x, y) : null))(level ? along : across, level ? across : along);
  const contrast = difference(ink, paper);
  /** How much ink a pixel holds, compared with the one at the start. Null when it has another colour. */
  const inkAt = (along: number, across: number): number | null => {
    const colour = at(along, across);
    if (!colour) return null;
    const part = [0, 1, 2].reduce((sum, index) => sum + (colour[index] - paper[index]) * (ink[index] - paper[index]), 0) / contrast ** 2;
    return Math.hypot(...[0, 1, 2].map((index) => colour[index] - paper[index] - part * (ink[index] - paper[index]))) < 26 ? part : null;
  };
  const start = level ? from : { x: from.y, y: from.x };
  const parts: { part: number; colour: Rgb }[] = [];
  for (const way of [1, -1]) {
    let across = start.y;
    for (let step = way > 0 ? 0 : 1; step <= 30; step += 1) {
      const along = start.x + way * step;
      const best = [across, across - 1, across + 1].map((one) => ({ one, part: inkAt(along, one) ?? 0 })).reduce((most, next) => (next.part > most.part ? next : most));
      if (best.part < 0.4) break;
      across = best.one;
      const thick = [-3, -2, -1, 1, 2, 3].filter((off) => ((colour) => colour !== null && difference(colour, paper) > 0.6 * best.part * contrast)(at(along, across + off))).length;
      const colour = at(along, across);
      if (thick < 2 && best.part < 2.2 && colour) parts.push({ part: best.part, colour });
    }
  }
  const most = Math.max(1, ...parts.map(({ part }) => part));
  const full = parts.filter(({ part }) => part > most * 0.93).map(({ colour }) => colour);
  return most > 1.05 && full.length > 1 ? ([0, 1, 2].map((index) => Math.round(full.reduce((sum, colour) => sum + colour[index], 0) / full.length)) as unknown as Rgb) : ink;
}

/**
 * Finds the mark that was meant by a click. Hands are not exact, so a click on
 * the paper next to a line counts for the line, up to `reach` pixels away.
 * Returns null when there is only paper, or one large area of colour.
 */
export function probe(pixels: Pixels, seed: Point, area: Area, reach = 8): Probe | null {
  let x = Math.floor(seed.x);
  let y = Math.floor(seed.y);
  if (!inArea(area, x, y)) return null;
  const clicked = colourAt(pixels, x, y);
  let window = around(area, x, y, 20);
  let onPaper = share(pixels, window, clicked, 1) > paperShare;
  if (onPaper) {
    // A thick stroke fills a small window as well. Seen from further away it does not.
    const wide = around(area, x, y, 56);
    if (share(pixels, wide, clicked, 2) <= paperShare) {
      onPaper = false;
      window = wide;
    }
  }
  const paper = onPaper ? averageNear(pixels, window, clicked, 1, shade) : commonColour(pixels, window, 1, clicked);
  const ruled = rulesIn(pixels, area, paper);
  const onRule = !onPaper && ruled(x, y);
  if (onPaper || onRule) {
    let best = 0;
    const near = around(area, x, y, reach);
    const from = { x, y };
    for (let ny = near.top; ny < near.bottom; ny += 1) {
      for (let nx = near.left; nx < near.right; nx += 1) {
        const far = Math.hypot(nx + 0.5 - seed.x, ny + 0.5 - seed.y);
        const away = difference(colourAt(pixels, nx, ny), paper);
        if (far > reach + 0.5 || away < 36) continue;
        // A strong line a little further off beats a pale grid line right here.
        const score = Math.min(away, 160) * (1 - far / (reach * 1.6));
        if (score > best && (score * 0.3 > best || !ruled(nx, ny))) {
          best = ruled(nx, ny) ? score * 0.3 : score;
          from.x = nx;
          from.y = ny;
        }
      }
    }
    if (!best && onPaper) return null;
    ({ x, y } = from);
  }
  // From the soft edge into the core: always on to the neighbour that differs most from the paper.
  for (let step = 0; step < 6; step += 1) {
    let next = { x, y, away: difference(colourAt(pixels, x, y), paper) };
    const near = around(area, x, y, 1);
    for (let ny = near.top; ny < near.bottom; ny += 1) {
      for (let nx = near.left; nx < near.right; nx += 1) {
        const away = difference(colourAt(pixels, nx, ny), paper);
        if (away > next.away + 6) next = { x: nx, y: ny, away };
      }
    }
    if (next.x === x && next.y === y) break;
    ({ x, y } = next);
  }
  let ink = averageNear(pixels, around(area, x, y, 2), colourAt(pixels, x, y), 1, 26);
  let contrast = difference(ink, paper);
  if (contrast < 24) return null;
  const inked = matcher(pixels, ink, contrast * 0.5);
  const length = (dx: number, dy: number) => {
    let found = 1;
    for (const way of [1, -1]) {
      for (let far = 1; far < 400; far += 1) {
        const nx = x + dx * far * way;
        const ny = y + dy * far * way;
        if (!inArea(area, nx, ny) || !inked(nx, ny)) break;
        found += 1;
      }
    }
    return found;
  };
  const [wide, tall] = [length(1, 0), length(0, 1)];
  const thickness = Math.min(wide, tall);
  if (thickness <= 2) {
    ink = fullColour(pixels, area, { x, y }, ink, paper, tall <= wide);
    contrast = difference(ink, paper);
  }
  // A hairline never reaches its full colour, so it needs more room.
  const tolerance = Math.round(clamp(contrast * (thickness <= 2 ? 0.6 : 0.36), 14, 150));
  return { x, y, ink, paper, contrast, thickness, tolerance };
}
