"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { Trash2, Undo2 } from "lucide-react";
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
import { convert, trace, type Point } from "./math";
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
export default function ChartTrace() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [image, set] = useState<HTMLCanvasElement>(),
    [name, title] = useState("Sample series"),
    [mode, change] = useState("Add points"),
    [points, plot] = useState<Point[]>([]),
    [marks, mark] = useState(initial),
    [labels, label] = useState(values),
    [logs, log] = useState([false, false]),
    [pick, select] = useState(0),
    [tolerance, tune] = useState(38),
    [stride, step] = useState(12),
    [error, tell] = useState("");
  function reset() {
    set(sample());
    title("Sample series");
    plot([]);
    mark(initial);
    label(values);
    log([false, false]);
    change("Add points");
    select(0);
    tell("");
  }
  useEffect(() => {
    set(sample());
  }, []);
  async function open(f: File) {
    try {
      const canvas = await imageFile(f);
      set(canvas);
      title(f.name);
      plot([]);
      mark([]);
      label(["0", "10", "0", "10"]);
      select(0);
      log([false, false]);
      change("Calibrate");
      tell("");
    } catch (e) {
      tell(describe(e));
    }
  }
  const result = useMemo(() => {
    try {
      if (marks.length !== 4)
        return { rows: [], message: "Select all four axis references first." };
      const numeric = labels.map((s) => (s.trim() ? Number(s) : NaN));
      const map = (p: Point) => convert(p, marks, numeric, logs);
      map(marks[0]);
      return { rows: points.map(map), message: "" };
    } catch (e) {
      return { rows: [], message: describe(e) };
    }
  }, [labels, marks, logs, points]);
  useEffect(() => {
    const c = ref.current;
    if (!image || !c) return;
    c.width = image.width;
    c.height = image.height;
    const g = c.getContext("2d")!;
    g.drawImage(image, 0, 0);
    const r = Math.max(1.5, image.width / 145);
    function dot(p: Point, col: string, size: number) {
      g.beginPath();
      g.arc(p.x, p.y, size, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
      g.lineWidth = r / 4;
      g.strokeStyle = "#fff";
      g.stroke();
    }
    if (mode === "Calibrate")
      marks.forEach((m, i) => {
        dot(m, i === pick ? "#f75a25" : "#3546c4", r * 1.3);
        g.font = "bold " + r * 2.7 + "px Arial";
        g.fillStyle = "#3546c4";
        g.fillText(keys[i], m.x + r * 1.5, m.y + (i > 1 ? -2 : 3) * r);
      });
    points.forEach((p) =>
      dot(p, "#f05e27", r * (points.length > 50 ? 0.68 : 1)),
    );
  }, [image, mode, marks, points, pick]);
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
    if (mode === "By colour" && image) {
      const { width: w, height: h } = image;
      const found = trace(
        image.getContext("2d")!.getImageData(0, 0, w, h).data,
        w,
        h,
        p,
        tolerance,
        stride,
      );
      if (!found.length) {
        tell(
          "No line found. Click a solid section of the stroke or adjust the tolerance.",
        );
        return;
      }
      plot(found);
      return;
    }
    plot([...points, p]);
  }
  const [cursor, move] = useState({ x: 50, y: 50 });
  return (
    <Work
      title="Digitize a chart"
      subtitle="Recover approximate X and Y values from a picture of a graph."
      actions={
        <>
          <UploadFile accept={images} label="Open chart" onFile={open} />
          <Save
            disabled={!result.rows.length}
            onClick={() =>
              save(
                ["x,y", ...result.rows.map((r) => r.join(","))].join("\r\n"),
                "charttrace.csv",
                "text/csv",
              )
            }
          >
            Save CSV
          </Save>
        </>
      }
      error={error}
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
                  select(Math.min(marks.length, 3));
                  change(v);
                }}
                items={["Calibrate", "Add points", "By colour"]}
              />
              <button
                type="button"
                className="btn"
                disabled={!points.length}
                onClick={() => plot(points.slice(0, -1))}
              >
                <Undo2 size={15} />
                Undo point
              </button>
            </div>
            <p className="bench-tip">
              {mode === "Calibrate"
                ? "Select " +
                  keys[pick] +
                  " on the " +
                  (pick < 2 ? "horizontal" : "vertical") +
                  " axis. Enter the matching value in Axis references."
                : mode === "Add points"
                  ? "Click along the line to add points. The sample axes are already calibrated."
                  : "Click the colour of one line to replace your points. Only use a colour that belongs to one series."}
            </p>
            {mode === "By colour" && (
              <div className="bench-duo">
                <Field label={"Colour tolerance · " + tolerance}>
                  <input
                    type="range"
                    min="1"
                    max="140"
                    value={tolerance}
                    onChange={(e) => tune(+e.target.value)}
                  />
                </Field>
                <Field label={"Sample every " + stride + " px"}>
                  <input
                    type="range"
                    min="1"
                    max="100"
                    value={stride}
                    onChange={(e) => step(+e.target.value)}
                  />
                </Field>
              </div>
            )}
            <canvas
              aria-label="Click to trace or use the pixel controls below"
              ref={ref}
              style={{
                width: "100%",
                maxHeight: "66vh",
                objectFit: "fill",
                cursor: "crosshair",
                borderRadius: 8,
                border: "1px solid var(--line)",
              }}
              onClick={(e) => {
                const c = e.currentTarget,
                  r = c.getBoundingClientRect();
                tap({
                  x: ((e.clientX - r.left) * c.width) / r.width,
                  y: ((e.clientY - r.top) * c.height) / r.height,
                });
              }}
            />
            <div className="row bench-space">
              <span className="muted" style={{ overflowWrap: "anywhere" }}>
                {name}
              </span>
              <code>
                {image?.width} × {image?.height} px
              </code>
            </div>
            <details>
              <summary>Enter a pixel position</summary>
              <div className="row" style={{ marginTop: 10 }}>
                {(["x", "y"] as const).map((k) => (
                  <Field key={k} label={k.toUpperCase()}>
                    <input
                      className="field"
                      type="number"
                      style={{ width: 90 }}
                      value={cursor[k]}
                      onChange={(e) =>
                        move({ ...cursor, [k]: +e.target.value })
                      }
                    />
                  </Field>
                ))}
                <button
                  className="btn"
                  type="button"
                  onClick={() => tap(cursor)}
                >
                  Select pixel
                </button>
              </div>
            </details>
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
                        keys[n] +
                        (mode === "Calibrate" && pick === n
                          ? " · pick now"
                          : marks[n]
                            ? " ✓"
                            : "")
                      }
                      key={n}
                    >
                      <input
                        type="number"
                        className="field"
                        value={labels[n]}
                        onChange={(e) =>
                          label(
                            labels.map((v, j) =>
                              n === j ? e.target.value : v,
                            ),
                          )
                        }
                      />
                    </Field>
                  ))}
                </div>
                <label>
                  <input
                    type="checkbox"
                    checked={logs[i / 2]}
                    onChange={(e) =>
                      log(
                        logs.map((v, j) =>
                          j === i / 2 ? e.target.checked : v,
                        ),
                      )
                    }
                  />{" "}
                  Logarithmic {i ? "Y" : "X"} axis
                </label>
              </div>
            ))}
            {result.message && (
              <p role="status" className="muted">
                {result.message}
              </p>
            )}
          </div>
          <div className="panel stack">
            <div className="row bench-space">
              <h2>Data · {points.length}</h2>
              <button
                type="button"
                className="btn"
                disabled={!points.length}
                onClick={() => plot([])}
              >
                Clear
              </button>
            </div>
            {result.rows.length ? (
              <div style={{ maxHeight: 280, overflow: "auto" }}>
                {result.rows.map(([x, y], i) => (
                  <div
                    key={i}
                    className="row bench-space"
                    style={{ paddingBlock: 4 }}
                  >
                    <code>{x}</code>
                    <code>{y}</code>
                    <button
                      type="button"
                      aria-label={"Remove point " + (i + 1)}
                      onClick={() => plot(points.filter((_, n) => i !== n))}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="muted">
                Your coordinates will appear here. Review the estimates before
                exporting.
              </p>
            )}
          </div>
        </div>
      </div>
    </Work>
  );
}
