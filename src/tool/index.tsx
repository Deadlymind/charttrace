"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2, Undo2, Redo2, Pencil } from "lucide-react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import {
  Work,
  UploadFile,
  Save,
  Field,
  save,
  images,
  imageFile,
  Tabs,
  describe,
} from "./ui";
import Stage, { colours } from "./stage";
import { convert, trace, exportData, type Point } from "./math";
const keys = ["X₁", "X₂", "Y₁", "Y₂"];
const initial = [
  { x: 90, y: 460 },
  { x: 930, y: 460 },
  { x: 90, y: 460 },
  { x: 90, y: 60 },
];
const values = ["0", "12", "0", "100"];
function sample() {
  const c = document.createElement("canvas");
  c.width = 1000;
  c.height = 540;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, 1000, 540);
  g.strokeStyle = "#e0e5ed";
  g.fillStyle = "#506077";
  g.font = "18px Arial";
  g.textAlign = "center";
  for (let n = 0; n <= 12; n += 2) {
    const x = 90 + n * 70;
    g.beginPath();
    g.moveTo(x, 60);
    g.lineTo(x, 460);
    g.stroke();
    g.fillText(String(n), x, 492);
  }
  for (let n = 0; n <= 100; n += 20) {
    const y = 460 - 4 * n;
    g.beginPath();
    g.moveTo(90, y);
    g.lineTo(930, y);
    g.stroke();
    g.fillText(String(n), 52, y + 6);
  }
  g.strokeStyle = "#93a2b4";
  g.beginPath();
  g.moveTo(90, 60);
  g.lineTo(90, 460);
  g.lineTo(930, 460);
  g.stroke();
  const pts = [16, 24, 42, 36, 48, 61, 50, 41, 55, 75, 70, 80, 92];
  const grad = g.createLinearGradient(0, 0, 0, 470);
  grad.addColorStop(0, "#12988455");
  grad.addColorStop(1, "#12988404");
  g.beginPath();
  pts.forEach((v, i) => g.lineTo(90 + i * 70, 460 - v * 4));
  g.strokeStyle = "#058675";
  g.lineWidth = 6;
  g.lineJoin = "round";
  g.stroke();
  g.lineTo(930, 460);
  g.lineTo(90, 460);
  g.fillStyle = grad;
  g.fill();
  return c;
}
type Series = {
  id: number;
  name?: string;
  points: Point[];
  past: Point[][];
  future: Point[][];
};
function blank(id: number): Series {
  return { id, points: [], past: [], future: [] };
}
// Only generated names follow the locale. An empty edit still belongs to the user.
function seriesName({ id, name }: Pick<Series, "id" | "name">) {
  return name ?? t("Series {number}", { number: id });
}
export default function ChartTrace() {
  const lang = useLocale();
  const request = useRef(0);
  const [image, set] = useState<HTMLCanvasElement>(),
    [revision, refresh] = useState(0),
    [filename, title] = useState<string>(),
    [mode, change] = useState("Add points"),
    [series, update] = useState<Series[]>([blank(1)]),
    [active, activate] = useState(0),
    [editing, edit] = useState<number | null>(null),
    [digits, precision] = useState(7),
    [marks, mark] = useState(initial),
    [labels, label] = useState(values),
    [logs, log] = useState([false, false]),
    [pick, select] = useState(0),
    [tolerance, tune] = useState(38),
    [stride, step] = useState(12),
    [crop, limit] = useState(true),
    [error, tell] = useState("");
  const current = series[active];
  const { points, past, future } = current;
  function patch(changes: Partial<Series>) {
    update(series.map((s, i) => i === active ? { ...s, ...changes } : s));
    edit(null);
    tell("");
  }
  function plot(next: Point[]) {
    patch({ points: next, past: [...past.slice(-39), points], future: [] });
  }
  function load(canvas: HTMLCanvasElement, filename?: string) {
    set(canvas);
    refresh((v) => v + 1);
    title(filename);
    update([blank(1)]);
    activate(0);
    edit(null);
    mark(filename ? [] : initial);
    label(filename ? ["0", "10", "0", "10"] : values);
    log([false, false]);
    change(filename ? "Calibrate" : "Add points");
    select(0);
    precision(7);
    limit(true);
    tune(38);
    step(12);
    tell("");
  }
  function reset() {
    request.current++;
    load(sample());
  }
  useEffect(() => {
    set(sample());
  }, []);
  async function open(f: File) {
    const id = ++request.current;
    try {
      const canvas = await imageFile(f);
      if (canvas.width < 2 || canvas.height < 2)
        throw Error("Use a chart at least two pixels wide and two pixels tall.");
      if (id === request.current) load(canvas, f.name);
    } catch (e) {
      if (id === request.current) tell(describe(e));
    }
  }
  const numeric = useMemo(() => labels.map((s) => s.trim() ? Number(s) : NaN), [labels]);
  const result = useMemo(() => {
    try {
      if (marks.length !== 4)
        throw Error("Select all four axis references first.");
      const map = (p: Point) => convert(p, marks, numeric, logs, digits);
      map({ x: marks[0].x, y: marks[2].y });
      return {
        data: series.map((s) => s.points.map(map)),
        message: "",
      };
    } catch (e) {
      return { data: [], message: describe(e) };
    }
  }, [numeric, marks, logs, series, digits]);
  const names = series.map(seriesName);
  const normalized = new Set(names.map((name) => name.trim().toLocaleLowerCase(lang)));
  const invalidNames = normalized.has("") || normalized.size !== names.length;
  const ready = !invalidNames && result.data.some((rows) => rows.length);
  const rows = result.data[active] ?? [];
  function download(format: "csv" | "json" | "tsv") {
    const types = { csv: "text/csv", tsv: "text/tab-separated-values", json: "application/json" };
    const data = result.data.map((rows, i) => ({
      name: seriesName(series[i]).trim(),
      rows,
      isDefault: series[i].id === 1 && series[i].name === undefined,
    }));
    save(exportData(data, format), "charttrace." + format, types[format] + ";charset=utf-8");
  }
  function tap(p: Point) {
    tell("");
    if (mode === "Calibrate") {
      const m = [...marks];
      m[pick] = p;
      mark(m);
      if (pick === 3) {
        select(0);
        change("Add points");
      } else select(pick + 1);
      return;
    }
    if (marks.length !== 4) {
      tell("Select all four axis references first.");
      change("Calibrate");
      select(marks.length);
      return;
    }
    if (result.message && editing === null) {
      tell(result.message);
      return;
    }
    if (mode === "By colour" && image) {
      const { width: w, height: h } = image;
      const found = trace(
        image.getContext("2d")!.getImageData(0, 0, w, h).data,
        w, h, p, tolerance, stride, crop ? marks : undefined,
      );
      if (!found.length) {
        tell("No line found. Click a part of the line with a uniform colour or adjust the colour tolerance.");
        return;
      }
      plot(found);
      return;
    }
    plot(editing === null ? [...points, p] : points.map((v, i) => i === editing ? p : v));
  }
  return (
    <Work
      title="Digitize a chart"
      subtitle="Estimate X and Y values from a chart image."
      actions={
        <>
          <UploadFile accept={images} label="Open chart" onFile={open} />
          <Save disabled={!ready} onClick={() => download("csv")}>Save CSV</Save>
        </>
      }
      error={error && t(error)}
      reset={reset}
      onFile={open}
    >
      <div className="bench-grid">
        <div className="stack">
          <div className="panel stack">
            <div className="row bench-space">
              <Tabs
                active={mode}
                choose={(v) => {
                  select(marks.length < 4 ? marks.length : 0);
                  change(v);
                  edit(null);
                  tell("");
                }}
                items={["Calibrate", "Add points", "By colour"]}
              />
              <div className="row trace-history">
                <button type="button" className="btn" disabled={!past.length}
                  onClick={() => patch({ points: past[past.length - 1], past: past.slice(0, -1), future: [points, ...future] })}>
                  <Undo2 size={15} /> Undo point
                </button>
                <button type="button" className="btn" aria-label="Redo point" disabled={!future.length}
                  onClick={() => patch({ points: future[0], past: [...past, points], future: future.slice(1) })}>
                  <Redo2 size={15} />
                </button>
              </div>
            </div>
            <div className="bench-tip" translate="no">
              {mode === "Calibrate"
                ? t("Select " + keys[pick] + " on the " + (pick < 2 ? "horizontal" : "vertical") + " axis. Enter the matching value in Axis references.")
                : mode === "By colour"
                  ? t("Click a line to replace the points in the active series. Choose a colour used by only one series.")
                  : editing === null
                    ? t("Click along the line to add points.")
                    : (
                      <>
                        {t("Select a new position for point {number}.", { number: editing + 1 })}{" "}
                        <button className="btn" type="button" onClick={() => edit(null)}>{t("Cancel")}</button>
                      </>
                    )}
            </div>
            {mode === "Calibrate" && (
              <div className="row">
                {keys.map((key, index) => (
                  <button key={key} type="button" className={pick === index ? "btn primary" : "btn"}
                    disabled={index > marks.length} aria-pressed={pick === index}
                    onClick={() => select(index)}>{key}</button>
                ))}
              </div>
            )}
            {mode === "By colour" && (
              <>
                <div className="bench-duo">
                  <Field label={t("Colour tolerance · {value}", { value: tolerance })}>
                    <input type="range" min="1" max="140" value={tolerance} onChange={(e) => tune(+e.target.value)} />
                  </Field>
                  <Field label={t("Sample every {step} px", { step: stride })}>
                    <input type="range" min="1" max="100" value={stride} onChange={(e) => step(+e.target.value)} />
                  </Field>
                </div>
                <label><input type="checkbox" checked={crop} onChange={(e) => limit(e.target.checked)} /> Limit to axis references</label>
              </>
            )}
            {image && <Stage key={revision} image={image} mode={mode} marks={marks} keys={keys} pick={pick}
              sets={series.map((s) => s.points)} active={active} editing={editing} labels={numeric} logs={logs}
              digits={digits} tap={tap} />}
            <div className="row bench-space">
              <span className="muted" dir="auto" translate="no" style={{ overflowWrap: "anywhere" }}>
                {filename ?? t("Sample series")}
              </span>
              <code>{image?.width} × {image?.height} px</code>
            </div>
          </div>
        </div>
        <div className="stack">
          <div className="panel stack">
            <h2>Axis references</h2>
            {[0, 2].map((i) => (
              <div className="stack" key={i}>
                <div className="bench-duo">
                  {[i, i + 1].map((n) => (
                    <Field
                      label={
                        mode === "Calibrate" && pick === n
                          ? t(keys[n] + " · pick now")
                          : keys[n] + (marks[n] ? " ✓" : "")
                      }
                      key={n}
                    >
                      <input
                        type="number" step="any"
                        className="field"
                        value={labels[n]}
                        onChange={(e) => {
                          tell("");
                          label(
                            labels.map((v, j) =>
                              n === j ? e.target.value : v,
                            ),
                          );
                        }}
                      />
                    </Field>
                  ))}
                </div>
                <label>
                  <input
                    type="checkbox"
                    checked={logs[i / 2]}
                    onChange={(e) => {
                      tell("");
                      log(
                        logs.map((v, j) =>
                          j === i / 2 ? e.target.checked : v,
                        ),
                      );
                    }}
                  />{" "}
                  {i ? "Logarithmic Y axis" : "Logarithmic X axis"}
                </label>
              </div>
            ))}
            {result.message && <p role="status" className="muted" translate="no">{t(result.message)}</p>}
          </div>
          <div className="panel stack trace-data">
            <div className="row bench-space">
              <h2 translate="no">{t("Data · {count}", { count: points.length })}</h2>
              <button type="button" className="btn" disabled={!points.length} onClick={() => plot([])}>Clear points</button>
            </div>
            <div className="row">
              <select aria-label="Active series" className="field" style={{ flex: 1, borderInlineStart: "5px solid " + colours[active] }}
                value={active} onChange={(e) => { activate(+e.target.value); edit(null); tell(""); }}>
                {series.map((s, i) => <option key={s.id} value={i} dir="auto" translate="no">{names[i]} ({s.points.length})</option>)}
              </select>
              <button type="button" className="btn" disabled={series.length >= colours.length}
                onClick={() => {
                  let id = series.length + 1;
                  while (series.some((s) => s.id === id) || normalized.has(seriesName({ id }).toLocaleLowerCase(lang))) id++;
                  update([...series, blank(id)]);
                  activate(series.length);
                  edit(null);
                  tell("");
                }}>Add series</button>
            </div>
            <Field label={t("Series name")}>
              <input className="field" dir="auto" value={names[active]} maxLength={60} onChange={(e) => patch({ name: e.target.value })} />
            </Field>
            {invalidNames && <p role="alert" translate="no">{t("Give every series a unique name.")}</p>}
            {series.length > 1 && !points.length && (
              <button type="button" className="btn" onClick={() => {
                update(series.filter((_, i) => i !== active));
                activate(Math.max(0, active - 1));
                edit(null);
              }}>Remove empty series</button>
            )}
            {points.length ? (
              <>
                <div className="row bench-space">
                  <strong>{rows.length ? "X, Y" : "X, Y (px)"}</strong>
                  <button type="button" className="btn" disabled={!rows.length || points.length < 2}
                    onClick={() => plot([...points].sort((a, b) => (a.x - b.x) * Math.sign((numeric[1] - numeric[0]) * (marks[1].x - marks[0].x))))}>Sort by X</button>
                </div>
                <div className="trace-points" style={{ maxHeight: 280, overflow: "auto" }}>
                  {points.map((p, i) => (
                    <div key={i} className="row bench-space" style={{ paddingBlock: 4, background: editing === i ? "var(--soft)" : undefined }}>
                      <code dir="ltr" style={{ flex: 1, overflowWrap: "anywhere" }}>
                        {(rows[i] ?? [+p.x.toFixed(2), +p.y.toFixed(2)]).join(", ")}
                      </code>
                      <button type="button" translate="no" aria-label={t("Move point {number}", { number: i + 1 })} aria-pressed={editing === i}
                        onClick={() => {
                          edit(editing === i ? null : i);
                          change("Add points");
                          document.querySelector(".trace-zoom")?.scrollIntoView({ block: "center" });
                        }}><Pencil size={16} /></button>
                      <button type="button" translate="no" aria-label={t("Remove point {number}", { number: i + 1 })}
                        onClick={() => plot(points.filter((_, n) => i !== n))}><Trash2 size={16} /></button>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="muted">Your coordinates will appear here. Review the estimates before exporting.</p>
            )}
            <Field label={t("Significant digits")}>
              <select className="field" value={digits} onChange={(e) => precision(+e.target.value)}>
                {[2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15].map((n) => <option key={n}>{n}</option>)}
              </select>
            </Field>
            {series.length > 1 && <p className="muted">Exports include all series.</p>}
            <div className="row">
              <button className="btn" type="button" disabled={!ready} onClick={() => download("tsv")}>Save TSV</button>
              <button className="btn" type="button" disabled={!ready} onClick={() => download("json")}>Save JSON</button>
            </div>
          </div>
        </div>
      </div>
    </Work>
  );
}
