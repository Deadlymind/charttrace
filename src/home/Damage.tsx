"use client";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { missesAgainst } from "@/engine/check";
import { ask, newestOnly, openPicture } from "@/engine/reader";
import { readValue, scaleOf } from "@/engine/scale";
import type { Pixels } from "@/engine/types";
import { t } from "@/i18n";
import { axesOf, hats, hatsLost, placeOn } from "@/prints/prints";
import { scanOf } from "@/prints/render";
import { useLocale } from "@/use-locale";

const print = hats();
const most = { blur: 8, width: 880 };
const least = 160;
const blurs = Array.from({ length: 9 }, (_, index) => index);
type Poor = { blur: number; width: number };
type Found = Poor & { pixels: Pixels; heights: (number | null)[]; average: number; largest: number; read: number };

/** Damages the print, reads what is left of it and measures the reading. */
async function measure(picture: string, { blur, width }: Poor): Promise<Found> {
  const { left, top, right, bottom } = print.plot;
  const at = hatsLost.map((_, index) => placeOn(print, 1894 + index, 0).x);
  const { pixels, heights } = await ask("damage", picture, { blur, scale: width / most.width, seed: print.series[0].seed, area: { left, top, right: right + 1, bottom: bottom - 2 }, at });
  const scale = scaleOf(axesOf(print, 1), "y");
  const values = heights.map((y, index) => (y === null || !scale.ok ? null : readValue(scale, { x: at[index], y })));
  return { blur, width, pixels, heights, ...missesAgainst(hatsLost, values) };
}

const chart = { width: 400, height: 250, left: 34, right: 392, top: 14, bottom: 214, most: 10 };
const plotX = (blur: number) => chart.left + ((chart.right - chart.left) * blur) / most.blur;
const plotY = (hats: number) => chart.bottom - ((chart.bottom - chart.top) * Math.min(hats, chart.most)) / chart.most;

/** The honest part: what a poor picture costs, measured while the visitor makes it worse. */
export function Damage() {
  const language = useLocale();
  const ids = { blur: useId(), width: useId() };
  const holder = useRef<HTMLElement>(null);
  const sheet = useRef<HTMLCanvasElement>(null);
  const [picture, setPicture] = useState<string | null>(null);
  const [poor, setPoor] = useState<Poor>({ blur: 3, width: most.width });
  const [found, setFound] = useState<Found | null>(null);
  const [sweeps, setSweeps] = useState<ReadonlyMap<number, readonly { blur: number; average: number }[]>>(new Map());
  const newest = useMemo(() => newestOnly(({ key, ...what }: Poor & { key: string }) => measure(key, what)), []);

  useEffect(() => {
    let gone = false;
    void language;
    const eye = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        eye.disconnect();
        scanOf(print, 1)
          .then(async (scan) => {
            await openPicture(scan.key, scan.pixels);
            if (!gone) setPicture(scan.key);
          })
          .catch(() => undefined);
      },
      { rootMargin: "200px" },
    );
    if (holder.current) eye.observe(holder.current);
    return () => {
      gone = true;
      eye.disconnect();
    };
  }, [language]);

  useEffect(() => {
    if (!picture) return;
    let gone = false;
    newest({ ...poor, key: picture })
      .then((one) => {
        if (one && !gone) setFound(one);
      })
      .catch(() => undefined);
    return () => {
      gone = true;
    };
  }, [picture, poor, newest]);

  // The whole curve for this size of picture, one strength of blur after the other.
  const { width } = poor;
  useEffect(() => {
    if (!picture) return;
    let gone = false;
    const wait = setTimeout(async () => {
      const list: { blur: number; average: number }[] = [];
      for (const blur of blurs) {
        if (gone) return;
        try {
          list.push({ blur, average: (await measure(picture, { blur, width })).average });
        } catch {
          return;
        }
        if (!gone) setSweeps((before) => new Map([...before].filter(([key]) => key !== width).concat([[width, [...list]]]).slice(-4)));
      }
    }, 500);
    return () => {
      gone = true;
      clearTimeout(wait);
    };
  }, [picture, width]);

  useEffect(() => {
    const canvas = sheet.current;
    if (!found || !canvas) return;
    canvas.width = found.pixels.width;
    canvas.height = found.pixels.height;
    canvas.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(found.pixels.data), found.pixels.width, found.pixels.height), 0, 0);
  }, [found]);

  const lost = found ? hatsLost.length - found.read : 0;
  const slider = (name: keyof Poor, label: string, low: number, high: number, step: number) => (
    <div className="damage-field">
      <label htmlFor={ids[name]}>{label}</label>
      <input id={ids[name]} type="range" min={low} max={high} step={step} value={poor[name]} onChange={(event) => setPoor({ ...poor, [name]: Number(event.target.value) })} />
      <input type="number" className="input" aria-label={label} min={low} max={high} step={step} value={poor[name]} onChange={(event) => setPoor({ ...poor, [name]: Math.min(high, Math.max(low, Number(event.target.value) || low)) })} />
    </div>
  );

  return (
    <section className="damage" ref={holder}>
      <div className="wide damage-grid">
        <div className="damage-head">
          <h2>A poor picture costs hats</h2>
          <p className="lead">Nothing can read a detail that is no longer there. Spoil the print yourself: it is read again each time, and compared with the true numbers.</p>
        </div>
        <div className="damage-picture" data-ltr style={{ aspectRatio: `${print.width} / ${print.height}` }}>
          <canvas ref={sheet} width={print.width} height={print.height} role="img" aria-label={t("The print, blurred and reduced, with the line that was read from it")} />
          {found && (
            <svg viewBox={`0 0 ${print.width} ${print.height}`} aria-hidden="true">
              {found.heights.map((height, index) => {
                const { x, y } = placeOn(print, 1894 + index, hatsLost[index]);
                return height === null ? (
                  <path key={x} className="lost" d={`M${x - 7} ${y - 7}l14 14m0 -14l-14 14`} />
                ) : (
                  <circle key={x} cx={x} cy={height} r="6" />
                );
              })}
            </svg>
          )}
        </div>
        <div className="damage-tools">
          {slider("blur", t("Blur, pixels"), 0, most.blur, 0.5)}
          {slider("width", t("Width of the picture, pixels"), least, most.width, 20)}
          <p className="damage-result" role="status">
            {!found ? t("Reading the print …") : found.read === 0 ? t("The line is gone. Nothing could be read.") : t("{average} hats off on average, {largest} at worst.", { average: found.average.toFixed(1), largest: found.largest.toFixed(1) })}
          </p>
          {found && lost > 0 && found.read > 0 && <p>{t("{lost} of {all} years could not be read at all.", { lost, all: hatsLost.length })}</p>}
        </div>
        <figure className="damage-chart" data-ltr>
          <svg viewBox={`0 0 ${chart.width} ${chart.height}`} role="img" aria-label={t("Average miss in hats for each strength of blur")}>
            {[0, 2, 4, 6, 8, 10].map((value) => (
              <g key={value}>
                <path className="grid" d={`M${chart.left} ${plotY(value)}H${chart.right}`} />
                <text x={chart.left - 8} y={plotY(value) + 4} textAnchor="end">
                  {value}
                </text>
              </g>
            ))}
            {blurs.map((blur) => (
              <text key={blur} x={plotX(blur)} y={chart.bottom + 18} textAnchor="middle">
                {blur}
              </text>
            ))}
            {[...sweeps].map(([size, list]) => (
              <path key={size} className={size === width ? "sweep now" : "sweep"} d={list.map(({ blur, average }, index) => `${index ? "L" : "M"}${plotX(blur)} ${plotY(average)}`).join("")} />
            ))}
            {found && found.read > 0 && <circle cx={plotX(found.blur)} cy={plotY(found.average)} r="6.5" />}
          </svg>
          <figcaption>Hats off on average, by strength of blur in pixels. Pale lines are the other sizes you tried.</figcaption>
        </figure>
        <ul className="damage-advice">
          <li>Take the picture as large as you can get it. A screenshot of the enlarged chart beats one of the whole page.</li>
          <li>Prefer PNG. Strong JPG compression smears thin lines into the paper.</li>
          <li>Set the pins on marks that are far apart. A small slip between two close marks grows across the whole axis.</li>
        </ul>
      </div>
    </section>
  );
}
