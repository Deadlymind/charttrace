"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { readingsOf, scalesOf, type Series } from "@/engine/document";
import { plural, t } from "@/i18n";
import { axesOf, placeOn, type Print, printOf } from "@/prints/prints";
import { type Miss, missOf, readPrint } from "@/prints/read";
import { scanOf } from "@/prints/render";
import { useLocale } from "@/use-locale";

type Result = { series: Series[]; miss: Miss; scale: number };

/** Waits until a part of the page comes near the screen. */
function useNear<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const element = useRef<T>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!element.current) return;
    const eye = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setNear(true);
        eye.disconnect();
      },
      { rootMargin: "300px" },
    );
    eye.observe(element.current);
    return () => eye.disconnect();
  }, []);
  return [element, near];
}

/** What the reader found, in red pencil on the print. */
function Pencil({ print, result }: { print: Print; result: Result }) {
  const scales = useMemo(() => scalesOf(axesOf(print, result.scale)), [print, result.scale]);
  return (
    <svg className="pencil" viewBox={`0 0 ${print.width} ${print.height}`} aria-hidden="true">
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
          const written = print.series.length === 1 || at % 3 === index;
          return (
            <g key={`${x} ${y}`}>
              <path d={`M${x - 4.5} ${y}h9M${x} ${y - 4.5}v9`} />
              {written && (
                <text x={print.logs[1] ? x - 6 : x} y={y - 9} textAnchor={print.logs[1] ? "end" : "middle"}>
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

function Piece({ id, name, title, text, words }: { id: Print["id"]; name: string; title: string; text: string; words: (miss: Miss) => string }) {
  const language = useLocale();
  const print = useMemo(() => printOf(id), [id]);
  const [holder, near] = useNear<HTMLDivElement>();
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
        <canvas ref={sheet} width={print.width * 2} height={print.height * 2} role="img" aria-label={t(print.title)} />
        {result && <Pencil print={print} result={result} />}
      </div>
      <div className="piece-text">
        <h3>{title}</h3>
        <p>{text}</p>
        <p className="piece-result" role="status">
          {result ? words(result.miss) : failed ? t("This print could not be read in your browser.") : t("Reading the print …")}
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
            title={t("Several lines at once")}
            text={t("Click a line and ChartTrace follows its colour from end to end, over the grid and through the crossings.")}
            words={({ count, average }) => plural(count, "{count} point, {average} umbrellas off on average", "{count} points, {average} umbrellas off on average", { average: average.toFixed(1) })}
          />
          <Piece
            id="sermons"
            name="piece-dots"
            title={t("Dots")}
            text={t("Click one dot and it finds the others. Dots that touch are told apart.")}
            words={({ count, average }) => plural(count, "{count} dot, {average} minutes off on average", "{count} dots, {average} minutes off on average", { average: average.toFixed(1) })}
          />
          <Piece
            id="biscuits"
            name="piece-bars"
            title={t("Bars")}
            text={t("Click one bar and every bar of its colour is measured, to a fraction of a pixel.")}
            words={({ count, average }) => plural(count, "{count} bar, {average} biscuits off on average", "{count} bars, {average} biscuits off on average", { average: average.toFixed(1) })}
          />
          <Piece
            id="rabbits"
            name="piece-log"
            title={t("Logarithmic axes")}
            text={t("Every heavy line on this paper is ten times the one below it. ChartTrace counts along.")}
            words={({ count, average }) => plural(count, "{count} point, {percent} % off on average", "{count} points, {percent} % off on average", { percent: (average * 100).toFixed(1) })}
          />
        </div>
      </div>
    </section>
  );
}
