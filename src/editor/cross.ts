// Where the crosshair is. It moves with every step of the pointer, so it lives
// outside of React: whoever shows it listens and paints by itself.
import type { Point } from "@/engine/types";

export type Cross = {
  readonly place: Point | null;
  set: (place: Point | null) => void;
  /** Calls back once for each frame in which the place has changed. */
  listen: (tell: (place: Point | null) => void) => () => void;
};

export function makeCross(): Cross {
  let place: Point | null = null;
  let waiting = 0;
  const listeners = new Set<(place: Point | null) => void>();
  return {
    get place() {
      return place;
    },
    set(next) {
      place = next;
      waiting ||= requestAnimationFrame(() => {
        waiting = 0;
        for (const tell of listeners) tell(place);
      });
    },
    listen(tell) {
      listeners.add(tell);
      return () => {
        listeners.delete(tell);
      };
    },
  };
}
