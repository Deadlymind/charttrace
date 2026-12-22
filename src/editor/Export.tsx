"use client";
import { Copy, Download } from "lucide-react";
import type { Format, Layout } from "@/engine/table";
import { t } from "@/i18n";
import { fileName, SendMenu } from "@/kit";
import { useLocale } from "@/use-locale";
import { mimeTypes, obstacle, tableOf } from "./exporting";
import type { Look } from "./useEditor";
import type { Work } from "./work";
import { titleOf } from "./words";

const formats: readonly Format[] = ["csv", "tsv", "json"];
const saveWords: Record<Format, string> = { csv: "Save CSV", tsv: "Save TSV", json: "Save JSON" };

type Props = { work: Work; look: Look; onLook: (look: Look) => void; onSave: () => void; onCopy: () => void };

/** The way out: always at the foot of the panel. */
export function Export({ work, look, onLook, onSave, onCopy }: Props) {
  useLocale();
  const { format, layout } = look;
  const stop = obstacle(work);
  const several = work.series.filter((one) => one.points.length).length > 1;
  return (
    <section className="export" aria-label={t("Save the table")}>
      <div className="export-kind">
        <div className="formats" role="radiogroup" aria-label={t("File format")}>
          {formats.map((one) => (
            <label key={one} translate="no">
              <input type="radio" name="format" checked={format === one} onChange={() => onLook({ ...look, format: one })} />
              {one.toUpperCase()}
            </label>
          ))}
        </div>
        {several && format !== "json" && (
          <select className="input" aria-label={t("Arrangement of the table")} value={layout} onChange={(event) => onLook({ ...look, layout: event.target.value as Layout })}>
            <option value="rows">{t("One row for each point")}</option>
            <option value="columns">{t("One column for each series")}</option>
          </select>
        )}
      </div>
      <div className="export-buttons">
        <button type="button" className="button save" disabled={stop !== null} aria-describedby={stop ? "export-stop" : undefined} onClick={onSave}>
          <Download size={19} strokeWidth={2} aria-hidden="true" />
          {saveWords[format]}
        </button>
        <button type="button" className="button" disabled={stop !== null} onClick={onCopy}>
          <Copy size={18} strokeWidth={1.9} aria-hidden="true" />
          Copy
        </button>
        <SendMenu
          like={{ name: "table.csv", type: mimeTypes.csv }}
          make={() => [new File([tableOf(work, "csv", "columns")], fileName(titleOf(work), "csv"), { type: mimeTypes.csv })]}
          className="button"
          disabled={stop !== null}
        />
      </div>
      {stop && (
        <p id="export-stop" className="export-stop">
          {stop === "points" ? t("There are no points to save yet.") : t("The points have no values yet. Set the axes first.")}
        </p>
      )}
    </section>
  );
}
