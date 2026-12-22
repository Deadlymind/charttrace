"use client";
import { ArrowDownUp, Eraser, Trash2 } from "lucide-react";
import { memo, useMemo, useState } from "react";
import { nameBar, type Reading, readingsOf, type Scales } from "@/engine/document";
import { movedTo, readNumber } from "@/engine/scale";
import type { Point } from "@/engine/types";
import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import type { Editor } from "./useEditor";
import { activeOf, clearPoints, movePoint, removePoints, sortPoints, type Work } from "./work";
import { figure } from "./words";

const portion = 200;

type RowProps = { index: number; reading: Reading; bars: boolean; selected: boolean; onSelect: (index: number) => void };
const Row = memo(function Row({ index, reading, bars, selected, onSelect }: RowProps) {
  return (
    <tr data-selected={selected || undefined} onClick={() => onSelect(index)}>
      <th scope="row">
        <button type="button" aria-pressed={selected} aria-label={t("Point {number}", { number: index + 1 })}>
          {index + 1}
        </button>
      </th>
      <td data-user-content="">{bars ? reading.label : figure(reading.x)}</td>
      <td data-user-content="">{figure(reading.y)}</td>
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

type Props = { editor: Editor; work: Work; scales: Scales; onReveal: (place: Point) => void };

/** The points of the active series as numbers. */
export function Numbers({ editor, work, scales, onReveal }: Props) {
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

  const reading = selected === null ? null : readings[selected];
  const point = selected === null ? null : series.points[selected];
  /** Moves the selected point to the place where it has this value. */
  const setValue = (side: "x" | "y", text: string) => {
    const value = readNumber(text);
    if (!point || selected === null) return;
    const scale = scales[side];
    if (!scale.ok || !Number.isFinite(value) || (scale.log && value <= 0)) {
      problem(() => (scale.ok ? t("{text} is not a value on this axis.", { text }) : t("Set the axes first. Then points can be moved by their values.")));
      return;
    }
    const place = movedTo(scale, point, value);
    edit((now) => movePoint(now, series.id, selected, place));
    onReveal(place);
  };

  return (
    <div className="numbers">
      <div className="point-form">
        {point && reading && selected !== null ? (
          <>
            {bars ? (
              <Cell label={t("Name")} value={reading.label ?? ""} onCommit={(text) => edit((now) => ({ ...now, series: nameBar(now.series, series.id, selected, text.trim() || null) }))} />
            ) : (
              <Cell label="X" value={reading.x === null ? "" : String(reading.x)} onCommit={(text) => setValue("x", text)} />
            )}
            <Cell label={bars && series.lying ? "X" : "Y"} value={String((bars && series.lying ? reading.x : reading.y) ?? "")} onCommit={(text) => setValue(bars && series.lying ? "x" : "y", text)} />
            <button type="button" className="icon-button" aria-label={t("Remove point {number}", { number: selected + 1 })} onClick={() => edit((now) => removePoints(now, series.id, [selected]))}>
              <Trash2 size={18} strokeWidth={1.8} aria-hidden="true" />
            </button>
          </>
        ) : (
          <p className="quiet">Select a point to change it.</p>
        )}
      </div>
      <table className="points">
        <thead>
          <tr>
            <th scope="col">
              <span className="unseen">Point</span>
            </th>
            <th scope="col">{bars ? t("Name") : "X"}</th>
            <th scope="col">{bars && series.lying ? "X" : "Y"}</th>
          </tr>
        </thead>
        <tbody>
          {readings.slice(0, room).map((one, index) => (
            <Row key={`${series.id}-${index + 1}`} index={index} reading={bars && series.lying ? { ...one, y: one.x } : one} bars={bars} selected={index === selected} onSelect={select} />
          ))}
        </tbody>
      </table>
      {readings.length > room && (
        <button type="button" className="button small" onClick={() => setShown(room + 1000)}>
          {plural(readings.length - room, "Show {count} more point", "Show {count} more points")}
        </button>
      )}
      <div className="row numbers-foot">
        <button type="button" className="button small" onClick={() => edit((now) => sortPoints(now, series.id))}>
          <ArrowDownUp size={16} strokeWidth={1.9} aria-hidden="true" />
          Sort by X
        </button>
        <button
          type="button"
          className="button small"
          onClick={() => {
            setSelected(null);
            edit((now) => clearPoints(now, series.id));
          }}
        >
          <Eraser size={16} strokeWidth={1.9} aria-hidden="true" />
          Clear points
        </button>
      </div>
      <label className="field-line">
        <span>Significant digits</span>
        <select className="input" value={String(digits)} onChange={(event) => edit((now) => ({ ...now, digits: event.target.value === "auto" ? "auto" : Number(event.target.value) }))}>
          <option value="auto">{t("As many as the picture shows")}</option>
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
