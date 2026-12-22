// Where the picture lies on the table, and how large.
import { clamp, type Point } from "@/engine/types";

/** A place in the picture is on screen at `place * scale + (x, y)`. */
export type View = { scale: number; x: number; y: number };
export type Size = { width: number; height: number };
/** The table. `foot` is the height at its lower edge that lies under buttons. */
export type Room = Size & { foot?: number };

const closest = 40;

export const toScreen = ({ scale, x, y }: View, place: Point): Point => ({ x: place.x * scale + x, y: place.y * scale + y });
export const toPicture = ({ scale, x, y }: View, place: Point): Point => ({ x: (place.x - x) / scale, y: (place.y - y) / scale });

/** The whole picture, in the middle of the table, with some paper around it. Small pictures are enlarged, but not without end. */
export function fitView(picture: Size, stage: Room): View {
  const high = stage.height - (stage.foot ?? 0);
  const edge = Math.min(40, Math.max(14, Math.min(stage.width, high) * 0.05));
  const scale = clamp(Math.min((stage.width - 2 * edge) / picture.width, (high - 2 * edge) / picture.height), 0.02, 4);
  return { scale, x: Math.round((stage.width - picture.width * scale) / 2), y: Math.round((high - picture.height * scale) / 2) };
}

/** Keeps a good part of the picture on the table. */
export function holdView(view: View, picture: Size, stage: Size): View {
  const keep = (start: number, length: number, room: number) => {
    const rest = Math.min(120, length * 0.6, room * 0.6);
    return clamp(start, rest - length, room - rest);
  };
  return { scale: view.scale, x: keep(view.x, picture.width * view.scale, stage.width), y: keep(view.y, picture.height * view.scale, stage.height) };
}

/** Enlarges or reduces around a place on screen, which stays where it is. */
export function zoomView(view: View, factor: number, at: Point, picture: Size, stage: Size): View {
  const least = fitView(picture, stage).scale * 0.5;
  const scale = clamp(view.scale * factor, Math.min(least, view.scale), Math.max(closest, view.scale));
  const under = toPicture(view, at);
  return holdView({ scale, x: at.x - under.x * scale, y: at.y - under.y * scale }, picture, stage);
}

/** Moves the picture just far enough to bring a place into view. */
export function revealView(view: View, place: Point, picture: Size, stage: Size): View {
  const edge = Math.min(60, stage.width / 4, stage.height / 4);
  const { x, y } = toScreen(view, place);
  const moved = { scale: view.scale, x: view.x + clamp(x, edge, stage.width - edge) - x, y: view.y + clamp(y, edge, stage.height - edge) - y };
  return moved.x === view.x && moved.y === view.y ? view : holdView(moved, picture, stage);
}
