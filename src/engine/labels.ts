// Reads the numbers printed beside an axis. The result only counts when at
// least three of them fit one even scale: a single misread sign cannot do harm.
import type { FoundAxes } from "./frame";
import { heightOf, regionsIn, widthOf } from "./regions";
import { type Glyph, type Guess, type Ink, readWord } from "./signs";
import { type Area, clamp, median, type Pixels, type Point, type Side } from "./types";

export type AxisNumbers = {
  /** The first and the last printed number, as they would be typed. */
  from: string;
  to: string;
  /** Where these two belong along the axis: at their marks or, where there are none, in the middle of the numbers. */
  at: [number, number];
  log: boolean;
  /** How many of the printed numbers agree with this scale, out of how many were legible. */
  agree: number;
  legible: number;
  /** The numbers stand on the far side: to the right of the chart, or above it. */
  far: boolean;
};

/** Signs side by side, with what they may say. */
type Word = Area & { guesses: Guess[] };
/** A strip of paper beside an axis. `near` is the edge that lies at the axis. */
type Strip = { area: Area; near: "left" | "top" | "right" | "bottom" };

const middleX = (area: Area) => (area.left + area.right) / 2;
const middleY = (area: Area) => (area.top + area.bottom) / 2;

/** How much darker than the paper something has to be, as a share of the darkest writing. Fine strokes break at one limit and run together at another. */
const limits = [0.45, 0.3, 0.6, 0.2];

/** All words in a strip, read at one limit. */
function wordsAt(limit: number, { area, near }: Strip, size: number, inkAt: Ink, glyphs: readonly Glyph[]): { words: Word[]; height: number } {
  const parts = regionsIn(area, (x, y) => inkAt(x, y) > limit).filter((part) => heightOf(part) <= size * 0.075 && widthOf(part) <= size * 0.12 && part.size >= 2);
  const tall = parts.filter((part) => heightOf(part) >= 5).map(heightOf);
  if (tall.length < 3 || parts.length > 2000) return { words: [], height: 0 };
  const height = median(tall);
  const slim = Math.max(3, height * 0.25);
  // A thin stroke that comes in from the axis is a mark and not a sign.
  const isMark = (part: Area) => (near === "top" ? part.top <= area.top : near === "bottom" ? part.bottom >= area.bottom : near === "left" ? part.left <= area.left : part.right >= area.right) && (near === "top" || near === "bottom" ? widthOf(part) : heightOf(part)) <= slim;
  const groups: { box: Area; pieces: Area[] }[] = [];
  for (const part of parts.filter((one) => !isMark(one)).sort((a, b) => a.left - b.left)) {
    const group = groups.find(({ box }) => part.left - box.right < height * 0.7 && middleY(part) > box.top - height * 0.3 && middleY(part) < box.bottom + height * 0.3);
    if (!group) groups.push({ box: { left: part.left, top: part.top, right: part.right, bottom: part.bottom }, pieces: [part] });
    else {
      group.pieces.push(part);
      group.box = { left: Math.min(group.box.left, part.left), top: Math.min(group.box.top, part.top), right: Math.max(group.box.right, part.right), bottom: Math.max(group.box.bottom, part.bottom) };
    }
  }
  return { words: groups.filter(({ box }) => heightOf(box) >= height * 0.7).map(({ box, pieces }) => ({ ...box, guesses: readWord(pieces, inkAt, glyphs, limit) })), height };
}

/** All words in a strip, with what they may say at any limit. */
function wordsIn(strip: Strip, size: number, inkAt: Ink, glyphs: readonly Glyph[]): { words: Word[]; height: number } {
  const all = limits.map((limit) => wordsAt(limit, strip, size, inkAt, glyphs)).filter(({ words }) => words.length);
  if (!all.length) return { words: [], height: 0 };
  const height = median(all.map((one) => one.height));
  // The same word at different limits, or a part of it.
  const same = (a: Area, b: Area) => Math.abs(middleY(a) - middleY(b)) < height * 0.6 && Math.min(a.right, b.right) - Math.max(a.left, b.left) > Math.min(widthOf(a), widthOf(b)) * 0.5;
  const groups: Word[][] = [];
  for (const word of all.flatMap((one) => one.words)) {
    const group = groups.find((one) => one.some((other) => same(other, word)));
    if (group) group.push(word);
    else groups.push([word]);
  }
  const words = groups.map((group): Word => {
    // The widest one that can be read is whole. What the narrower ones say is only a part of the number.
    const legible = group.filter((word) => word.guesses.length).sort((a, b) => widthOf(b) - widthOf(a));
    if (!legible.length) return group[0];
    const whole = legible.filter((word) => widthOf(word) >= widthOf(legible[0]) * 0.85);
    const cheapest = new Map(whole.flatMap((word) => word.guesses).sort((a, b) => b.cost - a.cost).map((guess) => [guess.text, guess]));
    return { left: legible[0].left, top: legible[0].top, right: legible[0].right, bottom: legible[0].bottom, guesses: [...cheapest.values()].sort((a, b) => a.cost - b.cost) };
  });
  return { words, height };
}

/** The lists of words that could be the numbers of an axis: the rows from the axis outwards, or the column next to it. */
function candidates({ words, height }: { words: Word[]; height: number }, { area, near }: Strip): Word[][] {
  if (near === "top" || near === "bottom") {
    const rows: Word[][] = [];
    for (const word of [...words].sort((a, b) => (near === "top" ? middleY(a) - middleY(b) : middleY(b) - middleY(a)))) {
      const row = rows.find((one) => Math.abs(middleY(one[0]) - middleY(word)) < height * 0.6);
      if (row) row.push(word);
      else rows.push([word]);
    }
    return rows.filter((row) => row.length > 2).slice(0, 3);
  }
  const away = (word: Word) => (near === "right" ? area.right - word.right : word.left - area.left);
  const lines: Word[] = [];
  for (const word of [...words].sort((a, b) => away(a) - away(b))) if (!lines.some((one) => Math.abs(middleY(one) - middleY(word)) < height * 0.7)) lines.push(word);
  // The title of the axis stands further out than the numbers.
  const close = lines.filter((word) => away(word) <= away(lines[0]) + height);
  return [close, lines].filter((list) => list.length > 2);
}

type Label = { at: number; guesses: readonly Guess[] };
type Law = { a: number; b: number; log: boolean; score: number; agree: number; texts: Map<number, Guess> };

/** Looks for the even scale that most of the labels agree with. `slack` says how exactly their places are known, in pixels. */
export function findLaw(labels: readonly Label[], slack = 0): Law | null {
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
            let sure = 0;
            const texts = new Map<number, Guess>();
            for (const label of usable) {
              const wanted = a + b * label.at;
              const fitting = label.guesses.find((guess) => Math.abs(shape(guess.value) - wanted) <= (log ? 0.04 : Math.min(step * 0.12, guess.room + step * 0.03)) + Math.abs(b) * slack);
              if (!fitting) continue;
              if (fitting.cost <= label.guesses[0].cost + 0.02) sure += 1;
              score += 1 - fitting.cost;
              texts.set(label.at, fitting);
            }
            const agree = texts.size;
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

/** Reads one list of words as the scale of an axis with these marks. */
function readList(words: readonly Word[], marks: readonly Point[], side: Side, height: number): Omit<AxisNumbers, "far"> | null {
  const centre = (word: Word) => (side === "x" ? middleX(word) : middleY(word));
  const places = marks.map((mark) => mark[side]);
  const spacing = places.length > 2 ? median(places.slice(1).map((place, index) => Math.abs(place - places[index]))) : Number.POSITIVE_INFINITY;
  // A number belongs to the mark in front of it. Between two marks it names the space, and then its own middle counts.
  const reach = Math.max(3, Math.min(spacing * 0.3, height * (side === "x" ? 1 : 0.7)));
  const atMarks = words.flatMap((word) => {
    const at = places.reduce((best, place) => (Math.abs(place - centre(word)) < Math.abs(best - centre(word)) ? place : best), Number.POSITIVE_INFINITY);
    return Math.abs(at - centre(word)) <= reach ? [{ at, guesses: word.guesses }] : [];
  });
  const marked = places.length > 2 && atMarks.length >= words.filter((word) => word.guesses.length).length * 0.7;
  const labels = (marked ? atMarks : words.map((word) => ({ at: centre(word), guesses: word.guesses }))).sort((a, b) => a.at - b.at);
  const law = findLaw(labels, marked ? 0.8 : 1.6);
  if (!law) return null;
  const shape = (value: number) => (law.log ? Math.log10(value) : value);
  const texts = new Map(law.texts);
  if (marked) {
    // The corners of a box rarely have marks of their own, but they have numbers.
    for (const word of words) {
      const here = law.a + law.b * centre(word);
      const known = [...texts.keys()].some((place) => Math.abs(place - centre(word)) <= reach);
      const fitting = known ? undefined : word.guesses.find((guess) => (!law.log || guess.value > 0) && Math.abs(shape(guess.value) - here) <= Math.abs(law.b) * 1.6);
      if (fitting) texts.set((shape(fitting.value) - law.a) / law.b, fitting);
    }
  }
  const agreeing = [...texts].sort(([a], [b]) => a - b);
  const legible = Math.max(texts.size, labels.filter((label) => label.guesses.length).length);
  const [first, last] = [agreeing[0], agreeing[agreeing.length - 1]];
  let at: [number, number] = [first[0], last[0]];
  if (!marked) {
    // The middle of a word is only right to a pixel. All of them together know better.
    const mean = (pick: (one: [number, Guess]) => number) => agreeing.reduce((sum, one) => sum + pick(one), 0) / agreeing.length;
    const [place, worth] = [mean((one) => one[0]), mean((one) => shape(one[1].value))];
    const b = mean((one) => (one[0] - place) * (shape(one[1].value) - worth)) / mean((one) => (one[0] - place) ** 2);
    at = [place + (shape(first[1].value) - worth) / b, place + (shape(last[1].value) - worth) / b];
  }
  // From the foot upwards, as the pins of the axis go.
  const turned = side === "y";
  return { from: (turned ? last : first)[1].text, to: (turned ? first : last)[1].text, at: turned ? [at[1], at[0]] : at, log: law.log, agree: texts.size, legible };
}

/** Reads the numbers of both axes. An axis is null when they are not legible beyond doubt. */
export function readNumbers(pixels: Pixels, axes: FoundAxes, glyphs: readonly Glyph[]): { x: AxisNumbers | null; y: AxisNumbers | null } {
  const { data, width, height } = pixels;
  const counts = new Uint32Array(256);
  const shade = (x: number, y: number) => {
    const at = (y * width + x) * 4;
    return (data[at] * 77 + data[at + 1] * 150 + data[at + 2] * 29) >> 8;
  };
  const size = Math.min(width, height);
  const { frame, marks } = axes;
  const whole = (area: Area): Area => ({ left: clamp(Math.floor(area.left), 0, width), top: clamp(Math.floor(area.top), 0, height), right: clamp(Math.ceil(area.right), 0, width), bottom: clamp(Math.ceil(area.bottom), 0, height) });
  const [wide, high] = [size * 0.24, size * 0.13 + 3];
  const over = size * 0.06;
  const strips: Record<Side, Strip[]> = {
    x: [
      { near: "top", area: whole({ left: frame.left - over, right: frame.right + over, top: frame.bottom + 3, bottom: frame.bottom + 3 + high }) },
      { near: "bottom", area: whole({ left: frame.left - over, right: frame.right + over, top: frame.top - 3 - high, bottom: frame.top - 3 }) },
    ],
    y: [
      { near: "right", area: whole({ left: frame.left - 3 - wide, right: frame.left - 3, top: frame.top - over, bottom: frame.bottom + over }) },
      { near: "left", area: whole({ left: frame.right + 3, right: frame.right + 3 + wide, top: frame.top - over, bottom: frame.bottom + over }) },
    ],
  };
  if (!glyphs.length) return { x: null, y: null };
  const read = (side: Side): AxisNumbers | null => {
    for (const [index, strip] of strips[side].entries()) {
      const { area } = strip;
      if (widthOf(area) < 6 || heightOf(area) < 6) continue;
      // Ink runs from the paper of this strip to the strongest writing on it, darker or lighter.
      counts.fill(0);
      for (let y = area.top; y < area.bottom; y += 1) for (let x = area.left; x < area.right; x += 1) counts[shade(x, y)] += 1;
      const paper = counts.reduce((best, count, one) => (count > counts[best] ? one : best), 0);
      const most = Math.max(paper - counts.findIndex((count) => count > 0), counts.findLastIndex((count) => count > 0) - paper);
      if (most < 40) continue;
      const inkAt: Ink = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : Math.min(1, Math.abs(shade(x, y) - paper) / most));
      const found = wordsIn(strip, size, inkAt, glyphs);
      let best: ReturnType<typeof readList> = null;
      for (const list of candidates(found, strip)) {
        const numbers = readList(list, marks[side], side, found.height);
        if (numbers && numbers.agree > (best?.agree ?? 0)) best = numbers;
      }
      if (best) return { ...best, far: index > 0 };
    }
    return null;
  };
  return { x: read("x"), y: read("y") };
}
