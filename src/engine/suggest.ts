// Axes that a person only has to check: found in the picture, with the values
// that are printed there.
import { findAxes } from "./frame";
import { type AxisNumbers, readNumbers } from "./labels";
import type { Axes } from "./scale";
import type { Glyph } from "./signs";
import type { Pixels, Point } from "./types";

/** A tilt that can be seen, in degrees. Below it, straight axes are the better guess. */
const visibleTilt = 0.12;

/** Looks for the axes and the numbers beside them. Null when the picture has no straight lines. */
export function suggestAxes(pixels: Pixels, glyphs: readonly Glyph[]): Axes | null {
  const found = findAxes(pixels);
  if (!found) return null;
  const { frame, tilt } = found;
  const { x, y } = readNumbers(pixels, found, glyphs);
  const lean = Math.tan((tilt * Math.PI) / 180);
  /** Every pin stands at a number that can be compared with its value. */
  const pinsOf = (numbers: AxisNumbers | null, pins: [Point, Point], upright: boolean): [Point, Point] => {
    if (!numbers) return pins;
    const [base] = pins;
    return numbers.at.map((at): Point => {
      // On the far side of the chart when that is where the numbers are.
      if (upright) {
        const aside = numbers.far ? frame.right - base.x : 0;
        return { x: base.x - (at - base.y) * lean + aside, y: at + aside * lean };
      }
      const up = numbers.far ? frame.top - base.y : 0;
      return { x: at - up * lean, y: base.y + (at - base.x) * lean + up };
    }) as [Point, Point];
  };
  const [x1, x2, y1, y2] = found.pins;
  return {
    pins: [...pinsOf(x, [x1, x2], false), ...pinsOf(y, [y1, y2], true)],
    values: [x?.from ?? "", x?.to ?? "", y?.from ?? "", y?.to ?? ""],
    logs: [x?.log ?? false, y?.log ?? false],
    tilted: Math.abs(tilt) > visibleTilt,
    frame,
  };
}
