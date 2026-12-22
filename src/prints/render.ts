// Turns a print into pixels, once for each language, and keeps the result.
import { chance } from "@/engine/drawing";
import type { Pixels } from "@/engine/types";
import { locale, t } from "@/i18n";
import { fontOf } from "./paper";
import type { Print } from "./prints";

export type Scan = {
  /** Names the picture to the reader. */
  key: string;
  canvas: HTMLCanvasElement;
  pixels: Pixels;
  /** Pixels of the scan for each CSS pixel of the print. */
  scale: number;
};

const kept = new Map<string, Promise<Scan>>();

/** Everything a print says, in the language of the page. */
function wordsOn(print: Print): string {
  const pen = document.createElement("canvas").getContext("2d");
  let words = "";
  if (!pen) return words;
  pen.canvas.width = 1;
  pen.canvas.height = 1;
  pen.fillText = (text) => {
    words += text;
  };
  print.paint(pen, (text) => t(text));
  return words;
}

/** The fonts of the page have to be there before anything is written on a canvas. They come in pieces for groups of letters, and the words say which ones it takes. */
async function loadFonts(words: string): Promise<void> {
  if (!document.fonts?.load) return;
  const faces = [fontOf("display", 20, "italic 600"), fontOf("display", 20, "500"), fontOf("display", 20, "700"), fontOf("text", 20, "500"), fontOf("text", 20, "700")];
  await Promise.race([Promise.all(faces.map((face) => document.fonts.load(face, words).catch(() => []))), new Promise((resolve) => setTimeout(resolve, 2500))]);
}

/** The print as a scanner would deliver it: twice as fine as on screen, with a little noise. */
export function scanOf(print: Print, scale = 2): Promise<Scan> {
  const key = `${print.id}-${print.width}-${scale}-${locale()}`;
  const known = kept.get(key);
  if (known) return known;
  const made = loadFonts(wordsOn(print)).then(() => {
    const canvas = document.createElement("canvas");
    canvas.width = print.width * scale;
    canvas.height = print.height * scale;
    const pen = canvas.getContext("2d", { willReadFrequently: true });
    if (!pen) throw Error("This browser cannot draw on a canvas.");
    pen.scale(scale, scale);
    print.paint(pen, (text) => t(text));
    const image = pen.getImageData(0, 0, canvas.width, canvas.height);
    const next = chance(print.width + print.height);
    for (let at = 0; at < image.data.length; at += 4) {
      const grain = (next() - 0.5) * 9;
      image.data[at] += grain;
      image.data[at + 1] += grain;
      image.data[at + 2] += grain;
    }
    pen.putImageData(image, 0, 0);
    return { key, canvas, pixels: { data: image.data, width: canvas.width, height: canvas.height }, scale };
  });
  kept.set(key, made);
  made.catch(() => kept.delete(key));
  return made;
}
