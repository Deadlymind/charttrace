// Runs the jobs away from the page, so that reading a large scan never freezes it.
import { type Job, perform } from "./jobs";

type Scope = { onmessage: ((event: MessageEvent<{ id: number; job: Job }>) => void) | null; postMessage: (message: unknown, transfer?: Transferable[]) => void };
const scope = self as unknown as Scope;

scope.onmessage = ({ data: { id, job } }) => {
  try {
    const result = perform(job);
    const transfer = result && typeof result === "object" && "pixels" in result ? [result.pixels.data.buffer as ArrayBuffer] : [];
    scope.postMessage({ id, result }, transfer);
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
