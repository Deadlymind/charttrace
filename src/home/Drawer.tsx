"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { readingsOf, scalesOf, type Series } from "@/engine/document";
import { heightAt } from "@/engine/path";
import type { Point } from "@/engine/types";
import { plural, t } from "@/i18n";
import { axesOf, type Print, printOf } from "@/prints/prints";
import { type Miss, missOf, readPrint } from "@/prints/read";
import { scanOf } from "@/prints/render";
import { Sketch } from "@/prints/Sketch";
import { useLocale } from "@/use-locale";
import { useSoon } from "./useSoon";

type Result = { series: Series[]; miss: Miss; scale: number };

/** Places for a figure beside its point: above it, then below, then a little aside. */
const spots = [[0, -9], [0, 21], [-13, -8], [13, -8], [13, 20], [-13, 20]] as const;

/** The first of them that no line runs through. */
function spotFor({ x, y }: Point, { series, scale }: Result): Point | null {
  const free = (left: number, foot: number) =>
    series.every(({ path }) => {
      if (!path) return true;
      return [-14, -7, 0, 7, 14].every((aside) => {
        const height = heightAt(path, (left + aside) * scale);
        return height === null || height / scale < foot - 16 || height / scale > foot + 4;
      });
    });
  const spot = spots.find(([aside, down]) => free(x + aside, y + down));
  return spot ? { x: x + spot[0], y: y + spot[1] } : null;
}

/** What the reader found, in red pencil on the print. */
function Pencil({ print, result }: { print: Print; result: Result }) {
  const scales = useMemo(() => scalesOf(axesOf(print, result.scale)), [print, result.scale]);
  return (
    <svg className="pencil" viewBox={`0 0 ${print.width} ${print.height}`} aria-hidden="true" data-ltr>
      {result.series.map((series, index) => {
        const readings = readingsOf(series, scales, print.logs[1] ? 2 : "auto");
        return series.points.map((point, at) => {
          const [x, y] = [point.x / result.scale, point.y / result.scale];
          const value = readings[at]?.y;
          if (series.kind === "dots") return <circle key={`${x} ${y}`} cx={x} cy={y} r="7.5" />;
          const text = value === null || value === undefined ? "" : String(value >= 100 ? Math.round(value) : Number(value.toFixed(0)));
          if (series.kind === "bars") {
            return (
              <text key={`${x} ${y}`} x={x} y={y - 5} textAnchor="middle" className="small-figure">
                {text}
              </text>
            );
          }
          // Several lines leave no room for all figures: every third is enough to show whose they are.
          const lone = print.series.length === 1;
          const spot = lone ? { x: x - 6, y: y - 9 } : at % 3 === index ? spotFor({ x, y }, result) : null;
          return (
            <g key={`${x} ${y}`}>
              <path d={`M${x - 4.5} ${y}h9M${x} ${y - 4.5}v9`} />
              {spot && (
                <text x={spot.x} y={spot.y} textAnchor={lone ? "end" : "middle"}>
                  {text}
                </text>
              )}
            </g>
          );
        });
      })}
    </svg>
  );
}

/** An average that is very small is not zero. */
const off = (average: number) => (average < 0.1 ? "< 0.1" : average.toFixed(1));

type PieceProps = { id: Print["id"]; name: string; title: string; text: string; words: (miss: Miss) => string; /** How long to wait, in milliseconds, before it is read without being seen. */ patience: number };

function Piece({ id, name, title, text, words, patience }: PieceProps) {
  const language = useLocale();
  const print = useMemo(() => printOf(id), [id]);
  const [holder, near] = useSoon<HTMLDivElement>(patience);
  const sheet = useRef<HTMLCanvasElement>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!near) return;
    let gone = false;
    void language;
    scanOf(print)
      .then(async (scan) => {
        if (gone) return;
        sheet.current?.getContext("2d")?.drawImage(scan.canvas, 0, 0);
        const series = await readPrint(print, scan);
        if (!gone) setResult({ series, miss: missOf(print, series, scan.scale), scale: scan.scale });
      })
      .catch(() => {
        if (!gone) setFailed(true);
      });
    return () => {
      gone = true;
    };
  }, [near, print, language]);

  return (
    <article className={`piece ${name}`}>
      <div className="piece-print" ref={holder} style={{ aspectRatio: `${print.width} / ${print.height}` }}>
        <Sketch print={print} />
        <canvas ref={sheet} width={print.width * 2} height={print.height * 2} role="img" aria-label={t(print.title)} />
        {result && <Pencil print={print} result={result} />}
      </div>
      <div className="piece-text">
        <h3>{title}</h3>
        <p>{text}</p>
        <p className="piece-result" role="status">
          {result ? [words(result.miss), ...(result.miss.missing ? [t("Not found: {count}.", { count: result.miss.missing })] : [])].join(" ") : failed ? t("This print could not be read in your browser.") : t("Reading the print …")}
        </p>
        <a href={`/editor/?sample=${id}`} aria-label={t("Open in the editor: {title}", { title: t(print.title) })}>
          Open in the editor
        </a>
      </div>
    </article>
  );
}

/** Four prints from four decades. Each is read while the visitor looks at it. */
export function Drawer() {
  useLocale();
  return (
    <section className="drawer">
      <div className="wide">
        <h2>Lines, bars, dots and logarithms</h2>
        <p className="lead">Four more prints from the same drawer. The red pencil is what ChartTrace has just read from them.</p>
        <div className="pieces">
          <Piece
            id="umbrellas"
            name="piece-lines"
            patience={2600}
            title={t("Several lines at once")}
            text={t("Click a line and ChartTrace follows its colour from end to end, over the grid and through the crossings.")}
            words={({ count, average }) => plural(count, "{count} point, {average} umbrellas off on average.", "{count} points, {average} umbrellas off on average.", { average: off(average) })}
          />
          <Piece
            id="sermons"
            name="piece-dots"
            patience={3100}
            title={t("Dots")}
            text={t("Click one dot and it finds the others. Dots that touch are told apart. One that lies behind others may be missed, and ChartTrace says so.")}
            words={({ count, average }) => plural(count, "{count} dot, {average} minutes off on average.", "{count} dots, {average} minutes off on average.", { average: off(average) })}
          />
          <Piece
            id="biscuits"
            name="piece-bars"
            patience={3600}
            title={t("Bars")}
            text={t("Click one bar and every bar of its colour is measured, to a fraction of a pixel.")}
            words={({ count, average }) => plural(count, "{count} bar, {average} biscuits off on average.", "{count} bars, {average} biscuits off on average.", { average: off(average) })}
          />
          <Piece
            id="rabbits"
            name="piece-log"
            patience={4100}
            title={t("Logarithmic axes")}
            text={t("Every heavy line on this paper is ten times the one below it. ChartTrace counts along.")}
            words={({ count, average }) => plural(count, "{count} point, {percent} % off on average.", "{count} points, {percent} % off on average.", { percent: off(average * 100) })}
          />
        </div>
      </div>
    </section>
  );
}
