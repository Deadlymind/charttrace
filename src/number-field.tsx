"use client";
// A field for a number. What is being typed stays as it is typed: it counts as
// soon as it lies within the limits, and is put in order when the field is left.
import { useState } from "react";

type Props = {
  value: number | null;
  min: number;
  max?: number;
  step?: number | "any";
  label?: string;
  placeholder?: string;
  onChange: (value: number) => void;
  /** For a field that may stay empty. Nothing and zero then mean the same. */
  onEmpty?: () => void;
};

export function NumberField({ value, min, max = Number.POSITIVE_INFINITY, step = 1, label, placeholder, onChange, onEmpty }: Props) {
  /** What was typed, and the value it led to. When that one changes from outside, for example with undo, the text is out of date. */
  const [typed, setTyped] = useState<{ text: string; value: number | null } | null>(null);
  const read = (text: string) => (step === "any" || step % 1 ? Number(text) : Math.round(Number(text)));
  const type = (text: string, unfinished: boolean) => {
    const number = read(text);
    const empty = !text && !unfinished && onEmpty !== undefined;
    const counts = text !== "" && number >= min && number <= max && (number !== 0 || !onEmpty);
    if (counts) onChange(number);
    if (empty) onEmpty?.();
    setTyped({ text, value: counts ? number : empty ? null : value });
  };
  const leave = () => {
    if (typed?.text) {
      const number = Math.min(max, Math.max(min, read(typed.text)));
      if (number !== value) onChange(number);
    }
    setTyped(null);
  };
  return (
    <input
      type="number"
      className="input"
      aria-label={label}
      min={min}
      max={Number.isFinite(max) ? max : undefined}
      step={step}
      placeholder={placeholder}
      value={typed && typed.value === value ? typed.text : (value ?? "")}
      onChange={(event) => type(event.target.value, event.target.validity.badInput)}
      onBlur={leave}
      onKeyDown={(event) => {
        if (event.key === "Enter") leave();
      }}
    />
  );
}
