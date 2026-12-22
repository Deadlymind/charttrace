"use client";
import { ChevronDown, Copy, Download } from "lucide-react";
import { scalesOf } from "@/engine/document";
import type { Format, Layout } from "@/engine/table";
import { t } from "@/i18n";
import { fileName, SendMenu } from "@/kit";
import { useLocale } from "@/use-locale";
import { mimeTypes, obstacle, tableOf } from "./exporting";
import type { Look } from "./useEditor";
import type { Work } from "./work";
import { firstDoubt, measureText, titleOf } from "./words";

const formats: readonly Format[] = ["csv", "tsv", "json"];
const layouts: readonly Layout[] = ["rows", "columns"];
const saveWords: Record<Format, string> = { csv: "Save CSV", tsv: "Save TSV", json: "Save JSON" };

type Props = {
  work: Work;
  look: Look;
  /** On small screens the choice of format is one menu, and copying and sending are icons. */
  compact: boolean;
  onLook: (look: Look) => void;
  onSave: () => void;
  onCopy: () => void;
  /** Shows what is not certain about a series. */
  onCheck: (id: string) => void;
};

/** The way out: always at the foot of the panel. */
export function Export({ work, look, compact, onLook, onSave, onCopy, onCheck }: Props) {
  useLocale();
  const { format, layout } = look;
  const stop = obstacle(work);
  const doubt = stop ? null : firstDoubt(work);
  // What the values of stacked bars mean, unless there is something more urgent to say.
  const meaning = stop || doubt ? null : work.series.reduce<string | null>((words, series) => words ?? measureText(series, scalesOf(work.axes)), null);
  const several = work.series.filter((one) => one.points.length).length > 1;
  const layoutName = (one: Layout) => (one === "rows" ? t("One row for each point") : t("One column for each series"));
  return (
    <section className="export" data-compact={compact || undefined} aria-label={t("Save the table")}>
      {compact ? (
        <span className="format-menu" translate="no">
          {format.toUpperCase()}
          <ChevronDown size={16} strokeWidth={2.2} aria-hidden="true" />
          <select
            aria-label={t("File format")}
            value={`${format} ${layout}`}
            onChange={(event) => {
              const [kind, order] = event.target.value.split(" ");
              onLook({ format: kind as Format, layout: order as Layout });
            }}
          >
            {formats.flatMap((one) =>
              // JSON keeps the series apart anyway.
              (several && one !== "json" ? layouts : [layout]).map((order) => (
                <option key={`${one} ${order}`} value={`${one} ${order}`}>
                  {several && one !== "json" ? `${one.toUpperCase()}: ${layoutName(order)}` : one.toUpperCase()}
                </option>
              )),
            )}
          </select>
        </span>
      ) : (
        <>
          {several && format !== "json" && (
            <select className="input layout" aria-label={t("Arrangement of the table")} value={layout} onChange={(event) => onLook({ ...look, layout: event.target.value as Layout })}>
              {layouts.map((one) => (
                <option key={one} value={one}>
                  {layoutName(one)}
                </option>
              ))}
            </select>
          )}
          <div className="formats" role="radiogroup" aria-label={t("File format")}>
            {formats.map((one) => (
              <label key={one} translate="no">
                <input type="radio" name="format" checked={format === one} onChange={() => onLook({ ...look, format: one })} />
                {one.toUpperCase()}
              </label>
            ))}
          </div>
        </>
      )}
      <button type="button" className="button save" disabled={stop !== null} aria-describedby={stop || doubt || meaning ? "export-stop" : undefined} aria-label={compact ? t(saveWords[format]) : undefined} onClick={onSave}>
        <Download size={19} strokeWidth={2} aria-hidden="true" />
        {/* Three symbols and a long word do not fit next to each other on a phone. */}
        {compact ? "Save" : saveWords[format]}
      </button>
      <button type="button" className="button copy" disabled={stop !== null} onClick={onCopy}>
        <Copy size={18} strokeWidth={1.9} aria-hidden="true" />
        Copy
      </button>
      <SendMenu
        like={{ name: "table.csv", type: mimeTypes.csv }}
        make={() => [new File([tableOf(work, "csv", "columns")], fileName(titleOf(work), "csv"), { type: mimeTypes.csv })]}
        className="button send"
        disabled={stop !== null}
      />
      {doubt && (
        <p id="export-stop" className="export-stop export-doubt">
          <span>
            <b data-user-content="">{doubt.name}</b>
            {": "}
            {doubt.text}
          </span>
          <button type="button" onClick={() => onCheck(doubt.id)}>
            Check
          </button>
        </p>
      )}
      {(stop || meaning) && (
        <p id="export-stop" className="export-stop">
          {stop === "points" ? t("There are no points to save yet.") : stop ? t("The points have no values yet. Set the axes first.") : meaning}
        </p>
      )}
    </section>
  );
}
