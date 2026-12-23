"use client";
import { ImageUp } from "lucide-react";
import { type CSSProperties, type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import type { Point } from "@/engine/types";
import { t } from "@/i18n";
import { PasteHint } from "@/paste-hint";
import { firstYear, hats as printOfHats, hatsLost, placeOn, type Print } from "@/prints/prints";
import { Sketch } from "@/prints/Sketch";
import { useLocale } from "@/use-locale";
import { Loupe, type LoupeHandle } from "./Loupe";
import { type Hats, opening, years } from "./useHats";

/** Height of the clean chart below the print, and of the gap between them, in units of the print. */
const under = { gap: 40, tall: 200, foot: 40 };
const lastYear = firstYear + years - 1;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Where the clean chart stands, and how tall print and chart are together. */
const measures = (print: Print) => {
  const base = print.height + under.gap + under.tall;
  return { base, tall: base + under.foot };
};
/** The page comes with both formats of the print, and the style sheet shows the one that fits. So nothing moves when the scripts arrive. */
const formats = [printOfHats(false), printOfHats(true)];
const fitOf = (print: Print) => (print.width > 500 ? "wide" : "slim");
const sizes = Object.fromEntries(
  formats.flatMap((print) => {
    const { tall } = measures(print);
    return [
      [`--${fitOf(print)}`, `${print.width} / ${tall}`],
      [`--${fitOf(print)}-print`, `${(print.height / tall) * 100}%`],
    ];
  }),
) as CSSProperties;

/** The clean chart, drawn from the points that have been read. */
function Redrawn({ print, heights, values, latest }: Pick<Hats, "print" | "heights" | "values"> & { latest: number | null }) {
  const { base, tall } = measures(print);
  const xOf = (index: number) => placeOn(print, firstYear + index, 0).x;
  const heightOf = (value: number) => base - (value / 500) * under.tall;
  const latestHeight = latest === null ? null : heights[latest];
  const latestValue = latest === null ? null : values[latest];
  const pieces: string[] = [];
  values.forEach((value, index) => {
    if (value === null) return;
    pieces.push(`${index && values[index - 1] !== null ? "L" : "M"}${xOf(index).toFixed(1)} ${heightOf(value).toFixed(1)}`);
  });
  return (
    <svg className={`redrawn if-${fitOf(print)}`} viewBox={`0 0 ${print.width} ${tall}`} aria-hidden="true">
      {latestHeight !== null && latestValue !== null && latest !== null && <path className="plumb" d={`M${xOf(latest)} ${latestHeight}V${heightOf(latestValue)}`} />}
      <path className="axis" d={`M${print.plot.left} ${base - under.tall}V${base}H${print.plot.right}`} />
      {[0, 250, 500].map((value) => (
        <text key={value} x={print.plot.left - 8} y={heightOf(value) + 5} textAnchor="end">
          {value}
        </text>
      ))}
      {[0, 1, 2, 3].map((index) => (
        <text key={index} x={xOf(1 + index * 5)} y={base + 20} textAnchor="middle">
          {firstYear + 1 + index * 5}
        </text>
      ))}
      <path className="curve" d={pieces.join("")} />
      {values.map((value, index) => value !== null && <circle key={firstYear + index} cx={xOf(index)} cy={heightOf(value)} r={fitOf(print) === "wide" ? 4 : 2.6} />)}
    </svg>
  );
}

type Props = { hats: Hats; onOpen: () => void; onContinue: () => void };

export function Hero({ hats, onOpen, onContinue }: Props) {
  useLocale();
  const { print, known, scan, heights, values, read, done, miss, xOf, look, keep, clear } = hats;
  const [year, setYear] = useState(0);
  const [latest, setLatest] = useState<number | null>(null);
  const loupe = useRef<LoupeHandle>(null);
  const sheet = useRef<HTMLCanvasElement>(null);
  const moving = useRef(0);
  /** Whether the mouse has been over the print since the last move. */
  const over = useRef(false);
  const opener = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const pen = sheet.current?.getContext("2d");
    if (scan) pen?.drawImage(scan.canvas, 0, 0);
  }, [scan]);

  /** The visitor always goes first: whatever moves by itself, or is about to, ends here. */
  const stop = useCallback(() => {
    clearTimeout(opener.current);
    cancelAnimationFrame(moving.current);
    moving.current = 0;
  }, []);
  // On another print the line runs elsewhere, so a movement along the old one ends.
  useEffect(() => {
    void print;
    return stop;
  }, [stop, print]);

  /** Moves the loupe and reads every year whose line lies under the glass, or lay under it on the straight way from `before`. */
  const carry = useCallback(
    (place: Point, before = place) => {
      const holder = loupe.current?.element();
      const width = holder?.parentElement?.clientWidth || print.width;
      const radius = (((holder?.offsetWidth ?? 160) / 2) * print.width) / width;
      loupe.current?.moveTo(place);
      const found = new Map<number, number>();
      let closest = 0;
      for (let index = 0; index < years; index += 1) {
        const x = xOf(index);
        const aside = Math.abs(x - place.x);
        if (aside < Math.abs(xOf(closest) - place.x)) closest = index;
        // Only close to the middle of the glass: a point is read when the loupe passes it.
        const passed = (x - before.x) * (x - place.x) < 0;
        if (!passed && aside > radius * 0.3) continue;
        const centre = passed ? { x, y: before.y + ((place.y - before.y) * (x - before.x)) / (place.x - before.x) } : place;
        const height = look(index, { centre, radius: radius * 0.94 });
        if (height !== null) found.set(index, height);
      }
      setYear(closest);
      if (found.size) {
        keep(found);
        setLatest(found.has(closest) ? closest : [...found.keys()][0]);
      }
    },
    [print, xOf, look, keep],
  );

  /** Puts the loupe onto the line above a year. */
  const goTo = useCallback(
    (index: number) => {
      const x = xOf(index);
      const y = look(index) ?? loupe.current?.place().y ?? print.height / 2;
      carry({ x, y });
      setYear(index);
    },
    [xOf, look, carry, print],
  );

  /** Moves the loupe along the line itself. It reads every year on the way, however large the step is. Both places are counted in years. */
  const slide = useCallback(
    (from: number, to: number) => {
      const found = new Map<number, number>();
      for (let index = Math.ceil(Math.min(from, to)); index <= Math.max(from, to); index += 1) {
        const height = look(index);
        if (height !== null) found.set(index, height);
      }
      keep(found);
      const low = Math.min(years - 2, Math.floor(to));
      const [a, b] = [look(low) ?? print.height / 2, look(low + 1) ?? print.height / 2];
      carry({ x: xOf(0) + to * (xOf(1) - xOf(0)), y: a + (b - a) * (to - low) });
    },
    [look, keep, carry, xOf, print],
  );

  /** Shows a movement from its beginning, 0, to its end, 1. People who prefer less motion see only the end. */
  const run = useCallback(
    (time: number, show: (part: number) => void) => {
      stop();
      if (calm()) {
        show(1);
        return;
      }
      const begun = performance.now();
      const step = (now: number) => {
        const part = Math.min(1, Math.max(0, (now - begun) / time));
        show(part < 0.5 ? 2 * part * part : 1 - (2 - 2 * part) ** 2 / 2);
        moving.current = part < 1 ? requestAnimationFrame(step) : 0;
      };
      moving.current = requestAnimationFrame(step);
    },
    [stop],
  );

  /** Lets the loupe glide along the line, from one year to another. */
  const glide = useCallback(
    (from: number, to: number, time: number) => {
      let last = from;
      run(time, (part) => {
        const place = from + (to - from) * part;
        slide(last, place);
        last = place;
      });
    },
    [run, slide],
  );

  // The one moving moment of the page: the loupe reads the first years by itself.
  const started = useRef(false);
  useEffect(() => {
    if (!scan || started.current) return;
    started.current = true;
    if (read) return;
    opener.current = setTimeout(() => glide(0, opening - 1, 1500), 350);
  }, [scan, glide, read]);

  /** The place of a point along the line, counted in years. */
  const along = (x: number) => Math.min(years - 1, Math.max(0, (x - xOf(0)) / (xOf(1) - xOf(0))));
  const placeOf = (event: PointerEvent<HTMLDivElement>): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * print.width, y: ((event.clientY - box.top) / box.height) * print.height };
  };
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    if (!scan) return;
    const before = loupe.current?.place();
    if (event.pointerType === "mouse") {
      stop();
      // A quick mouse is seen only here and there. Between two of these places the loupe has been everywhere.
      carry(placeOf(event), over.current ? before : undefined);
      over.current = true;
      return;
    }
    // A finger would hide the line, so it only says how far along; the loupe stays on the line by itself.
    if (event.type === "pointermove" && !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    stop();
    if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId);
    const to = along(placeOf(event).x);
    slide(before && event.type === "pointermove" ? along(before.x) : to, to);
  };
  /** When the mouse has left the print, the loupe goes back onto the line. At the edge it would cover the table. */
  const leave = (event: PointerEvent<HTMLDivElement>) => {
    const from = loupe.current?.place();
    over.current = false;
    if (!scan || !from || event.pointerType !== "mouse") return;
    const nearest = Math.round(along(from.x));
    const to = { x: xOf(nearest), y: look(nearest) ?? from.y };
    run(220, (part) => carry({ x: from.x + (to.x - from.x) * part, y: from.y + (to.y - from.y) * part }));
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    const jumps: Record<string, number> = { ArrowRight: year + 1, ArrowUp: year + 1, ArrowLeft: year - 1, ArrowDown: year - 1, PageUp: year + 5, PageDown: year - 5, Home: 0, End: years - 1 };
    const next = jumps[event.key];
    if (next === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    stop();
    goTo(Math.min(years - 1, Math.max(0, next)));
  };

  const here = values[year];
  const shown = known ? [print] : formats;

  return (
    <section className="hero">
      <div className="wide hero-head">
        <h1>Every chart was a table once.</h1>
        <p className="lead">ChartTrace reads the numbers back out of a picture of a chart. Move the loupe along this old print and watch them come out.</p>
        <div className="hero-open">
          <button type="button" className="button main" onClick={onOpen}>
            <ImageUp size={20} strokeWidth={1.9} aria-hidden="true" />
            Open a chart
          </button>
          <PasteHint />
          <p className="quiet">PNG, JPG or WebP. It never leaves this device.</p>
        </div>
      </div>
      <div className="graph hero-graph">
        <div className="wide hero-stage">
          <div className="hero-sheets" data-ltr style={sizes}>
            <div
              className="print"
              data-ready={scan ? "" : undefined}
              onPointerMove={follow}
              onPointerDown={follow}
              onPointerUp={(event) => {
                // After a click the arrow keys go on from here.
                if (event.pointerType === "mouse") loupe.current?.element()?.focus({ preventScroll: true });
              }}
              onPointerLeave={leave}
            >
              {shown.map((one) => (
                <Sketch key={one.width} print={one} className={`if-${fitOf(one)}`} />
              ))}
              <canvas ref={sheet} width={print.width * 2} height={print.height * 2} role="img" aria-label={t("An old print: {title}, {from} to {to}", { title: t(print.title), from: firstYear, to: lastYear })} />
              <i className="corner a" />
              <i className="corner b" />
              <i className="corner c" />
              <i className="corner d" />
              <Loupe
                hats={hats}
                handle={loupe}
                label={t("Loupe")}
                from={firstYear}
                to={lastYear}
                now={{ year: firstYear + year, text: here === null ? String(firstYear + year) : t("{year}: {count} hats", { year: firstYear + year, count: Math.round(here) }) }}
                onKeyDown={onKeyDown}
              />
            </div>
            {shown.map((one) => (
              <Redrawn key={one.width} print={one} heights={heights} values={values} latest={latest} />
            ))}
          </div>
          <div className="hero-side">
            <table className={done ? "readings done" : "readings"}>
              <caption className="unseen">Hats lost in each year, as read from the print</caption>
              <thead>
                <tr>
                  <th scope="col">Year</th>
                  <th scope="col">Read</th>
                  {done && <th scope="col">True</th>}
                </tr>
              </thead>
              <tbody>
                {values.map((value, index) => (
                  <tr key={firstYear + index} data-now={index === latest || undefined}>
                    <th scope="row">{firstYear + index}</th>
                    <td>{value === null ? "" : Math.round(value)}</td>
                    {done && <td>{hatsLost[index]}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="hero-foot" data-done={done || undefined}>
              <div className="verdict" role="status">
                {done ? (
                  <>
                    <p className="verdict-line">{t("{average} hats off on average, {largest} at worst.", { average: miss.average.toFixed(1), largest: miss.largest.toFixed(1) })}</p>
                    <p className="quiet">We made this print up, so we know the true numbers.</p>
                  </>
                ) : (
                  <p>{t("{read} of {all} years read", { read, all: years })}</p>
                )}
              </div>
              <div className="row">
                {done ? (
                  <>
                    <button type="button" className="button" onClick={onContinue}>
                      Open this in the editor
                    </button>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        stop();
                        clear();
                        setLatest(null);
                        goTo(0);
                      }}
                    >
                      Start again
                    </button>
                  </>
                ) : (
                  <button type="button" className="button" disabled={!scan} onClick={() => glide(Math.max(0, heights.indexOf(null)), years - 1, 90 * (years - Math.max(0, heights.indexOf(null))))}>
                    Read the rest
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
