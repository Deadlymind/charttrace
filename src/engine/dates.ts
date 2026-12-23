// Dates on an axis. Here a date is a number like any other: the days since the
// first of January 1970, without hours and without time zones.

const dayLength = 86_400_000;
export const yearLength = 365.2425;

/** The number of a day, or NaN when the calendar has no such day. */
export function dayOf(year: number, month = 1, date = 1): number {
  const moment = new Date(0);
  moment.setUTCFullYear(year, month - 1, date);
  const real = moment.getUTCFullYear() === year && moment.getUTCMonth() === month - 1 && moment.getUTCDate() === date;
  return real ? Math.round(moment.getTime() / dayLength) : Number.NaN;
}

const calendarOf = (day: number) => {
  const moment = new Date(Math.round(day) * dayLength);
  return { year: moment.getUTCFullYear(), month: moment.getUTCMonth() + 1, date: moment.getUTCDate() };
};

const [firstDay, lastDay] = [dayOf(1), dayOf(9999, 12, 31)];
/** Whether a day can be written with four digits for the year. */
export const isDay = (day: number): boolean => day >= firstDay - 0.5 && day <= lastDay + 0.5;

export type Precision = "year" | "month" | "day";
/** Writes a day the way files and spreadsheets understand it everywhere: 2024-03-31. */
export function writeDay(day: number, precision: Precision = "day"): string {
  const { year, month, date } = calendarOf(day);
  return [String(year).padStart(4, "0"), String(month).padStart(2, "0"), String(date).padStart(2, "0")].slice(0, { year: 1, month: 2, day: 3 }[precision]).join("-");
}

/** The first digit of the scripts that write numbers with digits of their own. */
const zeros = [0x660, 0x6f0, 0x966, 0x9e6, 0xff10];
export const latinDigits = (text: string): string =>
  text.replace(/\p{Nd}/gu, (digit) => {
    const code = digit.codePointAt(0) ?? 0;
    const zero = zeros.find((one) => code >= one && code < one + 10);
    return zero === undefined ? digit : String(code - zero);
  });

const languages = ["en", "en-GB", "de", "fr", "es", "it", "pt", "nl", "pl", "ru", "uk", "tr", "id", "ar", "ur", "hi", "bn"];
let names: Map<string, number> | undefined;
/** The months in all languages of the app, long and short, also as they are written after a day. */
function monthNames(): Map<string, number> {
  if (names) return names;
  names = new Map();
  for (const language of languages) {
    for (const month of ["long", "short"] as const) {
      for (const day of [undefined, "numeric"] as const) {
        const format = new Intl.DateTimeFormat(language, { month, day, timeZone: "UTC", calendar: "gregory" });
        for (let index = 0; index < 12; index += 1) {
          const name = format.formatToParts(Date.UTC(2023, index, 1)).find(({ type }) => type === "month")?.value;
          const bare = name?.toLowerCase().replace(/\.$/, "");
          if (bare && !names.has(bare)) names.set(bare, index + 1);
        }
      }
    }
  }
  return names;
}

/** Whether a word names a month in one of these languages. */
export const isMonth = (word: string): boolean => monthNames().has(word.toLowerCase().replace(/\.$/, ""));

/**
 * Reads a date the way people write it: 2024-03-31, 2024-03, 31.3.2024,
 * Mar 2024, 31 March 2024 or Q1 2024. NaN when it is none, or when it can be
 * read in two ways, as 3/4/2024 can. With `years`, 2024 is its first day.
 */
export function readDay(text: string, years = false): number {
  const plain = latinDigits(text).trim().toLowerCase();
  const parts = (pattern: RegExp) => pattern.exec(plain)?.slice(1).map((part) => Number(part ?? 1));
  if (years && /^\d{4}$/.test(plain)) return dayOf(Number(plain));
  // Largest part first. With two parts a point would be a decimal point.
  const falling = parts(/^(\d{4})[-/](\d{1,2})(?:[-/](\d{1,2}))?$/) ?? parts(/^(\d{4})\.(\d{1,2})\.(\d{1,2})\.?$/) ?? parts(/^(\d{4})\s*[年년]\s*(\d{1,2})\s*[月월](?:\s*(\d{1,2})\s*[日일])?$/);
  if (falling) return dayOf(falling[0], falling[1], falling[2]);
  const pointed = parts(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})$/);
  if (pointed) return dayOf(pointed[2], pointed[1], pointed[0]);
  const short = parts(/^(\d{1,2})[/-](\d{4})$/);
  if (short) return dayOf(short[1], short[0]);
  const mixed = parts(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (mixed) {
    const [a, b, year] = mixed;
    if (a > 12) return dayOf(year, b, a);
    return b > 12 || a === b ? dayOf(year, a, b) : Number.NaN;
  }
  const quarter = parts(/^q([1-4])[\s/-]*(\d{4})$/) ?? parts(/^(\d{4})[\s/-]*q([1-4])$/)?.reverse();
  if (quarter) return dayOf(quarter[1], quarter[0] * 3 - 2);
  // Words: one of them names the month. Short ones beside it are endings or prepositions: 1st, 3 de marzo de 2024.
  const words = plain.replace(/['’](\d\d)(?!\d)/, (_, end: string) => (Number(end) < 70 ? `20${end}` : `19${end}`)).match(/[\p{L}\p{M}]+|\d+/gu) ?? [];
  const letters = words.filter((word) => !/^\d/.test(word));
  if (!letters.length) return Number.NaN;
  const months = letters.flatMap((word) => monthNames().get(word) ?? []);
  const numbers = words.filter((word) => /^\d/.test(word));
  const year = numbers.find((word) => word.length === 4);
  const date = numbers.find((word) => word.length < 3);
  if (months.length !== 1 || !year || numbers.length > (date ? 2 : 1) || letters.some((word) => word.length > 3 && !monthNames().has(word))) return Number.NaN;
  return dayOf(Number(year), months[0], Number(date ?? 1));
}

/** Steps of a calendar. Months and years are not all equally long, so they cannot be counted in days. */
export type CalendarStep = { unit: "day" | "month"; count: number };
const step = (unit: CalendarStep["unit"], count: number): CalendarStep => ({ unit, count });
/** Steps for points: day, week, month, quarter, year and rounds of years. */
export const pointSteps: readonly CalendarStep[] = [step("day", 1), step("day", 7), ...[1, 3, 12, 60, 120, 600, 1200].map((count) => step("month", count))];
/** Steps for the marks of an axis, which may also stand for two weeks or half a year. */
export const markSteps: readonly CalendarStep[] = [step("day", 1), step("day", 2), step("day", 7), step("day", 14), ...[1, 2, 3, 6, 12, 24, 60, 120, 240, 600, 1200, 6000, 12000].map((count) => step("month", count))];

export const daysIn = ({ unit, count }: CalendarStep): number => (unit === "day" ? count : (count * yearLength) / 12);

/** The step that comes closest to a number of days. */
export function stepNear(days: number, steps: readonly CalendarStep[]): CalendarStep {
  const off = (one: CalendarStep) => Math.abs(Math.log(daysIn(one) / days));
  return steps.reduce((best, one) => (off(one) < off(best) ? one : best));
}

/** All days between two ends that a calendar step falls on. Weeks begin on Mondays, everything longer on the first of a month. */
export function daysBetween(from: number, to: number, { unit, count }: CalendarStep, limit = 5000): number[] {
  const [low, high] = from < to ? [from, to] : [to, from];
  if (!(high - low < limit * daysIn({ unit, count }))) return [];
  const list: number[] = [];
  if (unit === "day") {
    const monday = count % 7 ? 0 : 4;
    for (let day = Math.ceil((low - monday) / count - 1e-6) * count + monday; day <= high + 1e-6; day += count) list.push(day);
    return list;
  }
  const first = calendarOf(Math.floor(low));
  for (let month = Math.floor((first.year * 12 + first.month - 1) / count) * count; ; month += count) {
    const day = dayOf(Math.floor(month / 12), (month % 12) + 1);
    // Written this way round, a day beyond all calendars ends the loop as well.
    if (!(day <= high + 1e-6)) return list;
    if (day >= low - 1e-6) list.push(day);
  }
}
