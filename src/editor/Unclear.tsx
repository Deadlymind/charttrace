"use client";
import type { Sign } from "@/engine/amounts";
import { unclearIn } from "@/engine/scale";
import { t } from "@/i18n";
import type { Editor } from "./useEditor";
import { type Work, withAxes } from "./work";
import { figure, unclearText } from "./words";

/** Asks what a value such as 8.000 means. Only someone who sees the whole chart can tell. */
export function Unclear({ editor, work }: { editor: Editor; work: Work }) {
  const unclear = unclearIn(work.axes);
  if (!unclear) return null;
  const choose = (decimal: Sign) => editor.edit((now) => withAxes(now, { ...now.axes, decimal }));
  return (
    <div className="doubts">
      <p className="trouble">{unclearText(work.axes)}</p>
      <div className="row">
        <button type="button" className="button small" onClick={() => choose(unclear.sign)}>
          {t("It means {number}", { number: figure(unclear.value) })}
        </button>
        <button type="button" className="button small" onClick={() => choose(unclear.sign === "." ? "," : ".")}>
          {t("It means {number}", { number: figure(unclear.other) })}
        </button>
      </div>
    </div>
  );
}
