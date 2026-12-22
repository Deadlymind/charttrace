// Reads the numbers printed beside the marks of an axis. Letters are compared
// with the digits of many typefaces, and the result only counts when at least
// three numbers fit one even scale: a single misread digit cannot do harm.
import type { FoundAxes } from "./frame";
import { heightOf, type Region, regionsIn, widthOf } from "./regions";
import { type Area, clamp, median, type Pixels, type Point, type Side } from "./types";

/** One digit of one typeface, cut to its outline and squeezed into a small grid. */
export type Glyph = { sign: string; /** Width divided by height. */ aspect: number; cells: Float32Array };
export const cellsAcross = 10;
export const cellsDown = 14;

export type AxisNumbers = {
  /** The values at the first and at the last mark. */
  from: string;
  to: string;
  log: boolean;
  /** How many of the printed numbers agree with this scale, out of how many were legible. */
  agree: number;
  legible: number;
};

/** Squeezes the ink inside a box into the grid of a glyph, with zero mean and length one, so that two of them can be multiplied. */
export function glyphCells(area: Area, inkAt: (x: number, y: number) => number): Float32Array {
  const cells = new Float32Array(cellsAcross * cellsDown);
  const [sx, sy] = [widthOf(area) / cellsAcross, heightOf(area) / cellsDown];
  for (let row = 0; row < cellsDown; row += 1) {
    for (let column = 0; column < cellsAcross; column += 1) {
      const [left, top] = [area.left + column * sx, area.top + row * sy];
      let [sum, weight] = [0, 0];
      for (let y = Math.floor(top); y < top + sy; y += 1) {
        const tall = Math.min(top + sy, y + 1) - Math.max(top, y);
        for (let x = Math.floor(left); x < left + sx; x += 1) {
          const part = tall * (Math.min(left + sx, x + 1) - Math.max(left, x));
          sum += part * inkAt(x, y);
          weight += part;
        }
      }
      cells[row * cellsAcross + column] = weight ? sum / weight : 0;
    }
  }
  const mean = cells.reduce((sum, value) => sum + value, 0) / cells.length;
  let square = 0;
  for (let at = 0; at < cells.length; at += 1) {
    cells[at] -= mean;
    square += cells[at] ** 2;
  }
  const length = Math.sqrt(square) || 1;
  for (let at = 0; at < cells.length; at += 1) cells[at] /= length;
  return cells;
}

type Guess = { sign: string; cost: number };
type Printed = { at: number; guesses: { text: string; value: number; cost: number }[] };

/** The three most similar digits, with what each of them costs. */
function guessDigit(cells: Float32Array, aspect: number, glyphs: readonly Glyph[]): Guess[] {
  const best = new Map<string, number>();
  for (const glyph of glyphs) {
    let alike = 0;
    for (let at = 0; at < cells.length; at += 1) alike += cells[at] * glyph.cells[at];
    // The grid forgets how wide a digit was, and a 1 squeezed to the width of a 0 looks like anything.
    const cost = 1 - alike + Math.abs(Math.log(aspect / glyph.aspect)) * 0.35;
    if (cost < (best.get(glyph.sign) ?? 9)) best.set(glyph.sign, cost);
  }
  return [...best]
    .map(([sign, cost]) => ({ sign, cost }))
    .sort((a, b) => a.cost - b.cost)
    .slice(0, 3)
    .filter((guess, index, all) => index === 0 || guess.cost < all[0].cost + 0.3);
}

/** Puts the signs of one label together to the few most likely numbers. */
function readLabel(parts: readonly Region[], inkAt: (x: number, y: number) => number, glyphs: readonly Glyph[]): Printed["guesses"] {
  const tall = Math.max(...parts.map(heightOf));
  const foot = median(parts.filter((part) => heightOf(part) > tall * 0.7).map((part) => part.bottom));
  const head = foot - tall;
  let texts: { text: string; cost: number; raised: string }[] = [{ text: "", cost: 0, raised: "" }];
  for (const [index, part] of parts.entries()) {
    const height = heightOf(part);
    const width = widthOf(part);
    const middle = (part.top + part.bottom) / 2;
    let guesses: Guess[] = [];
    let raised = false;
    if (height < tall * 0.42) {
      if (width > height * 1.6 && middle < foot - tall * 0.2 && middle > head + tall * 0.2) guesses = [{ sign: "-", cost: 0.02 }];
      else if (part.top > foot - tall * 0.45 && width < tall * 0.4) guesses = [{ sign: ".", cost: 0.02 }];
      else return [];
    } else {
      // Small digits that sit high behind a 10 are its power.
      raised = index >= 2 && height < tall * 0.86 && part.bottom < foot - tall * 0.2;
      guesses = guessDigit(glyphCells(part, inkAt), width / height, glyphs);
    }
    if (!guesses.length || guesses[0].cost > 0.55) return [];
    texts = texts
      .flatMap((text) => guesses.map((guess) => (raised ? { ...text, raised: text.raised + guess.sign, cost: text.cost + guess.cost } : { ...text, text: text.text + guess.sign, cost: text.cost + guess.cost })))
      .sort((a, b) => a.cost - b.cost)
      .slice(0, 12);
  }
  return texts.flatMap(({ text, cost, raised }) => {
    if (raised) return text === "10" && /^-?\d+$/.test(raised) ? [{ text: `1e${raised}`, value: 10 ** Number(raised), cost: cost / parts.length }] : [];
    // 1.200 and 1,200 are thousands in some places and not in others: three digits behind a single point can be both.
    const plain = text.replace(/^\./, "0.");
    if (!/^-?\d+(\.\d+)*$/.test(plain)) return [];
    const readings = [plain];
    if (/^-?\d{1,3}(\.\d{3})+$/.test(plain)) readings.push(plain.replaceAll(".", ""));
    return readings.filter((one) => /^-?\d+(\.\d+)?$/.test(one)).map((one) => ({ text: one, value: Number(one), cost: cost / parts.length }));
  });
}

/** The pieces of writing beside an axis, sorted to the marks they belong to. */
function gather(pixels: Pixels, marks: readonly Point[], side: Side, frame: Area, paper: number, dark: (x: number, y: number) => number): Printed[] | null {
  void paper;
  const along = (point: Point) => (side === "x" ? point.x : point.y);
  const gaps = marks.slice(1).map((mark, index) => Math.abs(along(mark) - along(marks[index])));
  const spacing = median(gaps);
  const size = Math.min(pixels.width, pixels.height);
  const strip: Area =
    side === "x"
      ? { left: Math.max(0, Math.floor(Math.min(along(marks[0]), along(marks[marks.length - 1])) - spacing * 0.6)), right: Math.min(pixels.width, Math.ceil(Math.max(along(marks[0]), along(marks[marks.length - 1])) + spacing * 0.6)), top: Math.min(pixels.height, frame.bottom + 3), bottom: Math.min(pixels.height, Math.round(frame.bottom + size * 0.13) + 3) }
      : { left: Math.max(0, Math.round(frame.left - size * 0.24)), right: Math.max(0, frame.left - 3), top: Math.max(0, Math.floor(Math.min(along(marks[0]), along(marks[marks.length - 1])) - 20)), bottom: Math.min(pixels.height, Math.ceil(Math.max(along(marks[0]), along(marks[marks.length - 1])) + 20)) };
  if (widthOf(strip) < 6 || heightOf(strip) < 6) return null;
  const parts = regionsIn(strip, (x, y) => dark(x, y) > 0.45).filter((part) => heightOf(part) <= size * 0.075 && widthOf(part) <= size * 0.075 && part.size >= 2);
  const tall = parts.filter((part) => heightOf(part) >= 5);
  if (tall.length < 3) return null;
  const height = median(tall.map(heightOf));
  const labels: { at: number; parts: Region[] }[] = marks.map((mark) => ({ at: along(mark), parts: [] }));
  if (side === "x") {
    // The first row of writing below the axis. A tick that reaches into the strip is thinner and touches its upper edge.
    const writing = tall.filter((part) => !(part.top <= strip.top && widthOf(part) <= Math.max(3, height * 0.25)));
    if (writing.length < 3) return null;
    const first = Math.min(...writing.filter((part) => heightOf(part) > height * 0.75).map((part) => part.top));
    const floor = first + height * 1.25;
    for (const part of parts) {
      if (part.top < first - height * 0.35 || part.bottom > floor + height * 0.4 || (part.top <= strip.top && widthOf(part) <= Math.max(3, height * 0.25))) continue;
      const middle = (part.left + part.right) / 2;
      const near = labels.reduce((best, one) => (Math.abs(one.at - middle) < Math.abs(best.at - middle) ? one : best));
      if (Math.abs(near.at - middle) <= spacing * 0.55 + height) near.parts.push(part);
    }
  } else {
    for (const part of parts) {
      const middle = (part.top + part.bottom) / 2;
      const near = labels.reduce((best, one) => (Math.abs(one.at - middle) < Math.abs(best.at - middle) ? one : best));
      if (Math.abs(near.at - middle) <= height * 1.05) near.parts.push(part);
    }
    // From the axis outwards, up to the first wide gap: behind it stands the title of the axis.
    for (const label of labels) {
      const sorted = label.parts.sort((a, b) => b.right - a.right);
      const end = sorted.findIndex((part, index) => index > 0 && Math.min(...sorted.slice(0, index).map((one) => one.left)) - part.right > height * 0.85);
      if (end > 0) label.parts = sorted.slice(0, end);
    }
  }
  return labels.map(({ at, parts: own }) => ({ at, guesses: [], parts: own.sort((a, b) => a.left - b.left) })) as (Printed & { parts: Region[] })[];
}

type Law = { a: number; b: number; log: boolean; score: number; agree: number; texts: Map<number, string> };

/** Looks for the even scale that most of the labels agree with. */
export function findLaw(labels: readonly Printed[]): Law | null {
  const legible = labels.filter((label) => label.guesses.length);
  if (legible.length < 3) return null;
  let best: Law | null = null;
  for (const log of [false, true]) {
    const shape = (value: number) => (log ? Math.log10(value) : value);
    const usable = legible.map((label) => ({ at: label.at, guesses: label.guesses.filter((guess) => !log || guess.value > 0).slice(0, 8) }));
    const spacing = Math.abs(usable[usable.length - 1].at - usable[0].at) / Math.max(1, usable.length - 1);
    for (let i = 0; i < usable.length; i += 1) {
      for (let j = i + 1; j < usable.length; j += 1) {
        for (const one of usable[i].guesses) {
          for (const two of usable[j].guesses) {
            const b = (shape(two.value) - shape(one.value)) / (usable[j].at - usable[i].at);
            if (!b || !Number.isFinite(b)) continue;
            const step = Math.abs(b) * spacing;
            // Logarithmic axes go up by tens, sometimes by twos, threes or fives, and not by any other factor.
            if (log && !(step > 0.9 && Math.abs(step - Math.round(step)) < 0.05) && ![0.301, 0.5, 0.699].some((one) => Math.abs(step - one) < 0.03)) continue;
            const a = shape(one.value) - b * usable[i].at;
            let score = 0;
            let agree = 0;
            let sure = 0;
            const texts = new Map<number, string>();
            for (const label of usable) {
              const wanted = a + b * label.at;
              const fitting = label.guesses.find((guess) => {
                // Printed numbers are rounded: half of their last digit is allowed.
                const digits = guess.text.split(".")[1]?.length ?? 0;
                const room = log ? 0.04 : Math.min(step * 0.12, Math.max(0.5 * 10 ** -digits, 1e-9) + step * 0.03);
                return Math.abs(shape(guess.value) - wanted) <= room;
              });
              if (!fitting) continue;
              agree += 1;
              if (fitting.cost <= label.guesses[0].cost + 0.02) sure += 1;
              score += 1 - fitting.cost;
              texts.set(label.at, fitting.text);
            }
            // Between two scales that fit equally well, the plain one is right.
            if (log) score -= 0.3;
            if (agree >= 3 && sure >= agree * 0.6 && score > (best?.score ?? 0) + 1e-9) best = { a, b, log, score, agree, texts };
          }
        }
      }
    }
  }
  return best && best.agree >= Math.max(3, Math.ceil(legible.length * 0.7)) ? best : null;
}

/** Writes a value of the scale the way the other labels are written. */
function valueText(law: Law, at: number): string {
  const printed = law.texts.get(at);
  if (printed !== undefined) return printed.replace(/^(-?)0+(?=\d)/, "$1");
  const digits = Math.max(0, ...[...law.texts.values()].map((text) => text.split(".")[1]?.length ?? 0));
  const value = law.a + law.b * at;
  return String(law.log ? Number((10 ** value).toPrecision(2)) : Number(value.toFixed(digits)) + 0);
}

/** Reads the numbers of both axes. An axis is null when they are not legible beyond doubt. */
export function readNumbers(pixels: Pixels, axes: FoundAxes, glyphs: readonly Glyph[]): { x: AxisNumbers | null; y: AxisNumbers | null } {
  const { data, width, height } = pixels;
  // Darkness from the paper to the darkest writing, or from a dark ground to the lightest.
  const counts = new Uint32Array(256);
  const shade = (x: number, y: number) => {
    const at = (y * width + x) * 4;
    return (data[at] * 77 + data[at + 1] * 150 + data[at + 2] * 29) >> 8;
  };
  for (let y = 0; y < height; y += 2) for (let x = 0; x < width; x += 2) counts[shade(x, y)] += 1;
  const paper = counts.reduce((best, count, index) => (count > counts[best] ? index : best), 0);
  const side = (which: Side): AxisNumbers | null => {
    const marks = axes.marks[which];
    if (marks.length < 3 || !glyphs.length) return null;
    const strip = which === "x" ? { left: axes.frame.left, right: axes.frame.right, top: Math.min(height, axes.frame.bottom + 4), bottom: Math.min(height, axes.frame.bottom + Math.round(height * 0.12)) } : { left: Math.max(0, axes.frame.left - Math.round(width * 0.12)), right: Math.max(0, axes.frame.left - 4), top: axes.frame.top, bottom: axes.frame.bottom };
    let far = 0;
    for (let y = strip.top; y < strip.bottom; y += 1) for (let x = strip.left; x < strip.right; x += 1) far = Math.max(far, Math.abs(shade(x, y) - paper));
    if (far < 40) return null;
    const dark = (x: number, y: number) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : clamp(Math.abs(shade(x, y) - paper) / far, 0, 1));
    const labels = gather(pixels, marks, which, axes.frame, paper, dark) as (Printed & { parts: Region[] })[] | null;
    if (!labels) return null;
    for (const label of labels) if (label.parts.length && label.parts.length <= 9) label.guesses = readLabel(label.parts, dark, glyphs);
    const law = findLaw(labels);
    if (!law) return null;
    return { from: valueText(law, labels[0].at), to: valueText(law, labels[labels.length - 1].at), log: law.log, agree: law.agree, legible: labels.filter((label) => label.guesses.length).length };
  };
  return { x: side("x"), y: side("y") };
}
