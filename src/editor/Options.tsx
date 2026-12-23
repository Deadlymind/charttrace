"use client";
import { Crosshair, RefreshCw, ScanSearch } from "lucide-react";
import { type ReactNode, useId, useState } from "react";
import { daysIn, pointSteps, stepNear } from "@/engine/dates";
import { areLengths, handyStep, type Scales, type Series, type Spacing, valueSide } from "@/engine/document";
import { namesAlong } from "@/engine/doubts";
import { resample } from "@/engine/found";
import { type NoScale, readEnds, type Scale, tiltOf } from "@/engine/scale";
import type { Point } from "@/engine/types";
import { plural, t } from "@/i18n";
import { NumberField } from "@/number-field";
import { useLocale } from "@/use-locale";
import { Unclear } from "./Unclear";
import type { Editor } from "./useEditor";
import { activeOf, changeSeries, namesIn, setBarNames, setNames, setValue, type Work, withAxes } from "./work";
import { axisProblem, figure, pinNames } from "./words";

type Props = { editor: Editor; work: Work; scales: Scales };

/** A slider with a field for the exact number beside it. */
export function Slider({ label, value, min, max, step = 1, unit, onChange, children }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number) => void; children?: ReactNode }) {
  const id = useId();
  return (
    <div className="slider">
      <div className="slider-head">
        <label htmlFor={id}>{label}</label>
        {children}
      </div>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} />
      <span className="slider-number" data-ltr>
        <NumberField label={label} min={min} max={max} step={step} value={value} onChange={onChange} />
        {unit}
      </span>
    </div>
  );
}

/** The names along an axis, or those of the bars. The reader knows numbers only, so somebody has to type or paste them. */
function NameList({ label, names, places, onChange }: { label: string; names: readonly (string | null)[]; places: number; onChange: (names: string[]) => void }) {
  const id = useId();
  // As long as the field is in use, it shows what was typed, and not what was made of it.
  const [typed, setTyped] = useState<string | null>(null);
  const given = names.filter(Boolean).length;
  const rows = Math.min(6, Math.max(3, places));
  return (
    <div className="field names">
      <label htmlFor={id}>{label}</label>
      <textarea
        id={id}
        className="input"
        rows={rows}
        spellCheck={false}
        aria-describedby={`${id}-help`}
        // What the table calls them until then.
        placeholder={Array.from({ length: Math.min(places, rows) }, (_, index) => index + 1).join("\n")}
        value={typed ?? names.map((name) => name ?? "").join("\n")}
        onChange={(event) => {
          setTyped(event.target.value);
          onChange(namesIn(event.target.value));
        }}
        onBlur={() => setTyped(null)}
      />
      <p id={`${id}-help`} className="quiet">
        {t("Type one name on each line, or paste a row or a column from a spreadsheet.")}
      </p>
      {given > 0 && given !== places && (
        <p className="trouble" data-waiting={given < places || undefined}>
          {t("Names: {typed} of {count}.", { typed: given, count: places })}
        </p>
      )}
    </div>
  );
}

/** The names along the axis that has words instead of numbers. */
function AxisNames({ editor, work, scales }: Props) {
  const { names } = scales;
  if (!names) return null;
  const places = namesAlong(work.axes, names.side);
  return <NameList key={names.side} label={names.side === "x" ? t("Names on the X axis") : t("Names on the Y axis")} names={names.list} places={places} onChange={(list) => editor.edit((now) => setNames(now, names.side, list), "names")} />;
}

/** Whether a value cannot be right. One that is still to be typed in is no mistake. */
function isWrong(scale: Scale | NoScale, values: readonly string[], index: number): boolean {
  if (scale.ok || scale.problem === "pins" || scale.problem === "close") return false;
  if (scale.problem !== "number") return true;
  const garbled = values.map((text) => text.trim() !== "" && Number.isNaN(readEnds([text]).ends[0]));
  return garbled[index] || (values.every((text) => text.trim() !== "") && !garbled.includes(true));
}

/** The four values, laid out like the axes they belong to. */
function AxesOptions({ editor, work, scales }: Props) {
  const { chosen, setChosen, edit, suggestAxes, note } = editor;
  const { axes } = work;
  const tilt = tiltOf(axes);
  const turned = axes.tilted ? (tilt.x ?? tilt.y ?? 0) : 0;
  const problems = [scales.x, scales.y].flatMap((scale) => (scale.ok ? [] : [axisProblem(scale.side, scale.problem)]));
  const wrong = axes.values.map((_, index) => (index < 2 ? isWrong(scales.x, axes.values.slice(0, 2), index) : isWrong(scales.y, axes.values.slice(2), index - 2)));
  const waiting = !wrong.includes(true) && [scales.x, scales.y].every((scale) => scale.ok || scale.problem !== "close");
  const field = (index: number) => {
    const empty = axes.pins[index] !== null && !axes.values[index].trim();
    return (
      <div className={`axis-field at-${index}`} key={pinNames[index]}>
        <label htmlFor={`value-${index}`} translate="no">
          {pinNames[index]}
        </label>
        <input
          id={`value-${index}`}
          className="input"
          inputMode="text"
          autoComplete="off"
          spellCheck={false}
          placeholder={t("value")}
          aria-label={t("Value at {name}", { name: pinNames[index] })}
          aria-invalid={wrong[index] || undefined}
          data-wanted={empty || undefined}
          value={axes.values[index]}
          onChange={(event) => edit((now) => setValue(now, index, event.target.value), `value-${index}`)}
        />
        <button type="button" className="icon-button" aria-pressed={chosen === index} aria-label={t("Place {name} with a click on the picture", { name: pinNames[index] })} onClick={() => setChosen(chosen === index ? null : index)}>
          <Crosshair size={17} strokeWidth={1.9} aria-hidden="true" />
        </button>
      </div>
    );
  };
  return (
    <>
      <div className="axes-form" data-ltr>
        {[3, 2, 0, 1].map(field)}
        <div className="axes-cross">
          <button type="button" className="button small" disabled={note?.tone === "busy"} onClick={() => void suggestAxes()}>
            <ScanSearch size={17} strokeWidth={1.9} aria-hidden="true" />
            Find the axes
          </button>
        </div>
      </div>
      <Unclear editor={editor} work={work} />
      {problems.length > 0 && (
        <ul className="trouble" data-waiting={waiting || undefined}>
          {problems.map((one) => (
            <li key={one}>{one}</li>
          ))}
        </ul>
      )}
      <AxisNames editor={editor} work={work} scales={scales} />
      <div className="checks">
        {([0, 1] as const).map((side) => (
          <label key={side}>
            <input
              type="checkbox"
              checked={axes.logs[side]}
              onChange={(event) => {
                const on = event.target.checked;
                edit((now) => withAxes(now, { ...now.axes, logs: side ? [now.axes.logs[0], on] : [on, now.axes.logs[1]] }));
              }}
            />
            {side ? t("Logarithmic Y axis") : t("Logarithmic X axis")}
          </label>
        ))}
        <label>
          <input type="checkbox" checked={axes.tilted} onChange={(event) => edit((now) => withAxes(now, { ...now.axes, tilted: event.target.checked }))} />
          {turned ? t("Follow the tilt of the page, {angle}°", { angle: figure(Math.round(turned * 10) / 10) }) : t("Follow the tilt of the page")}
        </label>
      </div>
    </>
  );
}

/** How far a colour may be from the one that was clicked. */
function Tolerance({ editor, series }: { editor: Editor; series: Series }) {
  const { readAgain, edit } = editor;
  const value = Math.round(series.tolerance ?? series.used ?? 40);
  const set = (tolerance: number | null) => {
    edit((now) => changeSeries(now, series.id, (one) => ({ ...one, tolerance })), "tolerance");
    void readAgain({ tolerance });
  };
  return (
    <Slider label={t("Colour tolerance")} value={value} min={1} max={140} onChange={set}>
      {series.tolerance === null ? (
        <span className="quiet">automatic</span>
      ) : (
        <button type="button" className="link-button" onClick={() => set(null)}>
          Automatic
        </button>
      )}
    </Slider>
  );
}

/** The steps of the calendar that can be chosen, in days. */
const dateSteps = () => [[1, t("Day")], [7, t("Week")], [30, t("Month")], [91, t("Quarter")], [365, t("Year")]] as const;

function Points({ editor, series, scales }: { editor: Editor; series: Series; scales: Scales }) {
  const name = useId();
  const { edit } = editor;
  const { spacing, path } = series;
  const set = (next: Spacing) => edit((now) => changeSeries(now, series.id, (one) => resample({ ...one, spacing: next }, now.axes)), `spacing-${next.by}`);
  const handy = path && scales.x.ok && !scales.x.log ? handyStep(path, scales.x) : null;
  const logarithmic = scales.x.ok && scales.x.log;
  const dates = scales.x.ok && scales.x.dates;
  const step = spacing.by === "corners" ? 0 : spacing.step;
  const choices: [Spacing, string][] = [
    [{ by: "units", step: 0 }, t("At round values of X")],
    [{ by: "pixels", step: 12 }, t("Every few pixels")],
    [{ by: "corners" }, t("Where the line bends")],
  ];
  return (
    <fieldset className="choices">
      <legend>Points along the line</legend>
      {choices.map(([choice, words]) => (
        <label key={choice.by}>
          <input type="radio" name={name} checked={spacing.by === choice.by} onChange={() => set(choice)} />
          {words}
        </label>
      ))}
      {spacing.by === "units" && dates && (
        <label className="field-line">
          <span>Distance between points</span>
          <select className="input" value={step ? Math.round(daysIn(stepNear(step, pointSteps.slice(0, dateSteps().length)))) : 0} onChange={(event) => set({ by: "units", step: Number(event.target.value) })}>
            <option value={0}>{t("Automatic")}</option>
            {dateSteps().map(([days, name]) => (
              <option key={days} value={days}>
                {name}
              </option>
            ))}
          </select>
        </label>
      )}
      {spacing.by === "units" && !logarithmic && !dates && (
        <label className="field-line">
          <span>Distance between points</span>
          <NumberField min={0} step="any" placeholder={handy === null ? "" : String(handy)} value={step || null} onChange={(next) => set({ by: "units", step: next })} onEmpty={() => set({ by: "units", step: 0 })} />
        </label>
      )}
      {spacing.by === "pixels" && <Slider label={t("Distance in pixels")} value={step} min={1} max={100} onChange={(value) => set({ by: "pixels", step: value })} />}
      {!scales.x.ok && spacing.by === "units" && <p className="quiet">Until the X axis has its values, the points stand 12 pixels apart.</p>}
      {series.edited && <p className="quiet">You changed points by hand. A new setting here replaces them.</p>}
    </fieldset>
  );
}

/** For exact work without a pointer: a click at a pixel that is typed in. */
function ExactPlace({ work, onPlace }: { work: Work; onPlace: (place: Point) => void }) {
  const { width, height } = work.picture;
  const [place, setPlace] = useState({ x: "", y: "" });
  const [x, y] = [Number(place.x.replace(",", ".")), Number(place.y.replace(",", "."))];
  const good = place.x.trim() !== "" && place.y.trim() !== "" && x >= 0 && y >= 0 && x <= width && y <= height;
  return (
    <details className="exact">
      <summary>Enter a pixel position</summary>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (good) onPlace({ x, y });
        }}
      >
        <label data-ltr>
          <span translate="no">X</span>
          <input className="input" inputMode="decimal" value={place.x} onChange={(event) => setPlace({ ...place, x: event.target.value })} />
        </label>
        <label data-ltr>
          <span translate="no">Y</span>
          <input className="input" inputMode="decimal" value={place.y} onChange={(event) => setPlace({ ...place, y: event.target.value })} />
        </label>
        <button type="submit" className="button small" disabled={!good}>
          Select pixel
        </button>
        <p className="quiet">{t("Enter X from 0 to {maxX} and Y from 0 to {maxY}.", { maxX: width, maxY: height })}</p>
      </form>
    </details>
  );
}

/** The settings of the tool in hand. */
export function Options({ editor, work, scales, onPlace }: Props & { onPlace: (place: Point) => void }) {
  useLocale();
  const { tool, readAgain, read, edit } = editor;
  const series = activeOf(work);
  const own = series.kind === tool && series.points.length > 0 ? series : null;
  const count = series.points.length;
  return (
    <div className="options">
      {tool === "axes" && <AxesOptions editor={editor} work={work} scales={scales} />}
      {tool !== "axes" && !own && (
        <p>
          {
            {
              line: t("Click a line in the picture. It is followed by its colour from one end to the other, over grid lines and through crossings."),
              bars: t("Click a bar in the picture. All bars of its colour are measured, upright or lying."),
              dots: t("Click a dot in the picture. The others are found by their colour and shape, also where they touch."),
              hand: t("Click in the picture to set a point, for whatever the other tools cannot read."),
            }[tool]
          }
        </p>
      )}
      {own && tool !== "axes" && tool !== "hand" && (
        <>
          <Tolerance editor={editor} series={own} />
          {tool === "line" && <Points editor={editor} series={own} scales={scales} />}
          {tool === "bars" && (
            <label className="field-line">
              <span>Direction</span>
              <select className="input" value={own.lying ? "lying" : "upright"} onChange={(event) => void readAgain({ tolerance: own.tolerance, upright: event.target.value === "upright" })}>
                <option value="upright">{t("Upright bars")}</option>
                <option value="lying">{t("Lying bars")}</option>
              </select>
            </label>
          )}
          {tool === "bars" && own.feet && (own.measure || areLengths(own, scales)) && (
            <label className="field-line">
              <span>Value of a bar</span>
              <select className="input" value={areLengths(own, scales) ? "length" : "end"} onChange={(event) => edit((now) => changeSeries(now, own.id, (one) => ({ ...one, measure: event.target.value === "length" ? "length" : "end" })))}>
                <option value="length">{t("How long it is")}</option>
                <option value="end">{t("Where it ends")}</option>
              </select>
            </label>
          )}
          {tool === "bars" && (scales.names && scales.names.side !== valueSide(own) ? <AxisNames editor={editor} work={work} scales={scales} /> : (!scales[own.lying ? "y" : "x"].ok || own.labels?.some(Boolean)) && <NameList key={own.id} label={t("Names of the bars")} names={own.labels ?? []} places={count} onChange={(list) => edit((now) => setBarNames(now, own.id, list), "names")} />)}
          {own.edited && own.seed && (
            <button type="button" className="button small" onClick={() => own.seed && void read(own.seed, { kind: tool, tolerance: own.tolerance, into: own })}>
              <RefreshCw size={16} strokeWidth={1.9} aria-hidden="true" />
              Read again
            </button>
          )}
        </>
      )}
      {own && tool === "hand" && (
        <div className="checks">
          <label>
            <input type="checkbox" checked={own.joined ?? false} onChange={(event) => edit((now) => changeSeries(now, own.id, (one) => ({ ...one, joined: event.target.checked })))} />
            Join the points to a line
          </label>
          <p className="quiet">{plural(count, "{count} point set. Drag it, or select it and use the arrow keys.", "{count} points set. Drag one, or select it and use the arrow keys.")}</p>
        </div>
      )}
      <ExactPlace work={work} onPlace={onPlace} />
    </div>
  );
}
