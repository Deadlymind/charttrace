// From files to pixels. Pictures are laid on white, made smaller when they are
// larger than reading needs, and kept while they are worked on.
import { commonColour } from "@/engine/colour";
import { openPicture } from "@/engine/reader";
import type { Pixels, Rgb } from "@/engine/types";
import { locale } from "@/i18n";
import { printOf } from "@/prints/prints";
import { scanOf } from "@/prints/render";
import type { Picture } from "./work";

/** Longest side that is worked on. More pixels cost time and add nothing to the reading. */
const largest = 2600;
/** Drawings without pixels of their own are drawn at this size. */
const drawn = 1800;

export type PictureProblem = "broken" | "small";
export class PictureError extends Error {
  constructor(readonly problem: PictureProblem) {
    super(problem);
  }
}

export type Loaded = {
  /** The name the reader knows these pixels by. */
  key: string;
  canvas: HTMLCanvasElement;
  pixels: Pixels;
};

type Decoded = { image: CanvasImageSource; width: number; height: number; free: () => void };

async function decode(file: Blob): Promise<Decoded> {
  const vector = file.type === "image/svg+xml";
  if (!vector && "createImageBitmap" in window) {
    try {
      const image = await createImageBitmap(file);
      return { image, width: image.width, height: image.height, free: () => image.close() };
    } catch {
      // The browser may still know the format by its other way of showing pictures.
    }
  }
  const address = URL.createObjectURL(file);
  const image = new Image();
  image.src = address;
  try {
    await image.decode();
  } catch {
    URL.revokeObjectURL(address);
    throw new PictureError("broken");
  }
  const scale = vector ? drawn / Math.max(1, image.naturalWidth, image.naturalHeight) : 1;
  return { image, width: Math.round(image.naturalWidth * scale), height: Math.round(image.naturalHeight * scale), free: () => URL.revokeObjectURL(address) };
}

function flatten({ image }: Decoded, width: number, height: number): Pick<Loaded, "canvas" | "pixels"> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (!pen) throw new PictureError("broken");
  pen.fillStyle = "#ffffff";
  pen.fillRect(0, 0, width, height);
  pen.imageSmoothingQuality = "high";
  pen.drawImage(image, 0, 0, width, height);
  const { data } = pen.getImageData(0, 0, width, height);
  return { canvas, pixels: { data, width, height } };
}

const kept = new Map<string, Promise<Loaded>>();
const most = 4;
function keep(key: string, make: () => Promise<Loaded>): Promise<Loaded> {
  const known = kept.get(key);
  if (known) return known;
  const made = make();
  kept.set(key, made);
  made.catch(() => kept.delete(key));
  for (const old of [...kept.keys()].slice(0, -most)) kept.delete(old);
  return made;
}

/** Hands the pixels to the reader and passes them on. */
async function announced(loaded: Loaded): Promise<Loaded> {
  await openPicture(loaded.key, loaded.pixels);
  return loaded;
}

/** The pixels of a picture, ready to be read. */
export function load({ id, width, height, source }: Picture): Promise<Loaded> {
  if ("print" in source) return keep(`${id}-${locale()}`, async () => announced(await scanOf(printOf(source.print), 2)));
  return keep(id, async () => {
    const decoded = await decode(source.file);
    try {
      return await announced({ key: id, ...flatten(decoded, width, height) });
    } finally {
      decoded.free();
    }
  });
}

let count = 0;
const freshId = () => {
  count += 1;
  return `picture-${Date.now().toString(36)}-${count}`;
};

/** Looks at a file and says what kind of picture it holds. Throws a PictureError when it holds none. */
export async function pictureOf(file: Blob, name: string): Promise<Picture> {
  const decoded = await decode(file);
  try {
    const { width, height } = decoded;
    if (width < 2 || height < 2) throw new PictureError("small");
    const scale = Math.min(1, largest / Math.max(width, height));
    const picture: Picture = { id: freshId(), name, width: Math.max(2, Math.round(width * scale)), height: Math.max(2, Math.round(height * scale)), source: { file } };
    // It is decoded now, so there is no need to do it again in a moment.
    const flat = flatten(decoded, picture.width, picture.height);
    await keep(picture.id, () => announced({ key: picture.id, ...flat }));
    return picture;
  } finally {
    decoded.free();
  }
}

/** The colour along the edge of a picture: the page, or the table it lies on. */
function edgeColour(pixels: Pixels): Rgb {
  const { width, height } = pixels;
  const wide = Math.max(1, Math.round(Math.min(width, height) * 0.02));
  const bands = [
    { left: 0, top: 0, right: width, bottom: wide },
    { left: 0, top: height - wide, right: width, bottom: height },
    { left: 0, top: 0, right: wide, bottom: height },
    { left: width - wide, top: 0, right: width, bottom: height },
  ];
  const brightness = ([red, green, blue]: Rgb) => red + green + blue;
  return bands.map((band) => commonColour(pixels, band)).sort((a, b) => brightness(a) - brightness(b))[2];
}

/** The same picture, turned straight. It becomes a picture of its own, so that everything after this is as if it had been straight from the beginning. */
export async function straightened(picture: Picture, degrees: number): Promise<Picture> {
  const { canvas, pixels } = await load(picture);
  const angle = (-degrees * Math.PI) / 180;
  const [sin, cos] = [Math.abs(Math.sin(angle)), Math.abs(Math.cos(angle))];
  const page = document.createElement("canvas");
  page.width = Math.ceil(picture.width * cos + picture.height * sin);
  page.height = Math.ceil(picture.height * cos + picture.width * sin);
  const pen = page.getContext("2d");
  if (!pen) throw new PictureError("broken");
  pen.fillStyle = `rgb(${edgeColour(pixels).map(Math.round).join(" ")})`;
  pen.fillRect(0, 0, page.width, page.height);
  pen.imageSmoothingQuality = "high";
  pen.translate(page.width / 2, page.height / 2);
  pen.rotate(angle);
  pen.drawImage(canvas, -picture.width / 2, -picture.height / 2);
  // A photo stays a photo: as a PNG it would be ten times as large.
  const type = "file" in picture.source && picture.source.file.type === "image/jpeg" ? "image/jpeg" : "image/png";
  const file = await new Promise<Blob | null>((resolve) => {
    page.toBlob(resolve, type, 0.95);
  });
  if (!file) throw new PictureError("broken");
  return pictureOf(file, picture.name);
}

export function pictureFromPrint(id: Parameters<typeof printOf>[0]): Picture {
  const { title, width, height } = printOf(id);
  return { id: `print-${id}`, name: title, width: width * 2, height: height * 2, source: { print: id } };
}

/** A file as base64 text, for the project file. */
export async function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

export async function fromBase64(bytes: string, type: string): Promise<Blob> {
  const raw = atob(bytes);
  const data = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) data[index] = raw.charCodeAt(index);
  return new Blob([data], { type });
}
