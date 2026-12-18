"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import p from "./product.module.css";

/** A dark code card with a file/label bar and a copy button (setup snippets on the AI-assistant pages). */
export function CodeCard({ label, code }: { label: string; code: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }
  return (
    <figure className={p.code}>
      <figcaption className={p.codeBar}>
        <span className={p.codeDots} aria-hidden="true"><i /><i /><i /></span>
        <span className={p.codeLabel}>{label}</span>
        <button type="button" onClick={copy} className={p.codeCopy}>
          {copied ? <Check width={14} height={14} aria-hidden="true" /> : <Copy width={14} height={14} aria-hidden="true" />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </figcaption>
      <pre aria-label={label}><code>{code}</code></pre>
    </figure>
  );
}
