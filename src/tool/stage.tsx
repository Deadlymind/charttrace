import { useEffect, useRef, useState } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { convert, inImage, type Point } from "./math";
import { Field, range } from "./ui";

export const colours = ["#e55217", "#2c5bd7", "#a625ae", "#00765c", "#b92f6f", "#6044b7"];
const pixelInstructions =
  "Use the arrow keys to move one pixel. Hold Shift and press an arrow key to move ten pixels. Press Enter to select the pixel.";

type Props = {
  image: HTMLCanvasElement;
  mode: string;
  marks: Point[];
  keys: string[];
  pick: number;
  sets: Point[][];
  active: number;
  editing: number | null;
  labels: number[];
  logs: boolean[];
  digits: number;
  tap: (point: Point) => void;
};

export default function Stage({
  image, mode, marks, keys, pick, sets, active, editing, labels, logs, digits, tap,
}: Props) {
  useLocale();
  const ref = useRef<HTMLCanvasElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const { width, height } = image;
  const [zoom, setZoom] = useState(1);
  const [cursor, move] = useState({ x: String(Math.min(50, width - 1)), y: String(Math.min(50, height - 1)) });
  const [hover, show] = useState<Point>();
  const [keyboard, focus] = useState(false);
  const pixel = {
    x: cursor.x.trim() ? Number(cursor.x) : NaN,
    y: cursor.y.trim() ? Number(cursor.y) : NaN,
  };
  const valid = inImage(pixel, width, height);
  const position = keyboard && valid ? pixel : hover;
  let reading = "";
  if (position && marks.length === 4) {
    try {
      reading = convert(position, marks, labels, logs, digits).join(", ");
    } catch {
      // Axis validation is presented in the references panel.
    }
  }

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const g = c.getContext("2d")!;
    g.clearRect(0, 0, width, height);
    g.drawImage(image, 0, 0);
    const r = Math.max(0.65, width / (145 * zoom));
    function dot(p: Point, col: string, size: number) {
      g.beginPath();
      g.arc(p.x, p.y, size, 0, Math.PI * 2);
      g.fillStyle = col;
      g.fill();
      g.lineWidth = r / 4;
      g.strokeStyle = "#fff";
      g.stroke();
    }
    sets.forEach((points, index) => {
      g.globalAlpha = active === index ? 1 : 0.5;
      points.forEach((p, i) => {
        if (active === index && editing === i) dot(p, "#131b27", 2 * r);
        dot(p, colours[index], r * (points.length > 50 ? 0.68 : 1));
      });
    });
    g.globalAlpha = 1;
    if (mode === "Calibrate")
      marks.forEach((m, i) => {
        if (!m) return;
        dot(m, i === pick ? "#f75a25" : "#3546c4", r * 1.3);
        g.font = "bold " + r * 2.7 + "px Arial";
        g.fillStyle = "#3546c4";
        g.fillText(keys[i], range(m.x + r * 1.5, 0, width - r * 4), range(m.y + (i > 1 ? -2 : 3) * r, 3 * r, height - 1));
      });
  }, [image, width, height, mode, marks, keys, pick, sets, active, editing, zoom]);

  function resize(next: number) {
    const v = viewport.current;
    if (!v) return;
    const x = (v.scrollLeft + v.clientWidth / 2) / v.scrollWidth;
    const y = (v.scrollTop + v.clientHeight / 2) / v.scrollHeight;
    setZoom(next);
    requestAnimationFrame(() => {
      v.scrollLeft = v.scrollWidth * x - v.clientWidth / 2;
      v.scrollTop = v.scrollHeight * y - v.clientHeight / 2;
    });
  }

  function locate(canvas: HTMLCanvasElement, x: number, y: number) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: range((x - rect.left) * width / rect.width, 0, width - 1),
      y: range((y - rect.top) * height / rect.height, 0, height - 1),
    };
  }

  return (
    <>
      <div className="row bench-space trace-zoom">
        <div className="row">
          <button type="button" className="btn" aria-label="Zoom out" disabled={zoom === 1} onClick={() => resize(zoom - 1)}><ZoomOut size={16} /></button>
          <button type="button" className="btn" title="Reset zoom" onClick={() => resize(1)}>{zoom * 100}%</button>
          <button type="button" className="btn" aria-label="Zoom in" disabled={zoom === 5} onClick={() => resize(zoom + 1)}><ZoomIn size={16} /></button>
        </div>
        <code dir="ltr" style={{ overflowWrap: "anywhere" }}>
          {reading ? "X, Y · " + reading : "X, Y · —"}
        </code>
      </div>
      <div className="trace-viewport" ref={viewport} dir="ltr"
        style={{ maxHeight: "66svh", overflow: "auto", borderRadius: 8, border: "1px solid var(--line)" }}>
        <div style={{ width: zoom * 100 + "%", position: "relative" }}>
          <canvas
            translate="no"
            aria-label={t("Click to trace or use the pixel controls below")}
            aria-description={t(pixelInstructions)}
            tabIndex={0}
            ref={ref}
            width={width}
            height={height}
            style={{ display: "block", width: "100%", maxWidth: "none", height: "auto", background: "white", cursor: "crosshair", outlineOffset: -3 }}
            onPointerMove={(e) => {
              focus(false);
              show(locate(e.currentTarget, e.clientX, e.clientY));
            }}
            onPointerLeave={() => show(undefined)}
            onFocus={(e) => focus(e.currentTarget.matches(":focus-visible"))}
            onBlur={() => focus(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                if (valid && !e.repeat) tap(pixel);
                return;
              }
              if (!e.key.startsWith("Arrow")) return;
              e.preventDefault();
              const delta = e.shiftKey ? 10 : 1;
              const x = range((valid ? pixel.x : 0) + delta * (e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0), 0, width - 1);
              const y = range((valid ? pixel.y : 0) + delta * (e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0), 0, height - 1);
              focus(true);
              move({ x: String(x), y: String(y) });
              const v = viewport.current;
              if (v) {
                const left = x * v.scrollWidth / width, top = y * v.scrollHeight / height;
                if (left < v.scrollLeft || left > v.scrollLeft + v.clientWidth) v.scrollLeft = left - v.clientWidth / 2;
                if (top < v.scrollTop || top > v.scrollTop + v.clientHeight) v.scrollTop = top - v.clientHeight / 2;
              }
            }}
            onClick={(e) => {
              const p = locate(e.currentTarget, e.clientX, e.clientY);
              move({ x: String(+p.x.toFixed(3)), y: String(+p.y.toFixed(3)) });
              tap(p);
            }}
          />
          {keyboard && valid && (
            <span aria-hidden="true" style={{
              position: "absolute", left: pixel.x / width * 100 + "%", top: pixel.y / height * 100 + "%",
              transform: "translate(-50%, -50%)", borderRadius: "50%", width: 16, height: 16,
              border: "2px solid #222", outline: "2px solid white", pointerEvents: "none",
            }} />
          )}
        </div>
      </div>
      <details>
        <summary>Enter a pixel position</summary>
        <p className="muted" translate="no">{t(pixelInstructions)}</p>
        <div className="row" style={{ marginTop: 10 }}>
          {(["x", "y"] as const).map((k) => (
            <Field key={k} label={k.toUpperCase()}>
              <input className="field" type="number" min="0" max={k === "x" ? width - 1 : height - 1} step="any"
                style={{ width: 90 }} value={cursor[k]} onChange={(e) => move({ ...cursor, [k]: e.target.value })} />
            </Field>
          ))}
          <button className="btn" type="button" disabled={!valid} onClick={() => tap(pixel)}>Select pixel</button>
        </div>
        {!valid && (
          <p role="alert" translate="no">
            {t("Enter X from 0 to {maxX} and Y from 0 to {maxY}.", {
              maxX: width - 1,
              maxY: height - 1,
            })}
          </p>
        )}
      </details>
    </>
  );
}
