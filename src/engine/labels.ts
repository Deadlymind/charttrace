// Reads what is printed beside an axis: numbers that keep to an even scale, or
// words such as months. A scale counts only when it fits the whole row, so that
// no misread sign can do harm. What stays in doubt is left to the visitor.
import { type FoundAxes, straightened } from "./frame";
import { heightOf, regionsIn, widthOf } from "./regions";
import { type Glyph, type Guess, type Ink, isSpelled, type Known, readWord } from "./signs";
import { type Area, clamp, inArea, median, type Point, type Side } from "./types";

export type AxisLabels = {
  /** The first and the last number, as they would be typed. Empty when they are not certain. Names are counted: 1 to 12. */
  from: string;
  to: string;
  /** Where these two belong along the axis, on the page before it was turned. */
  at: [number, number];
  /** Into how many equal parts the words divide the way between the two. 0 when they do not. */
  parts: number;
  /** The chart reaches at least from here to there, even if its lines are hidden. */
  span: [number, number];
  log: boolean;
  /** The words are no numbers. */
  names: boolean;
  /** How many of the words agree with the scale, and how many there are. */
  agree: number;
  words: number;
  /** They stand on the far side: to the right of the chart, or above it. */
  far: boolean;
};

/** Signs side by side, with what they may say. `line` is the middle of its figures, without the tail of a comma. */
type Word = Area & { line: number; guesses: Guess[]; spelled: boolean };
/** A part of the picture, laid so that its writing runs from left to right. */
type Sheet = { area: Area; inkAt: Ink; known: Known };
/** A strip of paper beside an axis. `near` is the edge that lies at the axis. */
type Strip = {
  sheet: Sheet;
  near: "left" | "top" | "right" | "bottom";
  far: boolean;
  /** Where along the axis a word belongs, and how far it stands from the axis. */
  placeOf: (word: Word) => number;
  awayOf: (word: Word) => number;
  /** The words lean, and only their ends show where they belong. */
  leaning: boolean;
};
/** The picture in shades of grey. */
export type Grey = { grey: Uint8Array; width: number; height: number };

const middleX = (area: Area) => (area.left + area.right) / 2;
const middleY = (area: Area) => (area.top + area.bottom) / 2;

/** How much darker than the paper something has to be, as a share of the darkest writing. Fine strokes break at one limit and run together at another. */
const limits = [0.45, 0.3, 0.6, 0.2];

/** All words on a sheet, read at one limit. */
function wordsAt(limit: number, { sheet: { area, inkAt, known }, near }: Strip, size: number, glyphs: readonly Glyph[]): { words: Word[]; height: number } {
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
  const lineOf = (pieces: Area[], box: Area) => {
    const figures = pieces.filter((piece) => heightOf(piece) >= height * 0.8);
    return figures.length ? median(figures.map(middleY)) : middleY(box);
  };
  return { words: groups.filter(({ box }) => heightOf(box) >= height * 0.7).map(({ box, pieces }) => ({ ...box, line: lineOf(pieces, box), guesses: readWord(pieces, inkAt, glyphs, limit, known), spelled: isSpelled(pieces, inkAt, glyphs, known) })), height };
}

/**
 * Whether a word beside the axis reaches to the edge of the picture. Some of
 * its signs may be missing then: 1500 has become 500. A part of the missing
 * sign may still be there.
 */
function isCutOff(word: Area, { near, sheet: { area, inkAt } }: Strip, height: number): boolean {
  if (near === "top" || near === "bottom") return false;
  const [edge, start, way] = near === "right" ? [area.left, word.left, 1] : [area.right - 1, word.right - 1, -1];
  const far = way * (start - edge);
  if (far <= Math.max(1, Math.round(height * 0.2))) return true;
  if (far > height * 0.8) return false;
  for (let y = word.top; y < word.bottom; y += 1) if (inkAt(edge, y) > limits[0]) return true;
  return false;
}

/** All words on a sheet, with what they may say at any limit. */
function wordsIn(strip: Strip, size: number, glyphs: readonly Glyph[]): { words: Word[]; height: number } {
  const all = limits.map((limit) => wordsAt(limit, strip, size, glyphs)).filter(({ words }) => words.length);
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
  // What the edge of the strip cuts through belongs to the axis or to its corner.
  const { sheet, near } = strip;
  const isCut = (word: Area) => (near === "top" ? word.top <= sheet.area.top : near === "bottom" ? word.bottom >= sheet.area.bottom : near === "left" ? word.left <= sheet.area.left : word.right >= sheet.area.right);
  const inside = groups.filter((group) => !group.some(isCut));
  // Where the edge cuts through all of them, they have lost some of their signs: 80 is what is left of 80,000.
  const halved = inside.length < 2 && (near === "left" || near === "right");
  const words = (inside.length > 1 ? inside : groups).map((group): Word => {
    // The widest one that can be read is whole. What the narrower ones say is only a part of the number.
    const legible = group.filter((word) => word.guesses.length).sort((a, b) => widthOf(b) - widthOf(a));
    const widest = Math.max(...group.map(widthOf));
    if (halved || !legible.length || widthOf(legible[0]) < widest * 0.7 || group.filter((word) => word.spelled).length > 1) return { ...group.reduce((most, one) => (widthOf(one) > widthOf(most) ? one : most)), guesses: [] };
    const whole = legible.filter((word) => widthOf(word) >= widthOf(legible[0]) * 0.85);
    const cheapest = new Map(whole.flatMap((word) => word.guesses).sort((a, b) => b.cost - a.cost).map((guess) => [`${guess.text} ${guess.mark}`, guess]));
    return { ...legible[0], guesses: [...cheapest.values()].sort((a, b) => a.cost - b.cost) };
  });
  return { words, height };
}

/** The words next to the axis: the first row below it, or the column beside it. What stands further out is a title or a legend. */
function candidates({ words, height }: { words: Word[]; height: number }, { near, awayOf }: Strip): Word[][] {
  if (near === "top" || near === "bottom") {
    const rows: Word[][] = [];
    for (const word of [...words].sort((a, b) => awayOf(a) - awayOf(b))) {
      const row = rows.find((one) => Math.abs(middleY(one[0]) - middleY(word)) < height * 0.6);
      if (row) row.push(word);
      else rows.push([word]);
    }
    return rows.filter((row) => row.length > 1).slice(0, 1);
  }
  const lines: Word[] = [];
  for (const word of [...words].sort((a, b) => awayOf(a) - awayOf(b))) if (!lines.some((one) => Math.abs(one.line - word.line) < height * 0.7)) lines.push(word);
  // The title of the axis stands further out than the numbers.
  const close = lines.filter((word) => awayOf(word) <= awayOf(lines[0]) + height);
  return [close, lines].filter((list) => list.length > 1);
}

/** Words at equal distances, each with its number in the row. Some may be missing in between. */
type Row = { step: number; start: number; steps: { order: number; at: number; word: Word }[] };

/** Finds the words that keep an equal distance from each other. */
function evenRow(words: readonly Word[], placeOf: (word: Word) => number, least: number): Row | null {
  const all = words.map((word) => ({ at: placeOf(word), word })).sort((a, b) => a.at - b.at).slice(0, 60);
  let [best, score]: [Row | null, number] = [null, 0];
  for (let i = 0; i < all.length; i += 1) {
    for (let j = i + 1; j < all.length; j += 1) {
      for (let parts = 1; parts <= j - i + 1; parts += 1) {
        const step = (all[j].at - all[i].at) / parts;
        if (step < least) break;
        const near = Math.max(1.6, step * 0.09);
        const found = new Map<number, { order: number; at: number; word: Word; off: number }>();
        for (const one of all) {
          const order = Math.round((one.at - all[i].at) / step);
          const off = Math.abs(one.at - all[i].at - order * step);
          if (off <= near && off < (found.get(order)?.off ?? Number.POSITIVE_INFINITY)) found.set(order, { order, off, ...one });
        }
        const steps = [...found.values()].sort((a, b) => a.order - b.order);
        const expected = steps[steps.length - 1].order - steps[0].order + 1;
        if (steps.length < 2 || steps.length < expected * 0.6) continue;
        const own = (steps.length * steps.length) / expected - steps.reduce((sum, one) => sum + one.off, 0) / (step * steps.length);
        if (own <= score + 1e-9) continue;
        score = own;
        best = { step, start: all[i].at, steps };
      }
    }
  }
  if (!best) return null;
  const { steps } = best;
  const first = steps[0].order;
  const places = steps.map((one) => [one.order - first, one.at] as const);
  // The middle of one word is only right to a pixel, or less when a sign is missing. All of them together know better.
  const rough = lineThrough(places);
  const offs = places.map(([order, at]) => Math.abs(at - rough.start - rough.step * order));
  const good = places.filter((_, index) => offs[index] <= Math.max(0.6, median(offs) * 1.8));
  return { ...(good.length > 2 ? lineThrough(good) : rough), steps: steps.map((one) => ({ order: one.order - first, at: one.at, word: one.word })) };
}

type Even = { step: number; start: number };

/** The even spacing that comes closest to some places. */
function lineThrough(places: readonly (readonly [order: number, at: number])[]): Even {
  const mean = (pick: (one: readonly [number, number]) => number) => places.reduce((sum, one) => sum + pick(one), 0) / places.length;
  const [order, at] = [mean((one) => one[0]), mean((one) => one[1])];
  const step = mean((one) => (one[0] - order) * (one[1] - at)) / mean((one) => (one[0] - order) ** 2);
  return { step, start: at - order * step };
}

type Label = { order: number; guesses: readonly Guess[] };
type Law = { log: boolean; score: number; fits: Map<number, Guess>; step: number };

const nearWhole = (value: number, slack = 1e-6) => Math.abs(value - Math.round(value)) < slack;
/** 1, 2, 2.5 or 5 times a power of ten: the steps that programs choose by themselves. */
const isPlain = (step: number) => {
  const digits = Math.abs(step) / 10 ** Math.floor(Math.log10(Math.abs(step)) + 1e-9);
  return [1, 2, 2.5, 5, 10].some((one) => Math.abs(digits - one) < 1e-6);
};

/**
 * Looks for the even scale that the labels follow. At least three of them and
 * seven in ten have to agree, to the last printed digit. Only the usual steps
 * pass that easily. For any other, every single label has to agree.
 */
export function findLaw(labels: readonly Label[]): Law | null {
  const legible = labels.filter((label) => label.guesses.length);
  const needed = Math.max(3, Math.ceil(labels.length * 0.7));
  if (legible.length < needed) return null;
  let best: Law | null = null;
  const tried = new Set<string>();
  for (const log of [false, true]) {
    // A zero has no place on a logarithmic axis. Where it is what the word most likely says, the axis is none.
    const usable = legible.map((label) => ({ order: label.order, best: label.guesses[0].cost, guesses: label.guesses.filter((guess) => !log || guess.value > 0).slice(0, 6) }));
    for (let i = 0; i <= usable.length - 2; i += 1) {
      for (let j = i + 1; j < usable.length; j += 1) {
        for (const one of usable[i].guesses) {
          for (const two of usable[j].guesses) {
            const way = usable[j].order - usable[i].order;
            const step = log ? Math.log10(two.value / one.value) / way : (two.value - one.value) / way;
            if (!step || !Number.isFinite(step)) continue;
            const start = (log ? Math.log10(one.value) : one.value) - usable[i].order * step;
            const key = `${log} ${step.toPrecision(9)} ${start.toPrecision(9)}`;
            if (tried.has(key)) continue;
            tried.add(key);
            // Logarithmic axes go up by tens, sometimes by twos, threes or fives, and not by any other factor.
            if (log && !(Math.abs(step) > 0.9 && nearWhole(step, 0.01)) && ![0.30103, 0.5, 0.69897].some((usual) => Math.abs(Math.abs(step) - usual) < 0.03)) continue;
            const valueAt = (order: number) => (log ? 10 ** (start + order * step) : Number((start + order * step).toPrecision(12)));
            const fits = new Map<number, Guess>();
            let [score, sure, cost] = [0, 0, 0];
            for (const label of usable) {
              const wanted = valueAt(label.order);
              let fitting: Guess | undefined;
              for (const guess of label.guesses) {
                const off = Math.abs(guess.value - wanted);
                // Printed numbers can be rounded, but never by so much that 1 could stand for 1.2 beside 1.0.
                if (off > (log ? wanted * 0.09 : Math.min(guess.room, Math.abs(step) / 4) * 1.000001 + Math.abs(step) * 1e-6)) continue;
                // And a number that is exactly right beats a rounded one.
                if (!fitting || (guess.cost < fitting.cost + 0.1 && off < Math.abs(fitting.value - wanted) / 2)) fitting = guess;
              }
              if (!fitting) continue;
              if (fitting.cost <= label.best + 0.02) sure += 1;
              score += 1 - fitting.cost;
              cost += fitting.cost;
              fits.set(label.order, fitting);
            }
            const agree = fits.size;
            // Between two scales that fit equally well, the plain one is right.
            if (log) score -= 0.3;
            const all = agree === labels.length;
            if (agree < needed || sure < agree * 0.6 || cost > agree * (all && agree > 3 ? 0.42 : 0.36) || score <= (best?.score ?? 0) + 1e-9) continue;
            if (!log) {
              const rest = Math.abs(start / step - Math.round(start / step));
              const whole = nearWhole(step) && nearWhole(start);
              // 1995, 2005, 2015 are fine, and so are 3, 6, 9, 12. But then nothing may contradict.
              const usual = isPlain(step) && (rest < 1e-6 || (whole && Math.abs(step) <= 1));
              const complete = all && cost < agree * 0.25 && (rest < 1e-6 || (agree > 3 && nearWhole(rest * 20, 1e-4)));
              if (!usual && !complete && !(all && whole && Math.abs(step) <= 10)) continue;
            }
            best = { log, score, fits, step };
          }
        }
      }
    }
  }
  return best;
}

/** How many decimals it takes to write a number. */
const placesOf = (value: number): number => {
  for (let places = 0; places < 8; places += 1) if (nearWhole(value * 10 ** places, 1e-5)) return places;
  return 8;
};

/**
 * 2.500 is two and a half here and two thousand five hundred there. The axis
 * as a whole knows: thousands stand beside a plain 0, decimals beside 0.000,
 * and nobody prints decimals that are always zero. When both remain possible,
 * the numbers stay as they are printed, and the editor asks.
 */
function lawOf(labels: readonly Label[]): Law | null {
  if (!labels.some((label) => label.guesses.some((guess) => guess.mark))) return findLaw(labels);
  const [thousands, decimals] = (["decimal", "thousands"] as const).map((other) => findLaw(labels.map((label) => ({ ...label, guesses: label.guesses.filter((guess) => guess.mark !== other) }))));
  if (!thousands || !decimals) return thousands ?? decimals;
  const marked = [thousands, decimals].map((law) => [...law.fits.values()].filter((guess) => guess.mark).length);
  if (thousands.fits.size !== decimals.fits.size || !marked[0] || !marked[1]) return thousands.fits.size > decimals.fits.size || (thousands.fits.size === decimals.fits.size && thousands.score > decimals.score) ? thousands : decimals;
  const printed = [...decimals.fits.values()];
  if (printed.some((guess) => guess.mark === undefined && guess.room >= 0.05) || placesOf(decimals.step) < 3) return thousands;
  const chosen = printed.some((guess) => guess.printed?.includes(",")) ? thousands : decimals;
  return { ...chosen, fits: new Map([...chosen.fits].map(([order, guess]) => [order, { ...guess, text: guess.printed ?? guess.text }])) };
}

/** Reads one list of words as the scale of an axis, or as names under it. `few` are strokes on the axis that make no row. */
function readList(words: readonly Word[], marks: readonly number[], few: readonly number[], side: Side, height: number, box: Area, { placeOf, leaning }: Strip): Omit<AxisLabels, "far"> | null {
  const [start, end] = side === "x" ? [box.left, box.right] : [box.top, box.bottom];
  const row = evenRow(words, placeOf, height * 1.15);
  if (!row) return null;
  const { steps } = row;
  const count = steps[steps.length - 1].order + 1;
  const near = Math.max(3, row.step * (leaning ? 0.32 : 0.22));
  // The words stand in the middle between the marks, or at them from end to end.
  const middles: Even = { start: start + (end - start) / count / 2, step: (end - start) / count };
  const ends: Even = { start, step: count > 1 ? (end - start) / (count - 1) : 0 };
  // Columns can hide one end of the axis. The names under them go on.
  const last = row.start + row.step * (count - 1);
  const over = [start - (row.start - row.step / 2), last + row.step / 2 - end];
  const beyond = count > 2 && over.some((far) => Math.abs(far) <= near) && over.some((far) => far > near && far < row.step * 1.2);
  const farOff = (even: Even) => Math.max(Math.abs(even.start - row.start), Math.abs(even.start + even.step * (count - 1) - row.start - row.step * (count - 1)));
  const between = farOff(middles) <= near;
  const spacing = marks.length > 2 ? median(marks.slice(1).map((place, index) => Math.abs(place - marks[index]))) : Number.POSITIVE_INFINITY;
  // A number belongs to the mark in front of it. Between two marks it names the space, and then its own middle counts.
  const reach = leaning ? near : Math.max(3, Math.min(spacing * 0.3, height * (side === "x" ? 1 : 0.7)));
  const nearestOf = (places: readonly number[], at: number) => places.reduce((best, place) => (Math.abs(place - at) < Math.abs(best - at) ? place : best), Number.POSITIVE_INFINITY);
  const marked = steps.flatMap((one) => {
    const nearest = nearestOf(marks, one.at);
    return Math.abs(nearest - one.at) <= reach ? [[one.order, nearest] as const] : [];
  });
  const inside = marks.filter((place) => place > row.start - near && place < row.start + row.step * (count - 1) + near).length;
  // Where every mark of the axis has its word, they are right, however few of them could be seen.
  const enough = marked.length >= steps.length * 0.6 || (marked.length > 2 && marked.length >= inside);
  const onMarks = marks.length > 2 && marked.length >= 2 && enough && !(leaning && between && farOff(middles) < farOff(lineThrough(marked)));
  // Under an area the first word stands at one edge of the chart and the last one at the other. The edges are known better than the middles of the words.
  const toTheEdges = count > 2 && farOff(ends) <= Math.max(1.5, row.step * 0.02);
  // One mark in a wrong place must not carry a pin.
  const drift = onMarks ? ((even) => marked.filter(([order, at]) => Math.abs(at - even.start - even.step * order) <= Math.max(1, median(marked.map(([one, place]) => Math.abs(place - even.start - even.step * one))) * 2.5)))(lineThrough(marked)) : [];
  const sound = drift.length > 2 ? drift : marked;
  const exact = onMarks ? lineThrough(sound) : between && (leaning || farOff(middles) <= Math.max(2.5, row.step * 0.06)) ? middles : toTheEdges ? ends : row;
  const wide = !onMarks && (between || beyond) ? exact.step / 2 : 0;
  const placed = (order: number) => {
    const even = exact.start + exact.step * order;
    const mark = onMarks ? sound.find(([one]) => one === order)?.[1] : undefined;
    return mark !== undefined && Math.abs(mark - even) < 1 ? mark : even;
  };
  const turned = side === "y";
  const result = (first: number, last: number, from: string, to: string, more: Pick<AxisLabels, "log" | "names" | "agree">): Omit<AxisLabels, "far"> => {
    const at: [number, number] = [placed(first), placed(last)];
    // From the foot upwards, as the pins of the axis go.
    return { from: turned ? to : from, to: turned ? from : to, at: turned ? [at[1], at[0]] : at, parts: more.log ? 0 : last - first, span: [placed(first) - (first ? 0 : wide), placed(last) + (last < count - 1 ? 0 : wide)], words: steps.length, ...more };
  };
  const law = lawOf(steps.map((one) => ({ order: one.order, guesses: one.word.guesses })));
  if (law) {
    const orders = [...law.fits.keys()].sort((a, b) => a - b);
    const [first, last] = [orders[0], orders[orders.length - 1]];
    return result(first, last, law.fits.get(first)?.text ?? "", law.fits.get(last)?.text ?? "", { log: law.log, names: false, agree: orders.length });
  }
  const figures = steps.filter((one) => one.word.guesses.length && one.word.guesses[0].cost < 0.3).length;
  // Nothing can confirm a scale of two numbers. But the pins belong to them, and who reads what stands there can type it.
  if (words.length === 2 && figures === 2) {
    const [low, high] = steps.map(({ at }) => ((stroke) => (Math.abs(stroke - at) <= reach ? stroke : at))(nearestOf([...marks, ...few], at)));
    return { from: "", to: "", at: turned ? [high, low] : [low, high], parts: 1, span: [low, high], log: false, names: false, agree: 0, words: 2 };
  }
  if (!between && !beyond && !(farOff(ends) <= near && count > 2)) {
    // Numbers that are too small to be read still show which marks have one. The edge of the chart may stand in a row with them, and has none.
    return onMarks && marked.length > 2 && (side === "y" || figures >= steps.length * 0.5) ? result(0, count - 1, "", "", { log: false, names: false, agree: 0 }) : null;
  }
  const names = figures < steps.length * 0.5 && (side === "x" || ((between || beyond) && !onMarks));
  if (!names && count < 3) return null;
  return result(0, count - 1, names ? "1" : "", names ? String(count) : "", { log: false, names, agree: 0 });
}

/**
 * Lays a part of the page out on a sheet. `at` tells where a place on the sheet
 * lies in the picture. Writing that hardly leans stays sharper when no shades
 * are mixed. `core` is where the paper shows: a photo may have a table around it.
 */
function layOut({ grey, width, height }: Grey, area: Area, at: ((x: number, y: number) => Point) | null, core: Area = area, mixed = false, inside: (place: Point) => boolean = () => true): Sheet | null {
  const whole = { left: Math.floor(area.left), top: Math.floor(area.top), right: Math.ceil(area.right), bottom: Math.ceil(area.bottom) };
  const [wide, high] = [widthOf(whole), heightOf(whole)];
  if (wide < 6 || high < 6) return null;
  const counts = new Uint32Array(256);
  const shades = new Int16Array(wide * high).fill(-1);
  const shadeAt = (x: number, y: number) => grey[clamp(y, 0, height - 1) * width + clamp(x, 0, width - 1)];
  for (let y = 0; y < high; y += 1) {
    for (let x = 0; x < wide; x += 1) {
      let shade: number;
      if (!at) {
        const [px, py] = [whole.left + x, whole.top + y];
        if (px < 0 || py < 0 || px >= width || py >= height) continue;
        shade = grey[py * width + px];
      } else {
        const place = at(whole.left + x + 0.5, whole.top + y + 0.5);
        if (place.x < 0 || place.y < 0 || place.x >= width || place.y >= height || !inside(place)) continue;
        const [px, py] = mixed ? [Math.floor(place.x - 0.5), Math.floor(place.y - 0.5)] : [Math.floor(place.x), Math.floor(place.y)];
        const [fx, fy] = mixed ? [place.x - 0.5 - px, place.y - 0.5 - py] : [0, 0];
        shade = Math.round((shadeAt(px, py) * (1 - fx) + shadeAt(px + 1, py) * fx) * (1 - fy) + (shadeAt(px, py + 1) * (1 - fx) + shadeAt(px + 1, py + 1) * fx) * fy);
      }
      shades[y * wide + x] = shade;
      if (inArea(core, whole.left + x, whole.top + y)) counts[shade] += 1;
    }
  }
  // Ink runs from the paper of this strip to the strongest writing on it, darker or lighter.
  const paper = counts.reduce((best, count, one) => (count > counts[best] ? one : best), 0);
  const most = Math.max(paper - counts.findIndex((count) => count > 0), counts.findLastIndex((count) => count > 0) - paper);
  if (most < 40) return null;
  const inkAt: Ink = (x, y) => {
    const [px, py] = [x - whole.left, y - whole.top];
    const shade = px < 0 || py < 0 || px >= wide || py >= high ? -1 : shades[py * wide + px];
    return shade < 0 ? 0 : Math.min(1, Math.abs(shade - paper) / most);
  };
  return { area: whole, inkAt, known: new Map() };
}

/** Whether most words of a row are single signs with others close below them: words that run downwards. */
const isPiled = (row: readonly Word[], all: readonly Word[], height: number): boolean =>
  row.filter((word) => widthOf(word) < height * 1.3 && all.some((other) => other !== word && Math.abs(middleX(other) - middleX(word)) < height * 0.5 && other.top >= word.bottom - 1 && other.top - word.bottom < height * 0.45)).length > row.length * 0.5;

/** Reads what stands beside an axis. Null when nothing is printed there in an even row. The marks of an axis may stand out of the chart, up to the sides of `marked`: the writing begins beyond them. */
export function readLabels(page: Grey, axes: FoundAxes & { marked?: Area }, glyphs: readonly Glyph[], side: Side): AxisLabels | null {
  if (!glyphs.length) return null;
  const { box, tilt, marked = box } = axes;
  const outer = { left: Math.min(box.left, marked.left), top: Math.min(box.top, marked.top), right: Math.max(box.right, marked.right), bottom: Math.max(box.bottom, marked.bottom) };
  const size = Math.min(page.width, page.height);
  const [marks, few] = [axes.marks, axes.few].map((all) => all[side].map((mark) => straightened(mark, tilt)[side]).sort((a, b) => a - b));
  // From the straight page back into the picture.
  const back = tilt ? (x: number, y: number) => straightened({ x, y }, -tilt) : null;
  const corners = [straightened({ x: 0, y: 0 }, tilt), straightened({ x: page.width, y: 0 }, tilt), straightened({ x: 0, y: page.height }, tilt), straightened({ x: page.width, y: page.height }, tilt)];
  const all = { left: Math.min(...corners.map(({ x }) => x)), right: Math.max(...corners.map(({ x }) => x)), top: Math.min(...corners.map(({ y }) => y)), bottom: Math.max(...corners.map(({ y }) => y)) };
  const fit = (area: Area): Area => (tilt ? area : { left: clamp(area.left, 0, page.width), top: clamp(area.top, 0, page.height), right: clamp(area.right, 0, page.width), bottom: clamp(area.bottom, 0, page.height) });
  const [wide, high] = [size * 0.24, size * 0.13 + 3];
  const strips: (() => Strip | null)[] = [];
  const upright = (near: Strip["near"], area: Area, far: boolean) => {
    strips.push(() => {
      const beside = side === "x" ? { left: box.left, right: box.right } : { top: box.top, bottom: box.bottom };
      const sheet = layOut(page, fit(area), back, { ...area, ...beside, ...(near === "right" ? { left: area.right - size * 0.12 } : near === "left" ? { right: area.left + size * 0.12 } : {}) });
      if (!sheet) return null;
      const [from, to] = [sheet.area[near], near];
      const awayOf = (word: Word) => (to === "top" ? middleY(word) - from : to === "bottom" ? from - middleY(word) : to === "right" ? from - word.right : word.left - from);
      return { sheet, near, far, placeOf: side === "x" ? middleX : (word) => word.line, awayOf, leaning: false };
    });
  };
  if (side === "x") {
    const [foot, head] = [Math.ceil(outer.bottom) + 3, Math.floor(outer.top) - 3];
    upright("top", { ...all, top: foot, bottom: foot + high }, false);
    // Words can lean or stand on their heads below the axis, when there was no room for them.
    const deep = size * 0.3;
    for (const degrees of [-45, -90, 45, 90, -30, -60]) {
      strips.push(() => {
        const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)];
        const onPage = (x: number, y: number): Point => ({ x: x * cos - y * sin, y: x * sin + y * cos });
        const onSheet = ({ x, y }: Point): Point => ({ x: x * cos + y * sin, y: y * cos - x * sin });
        const edges = [box.left - deep, box.right + size * 0.1].flatMap((x) => [foot, foot + deep].map((y) => onSheet({ x, y })));
        const area = { left: Math.min(...edges.map(({ x }) => x)), right: Math.max(...edges.map(({ x }) => x)), top: Math.min(...edges.map(({ y }) => y)), bottom: Math.max(...edges.map(({ y }) => y)) };
        const sheet = layOut(page, area, (x, y) => straightened(onPage(x, y), -tilt), area, Math.abs(degrees) !== 90, (place) => ((y) => y >= foot && y < foot + deep)(straightened(place, tilt).y));
        if (!sheet) return null;
        // It is the end next to the axis that shows where a word belongs.
        const tip = (word: Word) => onPage(degrees < 0 ? word.right : word.left, word.line);
        return { sheet, near: degrees < 0 ? "right" : "left", far: false, placeOf: (word) => tip(word).x, awayOf: (word) => tip(word).y - foot, leaning: true };
      });
    }
    upright("bottom", { ...all, top: head - high, bottom: head }, true);
  } else {
    // What reaches the edge of a strip counts as cut. In a small picture the numbers end three pixels from the marks: where none could be read, a second look begins closer to them.
    for (const gap of [3, 2]) upright("right", { ...all, left: Math.floor(outer.left) - gap - wide, right: Math.floor(outer.left) - gap }, false);
    for (const gap of [3, 2]) upright("left", { ...all, left: Math.ceil(outer.right) + gap, right: Math.ceil(outer.right) + gap + wide }, true);
  }
  const besideBox = (place: number, room: number) => (side === "x" ? place > box.left - room && place < box.right + room : place > box.top - room && place < box.bottom + room);
  let spare: AxisLabels | null = null;
  /** Two numbers. Only where nothing else is found. */
  let pair: AxisLabels | null = null;
  /** Whether `spare` was found on a straight strip, as blots. */
  let blots = false;
  let straight = false;
  for (const make of strips) {
    const strip = make();
    if (!strip || (straight && strip.leaning)) continue;
    // Numbers in front of the axis count, even if nobody can read them. Those on the other side belong to another one.
    if (side === "y" && strip.far && spare && !spare.far) break;
    const found = wordsIn(strip, size, glyphs);
    let best: ReturnType<typeof readList> = null;
    const [start, end] = side === "x" ? [box.left, box.right] : [box.top, box.bottom];
    // Of two rows of numbers the one beside this chart counts, however long the one beside another chart is.
    const worth = (one: ReturnType<typeof readList>) => (one ? (one.from && !one.names ? (one.span[1] < start || one.span[0] > end ? 1000 : 2000) : 0) + one.words : 0);
    const lists = candidates(found, strip);
    // Names that lean leave high blots on a straight strip, and those that stand leave one sign above the other.
    const [row = []] = lists;
    straight ||= !strip.leaning && row.length > 1 && found.words.filter((word) => heightOf(word) > found.height * 1.8).length < found.words.length * 0.3 && !isPiled(row, found.words, found.height);
    const leaning = strip.leaning || (side === "x" && !straight);
    // Next to this chart there can be another one, with words of its own in the same row.
    const own = lists.map((list) => list.filter((word) => besideBox(strip.placeOf(word), found.height * 1.5))).filter((list, index) => list.length > 1 && list.length < lists[index].length);
    for (const words of [...lists, ...own]) {
      // What is left of a number can still fit in with others: of 1,250 and 2,500 at the edge of the picture 250 and 500 remain.
      const list = strip.leaning ? words : words.map((word) => (isCutOff(word, strip, found.height) ? { ...word, guesses: [] } : word));
      const labels = readList(list, marks, few, side, found.height, box, { ...strip, leaning });
      if (worth(labels) > worth(best)) best = labels;
    }
    if (!best) continue;
    const labels: AxisLabels = { ...best, far: strip.far };
    if (labels.words === 2 && !labels.from) {
      pair ??= labels;
      continue;
    }
    if (side === "y" && !labels.from) {
      spare ??= labels;
      continue;
    }
    if ((!labels.names && labels.from) || straight || side === "y") return labels;
    // The middle of a leaning word is not where it belongs. Its end next to the axis is.
    if (!spare || (blots && strip.leaning && labels.parts === spare.parts)) [spare, blots] = [labels, !strip.leaning];
  }
  return spare ?? pair;
}
