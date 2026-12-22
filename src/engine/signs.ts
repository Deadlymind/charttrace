// Tells printed signs apart by their shape and puts them together to numbers.
import { heightOf, widthOf } from "./regions";
import { type Area, median } from "./types";

/** One sign of one typeface, cut to its outline and squeezed into a small grid. */
export type Glyph = { sign: string; /** Width divided by height. */ aspect: number; cells: Float32Array };
/**
 * Everything that can stand in a number, apart from points, commas and minus
 * signs, which are known by their place. And some letters that look like
 * figures: Q1 is no 61.
 */
export const signs = "0123456789%$€£kKMBQGCDSZTUHAE";
const letters = /[QGCDSZTUHAE]/;
const factors: Record<string, number> = { k: 1e3, K: 1e3, M: 1e6, B: 1e9 };
const cellsAcross = 10;
const cellsDown = 14;

/** What a word may say. */
export type Guess = {
  /** The number as it would be typed: 14000 for "14,000" and for "14k". */
  text: string;
  value: number;
  /** Half of its last printed digit: printed numbers are rounded. */
  room: number;
  /** How little the signs look like that: 0 is a perfect likeness. */
  cost: number;
  /** Three digits behind a single point or comma: this is what they were taken for, and how they are printed. */
  mark?: "thousands" | "decimal";
  printed?: string;
  /** A word stands behind it: "70 Mio". */
  unit?: boolean;
};
export type Ink = (x: number, y: number) => number;

/** Squeezes the ink inside a box into the grid of a glyph, with zero mean and length one, so that two of them can be multiplied. */
export function glyphCells(area: Area, inkAt: Ink): Float32Array {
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

type Likeness = { sign: string; cost: number };

/** What was found out about the signs on a sheet. The same one is asked for many times. */
export type Known = Map<string, ReadonlyMap<string, number>>;
/** Everything it takes to read: the ink, the typefaces and what is known already. */
type Reader = { inkAt: Ink; glyphs: readonly Glyph[]; known: Known };

/** How little a sign looks like each of the known ones. */
function costs(part: Area, { inkAt, glyphs, known }: Reader): ReadonlyMap<string, number> {
  const key = `${part.left} ${part.top} ${part.right} ${part.bottom}`;
  const before = known.get(key);
  if (before) return before;
  const cells = glyphCells(part, inkAt);
  const aspect = widthOf(part) / heightOf(part);
  const best = new Map<string, number>();
  known.set(key, best);
  for (const glyph of glyphs) {
    let alike = 0;
    for (let at = 0; at < cells.length; at += 1) alike += cells[at] * glyph.cells[at];
    // The grid forgets how wide a sign was, and a 1 squeezed to the width of a 0 looks like anything.
    const cost = 1 - alike + Math.abs(Math.log(aspect / glyph.aspect)) * 0.35;
    if (cost < (best.get(glyph.sign) ?? 9)) best.set(glyph.sign, cost);
  }
  return best;
}

/** The three most similar digits, and the most similar other sign, with what each of them costs. */
function likeness(part: Area, reader: Reader): Likeness[] {
  const all = [...costs(part, reader)].map(([sign, cost]) => ({ sign, cost })).sort((a, b) => a.cost - b.cost);
  const near = all.filter((one) => one.cost < all[0].cost + 0.3);
  const isDigit = ({ sign }: Likeness) => /\d/.test(sign);
  const letter = all.find(({ sign }) => letters.test(sign))?.cost ?? 9;
  const digits = near.filter(isDigit).slice(0, 3).map((one) => (letter < one.cost - 0.08 ? { ...one, cost: one.cost + 0.25 } : one));
  // A small 0 passes for a B, a 5 for a $. Unless one of them is clearly better, it is a digit.
  const other = near.filter((one) => !isDigit(one) && !letters.test(one.sign)).slice(0, 1).map((one) => (digits.length && one.cost > digits[0].cost - 0.06 ? { ...one, cost: one.cost + 0.12 } : one));
  return [...digits, ...other];
}

/** All numbers that a row of signs can stand for, the likely one first. */
export function numbersIn(text: string): Omit<Guess, "cost">[] {
  const parts = /^(-?)[$€£]?(-?)(\d*(?:[.,]\d+)*)([%€kKMB]?)$/.exec(text);
  if (!parts?.[3]) return [];
  const [, before, after, digits, unit] = parts;
  // Nobody writes 01. What looks like it is a Q1.
  if (/^0\d/.test(digits)) return [];
  const found: { number: string; mark?: Guess["mark"] }[] = [];
  const groups = digits.split(/[.,]/);
  const marks = digits.replace(/\d/g, "");
  const thousands = (whole: string[]) => whole.length > 1 && /^[1-9]\d{0,2}$/.test(whole[0]) && whole.slice(1).every((group) => group.length === 3);
  const decimal = (mark?: Guess["mark"]) => found.push({ number: `${groups.slice(0, -1).join("") || "0"}.${groups[groups.length - 1]}`, mark });
  if (!marks) found.push({ number: digits });
  else if (marks.length === 1) {
    // Three digits behind a single mark can be thousands or thousandths. A comma, or three zeros, speak for thousands.
    const whole = thousands(groups);
    const first = whole && (marks === "," || groups[1] === "000");
    if (first) found.push({ number: groups.join(""), mark: "thousands" });
    decimal(whole ? "decimal" : undefined);
    if (whole && !first) found.push({ number: groups.join(""), mark: "thousands" });
  } else if (/^(.)\1*$/.test(marks)) {
    if (thousands(groups)) found.push({ number: groups.join("") });
  } else if (thousands(groups.slice(0, -1)) && /^(.)\1*.$/.test(marks)) decimal();
  const minus = before || after ? "-" : "";
  const factor = factors[unit] ?? 1;
  return found.map(({ number, mark }) => {
    const plain = `${minus}${number.replace(/^0+(?=\d)/, "")}`;
    const value = Number((Number(plain) * factor).toPrecision(12)) + 0;
    return { text: factor === 1 ? plain : String(value), value, room: 0.5 * 10 ** -(number.split(".")[1]?.length ?? 0) * factor, ...(mark && factor === 1 ? { mark, printed: `${minus}${digits}` } : {}) };
  });
}

/** Joins the pieces of one sign: the dot inside a zero, the rings and the stroke of a per cent sign. */
export function signsOf(pieces: readonly Area[]): Area[] {
  const tall = Math.max(...pieces.map(heightOf));
  const foot = median(pieces.filter((piece) => heightOf(piece) > tall * 0.7).map((piece) => piece.bottom));
  const joined: Area[] = [];
  // Large pieces first, so that small ones find the sign they belong to.
  for (const piece of [...pieces].sort((a, b) => heightOf(b) - heightOf(a))) {
    // A comma hangs from the line, and reaches below the figure in front of it.
    const small = heightOf(piece) < tall * 0.42 || piece.top > foot - tall * 0.3;
    const at = joined.findIndex((one) => {
      const shared = Math.min(piece.right, one.right) - Math.max(piece.left, one.left);
      return small ? shared >= widthOf(piece) : shared >= Math.min(widthOf(piece), widthOf(one)) * 0.3;
    });
    if (at < 0) joined.push({ left: piece.left, top: piece.top, right: piece.right, bottom: piece.bottom });
    else joined[at] = { left: Math.min(joined[at].left, piece.left), top: Math.min(joined[at].top, piece.top), right: Math.max(joined[at].right, piece.right), bottom: Math.max(joined[at].bottom, piece.bottom) };
  }
  return joined.sort((a, b) => a.left - b.left);
}

/** Cuts a blob of touching digits where its columns hold the least ink. */
function cut(blob: Area, inkAt: Ink, limit: number): Area[] {
  const count = Math.round(widthOf(blob) / (heightOf(blob) * 0.66));
  if (count < 2 || count > 6) return [];
  const own = widthOf(blob) / count;
  const inkOf = (x: number) => {
    let sum = 0;
    for (let y = blob.top; y < blob.bottom; y += 1) sum += inkAt(x, y);
    return sum;
  };
  const cuts = [blob.left];
  for (let index = 1; index < count; index += 1) {
    let best = Math.round(blob.left + own * index);
    for (let x = Math.ceil(blob.left + own * (index - 0.3)); x <= blob.left + own * (index + 0.3); x += 1) if (inkOf(x) < inkOf(best)) best = x;
    cuts.push(best);
  }
  cuts.push(blob.right);
  return cuts.slice(1).flatMap((right, index) => {
    // Each piece ends where its ink does.
    const piece = { left: blob.right, top: blob.bottom, right: blob.left, bottom: blob.top };
    for (let y = blob.top; y < blob.bottom; y += 1) {
      for (let x = cuts[index] + (index ? 1 : 0); x < right; x += 1) {
        if (inkAt(x, y) <= limit) continue;
        Object.assign(piece, { left: Math.min(piece.left, x), top: Math.min(piece.top, y), right: Math.max(piece.right, x + 1), bottom: Math.max(piece.bottom, y + 1) });
      }
    }
    return piece.right > piece.left ? [piece] : [];
  });
}

const boxOf = (parts: readonly Area[]): Area => ({ left: Math.min(...parts.map((part) => part.left)), top: Math.min(...parts.map((part) => part.top)), right: Math.max(...parts.map((part) => part.right)), bottom: Math.max(...parts.map((part) => part.bottom)) });

/**
 * A small per cent sign is a blot that resembles nothing. What stays is its
 * build: ink at the upper left and at the lower right, none in the other two
 * corners. Returns how many of the last signs belong to it.
 */
function percentAt(parts: readonly Area[], inkAt: Ink): number {
  const tall = Math.max(...parts.map(heightOf));
  for (const count of [3, 2, 1]) {
    if (parts.length <= count) continue;
    const box = boxOf(parts.slice(-count));
    const [width, height] = [widthOf(box), heightOf(box)];
    if (width < height * 0.8 || width > height * 1.9 || height < tall * 0.9) continue;
    const inkIn = (left: number, top: number, right: number, bottom: number) => {
      let [sum, all] = [0, 0];
      for (let y = Math.round(box.top + top * height); y < Math.round(box.top + bottom * height); y += 1) {
        for (let x = Math.round(box.left + left * width); x < Math.round(box.left + right * width); x += 1) {
          sum += inkAt(x, y);
          all += 1;
        }
      }
      return all ? sum / all : 0;
    };
    const corners = Math.max(inkIn(0, 0.7, 0.24, 1), inkIn(0.8, 0, 1, 0.3));
    const rings = Math.min(inkIn(0, 0, 0.42, 0.55), inkIn(0.58, 0.45, 1, 1));
    if (corners < 0.14 && rings > 0.26 && inkIn(0.4, 0.4, 0.6, 0.6) > 0.26) return count;
  }
  return 0;
}

/** A point can be so small that no more than a shade of it is left between two figures. */
function withPoints(parts: readonly Area[], inkAt: Ink): Area[] {
  const tall = Math.max(...parts.map(heightOf));
  const figures = parts.filter((part) => heightOf(part) > tall * 0.7);
  const foot = Math.round(median(figures.map((part) => part.bottom)));
  return parts.flatMap((part, index) => {
    const next = parts[index + 1];
    if (!next || !figures.includes(part) || !figures.includes(next) || next.left - part.right < Math.max(3, tall * 0.25)) return [part];
    /** The most ink in a column between two heights. */
    const inkIn = (x: number, from: number, to: number) => {
      let most = 0;
      for (let y = Math.round(from); y < to; y += 1) most = Math.max(most, inkAt(x, y));
      return most;
    };
    const low = (x: number) => inkIn(x, foot - Math.max(2, tall * 0.2), foot);
    for (let x = part.right + 1; x < next.left - 1; x += 1) {
      const own = low(x);
      if (own < 0.1 || own < low(x - 1) || own < low(x + 1) || own < inkIn(x, foot - tall, foot - tall * 0.4) * 1.6) continue;
      const deep = inkIn(x, foot + tall * 0.1, foot + tall * 0.35) > own * 0.5;
      return [part, { left: x, top: foot - 1, right: x + 1, bottom: foot + (deep ? Math.ceil(tall * 0.2) : 0) }];
    }
    return [part];
  });
}

/** Whether a word holds a sign that is a letter beyond doubt. */
export const isSpelled = (pieces: readonly Area[], inkAt: Ink, glyphs: readonly Glyph[], known: Known = new Map()): boolean => {
  const parts = signsOf(pieces);
  const tall = Math.max(...parts.map(heightOf));
  return parts.some((part) => {
    if (heightOf(part) < tall * 0.75) return false;
    const all = [...costs(part, { inkAt, glyphs, known })];
    const least = (pattern: RegExp) => Math.min(9, ...all.filter(([sign]) => pattern.test(sign)).map(([, cost]) => cost));
    const letter = least(letters);
    return letter < 0.3 && letter < least(/[\d$€£%kKMB]/) - 0.12;
  });
};

/** The places where a unit may begin: "70 Mio", "20 °C". */
function unitAt(parts: readonly Area[]): number {
  const tall = Math.max(...parts.map(heightOf));
  const gaps = parts.slice(1).map((part, index) => part.left - parts[index].right);
  const widest = Math.max(...gaps);
  return parts.length > 2 && widest >= tall * 0.25 && widest > median(gaps) * 1.5 ? gaps.indexOf(widest) + 1 : 0;
}

/** Reads one word: the few most likely numbers, or nothing when some sign of it cannot be part of a number. */
export function readWord(pieces: readonly Area[], inkAt: Ink, glyphs: readonly Glyph[], limit = 0.45, known: Known = new Map()): Guess[] {
  const reader: Reader = { inkAt, glyphs, known };
  const costOf = (part: Area) => Math.min(9, ...likeness(part, reader).map((one) => one.cost));
  const whole = signsOf(pieces);
  if (!whole.length || whole.length > 12) return [];
  const percent = percentAt(whole, inkAt);
  const divided = whole.flatMap((part) => {
    // Wider than any digit: a per cent sign, or two digits that touch.
    if (widthOf(part) < heightOf(part) * 0.9 || heightOf(part) < 5) return [part];
    const halves = cut(part, inkAt, limit);
    return halves.length && halves.reduce((sum, half) => sum + costOf(half), 0) / halves.length < costOf(part) ? halves : [part];
  });
  const guesses = readSigns(withPoints(divided, inkAt), reader);
  if (percent) guesses.push(...readSigns([...whole.slice(0, -percent), boxOf(whole.slice(-percent))], reader, "%"));
  const unit = guesses.length || percent ? 0 : unitAt(whole);
  // A word behind the number is its unit, and it is the same all along the axis.
  if (unit) guesses.push(...readSigns(withPoints(whole.slice(0, unit), inkAt), reader).map((guess) => ({ ...guess, cost: guess.cost + 0.05, unit: true })));
  return guesses.sort((a, b) => a.cost - b.cost);
}

/** Reads signs that stand side by side. `end` is the last of them when that is known already. */
function readSigns(parts: readonly Area[], reader: Reader, end = ""): Guess[] {
  const highest = Math.max(...parts.map(heightOf));
  const tall = median(parts.map(heightOf).filter((height) => height > highest * 0.7));
  const foot = median(parts.filter((part) => heightOf(part) > tall * 0.7).map((part) => part.bottom));
  const head = foot - tall;
  let texts: { text: string; raised: string; cost: number }[] = [{ text: "", raised: "", cost: 0 }];
  for (const [index, part] of parts.entries()) {
    if (end && index === parts.length - 1) {
      texts = texts.map((one) => ({ ...one, text: one.text + end, cost: one.cost + 0.2 }));
      break;
    }
    const [width, height] = [widthOf(part), heightOf(part)];
    const middle = (part.top + part.bottom) / 2;
    let guesses: Likeness[];
    let raised = false;
    if (height < tall * 0.42 || (part.top > foot - tall * 0.3 && width < tall * 0.5)) {
      if (width > height * 1.6 && middle < foot - tall * 0.2 && middle > head + tall * 0.2) guesses = [{ sign: "-", cost: 0.02 }];
      else if (part.top > foot - tall * 0.45 && width < tall * 0.4) guesses = [{ sign: height > width * 1.2 && part.bottom > foot + tall * 0.05 ? "," : ".", cost: 0.02 }];
      else return [];
    } else {
      // Small digits that sit high behind a 10 are its power.
      raised = index >= 2 && height < tall * 0.86 && part.bottom < foot - tall * 0.2;
      guesses = likeness(part, reader);
      // The small letters of a word: figures are as tall as their neighbours.
      if (!raised && height < tall * 0.82) guesses = guesses.map((guess) => ({ ...guess, cost: guess.cost + 0.12 }));
    }
    if (!guesses.some((guess) => guess.cost <= 0.55)) return [];
    texts = texts
      .flatMap(({ text, raised: power, cost }) => guesses.map((guess) => ({ text: raised ? text : text + guess.sign, raised: raised ? power + guess.sign : power, cost: cost + guess.cost })))
      .sort((a, b) => a.cost - b.cost)
      .slice(0, 12);
  }
  return texts.flatMap(({ text, raised, cost }): Guess[] => {
    const own = cost / parts.length;
    if (raised) return text === "10" && /^\d+$/.test(raised) ? [{ text: `1e${raised}`, value: 10 ** Number(raised), room: 0, cost: own }] : [];
    // Of two ways to read the same signs, the less likely one has to earn its place.
    return numbersIn(text).map((number, index) => ({ ...number, cost: own + index * 0.05 }));
  });
}
