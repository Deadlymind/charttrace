// The project file: a JSON text with the picture and all the work on it. What
// is read from a file is checked piece by piece, because files can be broken,
// old, or something else altogether.
import type { Digits, Kind, Series, Spacing } from "@/engine/document";
import type { DotsDoubt } from "@/engine/dots";
import { type LineDoubt, lineDoubts, type Path } from "@/engine/path";
import type { Axes } from "@/engine/scale";
import type { Point, Rgb } from "@/engine/types";
import { isPrintId, type PrintId } from "@/prints/prints";
import type { Look } from "./exporting";
import { mostSeries, type Work } from "./work";

export const projectEnding = "charttrace";
const version = 1;

export type Project = {
  title: string;
  picture: { name: string; width: number; height: number; print: PrintId } | { name: string; width: number; height: number; type: string; bytes: string };
  axes: Axes;
  series: Series[];
  active: string;
  digits: Digits;
  look: Look;
};

const short = (value: number) => Math.round(value * 1000) / 1000;
const spot = ({ x, y }: Point): [number, number] => [short(x), short(y)];

/** Writes a project. `bytes` is the picture in base64, unless it is one of the prints that come with the app. */
export function writeProject(work: Work, look: Look, bytes?: string): string {
  const { name, width, height, source } = work.picture;
  return JSON.stringify({
    app: "charttrace",
    version,
    title: work.title,
    picture: { name, width, height, ...("print" in source ? { print: source.print } : { type: source.file.type, bytes }) },
    axes: { ...work.axes, pins: work.axes.pins.map((pin) => pin && spot(pin)) },
    series: work.series.map(({ points, seed, path, ...rest }) => ({ ...rest, points: points.map(spot), seed: seed && spot(seed), path: path && { ...path, centres: path.centres.map(short), bends: path.bends.map(spot), marks: path.marks?.map(spot) } })),
    active: work.active,
    digits: work.digits,
    ...look,
  });
}

type Loose = Record<string, unknown>;
class Unfit extends Error {}
const need = (fits: boolean): void => {
  if (!fits) throw new Unfit();
};
const object = (value: unknown): Loose => {
  need(typeof value === "object" && value !== null && !Array.isArray(value));
  return value as Loose;
};
const list = (value: unknown, most: number): unknown[] => {
  need(Array.isArray(value) && value.length <= most);
  return value as unknown[];
};
const number = (value: unknown, low = -1e7, high = 1e7): number => {
  need(typeof value === "number" && Number.isFinite(value) && value >= low && value <= high);
  return value as number;
};
const text = (value: unknown, most = 400): string => {
  need(typeof value === "string" && value.length <= most);
  return value as string;
};
const oneOf = <T>(value: unknown, all: readonly T[]): T => {
  need(all.includes(value as T));
  return value as T;
};
const maybe = <T>(value: unknown, read: (value: unknown) => T): T | undefined => (value === undefined || value === null ? undefined : read(value));
const point = (value: unknown): Point => {
  const [x, y] = list(value, 2);
  return { x: number(x), y: number(y) };
};
const rgb = (value: unknown): Rgb => {
  const [red, green, blue] = list(value, 3).map((part) => number(part, 0, 255));
  need(blue !== undefined);
  return [red, green, blue];
};
const flag = (value: unknown) => value === true;

function pathOf(value: unknown): Path {
  const one = object(value);
  const centres = list(one.centres, 20_000).map((height) => number(height));
  need(centres.length > 0);
  const bends = list(one.bends, centres.length).map(point);
  const marks = maybe(one.marks, (value) => list(value, centres.length + 2).map(point));
  const field = maybe(one.field, (value) => oneOf(value, ["ground", "stacked"] as const));
  const doubts = maybe(one.doubts, (value) => list(value, 9).map((part) => oneOf<LineDoubt>(part, lineDoubts)));
  const gap = maybe(one.gap, (value) => number(value, 0, 1000));
  const steps = maybe(one.steps, (value) => list(value, centres.length).map((part) => number(part)));
  return { left: number(one.left), centres, bends, thickness: number(one.thickness, 0), ink: rgb(one.ink), paper: rgb(one.paper), tolerance: number(one.tolerance, 0, 500), ...(marks && { marks }), ...(field && { field }), ...(steps && { steps }), ...(gap && { gap }), ...(doubts && { doubts }) };
}

function spacingOf(value: unknown): Spacing {
  const { by, step } = object(value);
  if (by === "corners") return { by };
  return { by: oneOf(by, ["units", "pixels"] as const), step: number(step, 0, 1e12) };
}

function seriesOf(value: unknown): Series {
  const one = object(value);
  const points = list(one.points, 20_000).map(point);
  const same = <T>(read: (part: unknown) => T) => (part: unknown): T[] => {
    const parts = list(part, points.length).map(read);
    need(parts.length === points.length);
    return parts;
  };
  const series: Series = {
    id: text(one.id, 80),
    name: text(one.name),
    kind: oneOf<Kind>(one.kind, ["line", "bars", "dots", "hand"]),
    points,
    tolerance: maybe(one.tolerance, (part) => number(part, 0, 500)) ?? null,
    spacing: spacingOf(one.spacing),
  };
  const extra = {
    labels: maybe(
      one.labels,
      same((label) => (label === null ? null : text(label))),
    ),
    widths: maybe(
      one.widths,
      same((width) => number(width, 0)),
    ),
    ink: maybe(one.ink, rgb),
    seed: maybe(one.seed, point),
    used: maybe(one.used, (part) => number(part, 0, 500)),
    path: maybe(one.path, pathOf),
    error: maybe(one.error, (part) => number(part, 0, 1000)),
    base: maybe(one.base, (part) => number(part)),
    aside: maybe(one.aside, (part) => number(part)),
    radius: maybe(one.radius, (part) => number(part, 0)),
    lying: maybe(one.lying, flag),
    edited: maybe(one.edited, flag),
    joined: maybe(one.joined, flag),
    floating: maybe(one.floating, flag),
    resting: maybe(one.resting, flag),
    feet: maybe(
      one.feet,
      same((foot) => number(foot)),
    ),
    measure: maybe(one.measure, (part) => oneOf(part, ["length", "end"] as const)),
    checked: maybe(one.checked, (value) => (typeof value === "boolean" ? value || undefined : list(value, 40).map((part) => text(part, 40)))),
    beyond: maybe(one.beyond, flag),
    doubts: maybe(one.doubts, (value) => list(value, 9).map((part) => oneOf<DotsDoubt>(part, ["touching", "hollow", "key"]))),
  };
  return Object.assign(series, Object.fromEntries(Object.entries(extra).filter(([, part]) => part !== undefined)));
}

/** Reads a project file. Null when it is not one, or not a sound one. */
export function readProject(content: string): Project | null {
  try {
    const all = object(JSON.parse(content));
    need(all.app === "charttrace" && all.version === version);
    const picture = object(all.picture);
    const size = { name: text(picture.name), width: number(picture.width, 2, 20_000), height: number(picture.height, 2, 20_000) };
    const axes = object(all.axes);
    const pins = list(axes.pins, 4).map((pin) => (pin === null ? null : point(pin)));
    const values = list(axes.values, 4).map((value) => text(value, 60));
    const logs = list(axes.logs, 2);
    need(pins.length === 4 && values.length === 4 && logs.length === 2);
    const frame = maybe(axes.frame, (value) => {
      const { left, top, right, bottom } = object(value);
      return { left: number(left), top: number(top), right: number(right), bottom: number(bottom) };
    });
    const parts = maybe(axes.parts, (value) => {
      const [x, y] = list(value, 2).map((part) => number(part, 0, 10_000));
      need(y !== undefined);
      return [x, y] as const;
    });
    const names = maybe(axes.names, (value) => {
      const one = object(value);
      return { side: oneOf(one.side, ["x", "y"] as const), list: list(one.list, 10_000).map((word) => text(word)) };
    });
    const found = maybe(axes.found, (value) => {
      const places = list(value, 4).map(point);
      need(places.length === 4);
      return places;
    });
    const decimal = maybe(axes.decimal, (value) => oneOf(value, [".", ","] as const));
    const comma = maybe(all.comma, flag);
    const series = list(all.series, mostSeries).map(seriesOf);
    need(series.length > 0 && new Set(series.map(({ id }) => id)).size === series.length);
    const active = text(all.active, 80);
    need(isPrintId(picture.print) || (typeof picture.bytes === "string" && /^image\/[\w.+-]+$/.test(text(picture.type, 60))));
    return {
      title: text(all.title),
      picture: isPrintId(picture.print) ? { ...size, print: picture.print } : { ...size, type: text(picture.type, 60), bytes: picture.bytes as string },
      axes: { pins, values, logs: [flag(logs[0]), flag(logs[1])], tilted: flag(axes.tilted), frame: frame ?? null, ...(parts && { parts }), ...(names && { names }), ...(found && { found }), ...(decimal && { decimal }) },
      series,
      active: series.some(({ id }) => id === active) ? active : series[0].id,
      digits: all.digits === "auto" ? "auto" : number(all.digits, 1, 17),
      look: { format: oneOf(all.format, ["csv", "tsv", "json"] as const), layout: oneOf(all.layout, ["rows", "columns"] as const), ...(comma !== undefined && { comma }) },
    };
  } catch (error) {
    if (error instanceof Unfit || error instanceof SyntaxError) return null;
    throw error;
  }
}
