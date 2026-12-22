"use client";
import { type Ref, useEffect, useImperativeHandle, useMemo, useRef } from "react";
import type { Point } from "@/engine/types";
import { firstYear, hatsLost, placeOn, type Print } from "@/prints/prints";
import type { Hats } from "./useHats";

export type LoupeHandle = { moveTo: (place: Point) => void; place: () => Point; element: () => HTMLDivElement | null };
type Props = { hats: Hats; handle: Ref<LoupeHandle>; label: string; now: { year: number; text: string }; from: number; to: number; onKeyDown: (event: React.KeyboardEvent) => void };

const zoom = 2.3;

/** Where the loupe lies when the page opens: on the first year. In parts of the print this is the same place in both formats. */
const startOn = (print: Print): Point => placeOn(print, firstYear, hatsLost[0]);
/** The same year and the same height of the line on another print. */
const carryOver = ({ x, y }: Point, { plot: from }: Print, { plot: to }: Print): Point => ({
  x: to.left + ((x - from.left) * (to.right - to.left)) / (from.right - from.left),
  y: to.top + ((y - from.top) * (to.bottom - to.top)) / (from.bottom - from.top),
});

/** A round reading glass. It shows the scan enlarged, with a mark on every point that has been read. */
export function Loupe({ hats, handle, label, now, from, to, onKeyDown }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLCanvasElement>(null);
  const { print, scan, heights, xOf } = hats;
  const start = useMemo(() => startOn(print), [print]);
  const at = useRef<Point>(start);
  /** The print that these numbers belong to. */
  const lying = useRef(print);

  const paint = useRef(() => {});
  useEffect(() => {
    if (lying.current !== print) at.current = carryOver(at.current, lying.current, print);
    lying.current = print;
    paint.current = () => {
      const canvas = glass.current;
      const holder = frame.current;
      const pen = canvas?.getContext("2d");
      if (!canvas || !holder || !pen) return;
      const { x, y } = at.current;
      // A transform moves it without a new layout of the page around it.
      const sheet = holder.parentElement;
      const [wide, high] = [sheet?.clientWidth || print.width, sheet?.clientHeight || print.height];
      holder.style.transform = `translate(${((x - start.x) / print.width) * wide}px, ${((y - start.y) / print.height) * high}px)`;
      // Near the right edge the handle swings to the other side, so that it does not lie over the numbers.
      const swing = Math.min(1, Math.max(0, (x / print.width - 0.6) / 0.26));
      holder.style.setProperty("--swing", `${-45 + 90 * swing * swing * (3 - 2 * swing)}deg`);
      if (!scan) return;
      const size = canvas.clientWidth;
      const dense = Math.min(3, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(size * dense)) canvas.width = canvas.height = Math.round(size * dense);
      // How large a unit of the print is on screen, times the strength of the glass.
      const unit = (wide / print.width) * zoom;
      const colours = getComputedStyle(document.documentElement);
      const paper = colours.getPropertyValue("--old").trim();
      pen.setTransform(dense, 0, 0, dense, 0, 0);
      pen.fillStyle = paper;
      pen.fillRect(0, 0, size, size);
      pen.imageSmoothingQuality = "high";
      const seen = size / unit;
      pen.drawImage(scan.canvas, (x - seen / 2) * scan.scale, (y - seen / 2) * scan.scale, seen * scan.scale, seen * scan.scale, 0, 0, size, size);
      const on = (px: number, py: number): [number, number] => [size / 2 + (px - x) * unit, size / 2 + (py - y) * unit];
      pen.strokeStyle = "#1d50bf";
      heights.forEach((height, index) => {
        if (height === null) return;
        const [px, py] = on(xOf(index), height);
        if (px < -20 || px > size + 20) return;
        pen.lineWidth = 2.2;
        pen.beginPath();
        pen.arc(px, py, 8, 0, Math.PI * 2);
        pen.moveTo(px - 13, py);
        pen.lineTo(px - 4, py);
        pen.moveTo(px + 4, py);
        pen.lineTo(px + 13, py);
        pen.moveTo(px, py - 13);
        pen.lineTo(px, py - 4);
        pen.moveTo(px, py + 4);
        pen.lineTo(px, py + 13);
        pen.stroke();
      });
    };
    paint.current();
  }, [print, start, scan, heights, xOf]);

  useImperativeHandle(handle, () => {
    let waiting = 0;
    return {
      moveTo: (place) => {
        at.current = place;
        if (!waiting) {
          waiting = requestAnimationFrame(() => {
            waiting = 0;
            paint.current();
          });
        }
      },
      place: () => at.current,
      element: () => frame.current,
    };
  }, []);

  useEffect(() => {
    const again = () => paint.current();
    window.addEventListener("resize", again);
    return () => window.removeEventListener("resize", again);
  }, []);

  return (
    <div ref={frame} className="loupe" style={{ left: `${(start.x / print.width) * 100}%`, top: `${(start.y / print.height) * 100}%` }} role="slider" tabIndex={0} aria-label={label} aria-valuemin={from} aria-valuemax={to} aria-valuenow={now.year} aria-valuetext={now.text} onKeyDown={onKeyDown}>
      <span className="loupe-handle" aria-hidden="true" />
      <canvas ref={glass} className="loupe-glass" />
    </div>
  );
}
