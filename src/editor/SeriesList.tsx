"use client";
import { ChevronDown, Plus, Trash2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { doubtsOf } from "@/engine/doubts";
import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { inkOf } from "./paint";
import type { Editor } from "./useEditor";
import { addSeries, changeSeries, mostSeries, removeSeries, type Work } from "./work";
import { doubtText, seriesName } from "./words";

/** All series of the chart. Clicks and settings belong to the one that is chosen here. Where there is little room, the others wait behind a button. */
export function SeriesList({ editor, work, compact = false }: { editor: Editor; work: Work; compact?: boolean }) {
  useLocale();
  const { edit, activate, setSelected, setTab } = editor;
  const [open, setOpen] = useState(false);
  const folded = compact && !open;
  const names = work.series.map(seriesName);
  const full = work.series.length >= mostSeries;
  return (
    <section className="series" data-folded={folded || undefined} aria-label={t("Series")}>
      <ul>
        {work.series.map((series, index) => {
          const active = series.id === work.active;
          if (folded && !active) return null;
          const twice = names.indexOf(names[index]) !== index;
          const [doubt] = doubtsOf(series, work.axes);
          return (
            <li key={series.id} data-active={active || undefined}>
              <label className="series-pick">
                <input type="radio" name="active-series" checked={active} onChange={() => activate(series.id)} aria-label={names[index]} />
                <span className="series-dot" style={{ background: inkOf(index) }} aria-hidden="true" />
              </label>
              <input
                className="series-name"
                aria-label={t("Series name")}
                aria-invalid={twice || undefined}
                title={twice ? t("Give every series a unique name.") : undefined}
                placeholder={names[index]}
                value={series.name}
                maxLength={80}
                data-user-content=""
                onFocus={() => activate(series.id)}
                onChange={(event) => edit((now) => changeSeries(now, series.id, (one) => ({ ...one, name: event.target.value })), `name-${series.id}`)}
              />
              {doubt && (
                <button
                  type="button"
                  className="icon-button series-doubt"
                  aria-label={t("Check {name}", { name: names[index] })}
                  title={doubtText(doubt, series, work)}
                  onClick={() => {
                    activate(series.id);
                    setTab("check");
                  }}
                >
                  <TriangleAlert size={18} strokeWidth={2} aria-hidden="true" />
                </button>
              )}
              <span className="series-count">{plural(series.points.length, "{count} point", "{count} points")}</span>
              {!folded && (
                <button
                  type="button"
                  className="icon-button"
                  aria-label={t("Remove {name}", { name: names[index] })}
                  disabled={work.series.length === 1 && !series.points.length && !series.name}
                  onClick={() => {
                    setSelected(null);
                    edit((now) => removeSeries(now, series.id));
                  }}
                >
                  <Trash2 size={17} strokeWidth={1.8} aria-hidden="true" />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {!folded && (
        <button
          type="button"
          className="series-add"
          disabled={full}
          onClick={() => {
            setSelected(null);
            edit(addSeries);
          }}
        >
          <Plus size={17} strokeWidth={2} aria-hidden="true" />
          {full ? t("Six series are the most") : t("Add series")}
        </button>
      )}
      {compact && (
        <button type="button" className="icon-button series-fold" aria-expanded={open} aria-label={t("All series")} onClick={() => setOpen(!open)}>
          {work.series.length > 1 && <span aria-hidden="true">{work.series.length}</span>}
          <ChevronDown size={18} strokeWidth={2} aria-hidden="true" />
        </button>
      )}
    </section>
  );
}
