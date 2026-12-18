"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

/**
 * A dark code card with a label bar and a Copy button (setup snippets, API examples). Adopted from WP4's
 * src/components/product/CodeCard.tsx so every package can use it; styles in landing.module.css (secCode*).
 */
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
    <figure className="secCode">
      <figcaption className="secCodeBar">
        <span className="secCodeDots" aria-hidden="true"><i /><i /><i /></span>
        <span className="secCodeLabel">{label}</span>
        <button type="button" onClick={copy} className="secCodeCopy">
          {copied ? <Check width={14} height={14} aria-hidden="true" /> : <Copy width={14} height={14} aria-hidden="true" />}
          <span aria-live="polite">{copied ? "Copied" : "Copy"}</span>
        </button>
      </figcaption>
      <pre aria-label={label}><code>{code}</code></pre>
    </figure>
  );
}
