// The charts of the measurement: what is drawn, in which style, with which
// numbers. All numbers come from a seed, so the same seed gives the same charts
// again, and a new seed gives charts that nobody has seen yet.

/** One axis: with names, or with numbers from `min` to `max`. */
export type Axis = {
  cats?: readonly string[];
  /** The first and the last name stand at the ends of the axis, and not in the middle of a room of their own. */
  on?: boolean;
  /** Print only every second, third … name. */
  every?: number;
  /** Turn the names by so many degrees. */
  turn?: number;
  min?: number;
  max?: number;
  step?: number;
  /** Where numbers are printed, when they do not begin at `min`. */
  marks?: readonly number[];
  log?: boolean;
  /** Print 10⁴ instead of 10000. */
  powers?: boolean | number;
  /** How a number is printed. */
  fmt?: (value: number) => string;
  /** The title of the axis. */
  name?: string;
  /** The numbers stand on the right. */
  right?: boolean;
};
export type Marker = "circle" | "square" | "triangle" | "diamond";
/** The numbers of a series: one for each name, or pairs of X and Y. */
export type Values = readonly number[] | readonly (readonly [number, number])[];
export type Row = {
  /** Left out for bars that lie. */
  type?: "bar" | "line" | "area" | "dot";
  name?: string;
  color: string;
  data: Values;
  width?: number;
  dash?: readonly number[];
  step?: boolean;
  /** The colour below the edge of an area, or inside bars and dots that have an outline of their own. */
  fill?: string;
  edge?: string;
  marker?: Marker;
  hollow?: boolean;
  r?: number;
  /** The colour of the marks, when it is not that of the line. */
  dots?: string;
  /** Only the last point has a mark, as newspapers like it. */
  last?: boolean;
};
export type Chart = {
  /** Size in CSS pixels, and how many real pixels each of them has. */
  w?: number;
  h?: number;
  dpr?: number;
  /** Bars that lie have their names on Y. */
  kind?: "lying";
  font?: string;
  size?: number;
  /** Colours of the words, the page, the field of the chart, the grid and the axes. Null leaves a part out. */
  ink?: string;
  bg?: string;
  plotBg?: string;
  grid?: string | null;
  gridX?: string;
  gridWidth?: number;
  minor?: string;
  axisX?: string | null;
  axisY?: string | null;
  axisWidth?: number;
  axisAtZero?: boolean;
  box?: string;
  ticks?: string;
  tickLen?: number;
  /** The marks of an axis with names stand between the names. */
  between?: boolean;
  /** Lines may lie between the pixels, and limits need not be round. */
  soft?: boolean;
  loose?: boolean;
  /** Margins: left, top, right, bottom. */
  m?: { l?: number; t?: number; r?: number; b?: number };
  title?: string;
  legend?: "bottom" | "left" | "right" | "top" | "beside";
  stacked?: boolean;
  overlap?: number;
  gapWidth?: number;
  /** Print the value above each bar. */
  values?: boolean;
  x: Axis;
  y: Axis;
  series: Row[];
  /** Bars begin and end on whole pixels, so that their outlines are sharp. */
  snap?: boolean;
  /** What happens to the finished picture: saved as JPEG, turned like a sheet that lies askew, enlarged or reduced. */
  jpeg?: number;
  tilt?: number;
  resize?: number;
  /** The picture was cut off on the left, through the printed numbers: so many characters of the widest one are gone. */
  cut?: number;
  /** A second chart on the same page, beside this one or below it. The visitor wants this one, wherever it stands. */
  other?: { chart: Chart; below: boolean; first: boolean };
};
export type Named = { style: string; name: string; chart: Chart };

/** An axis as the pen needs it: every mark with its text. Names count from 0 on. */
export type Marked = Pick<Axis, "every" | "turn" | "log" | "powers" | "name" | "right"> & {
  names: boolean;
  min: number;
  max: number;
  marks: { value: number; text: string }[];
  /** Into how many equal parts the marks divide the axis. 1 when they are not even. */
  parts: number;
};
export type Sheet = Omit<Chart, "x" | "y"> & { x: Marked; y: Marked };

function marked({ cats, on, fmt = String, min = 0, max = 1, step = 1, marks, ...rest }: Axis): Marked {
  if (cats) {
    const room = on ? 0 : 0.5;
    return { ...rest, names: true, min: -room, max: cats.length - 1 + room, marks: cats.map((text, value) => ({ value, text })), parts: on ? cats.length - 1 : cats.length };
  }
  const parts = rest.log ? Math.round(Math.log10(max / min)) : Math.round((max - min) / step);
  const even = Array.from({ length: parts + 1 }, (_, index) => Number((rest.log ? min * 10 ** index : min + index * step).toPrecision(12)));
  return { ...rest, names: false, min, max, marks: (marks ?? even).map((value) => ({ value, text: rest.powers ? String(value) : fmt(value) })), parts: marks ? 1 : parts };
}
export const sheetOf = ({ x, y, ...rest }: Chart): Sheet => ({ ...rest, other: undefined, x: marked(x), y: marked(y) });

type Random = () => number;
/** Even random numbers from 0 to 1. */
const randomFrom = (start: number): Random => {
  let state = start;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};

const words = {
  quarters: ["Q1", "Q2", "Q3", "Q4"],
  months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  monate: ["Jan", "Feb", "Mrz", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"],
  days: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  tage: ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"],
  regions: ["North", "South", "East", "West"],
  fruit: ["Apples", "Pears", "Plums", "Grapes", "Figs"],
  countries: ["Germany", "France", "Italy", "Spain", "Poland", "Austria"],
  half: ["January", "February", "March", "April", "May", "June"],
  mois: ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil."],
} as const;
const keys = [["Revenue", "Costs", "Profit", "Plan", "Budget", "Rest"], ["2022", "2023", "2024", "2025"], ["Berlin", "Paris", "Rome", "Oslo", "Bern", "Wien"], ["A", "B", "C", "D", "E", "F"]] as const;
const years = (from: number, count: number) => Array.from({ length: count }, (_, index) => String(from + index));

// How programs print numbers.
const dots = (value: number) => {
  const [whole, rest] = String(Math.abs(value)).split(".");
  return `${value < 0 ? "-" : ""}${whole.replace(/\B(?=(\d{3})+$)/g, ".")}${rest ? `,${rest}` : ""}`;
};
const commas = (value: number) => value.toLocaleString("en-US");
const spaces = (value: number) => commas(value).replace(/,/g, "\u00a0");
const comma = (digits: number) => (value: number) => value.toFixed(digits).replace(".", ",");
const point = (digits: number) => (value: number) => value.toFixed(digits);
const digitsOf = (step: number) => Math.max(0, -Math.floor(Math.log10(step) + 1e-9));

type Numbers = { min: number; max: number; step: number };
/** The axis that a spreadsheet would choose. */
export function round(top: number, low = 0): Numbers {
  const raw = (top - low) / 6;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((times) => times * power).find((one) => one >= raw) ?? 10 * power;
  const min = low < 0 ? -Math.ceil(-low / step) * step : 0;
  return { min, max: min + Math.ceil(((top - min) * 1.04) / step) * step, step: Number(step.toPrecision(3)) };
}
/** Limits that end a little beyond the data, with numbers at round places inside of them. */
function tight(low: number, top: number, room = 0.05): { min: number; max: number; marks: number[] } {
  const span = (top - low || 1) * room;
  const [min, max] = [low - span, top + span];
  const { step } = round(max - min);
  const marks: number[] = [];
  for (let index = Math.ceil(min / step - 1e-9); index * step <= max + step * 1e-9; index += 1) marks.push(Number((index * step).toPrecision(12)));
  return { min, max, marks };
}

const pick = <T>(random: Random, list: readonly T[]): T => list[Math.floor(random() * list.length)];
/** Values without an order, all well above zero. */
const values = (random: Random, count: number, top: number) => Array.from({ length: count }, () => Math.max(1, Math.round(top * (0.12 + 0.88 * random()))));
/** Values that go up and down like prices. */
const walk = (random: Random, count: number, top: number) => {
  let value = top * (0.3 + 0.4 * random());
  return Array.from({ length: count }, () => {
    value = Math.min(top, Math.max(top * 0.08, value + top * 0.36 * (random() - 0.48)));
    return Math.round(value);
  });
};
const flat = (data: Values): number[] => data.map((one) => (typeof one === "number" ? one : one[1]));
const topOf = (series: readonly Row[], stacked = false) => {
  const all = series.map(({ data }) => flat(data));
  return Math.max(...(stacked ? all[0].map((_, index) => all.reduce((sum, one) => sum + one[index], 0)) : all.flat()));
};

const spreadsheet = { w: 482, h: 290, font: "Calibri, Carlito, sans-serif", size: 12 };
/** Sizes, typefaces and colours of the usual spreadsheets, also on screens with finer pixels. */
const looks: (Omit<Chart, "x" | "y" | "series"> & { colours?: "google" | "libre" })[] = [
  spreadsheet,
  { ...spreadsheet, bg: "#FFFFFF" },
  { ...spreadsheet, dpr: 1.25 },
  { ...spreadsheet, dpr: 1.5 },
  { ...spreadsheet, w: 602, h: 362 },
  { w: 600, h: 371, font: "Roboto, Arial, sans-serif", size: 13, ink: "#222222", grid: "#cccccc", axisX: "#333333", colours: "google" },
  { ...spreadsheet, dpr: 2 },
  { w: 720, h: 420, font: "'Segoe UI', 'Open Sans', sans-serif", size: 15, ink: "#404040" },
  { w: 640, h: 360, font: "'Liberation Sans', Arial, sans-serif", size: 13, ink: "#000000", grid: "#b3b3b3", axisX: "#b3b3b3", axisY: "#b3b3b3", colours: "libre" },
];
const paints = {
  office: ["#4472C4", "#ED7D31", "#A5A5A5", "#FFC000", "#5B9BD5", "#70AD47"],
  google: ["#4285F4", "#EA4335", "#FBBC04", "#34A853", "#FF6D01", "#46BDC6"],
  libre: ["#004586", "#FF420E", "#FFD320", "#579D1C", "#7E0021", "#83CAFF"],
  fresh: ["#156082", "#E97132", "#196B24", "#0F9ED5", "#A02B93", "#4EA72E"],
} as const;
export const { office } = paints;
const lookOf = (index: number) => {
  const { colours: own, ...base } = looks[index % looks.length];
  return { base, own, colours: own ? paints[own] : index % 4 === 3 ? paints.fresh : paints.office };
};

type Add = (style: string, chart: Chart) => void;
const collect = (): { list: Named[]; add: Add } => {
  const list: Named[] = [];
  return { list, add: (style, chart) => list.push({ style, name: `${style}-${list.filter((one) => one.style === style).length + 1}`, chart }) };
};
const times = (count: number, make: (index: number) => void) => {
  for (let index = 0; index < count; index += 1) make(index);
};

/** The 36 styles that the reader was improved on: mostly spreadsheets, some science, some bad journeys. */
export function knownStyles(seed: number): Named[] {
  const { list, add } = collect();
  const from = (start: number) => randomFrom(start + seed);

  for (const [style, count, many] of [["columns 1", 1, 14], ["columns 2", 2, 16], ["columns 3", 3, 18], ["columns 4 to 6", 4, 9]] as const) {
    const random = from(100 + count);
    times(many, (index) => {
      const { base, colours, own } = lookOf(index);
      const cats = words[pick(random, ["quarters", "regions", "fruit", "countries", "half", "days", ...(count < 3 ? (["months", "monate"] as const) : [])] as const)];
      const names = keys[index % 4];
      const top = pick(random, [70, 100, 45, 250, 900]);
      const series: Row[] = Array.from({ length: Math.min(count === 4 ? 4 + (index % 3) : count, names.length) }, (_, at) => ({ type: "bar", name: names[at], color: colours[at], data: values(random, cats.length, top) }));
      add(style, { ...base, title: index % 3 ? "Sales" : undefined, legend: count > 1 ? "bottom" : undefined, x: { cats }, y: round(topOf(series)), series, ...(own && { overlap: 0, gapWidth: own === "google" ? 0.65 : 1 }) });
    });
  }
  for (const [style, count, many] of [["lying 1", 1, 7], ["lying 2 and 3", 2, 12]] as const) {
    const random = from(200 + count);
    times(many, (index) => {
      const { base, colours } = lookOf(index);
      const cats = words[pick(random, ["quarters", "regions", "fruit", "countries", "half", "days"] as const)];
      const names = keys[index % 4];
      const series: Row[] = Array.from({ length: count === 1 ? 1 : 2 + (index % 2) }, (_, at) => ({ name: names[at], color: colours[at], data: values(random, cats.length, pick(random, [70, 100, 45])) }));
      add(style, { ...base, axisX: undefined, axisY: undefined, kind: "lying", title: index % 3 ? "Sales" : undefined, legend: series.length > 1 ? "bottom" : undefined, y: { cats }, x: round(topOf(series)), series });
    });
  }
  const pile = from(300);
  times(14, (index) => {
    const { base, colours } = lookOf(index);
    const cats = words[pick(pile, ["quarters", "regions", "fruit", "half", "days", "months"] as const)];
    const names = keys[index % 4];
    const series: Row[] = Array.from({ length: 2 + (index % 2) }, (_, at) => ({ type: "bar", name: names[at], color: colours[at], data: values(pile, cats.length, 40) }));
    add("stacked", { ...base, title: index % 3 ? "Sales" : undefined, legend: "bottom", stacked: true, x: { cats }, y: round(topOf(series, true)), series });
  });
  const lyingPile = from(310);
  times(5, (index) => {
    const { base, colours } = lookOf(index);
    const cats = words[pick(lyingPile, ["quarters", "regions", "fruit"] as const)];
    const series: Row[] = Array.from({ length: 2 + (index % 2) }, (_, at) => ({ name: keys[0][at], color: colours[at], data: values(lyingPile, cats.length, 40) }));
    add("stacked lying", { ...base, axisX: undefined, axisY: undefined, kind: "lying", stacked: true, legend: "bottom", y: { cats }, x: round(topOf(series, true)), series });
  });
  const named = from(400);
  times(24, (index) => {
    const { base, colours } = lookOf(index);
    const cats = words[(["months", "months", "days", "quarters", "half", "monate", "mois", "tage"] as const)[index % 8]];
    const names = keys[(index + 1) % 4];
    const top = pick(named, [70, 100, 45, 250]);
    const series: Row[] = Array.from({ length: 1 + (index % 3) }, (_, at) => ({ type: "line", name: names[at], color: colours[at], width: pick(named, [3, 3, 2.25, 2]), data: walk(named, cats.length, top) }));
    add("lines, names", { ...base, title: index % 3 ? "Visitors" : undefined, legend: series.length > 1 ? "bottom" : undefined, x: { cats }, y: round(topOf(series)), series });
  });
  const yearly = from(500);
  times(16, (index) => {
    const { base, colours } = lookOf(index);
    const count = 6 + Math.floor(yearly() * 8);
    const cats = years(1998 + Math.floor(yearly() * 16), count);
    const names = keys[index % 4 === 1 ? 0 : index % 4];
    const series: Row[] = Array.from({ length: 1 + (index % 2) }, (_, at) => ({ type: "line", name: names[at], color: colours[at], width: 3, data: walk(yearly, count, pick(yearly, [70, 100, 45])) }));
    add("lines, years", { ...base, title: index % 3 ? "Visitors" : undefined, legend: series.length > 1 ? "bottom" : undefined, x: { cats, turn: index % 8 === 7 ? 45 : undefined }, y: round(topOf(series)), series });
  });

  const prints: [string, ((value: number) => string) | null, number[], number][] = [
    ["dotted thousands", dots, [17000, 9000, 48000, 120000, 1700000], 14],
    ["comma thousands", commas, [17000, 9000, 70000, 120000], 10],
    ["spaced thousands", spaces, [17000, 9000, 70000], 5],
    ["percent", (value) => `${value}%`, [90, 60, 34], 7],
    ["percent with space", (value) => `${value} %`, [90, 60], 3],
    ["dollars", (value) => `$${commas(value)}`, [90, 60, 4200], 6],
    ["euros behind", (value) => `${dots(value)} €`, [90, 60, 4200], 6],
    ["units in words", (value) => `${value} Mio`, [90, 60], 3],
    ["decimal comma", null, [3.4, 0.9, 17.5], 8],
    ["decimal point", null, [3.4, 0.9, 17.5], 6],
  ];
  for (const [style, fmt, tops, many] of prints) {
    const random = from(style.length * 31 + many);
    times(many, (index) => {
      const { base, colours } = lookOf(index);
      const type = index % 2 ? "bar" : "line";
      const cats = index % 3 === 2 ? years(2010 + index, 8) : words[pick(random, ["quarters", "half", "days"] as const)];
      const top = tops[index % tops.length];
      const small = top < 20;
      const data = small ? walk(random, cats.length, top * 10).map((value) => value / 10) : type === "bar" ? values(random, cats.length, top) : walk(random, cats.length, top);
      const y = round(Math.max(...data));
      const digits = small ? Math.max(1, digitsOf(y.step)) : 0;
      add(style, { ...base, title: "Turnover", m: { l: 78 }, x: { cats }, y: { ...y, fmt: fmt ?? (style === "decimal comma" ? comma(digits) : point(digits)) }, series: [{ type, name: "A", color: colours[0], width: 3, data }] });
    });
  }

  const pairs = [["#4472C4", "#5B9BD5"], ["#1f77b4", "#17becf"], ["#4472C4", "#7030A0"], ["#ED7D31", "#C00000"], ["#70AD47", "#548235"], ["#4285F4", "#46BDC6"], ["#E15759", "#F28E2B"], ["#5B9BD5", "#A5A5A5"], ["#1f77b4", "#9467bd"], ["#ff7f0e", "#d62728"], ["#2ca02c", "#17becf"], ["#156082", "#0F9ED5"]];
  pairs.forEach(([one, other], index) => {
    for (const down of [[61, 55, 46, 40, 33, 27, 19, 12], [22, 25, 28, 31, 33, 36, 39, 41]]) {
      const series: Row[] = [{ type: "line", name: "One", color: one, width: 3, data: [14, 20, 27, 33, 41, 46, 55, 62] }, { type: "line", name: "Two", color: other, width: 3, data: down }];
      add("similar colours cross", { ...lookOf(index).base, x: { cats: years(2012, 8) }, y: { min: 0, max: 70, step: 10 }, legend: "bottom", series });
    }
  });
  const areas = from(600);
  times(14, (index) => {
    const { base, colours } = lookOf(index);
    const cats = index % 2 ? years(2010, 9) : words.months;
    const data = walk(areas, cats.length, 70);
    const color = colours[index % 3];
    const pale = index % 3 === 2;
    add(pale ? "areas, line and pale fill" : "areas, solid", { ...base, x: { cats, on: true }, y: round(Math.max(...data)), series: [{ type: "area", name: "A", color, data, ...(pale ? { width: 1.5 + (index % 2), fill: `${color}66` } : { width: 1, fill: color }) }] });
  });
  const marked = from(700);
  const markers: [Marker, boolean][] = [["circle", false], ["circle", true], ["triangle", false], ["square", false], ["diamond", false], ["triangle", true], ["square", true], ["diamond", true]];
  markers.forEach(([marker, hollow], index) => {
    times(3, (round3) => {
      const { base, colours } = lookOf(index + 3 * round3);
      const cats = round3 === 1 ? words.months : years(2010, 10);
      const series: Row[] = Array.from({ length: 1 + (round3 % 2) }, (_, at) => ({ type: "line", name: keys[0][at], color: colours[at], width: [2.25, 1.5, 3][round3], marker: at ? "square" : marker, hollow, r: [3.5, 4, 5][round3], data: walk(marked, cats.length, 70) }));
      add(`markers, ${hollow ? "hollow" : "filled"}`, { ...base, legend: series.length > 1 ? "bottom" : undefined, x: { cats }, y: round(topOf(series)), series });
    });
  });
  const inside = from(800);
  times(12, (index) => {
    const { base, colours } = lookOf(index);
    const type = (["line", "bar", "dot"] as const)[index % 3];
    const cats = words[pick(inside, ["months", "half", "days"] as const)];
    const names = keys[index % 4];
    if (type === "dot") {
      const cloud = () =>
        Array.from({ length: 24 }, (): [number, number] => {
          const x = 0.4 + 9.2 * inside();
          return [Number(x.toFixed(2)), Number((4 + 5 * x + 24 * inside()).toFixed(1))];
        });
      add("legend inside, dots", { ...base, axisY: "#808080", axisX: "#808080", ticks: "#808080", legend: "left", x: { min: 0, max: 10, step: 2 }, y: { min: 0, max: 100, step: 20 }, series: [{ type, name: names[0], color: colours[0], r: 3.5, data: cloud() }, { type, name: names[1], color: colours[1], r: 3.5, marker: "square", data: cloud() }] });
      return;
    }
    const series: Row[] = Array.from({ length: 2 }, (_, at) => ({ type, name: names[at], color: colours[at], width: 2.5, data: type === "bar" ? values(inside, cats.length, 60) : walk(inside, cats.length, 60) }));
    const y = round(topOf(series));
    add(`legend inside, ${type}s`, { ...base, legend: index % 2 ? "left" : "right", x: { cats }, y: { ...y, max: y.max + 3 * y.step }, series });
  });
  const zeros = from(900);
  times(8, (index) => {
    const { base, colours } = lookOf(index);
    const cats = words[(["months", "half", "days", "monate"] as const)[index % 4]];
    const series: Row[] = Array.from({ length: 1 + (index % 2) }, (_, at) => ({ type: "bar", name: keys[0][at], color: colours[at], data: values(zeros, cats.length, 60).map((value, place) => ((place + at + index) % 5 === 2 ? 0 : value)) }));
    add("columns with zeros", { ...base, legend: series.length > 1 ? "bottom" : undefined, x: { cats }, y: round(topOf(series)), series });
  });
  const below = from(950);
  times(6, (index) => {
    const { base, colours } = lookOf(index);
    const cats = words[(["half", "days", "quarters"] as const)[index % 3]];
    const data = cats.map(() => Math.round(70 * (below() - 0.4)) || 3);
    add("above and below zero", { ...base, axisAtZero: true, x: { cats }, y: round(Math.max(...data), Math.min(...data)), series: [{ type: index % 2 ? "line" : "bar", name: "A", color: colours[0], width: 3, data }] });
  });

  const science = from(1000);
  times(32, (index) => {
    const x = round(pick(science, [10, 5, 100, 60, 2, 0.8]));
    const top = pick(science, [70, 1, 4.5, 260, 18]);
    const curve = (wave: number) => Array.from({ length: 14 }, (_, at): [number, number] => [(x.max * at) / 13, top * (0.5 + 0.38 * Math.sin((wave + 1) * 1.7 + (at * (3 + science())) / 14))]);
    const series: Row[] = Array.from({ length: 1 + (index % 2) }, (_, at) => ({ type: "line", name: `S${at}`, color: [["#1f77b4", "#d62728"], ["#000000", "#d62728"], ["#0072BD", "#D95319"]][index % 3][at], width: pick(science, [1.5, 2, 2.5]), data: curve(at) }));
    const y = round(top);
    add("science", { w: 480 + 40 * (index % 5), h: 340 + 20 * (index % 4), font: ["Arial, sans-serif", "Verdana, 'DejaVu Sans', sans-serif", "'Times New Roman', serif"][index % 3], size: [12, 13, 14][index % 3], ink: "#000000", grid: null, axisX: "#000000", axisY: "#000000", box: index % 4 === 1 ? "#000000" : undefined, ticks: "#000000", tickLen: 5, x: { ...x, fmt: point(digitsOf(x.step)) }, y: { ...y, fmt: point(digitsOf(y.step)) }, series, dpr: [1, 1, 1.5, 2][index % 4] });
  });
  const gridded = from(1100);
  times(12, (index) => {
    const log = index % 3 === 2;
    const series: Row[] = [{ type: "line", name: "S", color: ["#1f77b4", "#d62728", "#000000"][index % 3], width: 2, data: Array.from({ length: 14 }, (_, at): [number, number] => [(10 * at) / 13, log ? 10 ** (0.3 + 3.2 * gridded()) : 10 + 60 * gridded()]) }];
    add("science with grid", { w: 560, h: 380, font: ["Arial, sans-serif", "Verdana, 'DejaVu Sans', sans-serif"][index % 2], size: 13, ink: "#000000", grid: "#d0d0d0", gridX: "#d0d0d0", minor: log ? "#ececec" : undefined, axisX: "#000000", axisY: "#000000", box: index % 2 ? "#000000" : undefined, ticks: "#000000", x: { min: 0, max: 10, step: 2 }, y: log ? { min: 1, max: 10000, log, powers: index % 2 } : { min: 0, max: 80, step: 10 }, series });
  });
  const clouds = from(1200);
  times(10, (index) => {
    const hollow = index % 3 === 2;
    const data = Array.from({ length: 30 }, (): [number, number] => {
      const x = 0.4 + 9.2 * clouds();
      return [Number(x.toFixed(2)), Number((6 + 6 * x + 22 * clouds()).toFixed(1))];
    });
    add(hollow ? "dots, hollow" : "dots", { w: 520, h: 360, font: "Arial, sans-serif", size: 12, ink: "#000000", grid: index % 2 ? "#d9d9d9" : null, axisX: "#000000", axisY: "#000000", ticks: "#000000", dpr: [1, 1.5][index % 2], x: { min: 0, max: 10, step: 2 }, y: { min: 0, max: 100, step: 20 }, series: [{ type: "dot", name: "S", color: ["#1f77b4", "#d62728"][index % 2], r: [3, 4][index % 2], hollow, marker: (["circle", "square", "circle"] as const)[index % 3], data }] });
  });
  const again = from(1300);
  times(18, (index) => {
    const some = list.filter(({ style }) => style === ["columns 2", "columns 3", "lines, names", "lines, years", "comma thousands", "stacked"][index % 6]);
    add("as JPEG", { ...pick(again, some).chart, jpeg: [80, 60, 40][index % 3] });
  });
  times(8, (index) => {
    const some = list.filter(({ style }) => style === ["lines, years", "columns 2"][index % 2]);
    add("a little askew", { ...some[index + 2].chart, tilt: [0.6, -0.9, 1.4, -1.8, 2.4, -2.2, 1, -1.3][index] });
  });
  return list;
}

/** The default looks of ten programs that the reader was never tuned on. */
export function otherPrograms(seed: number): Named[] {
  const { list, add } = collect();
  const random = randomFrom(9000 + seed);
  const minus = (value: number) => String(value).replace("-", "\u2212");
  const catsOf = () => words[pick(random, ["quarters", "months", "days", "half", "regions", "fruit"] as const)];
  const curve = (count: number, span: number, top: number, digits = 1): [number, number][] => walk(random, count, top * 10).map((value, at) => [Number(((span * at) / (count - 1)).toPrecision(6)), Number((value / 10).toFixed(digits))]);
  const cloud = (count: number): [number, number][] =>
    Array.from({ length: count }, () => {
      const x = 0.5 + 9 * random();
      return [Number(x.toFixed(2)), Number((8 + 5 * x + 30 * random()).toFixed(1))];
    });
  const rows = (count: number, type: Row["type"], colours: readonly string[], cats: number, top: number, more: (at: number) => Partial<Row> = () => ({})): Row[] => Array.from({ length: count }, (_, at) => ({ type, name: keys[0][at], color: colours[at], data: type === "bar" ? values(random, cats, top) : walk(random, cats, top), ...more(at) }));
  const around = (series: readonly Row[], zero: boolean, room?: number) => {
    const all = series.flatMap(({ data }) => flat(data));
    return tight(zero ? 0 : Math.min(...all), Math.max(...all), room);
  };

  const tab = ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728"];
  const pyplot = { w: 640, h: 480, font: "'DejaVu Sans', Verdana, sans-serif", size: 13.9, ink: "#000000", grid: null, box: "#000000", axisWidth: 1.11, ticks: "#000000", tickLen: 4.9, loose: true, m: { l: 80, t: 57.6, r: 64, b: 52.8 } } satisfies Partial<Chart>;
  times(12, (index) => {
    const kind = index % 3;
    if (kind === 0) {
      const series: Row[] = Array.from({ length: 1 + (index % 2) }, (_, at) => ({ type: "line", name: keys[0][at], color: tab[at], width: 2.08, data: curve(12, 10, 60) }));
      add("matplotlib", { ...pyplot, title: index % 2 ? "Flow" : undefined, legend: series.length > 1 ? "right" : undefined, x: { ...tight(0, 10), fmt: minus }, y: { ...around(series, false), fmt: minus }, series });
    } else if (kind === 1) {
      const cats = catsOf();
      const series = rows(1, "bar", tab, cats.length, 60);
      const { max, marks } = around(series, true);
      add("matplotlib", { ...pyplot, gapWidth: 0.25, x: { cats }, y: { min: 0, max, marks: marks.filter((one) => one >= 0) }, series });
    } else {
      const series: Row[] = [{ type: "dot", name: "A", color: tab[index % 4], r: 4.2, data: cloud(28) }];
      add("matplotlib", { ...pyplot, x: { ...tight(0.5, 9.5), fmt: minus }, y: { ...around(series, false), fmt: minus }, series });
    }
  });
  const gg = { w: 672, h: 480, font: "Helvetica, Arial, sans-serif", size: 11.7, ink: "#4D4D4D", plotBg: "#EBEBEB", grid: "#FFFFFF", gridX: "#FFFFFF", gridWidth: 1.4, axisX: null, ticks: "#333333", tickLen: 3.7, loose: true, soft: true, m: { l: 52, t: 12, r: 12, b: 48 } } satisfies Partial<Chart>;
  times(9, (index) => {
    const cats = catsOf();
    const kind = index % 3;
    if (kind === 2) {
      const series: Row[] = [{ type: "dot", name: "A", color: "#000000", r: 2.6, data: cloud(30) }];
      add("ggplot", { ...gg, x: { ...tight(0.5, 9.5), name: "Weight" }, y: { ...around(series, false), name: "Length" }, series });
      return;
    }
    const series = rows(1, kind ? "bar" : "line", ["#000000", "#595959"], cats.length, 80, () => ({ width: 1.4, ...(kind && { color: "#595959" }) }));
    const { min, max, marks } = around(series, Boolean(kind));
    add("ggplot", { ...gg, gapWidth: 0.11, x: { cats, name: "Period" }, y: { min, max, marks: marks.filter((one) => one >= min), name: "Amount" }, series });
  });
  const pens = ["#36A2EB", "#FF6384", "#4BC0C0", "#FF9F40"];
  const web = { w: 700, h: 350, font: "'Helvetica Neue', Helvetica, Arial, sans-serif", size: 12, ink: "#666666", grid: "#E5E5E5", gridX: "#E5E5E5", axisX: "#E5E5E5", axisY: "#E5E5E5", ticks: "#E5E5E5", tickLen: 8, m: { l: 38, t: 40, r: 10, b: 32 }, legend: "top" } satisfies Partial<Chart>;
  times(10, (index) => {
    const cats = catsOf();
    const lines = index % 2 === 0;
    const series = rows(1 + (index % 3 === 2 ? 1 : 0), lines ? "line" : "bar", pens, cats.length, 40, (at) => (lines ? { width: 3, marker: "circle", r: 3, fill: `${pens[at]}80` } : { fill: `${pens[at]}80`, edge: pens[at] }));
    add("Chart.js", { ...web, dpr: [1, 2, 1.25][index % 3], between: !lines, overlap: 0.1, gapWidth: 0.25, x: { cats, on: lines }, y: round(topOf(series)), series });
  });
  const high = ["#2caffe", "#544fc5", "#00e272", "#fe6a35"];
  times(10, (index) => {
    const cats = catsOf();
    const lines = index % 2 === 0;
    const series = rows(1 + (index % 3), lines ? "line" : "bar", high, cats.length, 90, (at) => (lines ? { width: 2, marker: (["circle", "diamond", "square"] as const)[at], r: 4 } : { edge: "#FFFFFF" }));
    add("Highcharts", { w: 600, h: 400, dpr: [1, 1.5][index % 2], font: "Helvetica, Arial, sans-serif", size: 12.8, ink: "#333333", grid: "#E6E6E6", axisX: "#333333", ticks: undefined, title: "Visitors", legend: "bottom", overlap: 0, gapWidth: 0.6, m: { l: 66, t: 56, r: 12, b: 72 }, x: { cats }, y: { ...round(topOf(series)), name: "Values" }, series });
  });
  const plot = ["#636efa", "#EF553B", "#00cc96", "#ab63fa"];
  times(10, (index) => {
    const base = { w: 700, h: 450, font: "'Open Sans', Verdana, Arial, sans-serif", size: 12, ink: "#2a3f5f", plotBg: "#E5ECF6", grid: "#FFFFFF", gridX: "#FFFFFF", axisX: null, loose: true, m: { l: 60, t: 60, r: 120, b: 60 } } satisfies Partial<Chart>;
    if (index % 2) {
      const cats = catsOf();
      const series = rows(1 + (index % 4 === 3 ? 1 : 0), "bar", plot, cats.length, 60);
      const top = topOf(series) / 0.95;
      add("Plotly", { ...base, gridX: undefined, overlap: 0, gapWidth: 0.25, legend: series.length > 1 ? "beside" : undefined, x: { cats, name: "period" }, y: { min: 0, max: top, marks: tight(0, top, 0).marks, name: "amount" }, series });
      return;
    }
    const series: Row[] = Array.from({ length: 2 + (index % 4 ? 1 : 0) }, (_, at) => ({ type: "line", name: keys[0][at], color: plot[at], width: 2, data: curve(16, 30, 60) }));
    add("Plotly", { ...base, legend: "beside", x: { min: 0, max: 30, marks: [0, 5, 10, 15, 20, 25, 30], name: "x" }, y: { ...around(series, false, 0.056), name: "value" }, series });
  });
  times(8, (index) => {
    const base = { w: 640, h: 400, dpr: [1, 2][index % 2], font: "system-ui, sans-serif", size: 10, ink: "#000000", grid: null, axisX: null, ticks: "#000000", tickLen: 6, loose: true, m: { l: 40, t: 20, r: 20, b: 30 } } satisfies Partial<Chart>;
    if (index % 4 === 3) {
      const series: Row[] = [{ type: "dot", name: "A", color: "#000000", hollow: true, r: 3, data: cloud(26) }];
      add("Plot and D3", { ...base, x: tight(0.5, 9.5, 0.02), y: around(series, false, 0.02), series });
      return;
    }
    const series: Row[] = [{ type: "line", name: "A", color: "#4682b4", width: 1.5, data: curve(40, 80, 70) }];
    const top = Math.max(...flat(series[0].data)) * 1.02;
    add("Plot and D3", { ...base, axisX: index % 2 ? "#000000" : null, axisY: index % 2 ? "#000000" : undefined, x: { min: 0, max: 80, marks: [0, 10, 20, 30, 40, 50, 60, 70, 80] }, y: { min: 0, max: top, marks: tight(0, top, 0).marks }, series });
  });
  const old = { lines: ["#000080", "#FF00FF", "#800080"], bars: ["#9999FF", "#993366", "#FFFFCC"] };
  times(10, (index) => {
    const cats = index % 3 ? catsOf() : years(1996, 8);
    const lines = index % 2 === 0;
    const series = rows(1 + (index % 3), lines ? "line" : "bar", lines ? old.lines : old.bars, cats.length, 60, (at) => (lines ? { width: 1.3, marker: (["diamond", "square", "triangle"] as const)[at], r: 3.5 } : { edge: "#000000" }));
    add("a spreadsheet of 2003", { w: 640, h: 400, font: "Arial, sans-serif", size: 13.3, ink: "#000000", plotBg: "#C0C0C0", grid: "#000000", box: "#808080", axisX: "#000000", axisY: "#000000", ticks: "#000000", between: true, overlap: 0, gapWidth: 1.5, title: "Sales", legend: "beside", m: { l: 56, t: 56, r: 110, b: 48 }, x: { cats }, y: round(topOf(series)), series });
  });
  times(8, (index) => {
    const cats = years(2006 + (index % 5), 12);
    const colours = index % 2 ? ["#0F5499", "#990F3D", "#00A0DD"] : ["#1F2E7A", "#E3120B", "#36E2BD"];
    const series = rows(1 + (index % 3), index % 4 === 3 ? "bar" : "line", colours, cats.length, 70, () => ({ width: 3 }));
    add("a newspaper", { w: 600, h: 400, dpr: [1, 2][index % 2], font: "'Open Sans', Arial, sans-serif", size: 14, ink: "#66605C", bg: index % 2 ? "#FFF1E5" : "#FFFFFF", grid: index % 2 ? "#E2D5CA" : "#B7C6CF", axisX: index % 2 ? "#66605C" : "#0C0C0C", ticks: undefined, title: "Trains that ran on time", overlap: 0, gapWidth: 0.6, m: { l: 14, t: 60, r: 52, b: 40 }, x: { cats, every: 2 }, y: { ...round(topOf(series)), right: true }, series });
  });
  times(8, (index) => {
    const series: Row[] = Array.from({ length: 1 + (index % 3) }, (_, at) => ({ type: "line", name: keys[3][at], color: ["#0000FF", "#FF0000", "#734024"][at], width: 1.2, marker: (["circle", "square", "circle"] as const)[at], r: 3, data: curve(9, 8, 30, 2) }));
    const y = around(series, false, 0.1);
    add("a journal", { w: 560, h: 420, dpr: [1, 1.5, 2][index % 3], font: "'Times New Roman', serif", size: 16, ink: "#000000", grid: null, box: "#000000", ticks: "#000000", tickLen: -5, loose: true, m: { l: 70, t: 24, r: 24, b: 64 }, legend: series.length > 1 ? "right" : undefined, x: { ...tight(0, 8, 0.1), name: "t / s", fmt: minus }, y: { ...y, name: "U / V", fmt: minus }, series });
  });
  const some = [...list];
  times(15, (index) => {
    const { chart } = pick(random, some);
    add("sent around", { ...chart, dpr: 1, ...(index % 3 === 0 ? { jpeg: [85, 70, 50][(index / 3) % 3] } : { resize: [0.8, 1.3, 0.9, 1.7][index % 4], ...(index % 3 === 1 && { jpeg: 80 }) }) });
  });
  return list;
}

/** What the first two sets do not have: two charts on one page, marks of another colour, bars that are only outlines, numbers cut off at the edge, photos taken at an angle. */
export function rareStyles(seed: number): Named[] {
  const { list, add } = collect();
  const random = randomFrom(5000 + seed);
  const known = knownStyles(seed);
  const of = (style: string) => pick(random, known.filter((one) => one.style === style)).chart;
  const catsOf = () => words[pick(random, ["months", "half", "days", "quarters", "fruit"] as const)];
  times(12, (index) => {
    const styles = ["columns 1", "lines, names", "science", "dots", "columns 2", "lines, years"];
    const [one, two] = [of(styles[index % 6]), of(styles[(index * 5 + 2) % 6])];
    add("two charts on one page", { ...one, dpr: 1, other: { chart: { ...two, dpr: 1 }, below: index % 4 > 1, first: index % 2 === 0 } });
  });
  const pairs = [["#C8C8C8", "#404040"], ["#5B9BD5", "#1F3864"], ["#ED7D31", "#7F3300"], ["#808080", "#D62728"], ["#70AD47", "#1F4E13"], ["#1f77b4", "#ff7f0e"]];
  times(14, (index) => {
    const cats = index % 3 ? catsOf() : years(2010, 9);
    const [color, dots] = pairs[index % 6];
    const data = walk(random, cats.length, 70);
    add("marks of another colour", { ...lookOf(index).base, x: { cats }, y: round(Math.max(...data)), series: [{ type: "line", name: "A", color, dots, width: [2, 1.5, 3][index % 3], marker: (["circle", "square", "diamond", "circle"] as const)[index % 4], hollow: index % 5 === 4, r: [3, 4, 5, 6][index % 4], data }] });
  });
  times(10, (index) => {
    const cats = index % 2 ? catsOf() : years(2004, 14);
    const { base, colours } = lookOf(index);
    const series: Row[] = Array.from({ length: 1 + (index % 3 === 2 ? 1 : 0) }, (_, at) => ({ type: "line", name: keys[0][at], color: colours[at], width: [2, 3, 2.25][index % 3], marker: "circle", last: true, r: [4, 6, 5, 7][index % 4], data: walk(random, cats.length, 70), ...(index % 4 === 3 && { dots: "#C00000" }) }));
    add("a mark at the last point", { ...base, legend: series.length > 1 ? "bottom" : undefined, x: { cats }, y: round(topOf(series)), series });
  });
  times(10, (index) => {
    const cats = catsOf();
    const { base } = lookOf(index);
    const edge = ["#000000", "#404040", "#1F3864"][index % 3];
    const filled = index % 4 === 3;
    const series: Row[] = Array.from({ length: filled ? 2 : 1 }, (_, at) => ({ type: "bar", name: keys[0][at], color: at ? "#7F7F7F" : edge, fill: at ? "#7F7F7F" : (base.bg ?? "#FFFFFF"), edge, data: values(random, cats.length, 70) }));
    add("bars that are outlines", { ...base, axisX: "#000000", axisY: "#000000", grid: index % 2 ? "#D9D9D9" : null, snap: true, overlap: 0, legend: filled ? "bottom" : undefined, x: { cats }, y: round(topOf(series)), series });
  });
  times(10, (index) => {
    const cats = index % 2 ? years(2011, 8) : catsOf();
    const { base, colours } = lookOf(index);
    const top = [1700, 17000, 420, 90000, 2600][index % 5];
    const type = index % 3 ? "line" : "bar";
    const data = type === "bar" ? values(random, cats.length, top) : walk(random, cats.length, top);
    add("numbers cut off", { ...base, m: { l: 78 }, cut: 1 + (index % 2), x: { cats }, y: { ...round(Math.max(...data)), fmt: index % 4 === 1 ? commas : String }, series: [{ type, name: "A", color: colours[0], width: 3, data }] });
  });
  times(12, (index) => {
    const chart = of(["lines, years", "columns 1", "science", "columns 2", "science with grid", "lines, names"][index % 6]);
    add("photos at an angle", { ...chart, dpr: 1.5, tilt: [3.6, -4.4, 6.1, -7.7, 5, -3.3, 8.8, -5.6, 4, -6.6, 7.2, -9.5][index], jpeg: 85 });
  });
  return list;
}

const makers = { known: knownStyles, other: otherPrograms, rare: rareStyles } as const;
export type Kind = keyof typeof makers;
/** A set of charts. `known` styles were there while the reader was improved, the `other` programs were not. `rare` holds what neither of them has. */
export const setOf = (kind: Kind, seed: number): Named[] => makers[kind](seed);
