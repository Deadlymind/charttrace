// Reads a print of the archive with the editor's own reader, one series after
// the other, and compares the result with the numbers it was drawn from.
import { dotError, lineError } from "@/engine/check";
import { barPoints, newSeries, readingsOf, type Reading, samplePath, scalesOf, type Series, type Spacing } from "@/engine/document";
import { ask, openPicture } from "@/engine/reader";
import { plotArea, readEnds } from "@/engine/scale";
import { axesOf, type Print } from "./prints";
import type { Scan } from "./render";

/** Clicks each series of a print where a person would, and returns what the reader finds. */
export async function readPrint(print: Print, scan: Scan): Promise<Series[]> {
  await openPicture(scan.key, scan.pixels);
  const axes = axesOf(print, scan.scale);
  const area = plotArea(axes, scan.pixels);
  const { x } = scalesOf(axes);
  const done: Series[] = [];
  for (const { name, kind, seed: place } of print.series) {
    const seed = { x: place.x * scan.scale, y: place.y * scan.scale };
    const series: Series = { ...newSeries(kind), name, seed };
    if (kind === "bars") {
      const found = await ask("bars", scan.key, { seed, area });
      if (typeof found === "string") continue;
      done.push({ ...series, ...barPoints(found, done), labels: print.labels?.() ?? found.bars.map(() => null), ink: found.look.ink, used: found.look.tolerance });
    } else if (kind === "dots") {
      const found = await ask("dots", scan.key, { seed, area });
      if (typeof found === "string") continue;
      done.push({ ...series, points: found.points, error: dotError(found.points.length, found.parted), ink: found.look.ink, used: found.look.tolerance });
    } else {
      const path = await ask("line", scan.key, { seed, area });
      if (!path || !x.ok) continue;
      const spacing: Spacing = { by: "units", step: print.step ?? 1 };
      done.push({ ...series, points: samplePath(path, spacing, x, seed.x), ink: path.ink, used: path.tolerance, path, error: lineError(path), spacing });
    }
  }
  return done;
}

export type Miss = { count: number; missing: number; average: number };

/** The average distance of the readings from the truth: in units of Y, or as a share of the value on a logarithmic axis. */
export function missOf(print: Print, series: readonly Series[], scale: number): Miss {
  const scales = scalesOf(axesOf(print, scale));
  const [width, height] = [0, 2].map((side) => {
    const [from, to] = readEnds(print.ends.slice(side, side + 2)).ends;
    return to - from;
  });
  let [sum, count, missing] = [0, 0, 0];
  print.series.forEach(({ truth, name, kind }) => {
    const readings: Reading[] = readingsOf(series.find((one) => one.name === name) ?? newSeries(kind), scales, 10);
    const left = [...readings];
    truth.forEach(([x, y], index) => {
      let at = kind === "bars" ? (left[index] ? index : -1) : -1;
      if (kind !== "bars") {
        let near = kind === "dots" ? 0.03 : 0.02;
        left.forEach((one, place) => {
          const away = Math.hypot(((one.x ?? 1e9) - x) / width, kind === "dots" ? ((one.y ?? 1e9) - y) / height : 0);
          if (away < near) [at, near] = [place, away];
        });
      }
      const value = left[at]?.y;
      if (value === null || value === undefined) {
        missing += 1;
        return;
      }
      if (kind === "dots") left.splice(at, 1);
      sum += print.logs[1] ? Math.abs(value - y) / y : Math.abs(value - y);
      count += 1;
    });
  });
  return { count, missing, average: count ? sum / count : 0 };
}
