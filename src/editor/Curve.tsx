"use client";
import { Copy, Sheet } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { readingsOf, type Scales } from "@/engine/document";
import { equation, type Fit, fitCurve, type FitKind, type FitProblem, formula } from "@/engine/fit";
import { readNumber } from "@/engine/scale";
import { t } from "@/i18n";
import { copy } from "@/kit";
import { useLocale } from "@/use-locale";
import { activeOf, type Work } from "./work";
import { figure, rough } from "./words";

const kinds: readonly FitKind[] = ["line", "polynomial", "exponential", "power", "logarithm"];
const kindName = (kind: FitKind) => ({ line: t("Straight line"), polynomial: t("Polynomial"), exponential: t("Exponential"), power: t("Power law"), logarithm: t("Logarithm") })[kind];
const trouble = (problem: FitProblem): string =>
  ({
    few: t("There are too few points for this curve."),
    same: t("The points need different values of X."),
    positive: t("This curve needs values of Y above zero."),
    "positive-x": t("This curve needs values of X above zero."),
    none: t("No curve of this kind fits these points."),
  })[problem];

type Props = { work: Work; scales: Scales; /** Shows the curve on the picture as long as this tab is open. */ onFit: (fit: Fit | null) => void };

/** A smooth law through the points, with its equation. */
export function Curve({ work, scales, onFit }: Props) {
  useLocale();
  const series = activeOf(work);
  const [kind, setKind] = useState<FitKind>("line");
  const [degree, setDegree] = useState(2);
  const [at, setAt] = useState("");
  const logarithmic = scales.y.ok && scales.y.log;
  const rows = series.kind === "bars" && !scales.x.ok;
  const result = useMemo(() => {
    const pairs = readingsOf(series, scales, 15).flatMap(({ x, y }, index): [number, number][] => (y === null ? [] : x === null || rows ? [[index + 1, y]] : [[x, y]]));
    return fitCurve(pairs, kind, degree, logarithmic);
  }, [series, scales, rows, kind, degree, logarithmic]);
  const fit = typeof result === "string" ? null : result;
  useEffect(() => {
    onFit(rows ? null : fit);
    return () => onFit(null);
  }, [onFit, fit, rows]);

  if (!scales.y.ok || (!scales.x.ok && !rows)) return <p className="panel-empty">{t("A curve needs values: set the axes first.")}</p>;
  if (!series.points.length) return <p className="panel-empty">{t("No points yet. Pick a tool and click in the picture.")}</p>;
  const x = readNumber(at);
  const y = fit && Number.isFinite(x) ? fit.at(x) : Number.NaN;
  const [law, where] = fit ? equation(fit).split(", ") : [];
  const pace = fit?.kind === "exponential" && fit.terms[1] !== 0 ? Math.LN2 / Math.abs(fit.terms[1]) : null;
  return (
    <div className="curve">
      <div className="curve-pick">
        <label className="field">
          <span>Curve</span>
          <select className="input" value={kind} onChange={(event) => setKind(event.target.value as FitKind)}>
            {kinds.map((one) => (
              <option key={one} value={one}>
                {kindName(one)}
              </option>
            ))}
          </select>
        </label>
        {kind === "polynomial" && (
          <label className="field">
            <span>Degree</span>
            <select className="input" value={degree} onChange={(event) => setDegree(Number(event.target.value))}>
              {[2, 3, 4, 5, 6].map((one) => (
                <option key={one} value={one}>
                  {one}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {fit ? (
        <>
          <p className="equation" data-user-content="" dir="ltr">
            {law}
            {where && <span>{where}</span>}
          </p>
          <dl className="facts">
            <div>
              <dt translate="no">R²</dt>
              <dd data-user-content="">{figure(Math.floor(fit.r2 * 1e4) / 1e4)}</dd>
            </div>
            <div>
              <dt>Points off the curve, typically</dt>
              <dd data-user-content="">{rough(fit.error)}</dd>
            </div>
            {pace !== null && fit && (
              <div>
                <dt>{fit.terms[1] > 0 ? t("Doubles every") : t("Halves every")}</dt>
                <dd data-user-content="">{rough(pace)}</dd>
              </div>
            )}
          </dl>
          <div className="predict">
            <label className="field-line">
              <span>Value of the curve at X</span>
              <input className="input" inputMode="decimal" value={at} onChange={(event) => setAt(event.target.value)} />
            </label>
            <output data-user-content="" dir="ltr">
              {Number.isFinite(y) ? `y = ${figure(Number(y.toPrecision(5)))}` : ""}
            </output>
          </div>
          <div className="row">
            <button type="button" className="button small" onClick={() => copy(equation(fit), t("Copied the equation"))}>
              <Copy size={16} strokeWidth={1.9} aria-hidden="true" />
              Copy equation
            </button>
            <button type="button" className="button small" onClick={() => copy(formula(fit), t("Copied the formula. It takes X from cell A2."))}>
              <Sheet size={16} strokeWidth={1.9} aria-hidden="true" />
              Copy for a spreadsheet
            </button>
          </div>
          {rows && <p className="quiet">The bars are counted from the left: 1, 2, 3 and so on.</p>}
          {logarithmic && (kind === "exponential" || kind === "power") && <p className="quiet">On a logarithmic axis every point counts by its ratio, not by its size.</p>}
        </>
      ) : (
        <p className="trouble">{typeof result === "string" ? trouble(result) : ""}</p>
      )}
    </div>
  );
}
