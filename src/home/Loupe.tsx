"use client";
import { type Ref, useEffect, useImperativeHandle, useRef } from "react";
import type { Point } from "@/engine/types";
import type { Hats } from "./useHats";

export type LoupeHandle = { moveTo: (place: Point) => void; place: () => Point; element: () => HTMLDivElement | null };
type Props = { hats: Hats; handle: Ref<LoupeHandle>; label: string; now: { year: number; text: string }; from: number; to: number; onKeyDown: (event: React.KeyboardEvent) => void };

const zoom = 2.3;

/** A round reading glass. It shows the scan enlarged, with a mark on every point that has been read. */
export function Loupe({ hats, handle, label, now, from, to, onKeyDown }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const glass = useRef<HTMLCanvasElement>(null);
  const at = useRef<Point>({ x: hats.xOf(0), y: (hats.print.plot.top + hats.print.plot.bottom) / 2 });
  const { print, scan, heights, xOf } = hats;

  const paint = useRef(() => {});
  useEffect(() => {
    paint.current = () => {
      const canvas = glass.current;
      const holder = frame.current;
      const pen = canvas?.getContext("2d");
      if (!canvas || !holder || !pen) return;
      const { x, y } = at.current;
      holder.style.left = `${(x / print.width) * 100}%`;
      holder.style.top = `${(y / print.height) * 100}%`;
      // Near the right edge the handle swings to the other side, so that it does not lie over the numbers.
      const swing = Math.min(1, Math.max(0, (x / print.width - 0.6) / 0.26));
      holder.style.setProperty("--swing", `${-45 + 90 * swing * swing * (3 - 2 * swing)}deg`);
      if (!scan) return;
      const size = canvas.clientWidth;
      const dense = Math.min(3, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(size * dense)) canvas.width = canvas.height = Math.round(size * dense);
      // How large a unit of the print is on screen, times the strength of the glass.
      const unit = ((holder.parentElement?.clientWidth ?? print.width) / print.width) * zoom;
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
  }, [print, scan, heights, xOf]);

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
    <div ref={frame} className="loupe" role="slider" tabIndex={0} aria-label={label} aria-valuemin={from} aria-valuemax={to} aria-valuenow={now.year} aria-valuetext={now.text} onKeyDown={onKeyDown}>
      <span className="loupe-handle" aria-hidden="true" />
      <canvas ref={glass} className="loupe-glass" />
    </div>
  );
}
