"use client";

import { useState, type InputHTMLAttributes } from "react";

type Props = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange" | "min" | "max"> & {
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
};

/**
 * A whole-number box that shows what is typed (empty, or "1" on the way to "12") and only ever reports an
 * allowed number: the nearest one, or the last one while the box is empty. Leaving it shows that number.
 */
export default function NumberInput({ value, min, max, onChange, onBlur, ...rest }: Props) {
  const [text, setText] = useState<string | null>(null);
  return (
    <input
      {...rest}
      type="number"
      min={min}
      max={max}
      value={text ?? String(value)}
      onChange={(e) => {
        setText(e.target.value);
        const n = Math.round(Number(e.target.value));
        if (e.target.value.trim() !== "" && Number.isFinite(n)) onChange(Math.min(Math.max(n, min), max));
      }}
      onBlur={(e) => {
        setText(null);
        onBlur?.(e);
      }}
    />
  );
}
