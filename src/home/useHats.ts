"use client";
// The reading of the print on the home page: from the pixels of the scan, by
// the same code that the editor uses.
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { missesAgainst } from "@/engine/check";
import { type Probe, probe } from "@/engine/colour";
import { readAt } from "@/engine/line";
import { readValue, scaleOf } from "@/engine/scale";
import type { Area, Point } from "@/engine/types";
import { axesOf, firstYear, hats, hatsLost, placeOn, type Print } from "@/prints/prints";
import { type Scan, scanOf } from "@/prints/render";
import { useLocale } from "@/use-locale";

export const years = hatsLost.length;
/** How many years the loupe reads by itself when the page opens. */
export const opening = 5;

const small = "(max-width: 739px)";
const listen = (tell: () => void) => {
  const query = window.matchMedia(small);
  query.addEventListener("change", tell);
  return () => query.removeEventListener("change", tell);
};
const useNarrow = (): boolean => useSyncExternalStore(listen, () => window.matchMedia(small).matches, () => false);
const never = () => () => undefined;
const useKnown = (): boolean => useSyncExternalStore(never, () => true, () => false);

export type Hats = {
  print: Print;
  /** False on the server: whether the window is narrow is only known in the browser. */
  known: boolean;
  scan: Scan | null;
  /** The middle of the line above each year, on the print. Null: not read yet. */
  heights: readonly (number | null)[];
  /** What these heights are worth. */
  values: readonly (number | null)[];
  read: number;
  done: boolean;
  /** Average and largest distance from the true numbers, in hats. */
  miss: ReturnType<typeof missesAgainst>;
  /** The place of a year along the print. */
  xOf: (index: number) => number;
  /** Looks for the line above a year. With a circle, only inside of it. */
  look: (index: number, circle?: { centre: Point; radius: number }) => number | null;
  keep: (found: ReadonlyMap<number, number>) => void;
  clear: () => void;
};

export function useHats(): Hats {
  const narrow = useNarrow();
  const known = useKnown();
  const language = useLocale();
  const print = useMemo(() => hats(narrow), [narrow]);
  const [scan, setScan] = useState<Scan | null>(null);
  const [heights, setHeights] = useState<readonly (number | null)[]>(() => new Array(years).fill(null));

  useEffect(() => {
    let gone = false;
    void language;
    scanOf(print).then(
      (made) => {
        if (!gone) setScan(made);
      },
      () => undefined,
    );
    return () => {
      gone = true;
    };
  }, [print, language]);

  const xOf = useCallback((index: number) => placeOn(print, firstYear + index, 0).x, [print]);
  const ink = useMemo<{ look: Probe; area: Area; known: Map<number, number | null> } | null>(() => {
    if (!scan || scan.canvas.width !== print.width * scan.scale) return null;
    const { left, right, top, bottom } = print.plot;
    const area = { left: left * scan.scale, top: top * scan.scale, right: right * scan.scale + 2, bottom: bottom * scan.scale - 6 };
    const seed = print.series[0].seed;
    const look = probe(scan.pixels, { x: seed.x * scan.scale, y: seed.y * scan.scale }, area);
    return look && { look, area, known: new Map() };
  }, [scan, print]);

  const look = useCallback<Hats["look"]>(
    (index, circle) => {
      if (!scan || !ink) return null;
      const x = xOf(index);
      // The scan stays the same, so every year has to be read only once.
      let height = ink.known.get(index);
      if (height === undefined) {
        const { scale } = scan;
        const { top, bottom } = print.plot;
        const found = readAt(scan.pixels, x * scale, ((top + bottom) / 2) * scale, ((bottom - top) / 2) * scale, ink.look, ink.area);
        height = found === null ? null : found / scale;
        ink.known.set(index, height);
      }
      if (height === null || !circle) return height;
      return Math.hypot(x - circle.centre.x, height - circle.centre.y) < circle.radius ? height : null;
    },
    [scan, ink, xOf, print],
  );

  const keep = useCallback<Hats["keep"]>((found) => {
    setHeights((before) => ([...found].some(([index, height]) => before[index] !== height) ? before.map((one, index) => found.get(index) ?? one) : before));
  }, []);
  const clear = useCallback(() => setHeights(new Array(years).fill(null)), []);

  // Another print, for a turned phone or another language, has the line in another place.
  const [seen, setSeen] = useState(ink);
  if (ink && seen !== ink) {
    setSeen(ink);
    if (heights.some((one) => one !== null)) setHeights(heights.map((one, index) => (one === null ? null : look(index))));
  }

  const values = useMemo(() => {
    const scale = scaleOf(axesOf(print, 1), "y");
    return heights.map((y, index) => (y === null || !scale.ok ? null : readValue(scale, { x: xOf(index), y })));
  }, [heights, print, xOf]);
  const read = heights.filter((one) => one !== null).length;
  const miss = useMemo(() => missesAgainst(hatsLost, values), [values]);
  return useMemo(() => ({ print, known, scan: ink && scan, heights, values, read, done: read === years, miss, xOf, look, keep, clear }), [print, known, ink, scan, heights, values, read, miss, xOf, look, keep, clear]);
}
