// The words the whole engine uses. Everything in this folder is plain
// arithmetic on numbers and pixels: no page, no canvas, no network.

/**
 * A place in the picture, measured in pixels from its top left corner.
 * The middle of the very first pixel is (0.5, 0.5).
 */
export type Point = { x: number; y: number };

/** The picture itself: red, green, blue and alpha for every pixel, row by row. */
export type Pixels = { data: Uint8ClampedArray; width: number; height: number };

export type Rgb = readonly [red: number, green: number, blue: number];

/** Whole pixels: left and top belong to the area, right and bottom do not. */
export type Area = { left: number; top: number; right: number; bottom: number };

export type Side = "x" | "y";

export const clamp = (value: number, low: number, high: number): number => Math.min(high, Math.max(low, value));

export const wholeArea = ({ width, height }: Pixels): Area => ({ left: 0, top: 0, right: width, bottom: height });

/** Keeps an area inside the picture and on whole pixels. */
export function fitArea(area: Area, pixels: Pixels): Area {
  const left = clamp(Math.floor(area.left), 0, pixels.width);
  const top = clamp(Math.floor(area.top), 0, pixels.height);
  return { left, top, right: clamp(Math.ceil(area.right), left, pixels.width), bottom: clamp(Math.ceil(area.bottom), top, pixels.height) };
}

export const inArea = (area: Area, x: number, y: number): boolean => x >= area.left && y >= area.top && x < area.right && y < area.bottom;

export function median(values: readonly number[]): number {
  if (!values.length) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
