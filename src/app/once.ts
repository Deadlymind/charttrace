import type { MouseEvent } from "react";

/** For a button that makes a file: the second half of a double click does not make another one. */
export const once =
  (act: () => void) =>
  (event: MouseEvent): void => {
    if (event.detail < 2) act();
  };
