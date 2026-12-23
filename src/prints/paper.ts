// The tools of an old print shop, on a canvas: aged paper, engraved lines and
// lettering. Everything comes from a fixed row of "random" numbers, so that a
// print looks the same every time.
import { chance } from "@/engine/drawing";
import type { Point } from "@/engine/types";

export type Pen = CanvasRenderingContext2D;

/** A sheet of paper that has seen some years: fibres, spots, a browned edge. `age` runs from 0 to 1. */
export function layPaper(pen: Pen, width: number, height: number, colour: string, age: number, seed: number): void {
  const next = chance(seed);
  pen.fillStyle = colour;
  pen.fillRect(0, 0, width, height);
  // Fibres in the pulp.
  pen.lineWidth = 0.5;
  for (let index = 0; index < (width * height) / 260; index += 1) {
    const [x, y, turn] = [next() * width, next() * height, next() * Math.PI];
    const long = 2 + next() * 7;
    pen.strokeStyle = next() > 0.5 ? "rgb(255 250 235 / 0.16)" : `rgb(96 66 30 / ${0.05 + age * 0.05})`;
    pen.beginPath();
    pen.moveTo(x, y);
    pen.lineTo(x + Math.cos(turn) * long, y + Math.sin(turn) * long);
    pen.stroke();
  }
  // Brown spots, most of them near the edges, where the damp got in.
  for (let index = 0; index < age * 46; index += 1) {
    const edge = next() > 0.35;
    const x = edge && next() > 0.5 ? (next() > 0.5 ? width - next() * 60 : next() * 60) : next() * width;
    const y = edge ? (next() > 0.5 ? height - next() * 46 : next() * 46) : next() * height;
    const size = 0.8 + next() ** 3 * 9;
    pen.fillStyle = `rgb(140 88 34 / ${0.05 + next() * 0.09})`;
    for (let ring = 0; ring < 3; ring += 1) {
      pen.beginPath();
      pen.ellipse(x, y, size * (1 - ring * 0.25), size * (0.8 - ring * 0.2), next() * 3, 0, Math.PI * 2);
      pen.fill();
    }
  }
  // The edge has browned the most.
  for (let step = 0; step < 14; step += 1) {
    pen.strokeStyle = `rgb(120 78 30 / ${(1 - step / 14) ** 2 * 0.1 * age})`;
    pen.lineWidth = 2;
    pen.strokeRect(step * 1.6, step * 1.6, width - step * 3.2, height - step * 3.2);
  }
}

/** The mark of a fold: a light line with a shadow beside it. */
export function fold(pen: Pen, x: number, height: number): void {
  pen.fillStyle = "rgb(255 250 235 / 0.35)";
  pen.fillRect(x, 0, 1, height);
  pen.fillStyle = "rgb(96 66 30 / 0.13)";
  pen.fillRect(x + 1, 0, 1.2, height);
}

/** A straight rule, sharp to the pixel. */
export function rule(pen: Pen, x1: number, y1: number, x2: number, y2: number, width: number, colour: string): void {
  pen.strokeStyle = colour;
  pen.lineWidth = width;
  pen.lineCap = "butt";
  pen.beginPath();
  pen.moveTo(x1, y1);
  pen.lineTo(x2, y2);
  pen.stroke();
}

/** A line through points as a steady hand would draw it: `shake` pixels off at most. */
export function draw(pen: Pen, points: readonly Point[], width: number, colour: string, shake = 0, seed = 1): void {
  const next = chance(seed);
  pen.strokeStyle = colour;
  pen.lineWidth = width;
  pen.lineJoin = "round";
  pen.lineCap = "round";
  pen.beginPath();
  points.forEach((point, index) => {
    if (!index) {
      pen.moveTo(point.x, point.y);
      return;
    }
    const before = points[index - 1];
    const pieces = shake ? Math.max(1, Math.round(Math.hypot(point.x - before.x, point.y - before.y) / 9)) : 1;
    for (let piece = 1; piece <= pieces; piece += 1) {
      const part = piece / pieces;
      const off = piece === pieces ? 0 : (next() - 0.5) * 2 * shake;
      pen.lineTo(before.x + (point.x - before.x) * part, before.y + (point.y - before.y) * part + off);
    }
  });
  pen.stroke();
}

export type Lettering = { size: number; colour: string; style?: string; align?: CanvasTextAlign; face?: "display" | "text" | "typewriter"; width?: number };

// "Loadout Script" holds the Arabic, Hindi and Bengali letters of the site, see language.css.
const faces = { display: ["--font-display", "'Loadout Script', Georgia, serif"], text: ["--font-text", "'Loadout Script', Arial, sans-serif"], typewriter: ["", "'Courier New', 'Liberation Mono', 'Loadout Script', monospace"] } as const;

/** The font of the page, by its real name, for use on a canvas. */
export function fontOf(face: keyof typeof faces, size: number, style = ""): string {
  const [variable, spare] = faces[face];
  const own = variable ? getComputedStyle(document.documentElement).getPropertyValue(variable).trim() : "";
  return `${style} ${size}px ${own ? `${own}, ` : ""}${spare}`.trim();
}

/** Letters of the scripts that run from right to left. */
const rightToLeft = /[\u0590-\u08ff]/;

/** Writes a line of text. It is set smaller when it does not fit, as a printer would. */
export function letter(pen: Pen, text: string, x: number, y: number, { size, colour, style = "", align = "left", face = "display", width }: Lettering): void {
  pen.fillStyle = colour;
  // A canvas that is not on the page knows neither its language nor its direction.
  Object.assign(pen, { lang: document.documentElement.lang });
  pen.direction = rightToLeft.test(text) ? "rtl" : "ltr";
  pen.textAlign = align;
  pen.textBaseline = "alphabetic";
  pen.font = fontOf(face, size, style);
  if (width) {
    const wide = pen.measureText(text).width;
    if (wide > width) pen.font = fontOf(face, (size * width) / wide, style);
  }
  pen.fillText(text, x, y);
}

/** A rubber stamp, pressed on a little crooked and not quite evenly. */
export function stamp(pen: Pen, lines: readonly string[], x: number, y: number, width: number, turn: number, colour: string, seed: number): void {
  const next = chance(seed);
  pen.save();
  pen.translate(x, y);
  pen.rotate(turn);
  pen.globalAlpha = 0.62;
  pen.strokeStyle = colour;
  pen.lineWidth = 1.6;
  const height = lines.length * 14 + 10;
  pen.strokeRect(-width / 2, -height / 2, width, height);
  lines.forEach((line, index) => {
    letter(pen, line, 0, -height / 2 + 17 + index * 14, { size: index ? 10.5 : 12, colour, align: "center", style: index ? "500" : "700", face: "text", width: width - 12 });
  });
  pen.globalAlpha = 1;
  // Where the rubber did not touch the paper.
  pen.fillStyle = "rgb(233 216 172 / 0.75)";
  for (let index = 0; index < 34; index += 1) {
    pen.beginPath();
    pen.arc((next() - 0.5) * width, (next() - 0.5) * height, 0.4 + next() * 0.9, 0, Math.PI * 2);
    pen.fill();
  }
  pen.restore();
}
