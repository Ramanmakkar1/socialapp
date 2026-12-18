"use client";

import { useRef, useState } from "react";
import { Check, Copy } from "lucide-react";
import h from "./help.module.css";

/** A dark code card with a label bar and a copy button. The <pre> keeps its aria-label and text. */
export function CodeCard({ label, title, children }: { label: string; title?: string; children: string }) {
  const pre = useRef<HTMLPreElement>(null);
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(pre.current?.textContent ?? children);
      setDone(true);
      setTimeout(() => setDone(false), 1600);
    } catch {
      /* clipboard blocked: nothing to do */
    }
  };
  return (
    <div className={h.code}>
      <div className={h.codeBar}>
        <span className={h.codeDots} aria-hidden="true"><i /><i /><i /></span>
        {title ? <span className={h.codeTitle}>{title}</span> : null}
        <button type="button" className={h.codeCopy} onClick={copy} aria-label={done ? "Copied" : `Copy: ${label}`}>
          {done ? <Check width={14} height={14} aria-hidden="true" /> : <Copy width={14} height={14} aria-hidden="true" />}
          <span aria-hidden="true">{done ? "Copied" : "Copy"}</span>
        </button>
      </div>
      <pre ref={pre} aria-label={label}>{children}</pre>
    </div>
  );
}
