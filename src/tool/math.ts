export type Point = { x: number; y: number };

export function inImage(p: Point, width: number, height: number) {
  return p.x >= 0 && p.y >= 0 && p.x <= width - 1 && p.y <= height - 1;
}

export function convert(
  p: Point,
  marks: Point[],
  labels: number[],
  logs: boolean[],
  digits = 7,
) {
  return (["x", "y"] as const).map((axis, i) => {
    const a = 2 * i,
      b = a + 1,
      start = marks[a]?.[axis],
      d = marks[b]?.[axis] - start;
    const from = labels[a],
      to = labels[b];
    if (
      !Number.isFinite(from) ||
      !Number.isFinite(to) ||
      !Number.isFinite(d) ||
      Math.abs(d) < 1 ||
      from === to
    )
      throw Error(
        "Pick two distinct coordinates and enter different values on each axis.",
      );
    const t = (p[axis] - start) / d;
    if (logs[i] && Math.min(from, to) <= 0)
      throw Error("Logarithmic axes need positive values.");
    // Interpolate in log space so ratios such as 1e200 / 1e-200 cannot overflow.
    const v = t === 0 ? from : t === 1 ? to : logs[i]
      ? 10 ** (Math.log10(from) * (1 - t) + Math.log10(to) * t)
      : from * (1 - t) + to * t;
    const rounded = Number(v.toPrecision(digits));
    if (!Number.isFinite(rounded) || (logs[i] && rounded <= 0))
      throw Error("Check your axis limits.");
    return rounded;
  });
}

export function trace(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
  p: Point,
  tolerance: number,
  step: number,
  bounds?: Point[],
) {
  if (!Number.isInteger(step) || step < 1 || !inImage(p, w, h)) return [];
  const sx = Math.min(w - 1, Math.round(p.x));
  const sy = Math.min(h - 1, Math.round(p.y));
  const ix = (sy * w + sx) * 4;
  if (pixels[ix + 3] <= 128) return [];
  let left = 0, top = 0, right = w - 1, bottom = h - 1;
  if (bounds?.length === 4) {
    const [x1, x2, y1, y2] = bounds;
    left = Math.max(0, Math.floor(Math.min(x1.x, x2.x)));
    right = Math.min(right, Math.ceil(Math.max(x1.x, x2.x)));
    top = Math.max(0, Math.floor(Math.min(y1.y, y2.y)));
    bottom = Math.min(bottom, Math.ceil(Math.max(y1.y, y2.y)));
    if (sx < left || sx > right || sy < top || sy > bottom) return [];
  }
  function matches(x: number, y: number) {
    const i = (y * w + x) * 4;
    return pixels[i + 3] > 128 &&
      (pixels[ix] - pixels[i]) ** 2 +
      (pixels[ix + 1] - pixels[i + 1]) ** 2 +
      (pixels[ix + 2] - pixels[i + 2]) ** 2 <= tolerance ** 2;
  }
  // Follow the nearest continuous run outwards from the chosen pixel. Averaging
  // every matching pixel would place points between two same-colour strokes.
  function follow(start: number, increment: number) {
    const points: Point[] = [];
    let previous = sy;
    for (let x = start; x >= left && x <= right; x += increment) {
      let best = NaN, distance = Infinity, count = 0;
      for (let y = top; y <= bottom; y++) {
        if (!matches(x, y)) continue;
        const first = y;
        while (y < bottom && matches(x, y + 1)) y++;
        count += y - first + 1;
        const centre = (first + y) / 2;
        const delta = Math.abs(previous - centre);
        if (delta < distance) {
          best = centre;
          distance = delta;
        }
      }
      if (count && count < (bottom - top + 1) * 0.5) {
        points.push({ x, y: best });
        previous = best;
      } else if (x === sx) break;
    }
    return points;
  }
  const forward = follow(sx, step);
  if (!forward.length) return [];
  return [...follow(sx - step, -step).reverse(), ...forward];
}

export type DataSeries = { name: string; rows: number[][]; isDefault?: boolean };

export function exportData(series: DataSeries[], format: "csv" | "tsv" | "json") {
  if (format === "json")
    return JSON.stringify(series.map(({ name, rows }) => ({
      name,
      points: rows.map(([x, y]) => ({ x, y })),
    })), null, 2);
  const delimiter = format === "csv" ? "," : "\t";
  // A translated default label must not change the number of columns.
  const first = series[0];
  const defaultSeries = first?.isDefault ?? (first?.name === "Series 1");
  const named = series.length > 1 || !defaultSeries;
  const lines = [named ? ["series", "x", "y"] : ["x", "y"]];
  for (const { name, rows } of series) {
    // Guard spreadsheet formula prefixes in user-provided series names.
    const text = name.replace(/[\r\n\t]/g, " ").trim();
    const safe = /^[=+@-]/.test(text) ? "'" + text : text;
    const escaped = '"' + safe.replaceAll('"', '""') + '"';
    for (const [x, y] of rows)
      lines.push([...(named ? [escaped] : []), String(x), String(y)]);
  }
  return lines.map((row) => row.join(delimiter)).join("\r\n");
}
