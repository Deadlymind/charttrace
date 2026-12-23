// Finds the dots of a scatter chart. The dot that was clicked shows what all
// the others look like: filled, hollow, square or crossed.
import { colourAt, cover, difference, matcher, type Probe, probe } from "./colour";
import { ruler } from "./line";
import { containsPixel, fillOf, heightOf, type Region, regionsIn, widthOf } from "./regions";
import { type Area, clamp, fitArea, type Pixels, type Point, type Rgb } from "./types";

export type DotsOptions = { area: Area; tolerance?: number };
export type Dots = {
  points: Point[];
  /** Radius of the dot that was clicked, in pixels. */
  radius: number;
  /** Whether the dots are filled. */
  solid: boolean;
  /** How many of the points were pulled out of dots that touch each other. */
  parted: number;
  look: Probe;
  /** What was seen that may be a dot, or none. */
  doubts: DotsDoubt[];
};
/** `touching`: dots that lie on top of each other were told apart, or one is mostly hidden. `hollow`: the same with rings, which cannot be told apart. `key`: a dot with a word beside it was left out. */
export type DotsDoubt = "touching" | "hollow" | "key";
export type DotsProblem = "nothing" | "not-a-dot";

/** How much of each pixel around a region is covered by the ink. The box is one pixel larger on every side. Null where something else is drawn. */
type Blot = { left: number; top: number; wide: number; tall: number; parts: (number | null)[]; ink: number; middle: Point };

function blotOf(pixels: Pixels, region: Region, look: Probe, other: (x: number, y: number) => boolean): Blot {
  const [left, top, wide, tall] = [region.left - 1, region.top - 1, widthOf(region) + 2, heightOf(region) + 2];
  let [ink, x, y] = [0, 0, 0];
  const parts = Array.from({ length: wide * tall }, (_, at) => {
    const [px, py] = [left + (at % wide), top + Math.floor(at / wide)];
    if (px < 0 || py < 0 || px >= pixels.width || py >= pixels.height || other(px, py)) return null;
    const part = cover(colourAt(pixels, px, py), look.paper, look.ink);
    if (part < 0.12) return 0;
    ink += part;
    x += part * (px + 0.5);
    y += part * (py + 0.5);
    return part;
  });
  return { left, top, wide, tall, parts, ink, middle: ink ? { x: x / ink, y: y / ink } : { x: (region.left + region.right) / 2, y: (region.top + region.bottom) / 2 } };
}

/** How much of a pixel a single dot covers, seen from its middle. Between the pixels of the model it is a mixture. */
function stampedBy({ left, top, wide, tall, parts, middle }: Blot, dx: number, dy: number): number {
  const [px, py] = [middle.x + dx - left - 0.5, middle.y + dy - top - 0.5];
  const [x, y] = [Math.floor(px), Math.floor(py)];
  const [right, below] = [px - x, py - y];
  const at = (column: number, row: number) => (column < 0 || row < 0 || column >= wide || row >= tall ? 0 : (parts[row * wide + column] ?? 0));
  return (at(x, y) * (1 - right) + at(x + 1, y) * right) * (1 - below) + (at(x, y + 1) * (1 - right) + at(x + 1, y + 1) * right) * below;
}

/**
 * Moves dots until together they explain the ink of a region best, to a
 * fraction of a pixel. `left` is the ink that none of them explains, counted
 * in dots, `off` how badly they agree, and `next` where another one could be.
 */
function settled(points: readonly Point[], blot: Blot, model: Blot): { points: Point[]; left: number; off: number; next: Point } {
  const dots = points.map(({ x, y }) => ({ x, y }));
  const [reachX, reachY] = [model.wide / 2 + 1, model.tall / 2 + 1];
  const others = new Float32Array(blot.parts.length);
  /** Every pixel around a place, with its number and its middle. */
  const around = (dot: Point, visit: (at: number, x: number, y: number) => void) => {
    const [x0, x1] = [Math.max(0, Math.floor(dot.x - reachX - blot.left)), Math.min(blot.wide, Math.ceil(dot.x + reachX - blot.left))];
    const [y0, y1] = [Math.max(0, Math.floor(dot.y - reachY - blot.top)), Math.min(blot.tall, Math.ceil(dot.y + reachY - blot.top))];
    for (let y = y0; y < y1; y += 1) for (let x = x0; x < x1; x += 1) visit(y * blot.wide + x, blot.left + x + 0.5, blot.top + y + 0.5);
  };
  const cover = (list: readonly Point[]) => {
    others.fill(0);
    for (const dot of list) around(dot, (at, x, y) => {
      others[at] = Math.max(others[at], stampedBy(model, x - dot.x, y - dot.y));
    });
  };
  for (const step of [0.5, 0.25, 0.1]) {
    for (let round = 0, moved = true; moved && round < 12; round += 1) {
      moved = false;
      dots.forEach((dot, index) => {
        cover(dots.filter((other, at) => at !== index && Math.abs(other.x - dot.x) < 2 * reachX && Math.abs(other.y - dot.y) < 2 * reachY));
        const cells: [at: number, x: number, y: number][] = [];
        around(dot, (at, x, y) => cells.push([at, x, y]));
        const off = (px: number, py: number) => cells.reduce((sum, [at, x, y]) => {
          const real = blot.parts[at];
          return real === null ? sum : sum + (real - Math.max(others[at], stampedBy(model, x - px, y - py))) ** 2;
        }, 0);
        let best = off(dot.x, dot.y);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [-0.7, 0.7], [0.7, -0.7], [-0.7, -0.7]]) {
          const [x, y] = [dot.x + dx * step, dot.y + dy * step];
          const now = off(x, y);
          if (now >= best - 0.001) continue;
          [dot.x, dot.y, best, moved] = [x, y, now, true];
        }
      });
    }
  }
  cover(dots);
  let [left, off, sum, x, y] = [0, 0, 0, 0, 0];
  blot.parts.forEach((real, at) => {
    if (real === null) return;
    const more = real - others[at];
    left += more;
    off += more ** 2;
    if (more < 0.1) return;
    sum += more;
    x += more * (blot.left + (at % blot.wide) + 0.5);
    y += more * (blot.top + Math.floor(at / blot.wide) + 0.5);
  });
  const rest = sum ? { x: x / sum, y: y / sum } : dots[0];
  // What sticks out beside a dot is the rim of another one, which lies nearly in the same place.
  const nearest = dots.reduce((one, other) => (Math.hypot(other.x - rest.x, other.y - rest.y) < Math.hypot(one.x - rest.x, one.y - rest.y) ? other : one));
  const far = Math.hypot(rest.x - nearest.x, rest.y - nearest.y) || 1;
  return { points: dots, left: left / model.ink, off, next: { x: nearest.x + (rest.x - nearest.x) / far, y: nearest.y + (rest.y - nearest.y) / far } };
}

/** With more ink than this, counted in dots, there is something else beside the dots that were found. */
const leftover = 0.09;

/** What a single dot looks like: its pixels, seen from the top left corner of its box. */
export type Shape = { cells: [x: number, y: number][]; wide: number; tall: number; solid: boolean };

export function shapeOf(region: Region): Shape {
  const cells: Shape["cells"] = [];
  for (let at = 0; at < region.runs.length; at += 3) for (let x = region.runs[at + 1]; x < region.runs[at + 2]; x += 1) cells.push([x - region.left, region.runs[at] - region.top]);
  return { cells, wide: widthOf(region), tall: heightOf(region), solid: isSolid(region) };
}

/**
 * Pulls apart dots that touch or overlap. Where the shape of a single dot lies
 * on ink with all of its pixels, there can be one. The place that explains the
 * most ink is taken first, its ink is taken away, and so on until all is
 * explained. `rest` tells that some of it is not. Something else may lie over a
 * dot, but where `isPaper` says that there is nothing, nothing hides one.
 */
export function part(region: Region, { cells, wide, tall, solid }: Shape, isPaper: (x: number, y: number) => boolean): { points: Point[]; rest: boolean } {
  // One pixel of room on every side.
  const [width, height] = [widthOf(region) + 2, heightOf(region) + 2];
  const ink = new Uint8Array(width * height);
  for (let at = 0; at < region.runs.length; at += 3) {
    const row = (region.runs[at] - region.top + 1) * width + 1 - region.left;
    ink.fill(1, row + region.runs[at + 1], row + region.runs[at + 2]);
  }
  /** The rim of a dot falls on the one side of a pixel or on the other. So the pixels next to ink count half. */
  const near = ink.slice();
  for (let at = width; at < near.length - width; at += 1) if (!ink[at] && (ink[at - 1] || ink[at + 1] || ink[at - width] || ink[at + width])) near[at] = 1;
  const steps = cells.map(([x, y]) => y * width + x);
  const sum = (from: Uint8Array, at: number) => {
    let found = 0;
    for (const step of steps) found += from[at + step];
    return found;
  };
  /** `bare` is how much of a dot would not be ink there. `open` says that too much of it would be paper. */
  const places: { at: number; x: number; y: number; share: number; bare: number; open: boolean }[] = [];
  const empty = (x: number, y: number) => !near[y * width + x] && isPaper(region.left - 1 + x, region.top - 1 + y);
  for (let y = 0; y + tall <= height; y += 1) {
    for (let x = 0; x + wide <= width; x += 1) {
      const at = y * width + x;
      const share = sum(near, at) / cells.length;
      if (share <= 0.5) continue;
      const open = solid && cells.filter(([dx, dy]) => empty(x + dx, y + dy)).length > Math.max(2, 0.12 * cells.length);
      places.push({ at, x, y, share, bare: cells.length - sum(ink, at), open });
    }
  }
  const least = Math.max(4, cells.length * 0.1);
  /** One way to explain the ink. Of equally good places it takes the one that comes first in its order. */
  const solve = (order: (place: { x: number; y: number }) => number) => {
    const left = ink.slice();
    const laid = new Uint8Array(width * height);
    const chosen: { at: number; x: number; y: number }[] = [];
    // First the dots that can be seen all around, then those that lie half behind another one.
    for (const [share, enough] of [
      [0.97, least],
      [0.5, cells.length * 0.34],
    ]) {
      const free = places.filter((place) => place.share >= share && !place.open);
      while (chosen.length < 400) {
        const scores = free.map(({ at, bare }) => sum(left, at) - (solid ? bare / 2 : 0));
        const best = scores.reduce((high, one) => Math.max(high, one), 0);
        if (best < enough) break;
        const place = free.filter((_, index) => scores[index] >= best * 0.97).reduce((one, other) => (order(other) > order(one) ? other : one));
        chosen.push(place);
        for (const step of steps) for (const at of [0, -1, 1, -width, width]) left[place.at + step + at] = 0;
      }
    }
    /** Lays a dot down or takes it up. Returns how much better the picture is explained then. */
    const lay = (at: number, by: 1 | -1) => {
      let better = 0;
      for (const step of steps) {
        const before = laid[at + step];
        laid[at + step] = before + by;
        if (!before || !laid[at + step]) better += ink[at + step] ? by : -by;
      }
      return better;
    };
    let score = chosen.reduce((total, { at }) => total + lay(at, 1), 0) - (chosen.length * least) / 2;
    // The first ones were placed without a look at the others. Now each may move until all of them together fit best.
    for (let round = 0, moved = true; moved && round < 6; round += 1) {
      moved = false;
      chosen.forEach((one, index) => {
        const lost = -lay(one.at, -1);
        let [best, most] = [one, lost];
        for (let y = Math.max(0, one.y - 1); y <= Math.min(height - tall, one.y + 1); y += 1) {
          for (let x = Math.max(0, one.x - 1); x <= Math.min(width - wide, one.x + 1); x += 1) {
            const at = y * width + x;
            const gain = lay(at, 1);
            lay(at, -1);
            if (gain > most) [best, most] = [{ at, x, y }, gain];
          }
        }
        lay(best.at, 1);
        score += most - lost;
        if (best !== one) moved = true;
        chosen[index] = best;
      });
    }
    return { chosen, score, rest: places.some(({ at, open }) => !open && sum(left, at) >= least) };
  };
  const [midX, midY] = [(width - wide) / 2, (height - tall) / 2];
  // Between two dots a third would fit nearly as well, so the outermost is a good beginning. The other orders help where three or more lie together.
  const orders: ((place: { x: number; y: number }) => number)[] = [({ x, y }) => Math.hypot(x - midX, y - midY), ({ x, y }) => x + y, ({ x, y }) => -x - y, ({ x, y }) => x - y, ({ x, y }) => y - x];
  const best = (region.size > cells.length * 30 ? orders.slice(0, 1) : orders).map(solve).reduce((one, other) => (other.score > one.score ? other : one));
  const [cx, cy] = [0, 1].map((side) => cells.reduce((total, cell) => total + cell[side], 0) / cells.length + 0.5);
  return { points: best.chosen.map(({ x, y }) => ({ x: region.left - 1 + x + cx, y: region.top - 1 + y + cy })), rest: best.rest };
}

/**
 * How well a region agrees with the shape of a single dot. `bare` is the share
 * of the shape where paper shows: something else may lie over a dot, but its
 * paper does not. `over` is the share of the region that reaches beyond it.
 */
function agrees(region: Region, { cells, wide, tall }: Shape, isPaper: (x: number, y: number) => boolean): { bare: number; over: number } {
  const [width, height] = [Math.max(widthOf(region), wide) + 4, Math.max(heightOf(region), tall) + 4];
  const [own, shape] = [new Uint8Array(width * height), new Uint8Array(width * height)];
  for (let at = 0; at < region.runs.length; at += 3) for (let x = region.runs[at + 1]; x < region.runs[at + 2]; x += 1) own[(region.runs[at] - region.top + 2) * width + x - region.left + 2] = 1;
  const spread = (from: Uint8Array, at: number) => from[at] || from[at - 1] || from[at + 1] || from[at - width] || from[at + width];
  let best = { bare: 1, over: 1 };
  // Something may cover one side of the dot, so its box can lie anywhere along that of the shape.
  for (let y = Math.min(0, heightOf(region) - tall); y <= Math.max(0, heightOf(region) - tall); y += 1) {
    for (let x = Math.min(0, widthOf(region) - wide); x <= Math.max(0, widthOf(region) - wide); x += 1) {
      shape.fill(0);
      let bare = 0;
      for (const [dx, dy] of cells) {
        const [px, py] = [x + dx + 2, y + dy + 2];
        if (px > 0 && py > 0 && px < width - 1 && py < height - 1) {
          shape[py * width + px] = 1;
          if (spread(own, py * width + px)) continue;
        }
        const [real, down] = [region.left + x + dx, region.top + y + dy];
        if (isPaper(real, down)) bare += 1;
      }
      let over = 0;
      for (let at = width + 1; at < own.length - width - 1; at += 1) if (own[at] && !spread(shape, at)) over += 1;
      if (bare / cells.length + over / region.size < best.bare + best.over) best = { bare: bare / cells.length, over: over / region.size };
    }
  }
  return best;
}

/** Whether a region has the shape of a dot, but for a few pixels. */
function isLike(region: Region, shape: Shape, isPaper: (x: number, y: number) => boolean, share: number): boolean {
  const { bare, over } = agrees(region, shape, isPaper);
  return Math.max(bare * shape.cells.length, over * region.size) <= Math.max(2, share * shape.cells.length);
}

/** A dot is filled when there is ink in its middle, and not only there. */
const isSolid = (region: Region): boolean => fillOf(region) > 0.5 && containsPixel(region, (region.left + region.right) >> 1, (region.top + region.bottom) >> 1);

/** The colour in a region that differs most from the paper. */
function strongest(pixels: Pixels, { runs }: Region, paper: Rgb): Rgb {
  let best: Rgb = paper;
  for (let at = 0; at < runs.length; at += 3) {
    for (let x = runs[at + 1]; x < runs[at + 2]; x += 1) {
      const colour = colourAt(pixels, x, runs[at]);
      if (difference(colour, paper) > difference(best, paper)) best = colour;
    }
  }
  return best;
}

/**
 * Whether a word is printed right beside a dot, as in the key of a chart.
 * `others` are all things in the chart that have another colour. Marks of
 * another series are thicker than the strokes of letters, or look like many
 * others.
 */
function hasWord(dot: Point, radius: number, others: readonly Region[], shadeOf: (region: Region) => Rgb): boolean {
  const high = Math.max(5, radius);
  const letters = others.filter((one) => one.left > dot.x + radius + 1 && one.left < dot.x + 5 * radius + 16 && Math.abs((one.top + one.bottom) / 2 - dot.y) < high && heightOf(one) >= 4 && heightOf(one) < 4 * high && widthOf(one) < 5 * high);
  const thick = (region: Region) => {
    // The largest square that is full of ink.
    const [width, rows] = [widthOf(region) + 1, heightOf(region) + 1];
    const square = new Uint8Array(width * rows);
    let most = 0;
    for (let at = 0; at < region.runs.length; at += 3) {
      for (let x = region.runs[at + 1]; x < region.runs[at + 2]; x += 1) {
        const here = (region.runs[at] - region.top + 1) * width + x - region.left + 1;
        square[here] = 1 + Math.min(square[here - 1], square[here - width], square[here - width - 1]);
        most = Math.max(most, square[here]);
      }
    }
    return most;
  };
  /** Whether marks have this colour. Such a mark may be hidden behind a dot for the most part, and then it is as thin as a letter. */
  const isMark = (one: Region) => others.filter((other) => other !== one && difference(shadeOf(other), shadeOf(one)) < 45 && thick(other) > 3).length > 2;
  const far = (one: Region, other: Region) => Math.abs(other.top - one.top) > 6 * high || Math.abs(other.left - one.left) > 14 * high;
  const like = (one: Region) => others.filter((other) => far(one, other) && Math.abs(widthOf(other) - widthOf(one)) <= 1 && Math.abs(heightOf(other) - heightOf(one)) <= 1 && Math.abs(other.size / one.size - 1) < 0.35).length;
  return letters.some((one) => one.size >= 8 && widthOf(one) >= 3 && thick(one) < 4 && like(one) < 4 && !isMark(one));
}

/** A dot at zero lies half outside of the chart, and a click on it may, too. */
export const roomForDots = (area: Area, pixels: Pixels): Area => {
  const rim = Math.min(area.right - area.left, area.bottom - area.top) * 0.1;
  return fitArea({ left: area.left - rim, top: area.top - rim, right: area.right + rim, bottom: area.bottom + rim }, pixels);
};

/** All dots that look like the one under the click. */
export function findDots(pixels: Pixels, seed: Point, { area, tolerance }: DotsOptions): Dots | DotsProblem {
  const wider = roomForDots(area, pixels);
  const look = probe(pixels, seed, wider);
  if (!look) return "nothing";
  const first = dotsLike(pixels, look, tolerance ?? clamp(look.contrast * 0.45, 14, 150), area, wider);
  // A thin ring is nowhere as dark as its ink. Seen too strictly, it falls into pieces.
  return tolerance === undefined && typeof first !== "string" && !first.solid ? dotsLike(pixels, look, clamp(look.contrast * 0.72, 14, 320), area, wider) : first;
}

function dotsLike(pixels: Pixels, look: Probe, tolerance: number, area: Area, wider: Area): Dots | DotsProblem {
  const matches = matcher(pixels, look.ink, tolerance);
  const [rows, columns] = [ruler(area.left, area.right, (y, x) => matches(x, y)), ruler(area.top, area.bottom, (x, y) => matches(x, y))];
  /** Whether the ink goes on beyond a line on both sides of it. */
  const through = (ruled: (step: number) => boolean, inked: (step: number) => boolean) =>
    [-1, 1].every((way) => {
      let step = way;
      while (ruled(step) && Math.abs(step) < 9) step += way;
      return inked(step);
    });
  /** The axes may have the colour of the dots. They only count where a dot lies on them. */
  const own = (x: number, y: number) =>
    matches(x, y) &&
    (!rows(y) || through((step) => rows(y + step), (step) => matches(x, y + step))) &&
    (!columns(x) || through((step) => columns(x + step), (step) => matches(x + step, y)));
  const inside = ({ x, y }: Point) => x > area.left - 1.5 && x < area.right + 1.5 && y > area.top - 1.5 && y < area.bottom + 1.5;
  const all = regionsIn(wider, own);
  const model = all.find((region) => containsPixel(region, look.x, look.y));
  const long = model ? Math.max(widthOf(model), heightOf(model)) : 0;
  if (!model || long > Math.min(area.right - area.left, area.bottom - area.top) * 0.2) return "not-a-dot";
  const short = Math.min(widthOf(model), heightOf(model));
  // The click may have hit two dots that touch. The usual size of its kind settles it.
  const alike = all.filter((region) => inside({ x: (region.left + region.right) / 2, y: (region.top + region.bottom) / 2 }) && region.size >= model.size * 0.3 && region.size <= model.size * 1.25 && Math.max(widthOf(region), heightOf(region)) <= 1.7 * Math.min(widthOf(region), heightOf(region)));
  const isPaper = (x: number, y: number) => x >= 0 && y >= 0 && x < pixels.width && y < pixels.height && difference(colourAt(pixels, x, y), look.paper) < 0.25 * look.contrast;
  const twice = long > short * 1.35;
  // A mark on the axis may have caught it, so another one of the same shape says more than the one that was clicked.
  const same = twice ? alike : alike.filter((region) => isLike(region, shapeOf(model), isPaper, 0.2));
  const sizes = same.map((region) => region.size).sort((a, b) => a - b);
  const usual = sizes.length >= (twice ? 3 : 5) ? sizes[Math.floor(sizes.length * 0.6)] : model.size;
  const sample = same.find((region) => region.size === usual) ?? model;
  if (Math.max(widthOf(sample), heightOf(sample)) > 3 * Math.min(widthOf(sample), heightOf(sample)) && sample.size > 12) return "not-a-dot";
  const solid = isSolid(sample);
  const shape = shapeOf(sample);
  const [wide, tall] = [shape.wide, shape.tall];
  const radius = solid ? Math.sqrt(usual / Math.PI) : (wide + tall) / 4;
  /** How far the best pixel of a region is from the ink. Letters may be of nearly the same colour. */
  const offBy = ({ runs }: Region) => {
    let off = Number.POSITIVE_INFINITY;
    for (let at = 0; at < runs.length; at += 3) for (let x = runs[at + 1]; x < runs[at + 2]; x += 1) off = Math.min(off, difference(colourAt(pixels, x, runs[at]), look.ink));
    return off;
  };
  // The darkest pixel of a thin ring is dark in one place and pale in the next.
  const strange = offBy(sample) + (solid ? 32 : Math.max(32, look.contrast * 0.3));
  // The rim falls into one pixel more or less. That is much for a small dot, and little for a large one.
  const less = Math.min(0.8, 0.95 * (1 - 1 / wide) * (1 - 1 / tall));
  const found: Point[] = [];
  /** Things of the same colour that are no dots, such as words. */
  const rest: Region[] = [];
  let [parted, unsure] = [0, 0];
  /** Whether a pixel holds another ink. The soft rim of the dots is a mixture of their own and the paper. */
  const other = (x: number, y: number) => {
    const colour = colourAt(pixels, x, y);
    if (difference(colour, look.paper) < 80) return false;
    // The ink of a thin ring may be darker than any pixel that was clicked.
    const ways = [0, 1, 2].map((index) => look.ink[index] - look.paper[index]);
    const share = clamp(ways.reduce((sum, way, index) => sum + way * (colour[index] - look.paper[index]), 0) / look.contrast ** 2, 0, 1.8);
    return difference(colour, ways.map((way, index) => look.paper[index] + share * way) as unknown as Rgb) > 26;
  };
  const blots = same.slice(0, 200).map((region) => blotOf(pixels, region, look, other)).sort((a, b) => a.ink - b.ink);
  const single = blots[blots.length >> 1] ?? blotOf(pixels, sample, look, other);
  /** Dots nearly in the same place look like one that is a little too large. What is left over of the ink tells where another one lies. */
  const settle = (region: Region, points: readonly Point[], sure = true): boolean => {
    const blot = blotOf(pixels, region, look, other);
    if (points.length === 1 && blot.ink < (1 + leftover) * single.ink) {
      found.push(blot.middle);
      return true;
    }
    let best = settled(points, blot, single);
    while (best.left > leftover && best.points.length < points.length + 3) {
      const more = settled([...best.points, best.next], blot, single);
      if (more.off > best.off * 0.6) break;
      best = more;
    }
    if (best.left > leftover && !sure) return false;
    if (best.left > leftover) unsure += 1;
    if (best.points.length > 1) parted += best.points.length;
    found.push(...best.points);
    return true;
  };
  /** What is no dot by itself may be a piece of one that is hidden for the most part. */
  const aside = (region: Region) => {
    const { bare, over } = agrees(region, shape, isPaper);
    if (solid ? usual > 20 && bare < 0.12 : over < 0.15) unsure += 1;
    else rest.push(region);
  };
  for (const region of all) {
    if (region.right < area.left - 1 || region.bottom < area.top - 1 || region.left > area.right + 1 || region.top > area.bottom + 1 || offBy(region) > strange) continue;

    // Dust, or a dot that is mostly hidden.
    if (region.size < usual * 0.42) {
      if (region.size > usual * 0.15) aside(region);
      continue;
    }
    const big = region.size > usual * 1.5 || widthOf(region) > wide + 1 || heightOf(region) > tall + 1;
    const several = big && region.size < Math.max(usual * 60, 6000) ? part(region, shape, isPaper) : null;
    if (several && (several.points.length > 1 || (several.points.length === 1 && !several.rest))) {
      // Rings that lie on top of each other are parted only if they leave no ink over.
      if (!settle(region, several.points, solid || !several.rest)) found.push(...several.points);
      if (several.rest) unsure += 1;
    } else if (!solid && several?.points.length && region.size < usual * 5 && settle(region, several.points, false)) continue;
    else if (region.size < usual * 1.7) {
      if (!isLike(region, shape, isPaper, 0.12)) {
        aside(region);
        continue;
      }
      // Something else lies over a part of it, or another dot lies nearly in the same place.
      if (usual > 12 && ((solid && region.size < usual * less) || region.size > usual * 1.28)) unsure += 1;
      settle(region, [{ x: (region.left + region.right) / 2, y: (region.top + region.bottom) / 2 }]);
    }
    // Something large with a dot in it, or too large to look through: dots may be lost in there.
    else if (several?.points.length || (big && !several)) unsure += 1;
  }
  const dots = found.filter(inside);
  // One dot with a word beside it explains the colour. Several of them have names, and are part of the chart.
  const others = dots.length > 3 ? [...regionsIn(area, other), ...rest] : [];
  const keys = dots.filter((dot) => hasWord(dot, radius, others, (region) => strongest(pixels, region, look.paper)));
  const points = dots.filter((dot) => keys.length !== 1 || dot !== keys[0]).sort((a, b) => a.x - b.x || a.y - b.y);
  const doubts: DotsDoubt[] = [];
  if (unsure && !solid) doubts.push("hollow");
  else if (unsure || parted > points.length * 0.25) doubts.push("touching");
  if (keys.length === 1) doubts.push("key");
  return points.length ? { points, radius, solid, parted, look, doubts } : "nothing";
}
