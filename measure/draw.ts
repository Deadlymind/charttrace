// Draws a chart the way spreadsheets and plotting programs do, and says where
// everything in it is. It runs inside a page, so it uses nothing from outside.
import type { Marker, Row, Sheet } from "./charts";

export type Spot = { x: number; y: number };
/** What is printed at an axis: where its place on the axis is, where the word itself stands, and what it means. */
export type Print = Spot & { word: Spot; text: string; value: number };
export type Drawn = {
  type: "image/png" | "image/jpeg";
  /** The picture as base64 text. */
  bytes: string;
  width: number;
  height: number;
  /** How long both axes are, in pixels. */
  long: Spot;
  /** The field of the chart: its corners on the left above and on the right below. */
  frame: [Spot, Spot];
  /** Where the values are, one list for each series. For a bar it is its middle. */
  spots: Spot[][];
  prints: { x: Print[]; y: Print[] };
};

export function draw(sheet: Sheet): Drawn {
  const lying = sheet.kind === "lying";
  const dense = sheet.dpr ?? 1;
  const [wide, high] = [sheet.w ?? 482, sheet.h ?? 290];
  const paper = sheet.bg ?? "#FFFFFF";
  const font = sheet.font ?? "Calibri, Carlito, sans-serif";
  const size = sheet.size ?? 12;
  const ink = sheet.ink ?? "#595959";
  const pale = "#D9D9D9";
  const penOf = (width: number, height: number) => {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [Math.round(width), Math.round(height)];
    const pen = canvas.getContext("2d");
    if (!pen) throw Error("no canvas");
    return pen;
  };
  const pen = penOf(wide * dense, high * dense);
  pen.scale(dense, dense);
  pen.fillStyle = paper;
  pen.fillRect(0, 0, wide, high);

  // The field of the chart. Every step of the axes is a whole number of pixels, unless the program does not care.
  const margin = { l: lying ? 62 : 48, t: 48, r: lying ? 22 : 18, b: 56, ...sheet.m };
  const box = { l: margin.l + 0.5, t: margin.t + 0.5, r: wide - margin.r + 0.5, b: high - margin.b + 0.5 };
  const even = (room: number, parts: number) => Math.max(1, Math.round(room / parts)) * parts;
  if (!sheet.loose) {
    box.b = box.t + even(box.b - box.t, sheet.y.parts);
    box.r = box.l + even(box.r - box.l, sheet.x.parts);
  }
  const placed = ({ min, max, log }: Sheet["x"], from: number, to: number) => {
    const f = (value: number) => (log ? Math.log10(value) : value);
    return (value: number) => from + ((f(value) - f(min)) / (f(max) - f(min))) * (to - from);
  };
  const [X, Y] = [placed(sheet.x, box.l, box.r), placed(sheet.y, box.b, box.t)];
  const crisp = (place: number) => (sheet.soft ? place : (Math.floor(place * dense) + 0.5) / dense);
  const line = (x1: number, y1: number, x2: number, y2: number, colour: string, width = 1) => {
    pen.strokeStyle = colour;
    pen.lineWidth = width;
    pen.beginPath();
    pen.moveTo(x1, y1);
    pen.lineTo(x2, y2);
    pen.stroke();
  };
  const across = (value: number, colour: string, width?: number) => line(box.l, crisp(Y(value)), box.r, crisp(Y(value)), colour, width);
  const down = (value: number, colour: string, width?: number) => line(crisp(X(value)), box.t, crisp(X(value)), box.b, colour, width);

  if (sheet.plotBg) {
    pen.fillStyle = sheet.plotBg;
    pen.fillRect(box.l, box.t, box.r - box.l, box.b - box.t);
  }
  if (sheet.title) {
    pen.fillStyle = ink;
    pen.font = `18.67px ${font}`;
    pen.textAlign = "center";
    pen.fillText(sheet.title, wide / 2, 26);
  }
  if (sheet.minor) {
    const { minor, y } = sheet;
    for (let power = Math.log10(y.min); power < Math.log10(y.max); power += 1) for (let times = 2; times < 10; times += 1) across(times * 10 ** power, minor);
  }
  const grid = sheet.grid === undefined ? pale : sheet.grid;
  const [gridX, gridY] = lying ? [grid, sheet.gridX] : [sheet.gridX, grid];
  if (gridY) for (const { value } of sheet.y.marks) across(value, gridY, sheet.gridWidth);
  if (gridX) for (const { value } of sheet.x.marks) down(value, gridX, sheet.gridWidth);

  /** Zero, or the end of the axis that is next to it. */
  const zeroOf = ({ min, max, log }: Sheet["x"]) => (log ? min : Math.max(min, Math.min(max, 0)));
  const zero = lying ? X(zeroOf(sheet.x)) : Y(zeroOf(sheet.y));
  const foot = !lying && sheet.axisAtZero ? zero : box.b;
  const axes = () => {
    const [colourX, colourY] = lying ? [sheet.axisX, sheet.axisY === undefined ? pale : sheet.axisY] : [sheet.axisX === undefined ? pale : sheet.axisX, sheet.axisY];
    if (colourX) line(box.l, crisp(foot), box.r, crisp(foot), colourX, sheet.axisWidth);
    if (colourY) line(crisp(lying ? zero : box.l), box.t, crisp(lying ? zero : box.l), box.b, colourY, sheet.axisWidth);
    if (!sheet.box) return;
    pen.strokeStyle = sheet.box;
    pen.lineWidth = sheet.axisWidth ?? 1;
    pen.strokeRect(crisp(box.l), crisp(box.t), box.r - box.l, box.b - box.t);
  };
  axes();
  const tick = sheet.ticks ? (sheet.tickLen ?? 4) : 0;
  const side = sheet.y.right ? box.r : box.l;
  if (sheet.ticks) {
    const { ticks } = sheet;
    for (const { value } of sheet.y.marks) line(sheet.y.right ? side : side - tick, crisp(Y(value)), sheet.y.right ? side + tick : side, crisp(Y(value)), ticks);
    const places = sheet.between ? [sheet.x.min, ...sheet.x.marks.map(({ value }) => value + 0.5)] : sheet.x.marks.map(({ value }) => value);
    for (const value of places) line(crisp(X(value)), foot, crisp(X(value)), foot + tick, ticks);
  }

  // The words along the axes
  const plain = `${size}px ${font}`;
  const small = `${size * 0.7}px ${font}`;
  const gap = sheet.ticks ? Math.max(0, tick) + 4 : 8;
  const widthOf = (text: string, face = plain) => {
    pen.font = face;
    return pen.measureText(text).width;
  };
  const write = (text: string, x: number, y: number, align: CanvasTextAlign, face = plain) => {
    pen.font = face;
    pen.textAlign = align;
    pen.fillText(text, x, y);
  };
  /** 10⁴: the exponent is a smaller word of its own. */
  const power = (value: number, x: number, y: number, align: "right" | "center") => {
    const up = String(Math.round(Math.log10(value))).replace("-", "\u2212");
    const [base, more] = [widthOf("10"), widthOf(up, small)];
    const left = align === "right" ? x - base - more : x - (base + more) / 2;
    write("10", left, y, "left");
    write(up, left + base, y - size * 0.4, "left", small);
  };
  pen.fillStyle = ink;
  const prints: Drawn["prints"] = { x: [], y: [] };
  for (const { value, text } of sheet.y.marks) {
    const x = sheet.y.right ? side + gap : side - gap;
    if (sheet.y.powers) power(value, x, Y(value) + size * 0.35, "right");
    else write(text, x, Y(value) + size * 0.35, sheet.y.right ? "left" : "right");
    prints.y.push({ x: side, y: Y(value), word: { x: x + (sheet.y.right ? 1 : -1) * (widthOf(text) / 2), y: Y(value) }, text, value });
  }
  sheet.x.marks.forEach(({ value, text }, index) => {
    if (index % (sheet.x.every ?? 1)) return;
    const y = box.b + gap + size * 0.8;
    if (sheet.x.powers) power(value, X(value), y, "center");
    else if (sheet.x.turn) {
      pen.save();
      pen.translate(X(value) + 3, box.b + gap);
      pen.rotate((-sheet.x.turn * Math.PI) / 180);
      write(text, 0, size * 0.35, "right");
      pen.restore();
    } else write(text, X(value), y, "center");
    prints.x.push({ x: X(value), y: foot, word: { x: X(value), y: y - size * 0.35 }, text, value });
  });
  if (sheet.x.name) write(sheet.x.name, (box.l + box.r) / 2, box.b + gap + size * 2.4, "center");
  if (sheet.y.name) {
    pen.save();
    pen.translate(12, (box.t + box.b) / 2);
    pen.rotate(-Math.PI / 2);
    write(sheet.y.name, 0, 4, "center");
    pen.restore();
  }

  const mark = (shape: Marker, x: number, y: number, r: number, colour: string, fill: string) => {
    pen.fillStyle = fill;
    pen.strokeStyle = colour;
    pen.lineWidth = Math.max(1, r / 3);
    pen.beginPath();
    const corners: Record<Marker, number[][]> = { circle: [], square: [[-r, -r], [r, -r], [r, r], [-r, r]], triangle: [[0, -r], [r, r], [-r, r]], diamond: [[0, -r], [r, 0], [0, r], [-r, 0]] };
    if (shape === "circle") pen.arc(x, y, r, 0, 2 * Math.PI);
    for (const [dx, dy] of corners[shape]) pen.lineTo(x + dx, y + dy);
    pen.closePath();
    pen.fill();
    if (fill !== colour) pen.stroke();
  };
  const markOf = (row: Row, x: number, y: number) => {
    const colour = row.dots ?? row.color;
    if (row.type === "dot" || row.marker) mark(row.marker ?? "circle", x, y, row.r ?? (row.type === "dot" ? 4 : 3.5), colour, row.hollow ? paper : row.type === "area" ? row.color : (row.fill ?? colour));
  };
  const whole = (place: number) => (sheet.snap ? (Math.round(place * dense) + 0.5) / dense : place);
  const rect = (x1: number, y1: number, x2: number, y2: number, row: Row) => {
    const [left, top] = [whole(Math.min(x1, x2)), whole(Math.min(y1, y2))];
    const [width, height] = [whole(Math.max(x1, x2)) - left, whole(Math.max(y1, y2)) - top];
    pen.fillStyle = row.fill ?? row.color;
    pen.fillRect(left, top, width, height);
    if (!row.edge) return;
    pen.strokeStyle = row.edge;
    pen.lineWidth = 1;
    pen.strokeRect(left, top, width, height);
  };

  const bars = sheet.series.filter((row) => lying || row.type === "bar");
  const spots = sheet.series.map(({ data }) => data.map((one, index): Spot => (typeof one === "number" ? { x: X(index), y: Y(one) } : { x: X(one[0]), y: Y(one[1]) })));
  const below: number[] = [];
  bars.forEach((row, at) => {
    const names = lying ? sheet.y : sheet.x;
    const room = (lying ? box.b - box.t : box.r - box.l) / names.marks.length;
    const many = sheet.stacked ? 1 : bars.length;
    const over = sheet.overlap ?? (many > 1 && !lying ? -0.27 : 0);
    const thick = room / (many - (many - 1) * over + (sheet.gapWidth ?? (lying ? 1.82 : 2.19)));
    // The first series stands on the left, or lies at the foot.
    const off = ((sheet.stacked ? 0 : at) - (many - 1) / 2) * thick * (1 - over);
    row.data.forEach((one, index) => {
      const value = Number(one);
      const from = sheet.stacked ? (below[index] ?? 0) : lying ? zeroOf(sheet.x) : zeroOf(sheet.y);
      const to = sheet.stacked ? from + value : value;
      if (sheet.stacked) below[index] = to;
      if (lying) {
        const middle = Y(index) - off;
        rect(X(from), middle - thick / 2, X(to), middle + thick / 2, row);
        spots[sheet.series.indexOf(row)][index] = { x: (X(from) + X(to)) / 2, y: middle };
        return;
      }
      const middle = X(index) + off;
      rect(middle - thick / 2, Y(from), middle + thick / 2, Y(to), row);
      spots[sheet.series.indexOf(row)][index] = { x: middle, y: (Y(from) + Y(to)) / 2 };
      if (!sheet.values) return;
      pen.fillStyle = ink;
      write(String(value), middle, Math.min(Y(from), Y(to)) - 4, "center");
    });
  });
  sheet.series.forEach((row, at) => {
    if (bars.includes(row)) return;
    const way = spots[at];
    const trace = () => way.forEach((spot, index) => {
      if (row.step && index) pen.lineTo(spot.x, way[index - 1].y);
      pen.lineTo(spot.x, spot.y);
    });
    if (row.type === "area") {
      pen.fillStyle = row.fill ?? `${row.color}66`;
      pen.beginPath();
      pen.moveTo(way[0].x, box.b);
      trace();
      pen.lineTo(way[way.length - 1].x, box.b);
      pen.fill();
    }
    if (row.type !== "dot") {
      pen.strokeStyle = row.color;
      pen.lineWidth = row.width ?? 3;
      pen.lineJoin = "round";
      pen.lineCap = row.dash ? "butt" : "round";
      pen.setLineDash([...(row.dash ?? [])]);
      pen.beginPath();
      trace();
      pen.stroke();
      pen.setLineDash([]);
    }
    for (const { x, y } of row.last ? way.slice(-1) : way) markOf(row, x, y);
  });

  // The key of the chart
  const key = (row: Row, x: number, y: number) => {
    if (sheet.legend === "top") rect(x - 12, y - 6, x + 28, y + 6, row);
    else if (bars.includes(row)) rect(x + 12, y - 4, x + 19, y + 3, row);
    else {
      pen.setLineDash([...(row.dash ?? [])]);
      if (row.type !== "dot") line(x, y, x + 26, y, row.color, row.width ?? 3);
      pen.setLineDash([]);
      if (!row.last) markOf(row, x + 13, y);
    }
    pen.fillStyle = ink;
    write(row.name ?? "Series", x + (sheet.legend === "top" ? 36 : 31), y + 4, "left");
  };
  if (sheet.legend) {
    const widths = sheet.series.map(({ name = "Series" }) => widthOf(name) + (sheet.legend === "top" ? 62 : 46));
    const [all, widest] = [widths.reduce((sum, one) => sum + one, 0), Math.max(...widths)];
    if (sheet.legend === "bottom" || sheet.legend === "top") {
      let x = (wide - all) / 2 + (sheet.legend === "top" ? 12 : 0);
      sheet.series.forEach((row, index) => {
        key(row, x, sheet.legend === "top" ? 18 : high - 12);
        x += widths[index];
      });
    } else {
      const tall = sheet.series.length * 17 + 8;
      const left = { left: box.l + 10, right: box.r - widest - 6, beside: box.r + 12 }[sheet.legend];
      const top = sheet.legend === "beside" ? (box.t + box.b - tall) / 2 : box.t + 8;
      pen.fillStyle = paper;
      pen.fillRect(left, top, widest - 4, tall);
      pen.strokeStyle = "#cccccc";
      pen.lineWidth = 1;
      pen.strokeRect(left + 0.5, top + 0.5, widest - 4, tall);
      sheet.series.forEach((row, index) => {
        key(row, left + 6, top + 13 + index * 17);
      });
    }
  }

  // What happens to the picture on its way: it is photographed askew, made larger or smaller, and saved with losses.
  let done = pen;
  let move = ({ x, y }: Spot): Spot => ({ x: x * dense, y: y * dense });
  if (sheet.tilt) {
    const { canvas } = pen;
    const [turn, before] = [(sheet.tilt * Math.PI) / 180, move];
    done = penOf(canvas.width + 80, canvas.height + 80);
    const [cx, cy] = [done.canvas.width / 2, done.canvas.height / 2];
    done.fillStyle = "#6b5a48";
    done.fillRect(0, 0, 2 * cx, 2 * cy);
    done.translate(cx, cy);
    done.rotate(turn);
    done.imageSmoothingQuality = "high";
    done.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
    move = (spot) => {
      const { x, y } = before(spot);
      const [dx, dy] = [x - canvas.width / 2, y - canvas.height / 2];
      return { x: cx + dx * Math.cos(turn) - dy * Math.sin(turn), y: cy + dx * Math.sin(turn) + dy * Math.cos(turn) };
    };
  }
  if (sheet.cut) {
    const { canvas } = pen;
    const before = move;
    const widest = sheet.y.marks.map(({ text }) => text).sort((a, b) => widthOf(b) - widthOf(a))[0];
    // Between two digits, so that what is left looks like a number of its own.
    const off = Math.round((side - gap - widthOf(widest.slice(sheet.cut)) - 0.6) * dense);
    done = penOf(canvas.width - off, canvas.height);
    done.drawImage(canvas, -off, 0);
    move = (spot) => {
      const { x, y } = before(spot);
      return { x: x - off, y };
    };
  }
  const scale = sheet.resize ?? 1;
  if (scale !== 1) {
    const { canvas } = done;
    const before = move;
    done = penOf(canvas.width * scale, canvas.height * scale);
    done.imageSmoothingQuality = "high";
    done.drawImage(canvas, 0, 0, done.canvas.width, done.canvas.height);
    const [sx, sy] = [done.canvas.width / canvas.width, done.canvas.height / canvas.height];
    move = (spot) => {
      const { x, y } = before(spot);
      return { x: x * sx, y: y * sy };
    };
  }
  const type = sheet.jpeg ? "image/jpeg" : "image/png";
  const moved = (print: Print): Print => ({ ...print, ...move(print), word: move(print.word) });
  const { canvas } = done;
  return {
    type,
    bytes: canvas.toDataURL(type, (sheet.jpeg ?? 100) / 100).split(",")[1],
    width: canvas.width,
    height: canvas.height,
    long: { x: (box.r - box.l) * dense * scale, y: (box.b - box.t) * dense * scale },
    frame: [move({ x: box.l, y: box.t }), move({ x: box.r, y: box.b })],
    spots: spots.map((list) => list.map(move)),
    prints: { x: prints.x.map(moved), y: prints.y.map(moved) },
  };
}

/** Puts two pictures onto one page, beside each other or one below the other. It runs inside a page as well. */
export async function onePage({ pictures, below }: { pictures: string[]; below: boolean }): Promise<Pick<Drawn, "bytes" | "width" | "height">> {
  const [one, two] = await Promise.all(
    pictures.map(async (bytes) => {
      const image = new Image();
      image.src = `data:image/png;base64,${bytes}`;
      await image.decode();
      return image;
    }),
  );
  const canvas = document.createElement("canvas");
  canvas.width = below ? Math.max(one.width, two.width) : one.width + two.width;
  canvas.height = below ? one.height + two.height : Math.max(one.height, two.height);
  const pen = canvas.getContext("2d");
  if (!pen) throw Error("no canvas");
  pen.fillStyle = "white";
  pen.fillRect(0, 0, canvas.width, canvas.height);
  pen.drawImage(one, 0, 0);
  pen.drawImage(two, below ? 0 : one.width, below ? one.height : 0);
  return { bytes: canvas.toDataURL("image/png").split(",")[1], width: canvas.width, height: canvas.height };
}
