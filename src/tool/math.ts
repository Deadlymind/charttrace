export type Point = { x: number; y: number };
export function convert(
  p: Point,
  marks: Point[],
  labels: number[],
  logs: boolean[],
) {
  return (["x", "y"] as const).map((axis, i) => {
    const a = 2 * i,
      b = a + 1,
      d = marks[b][axis] - marks[a][axis];
    const from = labels[a],
      to = labels[b];
    if (
      !Number.isFinite(from) ||
      !Number.isFinite(to) ||
      Math.abs(d) < 1 ||
      from === to
    )
      throw Error(
        "Pick two distinct coordinates and enter different values on each axis.",
      );
    const t = (p[axis] - marks[a][axis]) / d;
    if (logs[i] && Math.min(from, to) <= 0)
      throw Error("Logarithmic axes need positive values.");
    const v = logs[i] ? from * (to / from) ** t : from + t * (to - from);
    if (!Number.isFinite(v)) throw Error("Check your axis limits.");
    return Number(v.toPrecision(7));
  });
}
export function trace(
  pixels: Uint8ClampedArray,
  w: number,
  h: number,
  p: Point,
  t: number,
  step: number,
) {
  const ix =
    4 *
    (Math.max(0, Math.min(h - 1, Math.round(p.y))) * w +
      Math.min(w - 1, Math.max(0, Math.round(p.x))));
  const points: Point[] = [];
  for (let x = 0; x < w; x += step) {
    let total = 0,
      n = 0;
    for (let y = 0; y < h; y++) {
      const i = (y * w + x) * 4;
      if (
        pixels[i + 3] > 128 &&
        Math.hypot(
          pixels[ix] - pixels[i],
          pixels[ix + 1] - pixels[i + 1],
          pixels[ix + 2] - pixels[i + 2],
        ) <= t
      ) {
        total += y;
        n++;
      }
    }
    if (n && n < h * 0.25) points.push({ x, y: total / n });
  }
  return points;
}
