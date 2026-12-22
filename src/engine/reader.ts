// The page's side of the worker. One reader serves the whole page.
import type { Job, TaskName, Tasks } from "./jobs";
import type { Pixels } from "./types";

type Waiting = { resolve: (value: never) => void; reject: (reason: Error) => void };

let worker: Worker | null = null;
let local: typeof import("./jobs") | null = null;
let number = 0;
const waiting = new Map<number, Waiting>();
/** Pictures that were handed over, so that a new worker can get them again. */
const opened = new Map<string, Pixels>();

function start(): Worker | null {
  if (worker || local) return worker;
  try {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  } catch {
    return null;
  }
  worker.onmessage = ({ data }: MessageEvent<{ id: number; result?: unknown; error?: string }>) => {
    const one = waiting.get(data.id);
    waiting.delete(data.id);
    if (data.error === undefined) one?.resolve(data.result as never);
    else one?.reject(Error(data.error));
  };
  worker.onerror = () => {
    // A worker that cannot load never answers. The page does the work itself from here on.
    worker?.terminate();
    worker = null;
    void import("./jobs").then((jobs) => {
      local = jobs;
      for (const [picture, pixels] of opened) jobs.perform({ name: "open", picture, pixels });
      for (const [id, one] of [...waiting]) {
        waiting.delete(id);
        one.reject(Error("again"));
      }
    });
  };
  return worker;
}

async function send<Name extends TaskName>(job: Job<Name>): Promise<Tasks[Name]["out"]> {
  const own = start();
  if (!own) {
    if (!local) {
      local = await import("./jobs");
      for (const [picture, pixels] of opened) local.perform({ name: "open", picture, pixels });
    }
    return local.perform(job);
  }
  number += 1;
  const id = number;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    own.postMessage({ id, job });
  });
}

/** Has a job done. The picture must have been opened before. */
export async function ask<Name extends TaskName>(name: Name, picture: string, input: Tasks[Name]["in"]): Promise<Tasks[Name]["out"]> {
  const job = { ...input, name, picture } as Job<Name>;
  try {
    return await send(job);
  } catch (error) {
    if (!(error instanceof Error) || (error.message !== "again" && error.message !== "unknown picture")) throw error;
    const pixels = opened.get(picture);
    if (error.message === "unknown picture" && pixels) await send({ name: "open", picture, pixels });
    return send(job);
  }
}

/** Hands a picture to the reader. */
export async function openPicture(picture: string, pixels: Pixels): Promise<void> {
  opened.delete(picture);
  opened.set(picture, pixels);
  for (const old of [...opened.keys()].slice(0, -12)) opened.delete(old);
  await ask("open", picture, { pixels });
}

/**
 * For sliders and pointers: does the newest job of a kind as soon as the one
 * before it is done, and skips the ones in between. Skipped jobs give undefined.
 */
export function newestOnly<Input, Output>(run: (input: Input) => Promise<Output>): (input: Input) => Promise<Output | undefined> {
  let busy = false;
  let next: { input: Input; settle: (value: Promise<Output> | undefined) => void } | null = null;
  const go = async (input: Input): Promise<Output> => {
    busy = true;
    try {
      return await run(input);
    } finally {
      busy = false;
      const waiting = next;
      next = null;
      if (waiting) waiting.settle(go(waiting.input));
    }
  };
  return (input) => {
    if (!busy) return go(input);
    next?.settle(undefined);
    return new Promise<Output | undefined>((resolve) => {
      next = { input, settle: resolve };
    });
  };
}
