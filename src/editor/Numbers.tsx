"use client";
import { ArrowDownUp, Eraser, Trash2 } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { endFor, readingsOf, type Scales, valueSide, valueText } from "@/engine/document";
import { movedTo, readOn } from "@/engine/scale";
import type { Point, Side } from "@/engine/types";
import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import type { Editor } from "./useEditor";
import { activeOf, clearPoints, movePoint, namePoint, placesAt, removePoints, sortPoints, type Work } from "./work";
import { figureOn } from "./words";

const portion = 200;

type RowProps = { index: number; first: string; second: string; selected: boolean; onSelect: (index: number) => void };
const Row = memo(function Row({ index, first, second, selected, onSelect }: RowProps) {
  return (
    <tr data-selected={selected || undefined} onClick={() => onSelect(index)}>
      <th scope="row">
        <button type="button" aria-pressed={selected} aria-label={t("Point {number}", { number: index + 1 })}>
          {index + 1}
        </button>
      </th>
      <td data-user-content="">{first}</td>
      <td data-user-content="">{second}</td>
    </tr>
  );
});

/** A field that takes its text over when it is left or Enter is pressed. */
function Cell({ label, value, onCommit }: { label: string; value: string; onCommit: (text: string) => void }) {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    if (text !== null && text !== value) onCommit(text);
    setText(null);
  };
  return (
    <label className="cell" data-ltr>
      <span>{label}</span>
      <input
        className="input"
        value={text ?? value}
        onChange={(event) => setText(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit();
          if (event.key === "Escape") setText(null);
        }}
      />
    </label>
  );
}

type Props = {
  editor: Editor;
  work: Work;
  scales: Scales;
  /** On small screens the table comes first, and the fields for one point rise from below it. */
  compact: boolean;
  onReveal: (place: Point) => void;
};

/** The points of the active series as numbers. */
export function Numbers({ editor, work, scales, compact, onReveal }: Props) {
  useLocale();
  const { edit, selected, setSelected, problem } = editor;
  const series = activeOf(work);
  const bars = series.kind === "bars";
  const { digits } = work;
  const readings = useMemo(() => readingsOf(series, scales, digits), [series, scales, digits]);
  const [shown, setShown] = useState(portion);
  const room = Math.max(shown, selected === null ? 0 : selected + 20);
  const select = useMemo(
    () => (index: number) => {
      setSelected(index);
      const place = series.points[index];
      if (place) onReveal(place);
    },
    [series, setSelected, onReveal],
  );

  if (!series.points.length) return <p className="panel-empty">{t("No points yet. Pick a tool and click in the picture.")}</p>;

  /** Bars that lie have their value on X, and so have dots beside names. What the row is called stands on the other axis. */
  const side = valueSide(series, scales.names);
  const other: Side = side === "x" ? "y" : "x";
  const places = placesAt(work, series);
  const named = bars || Boolean(places?.some((place) => place !== null));
  const reading = selected === null ? null : readings[selected];
  const value = reading?.[side];
  const point = selected === null ? null : series.points[selected];
  /** Moves the selected point to the place where it has this value. */
  const setValue = (side: Side, text: string) => {
    if (!point || selected === null) return;
    const scale = scales[side];
    const value = scale.ok ? readOn(scale, text) : Number.NaN;
    if (!scale.ok || !Number.isFinite(value) || (scale.log && value <= 0)) {
      problem(() => (scale.ok ? t("{text} is not a value on this axis.", { text }) : t("Set the axes first. Then points can be moved by their values.")));
      return;
    }
    const place = movedTo(scale, point, bars ? endFor(series, scales, selected, value) : value);
    edit((now) => movePoint(now, series.id, selected, place));
    onReveal(place);
  };

  const form = (
    <div className="point-form" data-selected={point ? "" : undefined}>
      {point && reading && selected !== null ? (
        <>
          {bars || places?.[selected] ? (
            <Cell label={t("Name")} value={reading.label ?? ""} onCommit={(text) => edit((now) => namePoint(now, series.id, selected, text))} />
          ) : (
            <Cell label={other.toUpperCase()} value={reading[other] === null ? "" : valueText(scales[other], reading[other])} onCommit={(text) => setValue(other, text)} />
          )}
          <Cell label={side.toUpperCase()} value={value === null || value === undefined ? "" : valueText(scales[side], value)} onCommit={(text) => setValue(side, text)} />
          <button type="button" className="icon-button" aria-label={t("Remove point {number}", { number: selected + 1 })} onClick={() => edit((now) => removePoints(now, series.id, [selected]))}>
            <Trash2 size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </>
      ) : (
        <>
          <p className="quiet">Select a point to change it.</p>
          <button type="button" className="icon-button" aria-label={t("Sort by X")} title={t("Sort by X")} onClick={() => edit((now) => sortPoints(now, series.id))}>
            <ArrowDownUp size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
          <button type="button" className="icon-button" aria-label={t("Clear points")} title={t("Clear points")} onClick={() => edit((now) => clearPoints(now, series.id))}>
            <Eraser size={18} strokeWidth={1.8} aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
  return (
    <div className="numbers">
      {!compact && form}
      <table className="points">
        <thead>
          <tr>
            <th scope="col">
              <span className="unseen">Point</span>
            </th>
            <th scope="col">{named ? t("Name") : other.toUpperCase()}</th>
            <th scope="col">{side.toUpperCase()}</th>
          </tr>
        </thead>
        <tbody>
          {readings.slice(0, room).map((one, index) => (
            <Row key={`${series.id}-${index + 1}`} index={index} first={one.label ?? figureOn(scales[other], one[other])} second={figureOn(scales[side], one[side])} selected={index === selected} onSelect={select} />
          ))}
        </tbody>
      </table>
      {readings.length > room && (
        <button type="button" className="button small" onClick={() => setShown(room + 1000)}>
          {plural(readings.length - room, "Show {count} more point", "Show {count} more points")}
        </button>
      )}
      {compact && form}
      <label className="field-line">
        <span>Significant digits</span>
        <select className="input" value={String(digits)} onChange={(event) => edit((now) => ({ ...now, digits: event.target.value === "auto" ? "auto" : Number(event.target.value) }))}>
          <option value="auto">{t("Automatic")}</option>
          {Array.from({ length: 14 }, (_, index) => index + 2).map((count) => (
            <option key={count} value={count}>
              {count}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
