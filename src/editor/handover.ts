// What another page of this app may leave for the editor.
import type { PrintId } from "@/prints/prints";

export const handoverKey = "handover";
/** A picture to open, or a print of the archive with the values that were read on the home page. */
export type Handover = { file: File } | { print: PrintId; values: (number | null)[] };

export const acceptedPictures = ".png,.jpg,.jpeg,.webp,.gif,.bmp,.avif,image/*";
export const largestPicture = 32 * 1024 * 1024;

/** The name under which the editor keeps its draft on this device. */
export const draftName = "editor";
