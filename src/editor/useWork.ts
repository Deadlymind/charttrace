"use client";
// The work with its history. Which series is chosen is not a change to the
// work: choosing one is no step to undo, and it keeps what can be redone.
import { useCallback, useMemo, useRef, useState } from "react";
import { type History, useHistory } from "@/kit";
import type { Work } from "./work";

/** A choice counts for the work it was made on. With the next change it is part of the work, and undo leads back to the series that changed. */
type Choice = { id: string; of: Work } | null;
const seen = (work: Work | null, choice: Choice): Work | null => (work && choice?.of === work && choice.id !== work.active ? { ...work, active: choice.id } : work);

export function useWork(): History<Work | null> & { choose: (id: string) => void } {
  const history = useHistory<Work | null>(null);
  const { value: stored, set: store } = history;
  const [choice, setChoice] = useState<Choice>(null);
  const newest = useRef<Choice>(null);
  const value = useMemo(() => seen(stored, choice), [stored, choice]);
  const choose = useCallback(
    (id: string) => {
      newest.current = stored && { id, of: stored };
      setChoice(newest.current);
    },
    [stored],
  );
  const set = useCallback<History<Work | null>["set"]>(
    (next, label) => {
      const chosen = newest.current;
      store((now) => {
        const from = seen(now, chosen);
        const changed = typeof next === "function" ? next(from) : next;
        return changed === from ? now : changed;
      }, label);
    },
    [store],
  );
  return useMemo(() => ({ ...history, value, set, choose }), [history, value, set, choose]);
}
