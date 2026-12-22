// Digits of the typefaces that charts are usually set in, drawn on a canvas
// and measured, for the reader of axis numbers.
import { type Glyph, glyphCells } from "@/engine/labels";
import { fontOf } from "./paper";

const families = ["Arial, sans-serif", "Verdana, 'DejaVu Sans', sans-serif", "'Times New Roman', 'Liberation Serif', serif", "Georgia, 'DejaVu Serif', serif", "'Courier New', 'Liberation Mono', monospace", "Calibri, Carlito, sans-serif", "Cambria, Caladea, serif", "Tahoma, sans-serif", "'Segoe UI', Roboto, 'Noto Sans', sans-serif", "Helvetica, 'Nimbus Sans', sans-serif", "system-ui, sans-serif", "'Century Schoolbook', 'C059', serif"];

let made: Glyph[] | null = null;

/** All digits as glyphs. Takes a few milliseconds, once. */
export function digits(): Glyph[] {
  if (made) return made;
  const size = 44;
  const box = 72;
  const canvas = document.createElement("canvas");
  canvas.width = box * 10;
  canvas.height = box;
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  if (!pen) return [];
  const glyphs: Glyph[] = [];
  const own = [fontOf("display", size, "500"), fontOf("text", size, "500")];
  const faces = [...own, ...families.flatMap((family) => [`400 ${size}px ${family}`, `700 ${size}px ${family}`])];
  const seen = new Set<string>();
  for (const face of faces) {
    pen.fillStyle = "white";
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.fillStyle = "black";
    pen.textBaseline = "alphabetic";
    pen.font = face;
    for (let digit = 0; digit < 10; digit += 1) pen.fillText(String(digit), digit * box + 14, 54);
    const { data } = pen.getImageData(0, 0, canvas.width, canvas.height);
    const inkAt = (x: number, y: number) => (x < 0 || y < 0 || x >= canvas.width || y >= box ? 0 : 1 - data[(y * canvas.width + x) * 4] / 255);
    const row: Glyph[] = [];
    for (let digit = 0; digit < 10; digit += 1) {
      const area = { left: box * 10, top: box, right: 0, bottom: 0 };
      for (let y = 0; y < box; y += 1) {
        for (let x = digit * box; x < (digit + 1) * box; x += 1) {
          if (inkAt(x, y) < 0.45) continue;
          area.left = Math.min(area.left, x);
          area.right = Math.max(area.right, x + 1);
          area.top = Math.min(area.top, y);
          area.bottom = Math.max(area.bottom, y + 1);
        }
      }
      if (area.right <= area.left) continue;
      row.push({ sign: String(digit), aspect: (area.right - area.left) / (area.bottom - area.top), cells: glyphCells(area, inkAt) });
    }
    // Many of these names lead to the same typeface.
    const mark = row.map((glyph) => `${glyph.aspect.toFixed(3)}${glyph.cells[37].toFixed(3)}`).join();
    if (seen.has(mark)) continue;
    seen.add(mark);
    glyphs.push(...row);
  }
  made = glyphs;
  return glyphs;
}
