"use client";
import { Check as Tick, Crosshair, Plus } from "lucide-react";
import { useMemo } from "react";
import { checkLine, type LineCheck } from "@/engine/check";
import { type Scales, type Series, valueSide } from "@/engine/document";
import { doubtsOf, settled } from "@/engine/doubts";
import type { Scale } from "@/engine/scale";
import type { Point } from "@/engine/types";
import { plural, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { Slider } from "./Options";
import { Unclear } from "./Unclear";
import type { Editor } from "./useEditor";
import { activeOf, changeSeries, type Work } from "./work";
import { doubtText, rough } from "./words";

const plot = { width: 340, height: 74 };

/** The gap between the points and the line, all along the way. */
function Gaps({ check }: { check: LineCheck }) {
  const { gaps, largest } = check;
  const step = Math.max(1, Math.floor(gaps.length / plot.width));
  const top = Math.max(1, largest);
  const heights: string[] = [];
  for (let index = 0; index < gaps.length; index += step) {
    // The largest of each group, so that no peak gets lost.
    const miss = Math.max(...gaps.slice(index, index + step).map((gap) => gap.miss));
    heights.push(`L${((index / Math.max(1, gaps.length - 1)) * plot.width).toFixed(1)} ${(plot.height - (miss / top) * (plot.height - 6)).toFixed(1)}`);
  }
  return (
    <svg className="gaps" viewBox={`0 0 ${plot.width} ${plot.height}`} preserveAspectRatio="none" role="img" aria-label={t("Distance between the points and the line, from left to right")} data-ltr>
      <path d={`M0 ${plot.height}${heights.join("")}L${plot.width} ${plot.height}Z`} />
    </svg>
  );
}

/** How much a distance in pixels means on an axis: units on a linear one, a share of the value on a logarithmic one, days between dates. */
function worthOf(scale: Scale, place: Point, pixels: number): string {
  const part = scale.part(place);
  const worth = scale.worth(part) * pixels;
  if (scale.dates) return plural(Number(worth.toPrecision(2)), "{count} day", "{count} days");
  return scale.log ? `${rough((worth / Math.abs(scale.valueOf(part))) * 100)} %` : rough(worth);
}

type Props = { editor: Editor; work: Work; scales: Scales; tracing: number; onTracing: (strength: number) => void; onReveal: (place: Point) => void };

export const checkOf = (series: Series): LineCheck | null => (series.kind === "line" && series.path ? checkLine(series.path, series.points) : null);

export function Check({ editor, work, scales, tracing, onTracing, onReveal }: Props) {
  useLocale();
  const series = activeOf(work);
  const check = useMemo(() => checkOf(series), [series]);
  const scale = scales[valueSide(series, scales.names)];
  const place = series.points[Math.floor(series.points.length / 2)] ?? { x: work.picture.width / 2, y: work.picture.height / 2 };
  const doubts = doubtsOf(series, work.axes).filter((doubt) => doubt !== "number");
  return (
    <div className="check">
      {series.points.length > 0 && <Unclear editor={editor} work={work} />}
      {doubts.length > 0 && (
        <div className="doubts">
          <ul className="trouble">
            {doubts.map((doubt) => (
              <li key={doubt}>{doubtText(doubt, series, work)}</li>
            ))}
          </ul>
          <button type="button" className="button small" onClick={() => editor.edit((now) => changeSeries(now, series.id, (one) => settled(one, now.axes)))}>
            <Tick size={17} strokeWidth={2.1} aria-hidden="true" />
            I have checked it
          </button>
        </div>
      )}
      <Slider label={t("Tracing paper over the original")} value={Math.round(tracing * 100)} min={0} max={100} unit="%" onChange={(value) => onTracing(value / 100)} />
      <p className="quiet">The chart is drawn anew from its points. Where it covers the original, the points are right. Their values also depend on the four pins.</p>
      {scale.ok ? (
        <dl className="facts">
          <div>
            <dt>One pixel is worth</dt>
            <dd data-user-content="">{worthOf(scale, place, 1)}</dd>
          </div>
          {series.points.length > 0 && series.error !== undefined && (
            <div>
              <dt>One reading is good to about</dt>
              <dd data-user-content="">
                <bdi dir="ltr">± {worthOf(scale, place, series.error)}</bdi>
              </dd>
            </div>
          )}
          {check && (
            <>
              <div>
                <dt>Points to line, on average</dt>
                <dd data-user-content="">{worthOf(scale, place, check.average)}</dd>
              </div>
              <div>
                <dt>Points to line, at worst</dt>
                <dd data-user-content="">{worthOf(scale, check.worst, check.largest)}</dd>
              </div>
            </>
          )}
        </dl>
      ) : (
        <p className="trouble">{t("Set the axes to see what a pixel is worth.")}</p>
      )}
      {check && (
        <>
          <Gaps check={check} />
          <p className="quiet">{t("The largest gap is {pixels} pixels wide. The points span {part} % of the line.", { pixels: rough(check.largest), part: Math.round(check.covered * 100) })}</p>
          <div className="row">
            <button type="button" className="button small" onClick={() => onReveal(check.worst)}>
              <Crosshair size={16} strokeWidth={1.9} aria-hidden="true" />
              Show the largest gap
            </button>
            <button
              type="button"
              className="button small"
              disabled={check.largest < 0.5}
              onClick={() => {
                editor.addAt(check.worst);
                editor.done(() => t("Added a point at the largest gap."));
              }}
            >
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              Add a point there
            </button>
          </div>
        </>
      )}
      {series.kind === "hand" && series.points.length > 0 && <p className="quiet">Points set by hand are as good as the hand. Compare them on the tracing paper.</p>}
    </div>
  );
}
