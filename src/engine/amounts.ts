// Numbers the way people type them, and the way they are printed at an axis:
// 1,5 and 1.5, 1 200 and 1,200, 10^3, $70, 70 % and 70 Mio. €.
import { isMonth, latinDigits } from "./dates";

/** The sign in front of the decimals. The other one parts the thousands. */
export type Sign = "." | ",";

/** Words behind a number that make it larger, in the languages of the app. A small m may as well stand for metres, so it is none of them. */
const larger = {
  1e3: "k K tsd tausend thousand mille mil mila duizend tys тыс тис bin ribu ألف हज़ार হাজার ہزار",
  1e5: "lakh लाख লাখ لاکھ",
  1e6: "M mio mill mn mln million millions millionen millón millones milione milioni milhão milhões miljoen milion miliony milionów млн milyon juta مليون ملايين",
  1e7: "crore करोड़ কোটি کروڑ",
  1e9: "B bn mrd mld billion billions milliarde milliarden milliard milliards miliardo miliardi bilhão bilhões miljard miliard miliardy miliardów млрд milyar miliar مليار",
  1e12: "tn trillion trillions billionen трлн trilyon triliun",
};
const sizes = new Map(Object.entries(larger).flatMap(([times, words]) => words.split(" ").map((word) => [word, Number(times)] as const)));
/** A single letter counts only as it stands in the list: M is a million, and m is not. */
const sizeOf = (word: string): number => sizes.get(word.length > 1 ? word.toLowerCase().replace(/\.$/, "") : word) ?? 1;

/** A number without spaces, and with signs that a program knows. */
const bareText = (text: string): string =>
  latinDigits(text)
    .replace(/[\u2212\u2013]/g, "-")
    .replace(/[\s\u00a0\u202f'’\u066c]/g, "")
    .replace(/\u066b/g, ".");

/** One mark with exactly three digits behind it: 1.234 and 1,234 can be read in two ways. */
const isOpen = (plain: string): boolean => /^[+-]?[1-9]\d{0,2}[.,]\d{3}$/.test(plain);

/** A number alone, without anything around it. */
function plainNumber(plain: string, sign: Sign | null): number {
  const power = /^([+-]?\d+(?:[.,]\d+)?)?(?:\*|x|×)?10\^?\(?([+-]?\d+)\)?$/i.exec(plain);
  if (power && plain.includes("^")) return Number((power[1] ?? "1").replace(",", ".")) * 10 ** Number(power[2]);
  const without = (mark: Sign) => plain.replaceAll(mark, "").replace(",", ".");
  if (isOpen(plain) && sign) return Number(plain.includes(sign) ? plain.replace(",", ".") : plain.replace(/[.,]/, ""));
  // One comma is a decimal comma, unless exactly three digits follow a short group: 1,200. With both signs the last one is the decimal: 1.234,5.
  const even = /^[+-]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(plain) ? without(",") : /^[+-]?\d{1,3}(\.\d{3}){2,}$|^[+-]?\d{1,3}(\.\d{3})+,\d+$/.test(plain) ? without(".") : plain.replace(",", ".");
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(even) ? Number(even) : Number.NaN;
}

export type Amount = {
  /** NaN when it is no number. */
  value: number;
  /** What a word behind it makes of it: a million for "70 Mio". */
  times: number;
  /** What it counts: %, $, kg. Empty when nothing stands there. */
  unit: string;
  /** The sign for decimals, as far as this number shows it by itself. */
  sign: Sign | null;
  /** It can be read in two ways, and nobody has said which one is right. */
  open: boolean;
};

/** Takes apart what was typed. */
export function amountOf(text: string, sign: Sign | null = null): Amount {
  const describe = (number: string, times: number, unit: string): Amount => {
    const plain = bareText(number);
    const value = plainNumber(plain, sign);
    const marks = plain.replace(/[^.,]/g, "");
    const last = marks.slice(-1) as Sign;
    // 1.200.000 has more than one point, so that cannot be the sign for decimals.
    const parts = marks.length > 1 && new Set(marks).size === 1;
    const shown = !marks || isOpen(plain) || Number.isNaN(value) ? null : parts ? (last === "." ? "," : ".") : last;
    return { value: times === 1 ? value : Number((value * times).toPrecision(15)), times, unit, sign: shown, open: isOpen(plain) && !sign };
  };
  const whole = describe(text, 1, "");
  if (!Number.isNaN(whole.value) || !/\d/.test(latinDigits(text))) return whole;
  const plain = latinDigits(text).trim();
  const front = /^([+\-\u2212\u2013]?)\s*([A-Z]{0,3}\p{Sc}|[A-Z]{3}(?=[\s\d]))\s*(?=[+\-\u2212\u2013\d.,])/u.exec(plain);
  const bare = front ? front[1] + plain.slice(front[0].length) : plain;
  const [, number = bare, behind = ""] = /^(.*\d)\s*([^\d\s.,][^\d]*)$/u.exec(bare) ?? [];
  const words: string[] = behind.match(/\p{Sc}|[^\s\p{Sc}]+/gu) ?? [];
  // A name of a month belongs to a date.
  if (words.length && (!/[\p{L}\p{Sc}%‰°]/u.test(behind) || behind.length > 24 || words.some(isMonth))) return whole;
  const times = words.length ? sizeOf(words[0]) : 1;
  const unit = [front?.[2] ?? "", ...words.slice(times === 1 ? 0 : 1)].join("").toLowerCase().replace(/\.$/, "");
  return describe(number, times, unit);
}

/** What a text means as a number. Units do not count, and words such as "Mio" do. */
export const readNumber = (text: string, sign: Sign | null = null): number => amountOf(text, sign).value;

/** The sign for decimals that some numbers have in common. Null when they do not show it, or contradict each other. */
export function signIn(texts: readonly string[]): Sign | null {
  const signs = new Set(texts.flatMap((text) => amountOf(text).sign ?? []));
  return signs.size === 1 ? [...signs][0] : null;
}
