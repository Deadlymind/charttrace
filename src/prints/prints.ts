// Six charts from the archive. All of them are made up, and because they are,
// their true numbers are known: every reading can be checked.
import { dayOf } from "@/engine/dates";
import { chance } from "@/engine/drawing";
import type { Kind } from "@/engine/document";
import { type Axes, readEnds } from "@/engine/scale";
import type { Area, Point } from "@/engine/types";
import { locale } from "@/i18n";
import { draw, fold, layPaper, letter, type Pen, rule, stamp } from "./paper";

export type PrintId = "hats" | "umbrellas" | "biscuits" | "sermons" | "rabbits" | "cat";
export type PrintSeries = {
  /** English name, for the table. */
  name: string;
  kind: Kind;
  /** A place on the mark, where a person would click. */
  seed: Point;
  /** The numbers it was drawn from. For bars, x is the place in the row. */
  truth: readonly (readonly [x: number, y: number])[];
};
export type Print = {
  id: PrintId;
  title: string;
  /** Size of the paper, in CSS pixels. */
  width: number;
  height: number;
  /** The room between the axes. */
  plot: Area;
  /** The values at the ends of the plot: left, right, bottom, top. */
  ends: readonly [string, string, string, string];
  logs: readonly [boolean, boolean];
  /** Distance between points along X, in units of X. Between dates these are days, and 30 stands for a month. */
  step?: number;
  /** What the bars stand for, from left to right, in the language of the page. */
  labels?: () => readonly string[];
  series: readonly PrintSeries[];
  /** Draws the print. `say` puts its words into the language of the page. */
  paint: (pen: Pen, say: (text: string) => string) => void;
};

/** The place of a pair of values on a print. */
export function placeOn({ plot, ends, logs }: Pick<Print, "plot" | "ends" | "logs">, x: number, y: number): Point {
  const part = (value: number, side: 0 | 1) => {
    const [from, to] = readEnds(ends.slice(side * 2, side * 2 + 2)).ends;
    return logs[side] ? Math.log(value / from) / Math.log(to / from) : (value - from) / (to - from);
  };
  return { x: plot.left + (plot.right - plot.left) * part(x, 0), y: plot.bottom - (plot.bottom - plot.top) * part(y, 1) };
}

/** The axes of a print the way the editor wants them, in pixels of a scan that is `scale` times as large. */
export function axesOf({ plot, ends, logs }: Print, scale: number): Axes {
  const at = (x: number, y: number) => ({ x: x * scale, y: y * scale });
  return {
    pins: [at(plot.left, plot.bottom), at(plot.right, plot.bottom), at(plot.left, plot.bottom), at(plot.left, plot.top)],
    values: [...ends],
    logs,
    tilted: false,
    frame: { left: plot.left * scale - 4, top: plot.top * scale - 4, right: plot.right * scale + 4, bottom: plot.bottom * scale + 4 },
  };
}

const brown = "#3a2a1c";
const sepia = "#c4a263";

export const firstYear = 1894;
export const hatsLost = [96, 128, 117, 164, 203, 188, 241, 276, 318, 437, 352, 298, 331, 284, 262, 215, 227, 174, 139, 158] as const;

/** The print of the home page. On phones it is set anew in a narrow format, not made smaller. */
export function hats(narrow = false): Print {
  const plot = narrow ? { left: 32, right: 336, top: 72, bottom: 272 } : { left: 80, right: 840, top: 72, bottom: 392 };
  const [width, height] = narrow ? [352, 312] : [880, 440];
  const print: Print = {
    id: "hats",
    title: "Hats lost to the wind on Brinmouth Pier",
    width,
    height,
    plot,
    ends: ["1894", "1913", "0", "500"],
    logs: [false, false],
    step: 1,
    series: [{ name: "Hats lost", kind: "line", seed: { x: 0, y: 0 }, truth: hatsLost.map((value, index) => [firstYear + index, value]) }],
    paint: (pen, say) => {
      layPaper(pen, width, height, "#e9d8ac", 1, 1894);
      if (!narrow) fold(pen, 500, height);
      pen.strokeStyle = brown;
      pen.lineWidth = 1.4;
      const rim = narrow ? 4.5 : 9.5;
      pen.strokeRect(rim, rim, width - 2 * rim, height - 2 * rim);
      pen.lineWidth = 0.5;
      if (!narrow) pen.strokeRect(12.5, 12.5, width - 25, height - 25);
      const { left, right, top, bottom } = print.plot;
      const at = (year: number, value: number) => placeOn(print, year, value);
      letter(pen, say(print.title), narrow ? width / 2 : left, narrow ? 38 : 42, { size: narrow ? 17 : 25, colour: brown, style: "italic 600", align: narrow ? "center" : "left", width: narrow ? width - 40 : right - left - 180 });
      letter(pen, say("Counted by the pier master every September"), narrow ? width / 2 : left, narrow ? 55 : 60, { size: narrow ? 10.5 : 13, colour: "#5b4630", style: "400", align: narrow ? "center" : "left", width: narrow ? width - 40 : 460 });
      for (let year = firstYear; year <= 1913; year += 1) rule(pen, at(year, 0).x, top, at(year, 0).x, bottom, 0.8, sepia);
      for (let value = 0; value <= 500; value += 100) {
        const { y } = at(firstYear, value);
        rule(pen, left, y, right, y, 0.8, sepia);
        letter(pen, String(value), left - 7, y + 4, { size: narrow ? 10.5 : 12.5, colour: brown, style: "500", align: "right" });
      }
      for (let year = narrow ? 1895 : firstYear; year <= 1913; year += narrow ? 5 : 2) letter(pen, String(year), at(year, 0).x, bottom + (narrow ? 15 : 18), { size: narrow ? 10.5 : 12.5, colour: brown, style: "500", align: "center" });
      rule(pen, left - 1.6, top, left - 1.6, bottom + 1, 1.8, brown);
      rule(pen, left - 2.5, bottom + 0.4, right, bottom + 0.4, 1.8, brown);
      if (!narrow) stamp(pen, [say("Harbour office"), say("Not to be lent out")], 758, 40, 128, -0.07, "#a5382a", 7);
      draw(pen, print.series[0].truth.map(([year, value]) => at(year, value)), narrow ? 2.2 : 3, "#33241a", 0.3, 1903);
    },
  };
  // On the line, half way between the third and the fourth year.
  const [a, b] = [placeOn(print, 1896, hatsLost[2]), placeOn(print, 1897, hatsLost[3])];
  return { ...print, series: [{ ...print.series[0], seed: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }] };
}

const umbrellaData = {
  Black: [62, 71, 68, 80, 92, 87, 101, 96, 84, 77, 66, 58],
  Red: [18, 22, 31, 29, 42, 55, 61, 74, 88, 97, 104, 99],
  Green: [44, 39, 47, 52, 45, 36, 33, 28, 35, 41, 38, 30],
} as const;

const umbrellas: Print = {
  id: "umbrellas",
  title: "Umbrellas left on the night train",
  width: 640,
  height: 440,
  plot: { left: 64, right: 548, top: 84, bottom: 380 },
  ends: ["1925", "1936", "0", "120"],
  logs: [false, false],
  step: 1,
  series: Object.entries(umbrellaData).map(([name, values], index) => ({ name, kind: "line" as const, seed: { x: 0, y: index }, truth: values.map((value, year) => [1925 + year, value] as const) })),
  paint: (pen, say) => {
    const print = umbrellas;
    layPaper(pen, 640, 440, "#f3ead2", 0.45, 1936);
    const { left, right, top, bottom } = print.plot;
    pen.fillStyle = "#2b2a2c";
    pen.fillRect(24, 24, 592, 5);
    letter(pen, say(print.title), 24, 58, { size: 25, colour: "#2b2a2c", style: "700", width: 592 });
    for (let value = 0; value <= 120; value += 20) {
      const { y } = placeOn(print, 1925, value);
      rule(pen, left, y, right, y, 0.7, "#c3b790");
      letter(pen, String(value), left - 9, y + 4, { size: 12.5, colour: "#2b2a2c", style: "500", align: "right" });
    }
    rule(pen, left, bottom, right, bottom, 1.6, "#2b2a2c");
    for (let year = 1925; year <= 1936; year += 1) {
      const { x } = placeOn(print, year, 0);
      rule(pen, x, bottom, x, bottom + 6, 1.2, "#2b2a2c");
      letter(pen, String(year), x, bottom + 21, { size: 12, colour: "#2b2a2c", style: "500", align: "center" });
    }
    const colours = ["#2b2a2c", "#bb3527", "#2c7763"];
    print.series.forEach((series, index) => {
      const points = series.truth.map(([year, value]) => placeOn(print, year, value));
      draw(pen, points, 3.2, colours[index], 0.15, index + 5);
      const end = points[points.length - 1];
      letter(pen, say(series.name), end.x + 9, end.y + 5, { size: 14, colour: colours[index], style: "700", width: 74 });
    });
  },
};

const councilData = { Plain: [46, 58, 71, 64, 52, 39, 28, 24, 61, 77, 83, 97], Chocolate: [88, 94, 121, 109, 96, 81, 57, 49, 112, 134, 151, 186] } as const;
const months = (length: "narrow" | "short") => {
  const { format } = new Intl.DateTimeFormat(locale(), { month: length, timeZone: "UTC" });
  return Array.from({ length: 12 }, (_, month) => format(Date.UTC(1958, month, 1)));
};
const barWidth = 17;
const barAt = (month: number, second: boolean) => 58 + month * 44.5 + 7 + (second ? barWidth : 0);

const biscuits: Print = {
  id: "biscuits",
  title: "Biscuits eaten at council meetings",
  width: 640,
  height: 440,
  plot: { left: 52, right: 596, top: 92, bottom: 384 },
  ends: ["0", "12", "0", "200"],
  logs: [false, false],
  labels: () => months("short"),
  series: Object.entries(councilData).map(([name, values]) => ({ name, kind: "bars" as const, seed: { x: 0, y: 0 }, truth: values.map((value, month) => [month + 1, value] as const) })),
  paint: (pen, say) => {
    const print = biscuits;
    layPaper(pen, 640, 440, "#f6f1e3", 0.2, 1958);
    const { left, right, bottom } = print.plot;
    letter(pen, say(print.title), 28, 50, { size: 24, colour: "#22323a", style: "700", face: "text", width: 584 });
    const colours = ["#2f8f96", "#e08a1e"];
    let x = 28;
    print.series.forEach((series, index) => {
      pen.fillStyle = colours[index];
      pen.fillRect(x, 63, 11, 11);
      const name = say(series.name);
      letter(pen, name, x + 17, 73, { size: 13, colour: "#22323a", style: "500", face: "text" });
      x += 40 + pen.measureText(name).width;
    });
    for (let value = 0; value <= 200; value += 50) {
      const { y } = placeOn(print, 0, value);
      rule(pen, left, y, right, y, 0.8, "#c9c6b6");
      letter(pen, String(value), left - 8, y + 4, { size: 12, colour: "#22323a", style: "500", face: "text", align: "right" });
    }
    print.series.forEach((series, index) => {
      pen.fillStyle = colours[index];
      series.truth.forEach(([month, value]) => {
        const { y } = placeOn(print, 0, value);
        pen.fillRect(barAt(month - 1, index === 1), y, barWidth, bottom - y);
      });
    });
    rule(pen, left, bottom + 0.5, right, bottom + 0.5, 1.4, "#22323a");
    months("narrow").forEach((month, index) => {
      letter(pen, month, barAt(index, true), bottom + 18, { size: 12.5, colour: "#22323a", style: "600", face: "text", align: "center" });
    });
  },
};

/** Beards and sermons: 38 clergymen, made up from a fixed row of numbers. */
const clergy = (() => {
  const next = chance(1911);
  return Array.from({ length: 38 }, () => {
    const beard = Math.round((1 + next() * 17.5) * 4) / 4;
    const minutes = 9 + beard * 2.05 + (next() + next() + next() - 1.5) * 11;
    return [beard, Math.round(Math.min(57, Math.max(4, minutes)))] as const;
  });
})();

const sermons: Print = {
  id: "sermons",
  title: "Length of beard and length of sermon",
  width: 520,
  height: 480,
  plot: { left: 66, right: 486, top: 78, bottom: 408 },
  ends: ["0", "20", "0", "60"],
  logs: [false, false],
  series: [{ name: "Sermon", kind: "dots", seed: { x: 0, y: 0 }, truth: clergy }],
  paint: (pen, say) => {
    const print = sermons;
    layPaper(pen, 520, 480, "#ecdfbd", 0.8, 1911);
    const { left, right, top, bottom } = print.plot;
    letter(pen, say(print.title), 276, 46, { size: 23, colour: brown, style: "600", align: "center", width: 440 });
    pen.strokeStyle = brown;
    pen.lineWidth = 1.2;
    pen.strokeRect(left, top, right - left, bottom - top);
    for (let inch = 0; inch <= 20; inch += 5) {
      const { x } = placeOn(print, inch, 0);
      rule(pen, x, bottom, x, bottom - 8, 1.1, brown);
      letter(pen, String(inch), x, bottom + 17, { size: 12.5, colour: brown, style: "500", align: "center" });
    }
    for (let minute = 0; minute <= 60; minute += 10) {
      const { y } = placeOn(print, 0, minute);
      rule(pen, left, y, left + 8, y, 1.1, brown);
      letter(pen, String(minute), left - 8, y + 4, { size: 12.5, colour: brown, style: "500", align: "right" });
    }
    letter(pen, say("Beard, inches"), (left + right) / 2, bottom + 40, { size: 13.5, colour: brown, style: "italic 500", align: "center" });
    pen.save();
    pen.translate(24, (top + bottom) / 2);
    pen.rotate(-Math.PI / 2);
    letter(pen, say("Sermon, minutes"), 0, 4, { size: 13.5, colour: brown, style: "italic 500", align: "center" });
    pen.restore();
    pen.fillStyle = "#4a2f22";
    for (const [beard, minutes] of print.series[0].truth) {
      const { x, y } = placeOn(print, beard, minutes);
      pen.beginPath();
      pen.arc(x, y, 4.6, 0, Math.PI * 2);
      pen.fill();
    }
  },
};

const warren = [2, 5, 9, 21, 34, 88, 170, 410, 690, 1900, 3600] as const;

const rabbits: Print = {
  id: "rabbits",
  title: "Rabbits on the vicarage lawn",
  width: 560,
  height: 440,
  plot: { left: 74, right: 524, top: 70, bottom: 376 },
  ends: ["1962", "1972", "1", "10000"],
  logs: [false, true],
  step: 1,
  series: [{ name: "Rabbits", kind: "line", seed: { x: 0, y: 0 }, truth: warren.map((value, index) => [1962 + index, value]) }],
  paint: (pen, say) => {
    const print = rabbits;
    layPaper(pen, 560, 440, "#eef3ea", 0.12, 1971);
    const { left, right, top, bottom } = print.plot;
    const [green, black] = ["#9fc3a4", "#25302b"];
    for (let year = 1962; year <= 1972; year += 1) rule(pen, placeOn(print, year, 1).x, top, placeOn(print, year, 1).x, bottom, 0.7, green);
    for (let power = 0; power <= 4; power += 1) {
      for (let times = 1; times < 10 && (power < 4 || times === 1); times += 1) {
        const { y } = placeOn(print, 1962, times * 10 ** power);
        rule(pen, left, y, right, y, times === 1 ? 1.3 : 0.5, times === 1 ? "#7eab86" : green);
      }
      letter(pen, String(10 ** power), left - 8, placeOn(print, 1962, 10 ** power).y + 4, { size: 13, colour: black, face: "typewriter", style: "700", align: "right" });
    }
    letter(pen, say(print.title), left, 44, { size: 19, colour: black, face: "typewriter", style: "700", width: right - left });
    for (let year = 1962; year <= 1972; year += 2) letter(pen, String(year), placeOn(print, year, 1).x, bottom + 20, { size: 13, colour: black, face: "typewriter", style: "700", align: "center" });
    draw(pen, print.series[0].truth.map(([year, value]) => placeOn(print, year, value)), 2.4, "#2a3fa8", 0, 2);
  },
};

/** Month by month from January 1931. Every August somebody else had to feed the cat. */
const pounds = [
  [8.4, 8.6, 8.9, 9.1, 9.4, 9.6, 9.9, 8.7, 9.3, 10, 10.4, 10.9],
  [11.5, 11.7, 11.9, 12.2, 12.4, 12.7, 12.9, 11.3, 12.1, 12.9, 13.4, 13.9],
  [14.6, 14.8, 15, 15.3, 15.5, 15.7, 16, 14.1, 15, 15.9, 16.4, 17],
  [17.8],
] as const;

const cat: Print = {
  id: "cat",
  title: "Weight of the post office cat",
  width: 640,
  height: 420,
  plot: { left: 60, right: 600, top: 92, bottom: 356 },
  ends: ["1931-01-01", "1934-01-01", "6", "18"],
  logs: [false, false],
  step: 30,
  series: [{ name: "Pounds", kind: "line", seed: { x: 0, y: 0 }, truth: pounds.flatMap((year, index) => year.map((value, month) => [dayOf(1931 + index, month + 1), value] as const)) }],
  paint: (pen, say) => {
    const print = cat;
    layPaper(pen, 640, 420, "#f3e2da", 0.35, 1934);
    const { left, right, top, bottom } = print.plot;
    const [ink, pale] = ["#34304a", "#cbb3ae"];
    letter(pen, say(print.title), left, 46, { size: 25, colour: ink, style: "600", width: right - left });
    letter(pen, say("In pounds. Every August the postmaster is on holiday."), left, 68, { size: 13.5, colour: ink, style: "italic 500", width: right - left });
    for (let value = 6; value <= 18; value += 2) {
      const { y } = placeOn(print, dayOf(1931), value);
      rule(pen, left, y, right, y, 0.7, pale);
      letter(pen, String(value), left - 9, y + 4, { size: 12.5, colour: ink, style: "500", align: "right" });
    }
    for (let month = 0; month <= 36; month += 1) {
      const { x } = placeOn(print, dayOf(1931 + Math.floor(month / 12), (month % 12) + 1), 6);
      const january = month % 12 === 0;
      if (january) rule(pen, x, top, x, bottom, 0.7, pale);
      rule(pen, x, bottom, x, bottom + (january ? 9 : 4), january ? 1.4 : 0.9, ink);
      if (january) letter(pen, String(1931 + month / 12), x, bottom + 25, { size: 12.5, colour: ink, style: "500", align: "center" });
    }
    rule(pen, left, bottom, right, bottom, 1.5, ink);
    draw(pen, print.series[0].truth.map(([day, value]) => placeOn(print, day, value)), 2.6, "#6a3a86", 0.1, 31);
  },
};

/** Puts the click of each series onto its own mark, where nothing else is. */
function aim(print: Print, places: readonly Point[]): Print {
  return { ...print, series: print.series.map((series, index) => ({ ...series, seed: places[index] })) };
}
const between = (print: Print, series: number, index: number): Point => {
  const [a, b] = [index, index + 1].map((at) => placeOn(print, ...print.series[series].truth[at]));
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
};

const others = {
  umbrellas: aim(umbrellas, [between(umbrellas, 0, 3), between(umbrellas, 1, 1), between(umbrellas, 2, 8)]),
  biscuits: aim(biscuits, [{ x: barAt(2, false) + 8, y: 370 }, { x: barAt(2, true) + 8, y: 370 }]),
  sermons: aim(sermons, [placeOn(sermons, ...clergy[0])]),
  rabbits: aim(rabbits, [between(rabbits, 0, 4)]),
  cat: aim(cat, [between(cat, 0, 4)]),
};

export const printIds: readonly PrintId[] = ["hats", "umbrellas", "biscuits", "sermons", "rabbits", "cat"];
export const printOf = (id: PrintId, narrow = false): Print => (id === "hats" ? hats(narrow) : others[id]);
export const isPrintId = (value: unknown): value is PrintId => typeof value === "string" && (printIds as readonly string[]).includes(value);
