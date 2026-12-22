"use client";
import { ImageUp } from "lucide-react";
import { type PointerEvent, useCallback, useEffect, useRef, useState } from "react";
import type { Point } from "@/engine/types";
import { t } from "@/i18n";
import { firstYear, hatsLost } from "@/prints/prints";
import { Sketch } from "@/prints/Sketch";
import { useLocale } from "@/use-locale";
import { Loupe, type LoupeHandle } from "./Loupe";
import { type Hats, opening, years } from "./useHats";

/** Height of the clean chart below the print, and of the gap between them, in units of the print. */
const under = { gap: 40, tall: 200, foot: 40 };
const lastYear = firstYear + years - 1;
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

type Props = { hats: Hats; onOpen: () => void; onContinue: () => void };

export function Hero({ hats, onOpen, onContinue }: Props) {
  useLocale();
  const { print, scan, heights, values, read, done, miss, xOf, look, keep, clear } = hats;
  const [year, setYear] = useState(0);
  const [latest, setLatest] = useState<number | null>(null);
  const loupe = useRef<LoupeHandle>(null);
  const sheet = useRef<HTMLCanvasElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const moving = useRef(0);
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
  useEffect(() => stop, [stop]);

  /** Moves the loupe and reads every year whose line lies under the glass. */
  const carry = useCallback(
    (place: Point) => {
      const holder = loupe.current?.element();
      const width = holder?.parentElement?.clientWidth || print.width;
      const radius = (((holder?.offsetWidth ?? 160) / 2) * print.width) / width;
      loupe.current?.moveTo(place);
      const found = new Map<number, number>();
      let closest = 0;
      for (let index = 0; index < years; index += 1) {
        const aside = Math.abs(xOf(index) - place.x);
        if (aside < Math.abs(xOf(closest) - place.x)) closest = index;
        // Only close to the middle of the glass: a point is read when the loupe passes it.
        if (aside > radius * 0.3) continue;
        const height = look(index, { centre: place, radius: radius * 0.94 });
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

  /** Lets the loupe glide along the line, from one year to another. */
  const glide = useCallback(
    (from: number, to: number, time: number) => {
      stop();
      if (calm()) {
        const found = new Map<number, number>();
        for (let index = Math.floor(from); index <= to; index += 1) {
          const height = look(index);
          if (height !== null) found.set(index, height);
        }
        keep(found);
        setLatest(to);
        goTo(to);
        return;
      }
      const begun = performance.now();
      const step = (now: number) => {
        const part = Math.min(1, (now - begun) / time);
        const place = from + (to - from) * (part < 0.5 ? 2 * part * part : 1 - (2 - 2 * part) ** 2 / 2);
        const low = Math.min(years - 1, Math.floor(place));
        const high = Math.min(years - 1, low + 1);
        const [a, b] = [look(low) ?? print.height / 2, look(high) ?? print.height / 2];
        carry({ x: xOf(low) + (xOf(high) - xOf(low)) * (place - low), y: a + (b - a) * (place - low) });
        moving.current = part < 1 ? requestAnimationFrame(step) : 0;
      };
      moving.current = requestAnimationFrame(step);
    },
    [stop, look, keep, goTo, carry, xOf, print],
  );

  // The one moving moment of the page: the loupe reads the first years by itself.
  const started = useRef(false);
  useEffect(() => {
    if (!scan || started.current) return;
    started.current = true;
    if (read) return;
    opener.current = setTimeout(() => glide(0, opening - 1, 1500), 350);
  }, [scan, glide, read]);

  const placeOf = (event: PointerEvent<HTMLDivElement>): Point => {
    const box = event.currentTarget.getBoundingClientRect();
    return { x: ((event.clientX - box.left) / box.width) * print.width, y: ((event.clientY - box.top) / box.height) * print.height };
  };
  const follow = (event: PointerEvent<HTMLDivElement>) => {
    if (!scan) return;
    if (event.pointerType === "mouse") {
      stop();
      carry(placeOf(event));
      return;
    }
    // A finger would hide the line, so it only says how far along; the loupe stays on the line by itself.
    if (event.type === "pointermove" && !event.currentTarget.hasPointerCapture(event.pointerId)) return;
    stop();
    if (event.type === "pointerdown") event.currentTarget.setPointerCapture(event.pointerId);
    const { x } = placeOf(event);
    const exact = Math.min(years - 1, Math.max(0, (x - xOf(0)) / (xOf(1) - xOf(0))));
    const low = Math.min(years - 2, Math.floor(exact));
    const [a, b] = [look(low) ?? print.height / 2, look(low + 1) ?? print.height / 2];
    carry({ x: xOf(0) + exact * (xOf(1) - xOf(0)), y: a + (b - a) * (exact - low) });
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    const jumps: Record<string, number> = { ArrowRight: year + 1, ArrowUp: year + 1, ArrowLeft: year - 1, ArrowDown: year - 1, PageUp: year + 5, PageDown: year - 5, Home: 0, End: years - 1 };
    const next = jumps[event.key];
    if (next === undefined || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    stop();
    goTo(Math.min(years - 1, Math.max(0, next)));
  };

  const base = print.height + under.gap + under.tall;
  const heightOf = (value: number) => base - (value / 500) * under.tall;
  const tall = base + under.foot;
  const here = values[year];
  const latestHeight = latest === null ? null : heights[latest];
  const latestValue = latest === null ? null : values[latest];
  const pieces: string[] = [];
  values.forEach((value, index) => {
    if (value === null) return;
    pieces.push(`${index && values[index - 1] !== null ? "L" : "M"}${xOf(index).toFixed(1)} ${heightOf(value).toFixed(1)}`);
  });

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
          <p className="quiet">PNG, JPG or WebP. It never leaves this device.</p>
        </div>
      </div>
      <div className="graph hero-graph">
        <div className="wide hero-stage">
          <div className="hero-sheets" data-ltr ref={stage} style={{ aspectRatio: `${print.width} / ${tall}` }}>
            <div className="print" style={{ height: `${(print.height / tall) * 100}%` }} onPointerMove={follow} onPointerDown={follow}>
              <Sketch print={print} />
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
            <svg className="redrawn" viewBox={`0 0 ${print.width} ${tall}`} aria-hidden="true">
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
              {values.map((value, index) => value !== null && <circle key={firstYear + index} cx={xOf(index)} cy={heightOf(value)} r={print.width > 500 ? 4 : 2.6} />)}
            </svg>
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
