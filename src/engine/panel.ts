// The field of pale colour behind many charts, on a page of another colour. Its
// sides are where the axes run, whether or not they are drawn.
import { averageNear, colourAt, commonColour, cover, difference, matcher, pageAround } from "./colour";
import { type Area, clamp, median, type Pixels, type Rgb, wholeArea } from "./types";

/** The field, with its sides between pixels, its colour and that of the page around it. */
export type Panel = Area & { shade: Rgb; page: Rgb };

/** Finds the one large rectangle of a pale colour that the chart is drawn on. Null when there is none. Wide bars can cover more of the chart than is left of it. */
export function panelOf(pixels: Pixels): Panel | null {
  const { width, height } = pixels;
  const page = pageAround(pixels);
  if (!page) return null;
  const step = Math.max(1, Math.round(Math.min(width, height) / 300));
  const counts = new Uint32Array(32768);
  let all = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const colour = colourAt(pixels, x, y);
      all += 1;
      if (difference(colour, page) >= 8) counts[((colour[0] >> 3) << 10) | ((colour[1] >> 3) << 5) | (colour[2] >> 3)] += 1;
    }
  }
  const common = Array.from(counts.keys()).filter((key) => counts[key] >= all * 0.12).sort((a, b) => counts[b] - counts[a]);
  for (const key of common) {
    const field = fieldOf(pixels, page, averageNear(pixels, wholeArea(pixels), [((key >> 10) & 31) * 8 + 4, ((key >> 5) & 31) * 8 + 4, (key & 31) * 8 + 4], step, 12));
    if (field) return field;
  }
  return null;
}

/** The colours that a chart may be drawn on: the page around it, and the field behind it. */
export function groundsOf(pixels: Pixels): Rgb[] {
  const field = panelOf(pixels);
  return [pageAround(pixels) ?? commonColour(pixels, wholeArea(pixels), Math.max(1, Math.round(Math.min(pixels.width, pixels.height) / 300))), ...(field ? [field.shade] : [])];
}

/** The rectangle that has this colour, if it is a field. */
function fieldOf(pixels: Pixels, page: Rgb, shade: Rgb): Panel | null {
  const { width, height } = pixels;
  const away = difference(shade, page);
  // A strong colour is an area or a bar.
  if (away < 8 || away > (Math.max(...shade) - Math.min(...shade) > 40 ? 60 : 130)) return null;
  const like = matcher(pixels, shade, Math.min(14, away * 0.45));
  const [rows, columns] = [new Uint32Array(height), new Uint32Array(width)];
  let total = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!like(x, y)) continue;
      rows[y] += 1;
      columns[x] += 1;
      total += 1;
    }
  }
  /** From the first to the last row or column that holds enough of it. Bars may cover most of a row. */
  const reach = (list: Uint32Array): [number, number] => {
    const least = list.reduce((most, count) => Math.max(most, count), 0) * 0.1;
    return [list.findIndex((count) => count > least), list.findLastIndex((count) => count > least) + 1];
  };
  /** The same without the thin lines that stand alone beside it: the box around the key often has the colour of the field. Wide bars leave very little of the lowest rows. */
  const body = (list: Uint32Array): [number, number] => {
    const least = list.reduce((most, count) => Math.max(most, count), 0) * 0.05;
    const runs: [number, number][] = [];
    list.forEach((count, at) => {
      const last = runs.at(-1);
      if (count <= least) return;
      if (last?.[1] === at) last[1] = at + 1;
      else runs.push([at, at + 1]);
    });
    const alone = ([from, to]: [number, number], beside: [number, number] | undefined) => beside && to - from <= 4 && Math.max(from - beside[1], beside[0] - to) > 8;
    while (alone(runs[0], runs[1])) runs.shift();
    while (alone(runs[runs.length - 1], runs[runs.length - 2])) runs.pop();
    return [runs[0][0], runs[runs.length - 1][1]];
  };
  const fits = (across: [number, number], down: [number, number]) => sidesOf(pixels, page, shade, total, across, down);
  return fits(reach(columns), reach(rows)) ?? fits(body(columns), body(rows));
}

/** The field between these columns and rows, with its sides between pixels. Null when this is no field. */
function sidesOf(pixels: Pixels, page: Rgb, shade: Rgb, total: number, [left, right]: [number, number], [top, bottom]: [number, number]): Panel | null {
  const { width, height } = pixels;
  const away = difference(shade, page);
  const like = matcher(pixels, shade, Math.min(14, away * 0.45));
  if (right - left < width * 0.35 || bottom - top < height * 0.3) return null;
  // Beside a chart there is room for its numbers. Without it, this is the page itself inside a border.
  const room = Math.max(18, Math.min(width, height) * 0.035);
  if (Math.max(left, width - right) < room || Math.max(top, height - bottom) < room) return null;
  const paper = matcher(pixels, page, Math.min(14, away * 0.45));
  let [within, holes] = [0, 0];
  for (let y = top; y < bottom; y += 1) {
    for (let x = left; x < right; x += 1) {
      if (like(x, y)) within += 1;
      else if (paper(x, y)) holes += 1;
    }
  }
  // The grid may have the colour of the page. What has more of it is an area with an uneven edge.
  if (within < total * 0.97 || holes > (right - left) * (bottom - top) * 0.12) return null;
  /** Where one side lies, or null when it is not straight, or something else than the page lies beyond. `way` leads out of the field. */
  const side = (edge: number, way: 1 | -1, from: number, to: number, at: (along: number, across: number) => readonly [number, number]): number | null => {
    const places = Array.from({ length: to - from }, (_, index) => from + index);
    const inner = way < 0 ? edge : edge - 1;
    const bare = places.filter((along) => like(...at(along, inner)));
    // On a page that lies askew only a part of the outermost row belongs to it. Bars leave only the gaps between them.
    if (bare.length < places.length * 0.05 || bare.length < places.filter((along) => like(...at(along, inner - 3 * way))).length * 0.85) return null;
    const beyond = [3, 4, 5, 6, 8].map((far) => places.filter((along) => {
      const [x, y] = at(along, inner + way * far);
      return x >= 0 && y >= 0 && x < width && y < height && paper(x, y);
    }).length);
    if (Math.max(...beyond) < places.length * 0.7) return null;
    // The next pixel may be covered in part, unless an axis is drawn there.
    const parts = bare.map((along) => at(along, inner + way)).filter(([x, y]) => x >= 0 && y >= 0 && x < width && y < height).map(([x, y]) => colourAt(pixels, x, y));
    const mixed = parts.filter((colour) => difference(colour, page) + difference(colour, shade) < away * 1.15 + 6).map((colour) => cover(colour, page, shade));
    return edge + way * (mixed.length > parts.length * 0.5 ? clamp(median(mixed), 0, 1) : 0);
  };
  const sides = [side(left, -1, top, bottom, (along, across) => [across, along]), side(top, -1, left, right, (along, across) => [along, across]), side(right, 1, top, bottom, (along, across) => [across, along]), side(bottom, 1, left, right, (along, across) => [along, across])];
  const [l, t, r, b] = sides;
  return l === null || t === null || r === null || b === null ? null : { left: l, top: t, right: r, bottom: b, shade, page };
}
