// Everything that looks at pixels, as jobs that a worker (or, without one, the
// page itself) can do.
import { type Bars, type BarsProblem, findBars } from "./bars";
import { probe } from "./colour";
import { blur, shrink } from "./damage";
import { type Dots, type DotsProblem, findDots } from "./dots";
import { findAxes, type FoundAxes } from "./frame";
import { type AxisNumbers, type Glyph, readNumbers } from "./labels";
import { followLine, heightAt, type Path } from "./line";
import type { Area, Pixels, Point, Rgb } from "./types";

type Look = { seed: Point; area: Area; tolerance?: number };
export type Tasks = {
  /** Keeps a picture for the jobs that follow. */
  open: { in: { pixels: Pixels }; out: boolean };
  close: { in: object; out: boolean };
  /** What is under the pointer: used to say which colour a click would take. */
  look: { in: Look; out: { ink: Rgb; at: Point } | null };
  line: { in: Look; out: Path | null };
  bars: { in: Look & { upright?: boolean }; out: Bars | BarsProblem };
  dots: { in: Look; out: Dots | DotsProblem };
  axes: { in: { glyphs: Glyph[] }; out: { found: FoundAxes; x: AxisNumbers | null; y: AxisNumbers | null } | null };
  /** Damages a picture, follows a line in what is left, and says where it is at some places of the original. */
  damage: { in: { blur: number; scale: number; seed: Point; area: Area; at: number[] }; out: { pixels: Pixels; heights: (number | null)[]; ink: Rgb | null } };
};
export type TaskName = keyof Tasks;
export type Job<Name extends TaskName = TaskName> = { name: Name; picture: string } & Tasks[Name]["in"];

const pictures = new Map<string, Pixels>();
/** Pictures take a lot of memory. The last few are enough to go back and forth. */
const most = 8;

const kinds: { [Name in TaskName]: (pixels: Pixels, job: Job<Name>) => Tasks[Name]["out"] } = {
  open: () => true,
  close: () => true,
  look: (pixels, { seed, area }) => {
    const found = probe(pixels, seed, area);
    return found && { ink: found.ink, at: { x: found.x + 0.5, y: found.y + 0.5 } };
  },
  line: (pixels, { seed, area, tolerance }) => followLine(pixels, seed, { area, tolerance }),
  bars: (pixels, { seed, area, tolerance, upright }) => findBars(pixels, seed, { area, tolerance, upright }),
  dots: (pixels, { seed, area, tolerance }) => findDots(pixels, seed, { area, tolerance }),
  axes: (pixels, { glyphs }) => {
    const found = findAxes(pixels);
    return found && { found, ...readNumbers(pixels, found, glyphs) };
  },
  damage: (pixels, { blur: strength, scale, seed, area, at }) => {
    const small = shrink(pixels, scale);
    const poor = blur(small, strength * (small.width / pixels.width));
    // The true scale after rounding to whole pixels.
    const [sx, sy] = [poor.width / pixels.width, poor.height / pixels.height];
    const place = { left: Math.floor(area.left * sx), top: Math.floor(area.top * sy), right: Math.ceil(area.right * sx), bottom: Math.ceil(area.bottom * sy) };
    const path = followLine(poor, { x: seed.x * sx, y: seed.y * sy }, { area: place });
    const heights = at.map((x) => {
      const height = path && heightAt(path, x * sx);
      return height === null ? null : height / sy;
    });
    // The result goes to the page for good. An undamaged picture is the kept one itself, so that gives a copy.
    return { pixels: poor === pixels ? { ...pixels, data: pixels.data.slice() } : poor, heights, ink: path?.ink ?? null };
  },
};

/** Does one job. Throws when the picture is not known (any more). */
export function perform<Name extends TaskName>(job: Job<Name>): Tasks[Name]["out"] {
  if (job.name === "close") {
    pictures.delete(job.picture);
    return true as Tasks[Name]["out"];
  }
  if (job.name === "open") {
    pictures.delete(job.picture);
    pictures.set(job.picture, (job as unknown as Job<"open">).pixels);
    for (const old of [...pictures.keys()].slice(0, -most)) pictures.delete(old);
    return true as Tasks[Name]["out"];
  }
  const pixels = pictures.get(job.picture);
  if (!pixels) throw Error("unknown picture");
  return kinds[job.name](pixels, job);
}
