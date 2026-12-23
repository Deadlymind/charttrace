"use client";
import { Copy, Download } from "lucide-react";
import { useMemo, useState } from "react";
import { once } from "@/app/once";
import { type Format, tableText } from "@/engine/table";
import { t } from "@/i18n";
import { copy, fileName, save, SendMenu } from "@/kit";
import { firstYear } from "@/prints/prints";
import { useLocale } from "@/use-locale";
import type { Hats } from "./useHats";

const types = { csv: "text/csv", tsv: "text/tab-separated-values", json: "application/json" } as const;
const formats: readonly Format[] = ["csv", "tsv", "json"];
const saveWords: Record<Format, string> = { csv: "Save CSV", tsv: "Save TSV", json: "Save JSON" };

/** The numbers of the loupe, as the files that the editor writes. */
export function TakeAway({ hats, onOpen }: { hats: Hats; onOpen: () => void }) {
  useLocale();
  const [format, setFormat] = useState<Format>("csv");
  const title = t(hats.print.title);
  const text = useMemo(() => {
    const rows = hats.values.flatMap((value, index) => (value === null ? [] : [{ x: firstYear + index, y: Math.round(value), label: null }]));
    return tableText([{ name: title, unnamed: true, rows }], format);
  }, [hats.values, format, title]);
  const name = fileName(title, format);
  const file = () => new File([text], name, { type: types[format] });
  return (
    <section className="take">
      <div className="wide take-grid">
        <div className="take-text">
          <h2>Take the numbers with you</h2>
          <p className="lead">This is the file of the hats you have just read. Every chart ends like this: plain numbers for a spreadsheet, a script or a new chart.</p>
          <div className="row">
            <button type="button" className="button" onClick={once(() => save(file(), name, { next: ["chartsnap"] }))}>
              <Download size={18} strokeWidth={1.9} aria-hidden="true" />
              {saveWords[format]}
            </button>
            <button type="button" className="button" onClick={() => copy(text, t("Copied the table"))}>
              <Copy size={18} strokeWidth={1.9} aria-hidden="true" />
              Copy
            </button>
            {format !== "json" && <SendMenu like={{ name: "table.csv", type: "text/csv" }} make={() => [file()]} className="button" />}
          </div>
        </div>
        <div className="take-table">
          <div className="take-tabs" role="radiogroup" aria-label={t("File format")}>
            {formats.map((one) => (
              <label key={one} translate="no">
                <input type="radio" name="take-format" checked={format === one} onChange={() => setFormat(one)} />
                {one.toUpperCase()}
              </label>
            ))}
          </div>
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a long table has to be scrolled with the keyboard too */}
          <section className="take-file" tabIndex={0} aria-label={t("The table as a file")}>
            <pre data-user-content dir="ltr">
              {text}
            </pre>
          </section>
        </div>
        <div className="take-own">
          <h3>Now your own chart</h3>
          <p>Pick a picture, drop it anywhere on this page or paste it from the clipboard.</p>
          <button type="button" className="button main" onClick={onOpen}>
            Open a chart
          </button>
        </div>
      </div>
    </section>
  );
}
