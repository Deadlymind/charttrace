"use client";
import { useEffect, useRef } from "react";
import { t } from "@/i18n";
import { placeOn, printOf } from "@/prints/prints";
import { scanOf } from "@/prints/render";
import { useLocale } from "@/use-locale";

const print = printOf("umbrellas");
const { plot, ends } = print;
const [black] = print.series;
const pins = [
  { name: "X₁", value: ends[0], x: plot.left, y: plot.bottom, dx: 20, dy: -16 },
  { name: "X₂", value: ends[1], x: plot.right, y: plot.bottom, dx: -20, dy: -16 },
  { name: "Y₁", value: ends[2], x: plot.left, y: plot.bottom, dx: 20, dy: -46 },
  { name: "Y₂", value: ends[3], x: plot.left, y: plot.top, dx: 20, dy: 0 },
];

/** A print with its four pins and one line that has been read, and the numbers that came out. */
export function GuideFigure() {
  const language = useLocale();
  const sheet = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    void language;
    scanOf(print)
      .then((scan) => sheet.current?.getContext("2d")?.drawImage(scan.canvas, 0, 0))
      .catch(() => undefined);
  }, [language]);
  const line = black.truth.map(([x, y]) => placeOn(print, x, y));
  return (
    <figure className="guide-figure" data-ltr>
      <div className="guide-print" style={{ aspectRatio: `${print.width} / ${print.height}` }}>
        <canvas ref={sheet} width={print.width * 2} height={print.height * 2} role="img" aria-label={t("A chart with a pin at both ends of each axis, and one line that has been read")} />
        <svg viewBox={`0 0 ${print.width} ${print.height}`} aria-hidden="true">
          <path className="traced" d={line.map(({ x, y }, index) => `${index ? "L" : "M"}${x} ${y}`).join("")} />
          {line.map(({ x, y }) => (
            <circle key={x} cx={x} cy={y} r="5" />
          ))}
          {pins.map(({ name, value, x, y, dx, dy }) => {
            const wide = 34 + value.length * 9;
            const left = dx > 0 ? x + dx - 6 : x + dx - wide + 6;
            return (
              <g key={name} className="flag">
                <path d={`M${x} ${y}L${dx > 0 ? left : left + wide} ${y + dy}`} />
                <circle cx={x} cy={y} r="4.5" />
                <rect x={left} y={y + dy - 13} width={wide} height="26" />
                <text x={left + 9} y={y + dy + 5}>
                  {name} {value}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
      <table className="guide-table">
        <caption className="unseen">{t(black.name)}</caption>
        <thead>
          <tr>
            <th scope="col">Year</th>
            <th scope="col">{t(black.name)}</th>
          </tr>
        </thead>
        <tbody>
          {black.truth.map(([year, count]) => (
            <tr key={year}>
              <th scope="row">{year}</th>
              <td>{count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
