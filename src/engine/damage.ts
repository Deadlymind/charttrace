// Does to a picture what copiers, phones and chat apps do to it.
import type { Pixels } from "./types";

/** Blurs a picture. The strength is the spread of a point in pixels, as in a photo that is slightly out of focus. */
export function blur(pixels: Pixels, strength: number): Pixels {
  if (strength < 0.05) return pixels;
  const { width, height } = pixels;
  const reach = Math.ceil(strength * 3);
  const weights = Array.from({ length: reach * 2 + 1 }, (_, index) => Math.exp(-((index - reach) ** 2) / (2 * strength * strength)));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const pass = (from: ArrayLike<number>, along: number, length: number, across: number, breadth: number): Float32Array => {
    const to = new Float32Array(width * height * 4);
    for (let c = 0; c < breadth; c += 1) {
      for (let a = 0; a < length; a += 1) {
        const at = (c * across + a * along) * 4;
        let [red, green, blue] = [0, 0, 0];
        for (let step = -reach; step <= reach; step += 1) {
          const near = Math.min(length - 1, Math.max(0, a + step));
          const source = (c * across + near * along) * 4;
          const weight = weights[step + reach];
          red += from[source] * weight;
          green += from[source + 1] * weight;
          blue += from[source + 2] * weight;
        }
        to[at] = red / total;
        to[at + 1] = green / total;
        to[at + 2] = blue / total;
        to[at + 3] = 255;
      }
    }
    return to;
  };
  const once = pass(pixels.data, 1, width, width, height);
  return { data: new Uint8ClampedArray(pass(once, width, height, 1, width)), width, height };
}

/** Makes a picture smaller, as a screenshot of a screenshot is. Every new pixel is the average of the ones it covers. */
export function shrink(pixels: Pixels, scale: number): Pixels {
  if (scale >= 1) return pixels;
  const width = Math.max(1, Math.round(pixels.width * scale));
  const height = Math.max(1, Math.round(pixels.height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  const [sx, sy] = [pixels.width / width, pixels.height / height];
  for (let y = 0; y < height; y += 1) {
    const [top, bottom] = [y * sy, (y + 1) * sy];
    for (let x = 0; x < width; x += 1) {
      const [left, right] = [x * sx, (x + 1) * sx];
      let [red, green, blue, total] = [0, 0, 0, 0];
      for (let py = Math.floor(top); py < bottom; py += 1) {
        const tall = Math.min(bottom, py + 1) - Math.max(top, py);
        for (let px = Math.floor(left); px < right; px += 1) {
          const weight = tall * (Math.min(right, px + 1) - Math.max(left, px));
          const at = (Math.min(pixels.height - 1, py) * pixels.width + Math.min(pixels.width - 1, px)) * 4;
          red += pixels.data[at] * weight;
          green += pixels.data[at + 1] * weight;
          blue += pixels.data[at + 2] * weight;
          total += weight;
        }
      }
      data.set([red / total, green / total, blue / total, 255], (y * width + x) * 4);
    }
  }
  return { data, width, height };
}
