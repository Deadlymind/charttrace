// What a click was meant for: a line, bars or dots, or only the grid behind
// them. Whoever has just checked the axes should not have to choose a tool first.
import { type Bars, findBars } from "./bars";
import { colourAt, commonColour, difference, matcher, probe, rulesIn } from "./colour";
import { groundsOf } from "./panel";
import { containsPixel, fillOf, heightOf, type Region, regionsIn, widthOf } from "./regions";
import { type Area, inArea, median, type Pixels, type Point } from "./types";

export type Mark = "line" | "bars" | "dots";

/** Whether a group of touching pixels stands on one line and is filled from there on, as the columns of a histogram do, or columns on an axis of their colour. A line has only paper below it. */
function standsFirm({ runs, left, top, right, bottom }: Region, upright: boolean): boolean {
  const count = upright ? right - left : bottom - top;
  const ends = Array.from({ length: count }, () => [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]);
  const mark = (at: number, from: number, to: number) => {
    ends[at][0] = Math.min(ends[at][0], from);
    ends[at][1] = Math.max(ends[at][1], to);
  };
  for (let at = 0; at < runs.length; at += 3) {
    const [y, from, to] = [runs[at], runs[at + 1], runs[at + 2]];
    if (upright) for (let x = from; x < to; x += 1) mark(x - left, y, y + 1);
    else mark(y - top, from, to);
  }
  const third = Math.ceil(count / 3);
  return ([0, 1] as const).some((side) => {
    const heights = ends.map((one) => one[side]);
    const [low, high] = [median(heights.slice(0, third)), median(heights.slice(-third))];
    const level = median(heights);
    // On a page that is a little askew, the line runs up or down.
    return [() => level, (at: number) => low + ((high - low) * (at - third / 2)) / Math.max(1, count - third)].some((ground) => {
      const on = ends.filter((one, at) => Math.abs(one[side] - ground(at)) <= 2.5);
      const filled = on.filter(([from, to]) => to - from >= 8);
      return on.length >= count * 0.6 && filled.length >= count * 0.25;
    });
  });
}

/**
 * Three pieces of one thickness that stand on one line are bars, also where the
 * click hit a dark outline, or where the page is askew and that line runs up or
 * down a little. Pieces that are all equally long, that reach from side to side
 * or that have the colour of the paper can lie between the lines of a grid. Very
 * low ones are the steps of a line that is nearly level.
 */
function standing({ bars, base, look, upright }: Bars, area: Area): boolean {
  if (bars.length < 3 || median(bars.map(({ width }) => width)) < 5 || difference(look.ink, look.paper) <= 40) return false;
  const lengths = bars.map(({ end, foot }) => Math.hypot(end.x - foot.x, end.y - foot.y));
  const [least, most] = [Math.min(...lengths), Math.max(...lengths)];
  if (most <= 12 || most - least <= 3 || least > 0.9 * (upright ? heightOf(area) : widthOf(area))) return false;
  if (base !== null) return true;
  const feet = bars.map(({ foot }) => (upright ? { along: foot.x, at: foot.y } : { along: foot.y, at: foot.x }));
  const third = Math.ceil(feet.length / 3);
  const [first, last] = [feet.slice(0, third), feet.slice(-third)].map((some) => ({ along: median(some.map(({ along }) => along)), at: median(some.map(({ at }) => at)) }));
  const slope = (last.at - first.at) / Math.max(1, last.along - first.along);
  return Math.abs(slope) < 0.07 && feet.filter(({ along, at }) => Math.abs(at - first.at - slope * (along - first.along)) <= 2.5).length >= feet.length * 0.8;
}

/** Tells what lies under a click. Null when there is nothing but paper. */
export function markAt(pixels: Pixels, seed: Point, area: Area, reach = 8): Mark | null {
  const near = probe(pixels, seed, area, reach);
  const [sx, sy] = [Math.floor(seed.x), Math.floor(seed.y)];
  const [x, y] = near ? [near.x, near.y] : [sx, sy];
  if (!inArea(area, x, y)) return null;
  const ink = near?.ink ?? colourAt(pixels, x, y);
  const onPaper = inArea(area, sx, sy) && groundsOf(pixels).some((ground) => difference(ground, colourAt(pixels, sx, sy)) < 16);
  // Bars can be an outline around the colour of the paper. Everything else of that colour is the paper.
  if (!near && onPaper) return typeof findBars(pixels, seed, { area }) === "string" ? null : "bars";
  const contrast = difference(ink, near?.paper ?? commonColour(pixels, area, 2, ink));
  if (contrast < 24) return null;
  const all = regionsIn(area, matcher(pixels, ink, near?.tolerance ?? contrast * 0.36));
  const own = all.find((region) => containsPixel(region, x, y));
  if (!own) return near ? "line" : null;
  const sizeOf = (region: Region) => [Math.min(widthOf(region), heightOf(region)), Math.max(widthOf(region), heightOf(region))] as const;
  const [short, long] = sizeOf(own);
  // Dots are small, as wide as they are tall, and all of one size. Those of a dotted line stand in a row, as close to each other as they are wide.
  if (long <= Math.max(5, short * 1.7) && long <= Math.min(widthOf(area), heightOf(area)) * 0.2) {
    const alike = all.filter((region) => region !== own && Math.abs(widthOf(region) - widthOf(own)) <= Math.max(1, short * 0.25) && Math.abs(heightOf(region) - heightOf(own)) <= Math.max(1, short * 0.25));
    const far = (region: Region) => Math.hypot((region.left + region.right - own.left - own.right) / 2, (region.top + region.bottom - own.top - own.bottom) / 2);
    const [first, second] = alike.map(far).sort((a, b) => a - b);
    const dotted = alike.length > 12 && second <= long * 3 && second - first <= Math.max(1.5, first * 0.25);
    if (alike.length >= 3) return dotted ? "line" : "dots";
  }
  // The click fell on paper, with ink of one colour near on both sides: that may be the inside of a narrow bar that is only outlined.
  const inkTo = (dx: number, dy: number) => Array.from({ length: 2 * reach }, (_, step) => [sx + dx * (step + 1), sy + dy * (step + 1)] as const).some(([px, py]) => inArea(area, px, py) && difference(colourAt(pixels, px, py), ink) < 40);
  const inside = onPaper && ((inkTo(-1, 0) && inkTo(1, 0)) || (inkTo(0, -1) && inkTo(0, 1)));
  // Or it fell on a bar of another colour than the line that is drawn around it.
  const clicked = colourAt(pixels, Math.min(sx, area.right - 1), Math.min(sy, area.bottom - 1));
  const framed = !onPaper && difference(clicked, ink) > 40;
  if (short < 5 && !inside && !framed) return "line";
  const bars = findBars(pixels, seed, { area });
  const found = typeof bars === "string" ? 0 : bars.bars.length;
  if (inside && found > 1) return "bars";
  if (typeof bars !== "string" && standing(bars, area)) return "bars";
  if (short < 5) return "line";
  // A single bar has a colour of its own. A field that reaches from one side to the other is the area under a line.
  if (fillOf(own) > 0.8 && (found > 1 || (found === 1 && short >= 8 && widthOf(own) < widthOf(area) * 0.6))) return "bars";
  return typeof bars !== "string" && found > 1 && (near?.thickness ?? short) >= 5 && standsFirm(own, bars.upright) ? "bars" : "line";
}

/**
 * Whether a click hit only an axis or a line of the grid: one that runs from
 * end to end, along the edge of the chart or beside others of its shade.
 */
export function onGrid(pixels: Pixels, seed: Point, area: Area, reach = 8): boolean {
  const near = probe(pixels, seed, area, reach);
  if (!near) return false;
  const { x, y, ink } = near;
  const ruled = rulesIn(pixels, area, near.paper);
  const alike = (px: number, py: number) => inArea(area, px, py) && ruled(px, py) && difference(colourAt(pixels, px, py), ink) < 40;
  return alike(x, y) && [true, false].some((level) => {
    const at = (along: number, across: number) => (level ? alike(along, across) : alike(across, along));
    const [from, to, low, high] = level ? [area.left, area.right, area.top, area.bottom] : [area.top, area.bottom, area.left, area.right];
    const [here, own] = level ? [x, y] : [y, x];
    if (!at(here - 12, own) && !at(here + 12, own)) return false;
    if (own - low <= 3 || high - 1 - own <= 3) return true;
    const counts = [0.15, 0.3, 0.45, 0.6, 0.75, 0.9].map((part) => {
      const along = Math.round(from + (to - from) * part);
      let [lines, inked, last] = [0, 0, Number.NEGATIVE_INFINITY];
      for (let across = low; across < high; across += 1) {
        if (!at(along, across)) continue;
        inked += 1;
        if (across - last > 3) lines += 1;
        last = across;
      }
      // This way across ran along a line of the other direction.
      return inked > (high - low) * 0.4 ? 0 : lines;
    });
    return Math.max(...counts) > 2;
  });
}
