// Draws a smooth law through the points: a straight line, a polynomial or an
// exponential, by least squares, with its equation and how well it explains them.
export type FitKind = "line" | "polynomial" | "exponential" | "power" | "logarithm";
export type Fit = {
  kind: FitKind;
  /** Degree of the polynomial, 1 for a line. */
  degree: number;
  /** For line and polynomial: c₀ + c₁t + c₂t² … Otherwise [a, b] of a·e^(bt), a·x^b or a + b·ln x. */
  terms: number[];
  /** t = x − from. Zero, unless x is far from zero, as years are: their equation would be all noughts. */
  from: number;
  /** The share of the ups and downs that the curve explains: 1 is all of them. */
  r2: number;
  /** The usual distance of a point from the curve, in units of Y. */
  error: number;
  at: (x: number) => number;
};
export type FitProblem = "few" | "same" | "positive" | "positive-x" | "none";
type Pair = readonly [x: number, y: number];

/** Solves a small system of equations. Null when it has no single answer. */
function solve(matrix: number[][], right: number[]): number[] | null {
  const size = right.length;
  const rows = matrix.map((row, index) => [...row, right[index]]);
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) if (Math.abs(rows[row][column]) > Math.abs(rows[pivot][column])) pivot = row;
    if (Math.abs(rows[pivot][column]) < 1e-13) return null;
    [rows[column], rows[pivot]] = [rows[pivot], rows[column]];
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const factor = rows[row][column] / rows[column][column];
      for (let at = column; at <= size; at += 1) rows[row][at] -= factor * rows[column][at];
    }
  }
  return rows.map((row, index) => row[size] / row[index]);
}

/** Least squares for a sum of known shapes. */
function weigh(shapes: number[][], values: readonly number[]): number[] | null {
  const matrix = shapes.map((a) => shapes.map((b) => a.reduce((sum, value, index) => sum + value * b[index], 0)));
  const right = shapes.map((a) => a.reduce((sum, value, index) => sum + value * values[index], 0));
  return solve(matrix, right);
}

function judge(pairs: readonly Pair[], at: (x: number) => number, terms: number): { r2: number; error: number } {
  const mean = pairs.reduce((sum, [, y]) => sum + y, 0) / pairs.length;
  let [rest, all] = [0, 0];
  for (const [x, y] of pairs) {
    rest += (y - at(x)) ** 2;
    all += (y - mean) ** 2;
  }
  return { r2: all ? Math.max(0, 1 - rest / all) : 1, error: Math.sqrt(rest / Math.max(1, pairs.length - terms)) };
}

/** Multiplies out c₀ + c₁t + c₂t² … with t = (x − middle) / half, so that the equation can be written in x. */
function expand(terms: readonly number[], middle: number, half: number): number[] {
  let result = [0];
  for (let index = terms.length - 1; index >= 0; index -= 1) {
    const next = new Array<number>(result.length + 1).fill(0);
    result.forEach((value, power) => {
      next[power] -= (value * middle) / half;
      next[power + 1] += value / half;
    });
    next[0] += terms[index];
    result = next;
  }
  return result.slice(0, terms.length);
}

/** Where to count x from: zero, or a round number just below the first point when that is far away. */
function origin(low: number, high: number): number {
  const range = high - low;
  if (low <= 0 ? high > -5 * range : low < 5 * range) return 0;
  const step = 10 ** Math.floor(Math.log10(range)) / 10;
  return Number((Math.floor(low / step + 1e-6) * step).toPrecision(12));
}

/** Fits one kind of curve. On a logarithmic Y axis the exponential is judged the way the eye sees it there. */
export function fitCurve(points: readonly Pair[], kind: FitKind, degree = 2, logY = false): Fit | FitProblem {
  const pairs = points.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const terms = kind === "polynomial" ? degree + 1 : 2;
  if (pairs.length < terms) return "few";
  const xs = pairs.map(([x]) => x);
  const ys = pairs.map(([, y]) => y);
  const [low, high] = [Math.min(...xs), Math.max(...xs)];
  if (low === high || new Set(xs).size < terms) return "same";
  const from = kind === "power" || kind === "logarithm" ? 0 : origin(low, high);
  if (kind === "line" || kind === "polynomial") {
    // Years as x would drown everything else in their own powers. Scaled to −1…1 they behave.
    const middle = (low + high) / 2;
    const half = (high - low) / 2;
    const scaled = xs.map((x) => (x - middle) / half);
    const found = weigh(Array.from({ length: terms }, (_, power) => scaled.map((t) => t ** power)), ys);
    if (!found) return "none";
    const at = (x: number) => found.reduceRight((sum, value) => sum * ((x - middle) / half) + value, 0);
    return { kind, degree: terms - 1, terms: expand(found, middle - from, half), from, at, ...judge(pairs, at, terms) };
  }
  if (kind === "logarithm") {
    if (low <= 0) return "positive-x";
    const found = weigh([xs.map(() => 1), xs.map(Math.log)], ys);
    if (!found) return "none";
    const at = (x: number) => found[0] + found[1] * Math.log(x);
    return { kind, degree: 1, terms: found, from, at, ...judge(pairs, at, 2) };
  }
  if (ys.some((y) => y <= 0)) return "positive";
  if (kind === "power" && low <= 0) return "positive-x";
  const shape = kind === "power" ? Math.log : (x: number) => x;
  const middle = kind === "power" ? 0 : (low + high) / 2;
  const us = xs.map((x) => shape(x) - middle);
  const start = weigh([us.map(() => 1), us], ys.map(Math.log));
  if (!start) return "none";
  let [a, b] = [Math.exp(start[0]), start[1]];
  if (!logY) {
    // The logarithm gives small values too much weight. A few steps of correction weigh all points alike.
    let best = Number.POSITIVE_INFINITY;
    for (let round = 0; round < 40; round += 1) {
      const e = us.map((u) => Math.exp(b * u));
      const rest = ys.map((y, index) => y - a * e[index]);
      const size = rest.reduce((sum, one) => sum + one * one, 0);
      if (!Number.isFinite(size) || size > best * (1 + 1e-12)) break;
      const step = weigh([e, e.map((value, index) => a * us[index] * value)], rest);
      if (!step || best - size < size * 1e-14) break;
      best = size;
      let [na, nb, factor] = [a + step[0], b + step[1], 1];
      const sizeAt = (one: number, two: number) => ys.reduce((sum, y, index) => sum + (y - one * Math.exp(two * us[index])) ** 2, 0);
      while (factor > 1e-4 && !(sizeAt(na, nb) <= size)) {
        factor /= 2;
        [na, nb] = [a + step[0] * factor, b + step[1] * factor];
      }
      if (factor <= 1e-4) break;
      [a, b] = [na, nb];
    }
  }
  const front = a * Math.exp(-b * (middle - (kind === "power" ? 0 : from)));
  const at = kind === "power" ? (x: number) => a * x ** b : (x: number) => a * Math.exp(b * (x - middle));
  const quality = logY
    ? judge(
        pairs.map(([x, y]) => [x, Math.log(y)] as const),
        (x) => Math.log(at(x)),
        2,
      )
    : judge(pairs, at, 2);
  return { kind, degree: 1, terms: [front, b], from, at, r2: quality.r2, error: logY ? judge(pairs, at, 2).error : quality.error };
}

const raised = ["", "", "²", "³", "⁴", "⁵", "⁶"];
const superscript = (value: number) => String(value).replace(/./g, (digit) => ({ "-": "⁻" })[digit] ?? "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(digit)]);

/** A number for an equation: four digits, large and small ones with a power of ten. */
export function inWords(value: number): string {
  if (value === 0) return "0";
  const size = Math.abs(value);
  if (size >= 1e6 || size < 1e-3) {
    const power = Math.floor(Math.log10(size));
    return `${Number((value / 10 ** power).toPrecision(4))} × 10${superscript(power)}`.replace("-", "−");
  }
  return String(Number(value.toPrecision(4))).replace("-", "−");
}

/** The equation as people write it: y = 2.1x² − 0.4x + 12. With years on the axis: y = 3t + 7, t = x − 1894. */
export function equation({ kind, terms, from }: Fit): string {
  const [a, b] = terms;
  const x = from ? "t" : "x";
  const note = from ? `, t = x ${from < 0 ? "+" : "−"} ${inWords(Math.abs(from))}` : "";
  if (kind === "exponential") return `y = ${inWords(a)} · e^(${inWords(b)}${x})${note}`;
  if (kind === "power") return `y = ${inWords(a)} · x^${inWords(b)}`;
  if (kind === "logarithm") return `y = ${inWords(a)} ${b < 0 ? "−" : "+"} ${inWords(Math.abs(b))} · ln x`;
  const parts = terms
    .map((value, power) => ({ value, power }))
    .reverse()
    .filter(({ value, power }) => value !== 0 || (power === 0 && terms.every((term) => term === 0)));
  return `y = ${parts
    .map(({ value, power }, index) => {
      const factor = inWords(Math.abs(value));
      const size = power ? `${factor === "1" ? "" : factor}${x}${raised[power]}` : factor;
      return index ? `${value < 0 ? "−" : "+"} ${size}` : `${value < 0 ? "−" : ""}${size}`;
    })
    .join(" ")}${note}`;
}

/** The same equation for a spreadsheet, with x taken from a cell and all digits that matter. */
export function formula({ kind, terms, from }: Fit, cell = "A2"): string {
  const [a, b, ...more] = terms.map((value) => Number(value.toPrecision(14)));
  const x = from ? `(${cell}-${from})`.replace("--", "+") : cell;
  if (kind === "exponential") return `=${a}*EXP(${b}*${x})`;
  if (kind === "power") return `=${a}*${cell}^${b}`;
  if (kind === "logarithm") return `=${a}+${b}*LN(${cell})`.replace("+-", "-");
  return `=${[`${a}`, `${b}*${x}`, ...more.map((value, index) => `${value}*${x}^${index + 2}`)].join("+")}`.replaceAll("+-", "-");
}
