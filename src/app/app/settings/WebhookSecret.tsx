"use client";

import { useState, useTransition } from "react";
import { Btn } from "@/components/ui/kit";
import ui from "@/components/ui/ui.module.css";
import { revealWebhookSecretAction } from "./actions";

const code = { fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", background: "rgba(0,0,0,0.06)", borderRadius: 6, padding: "2px 6px", overflowWrap: "anywhere" } as const;

/** Signing secret: fetched from the server only when the owner / admin clicks Show, then copyable. */
export default function WebhookSecret({ endpointId }: { endpointId: string }) {
  const [secret, setSecret] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  const reveal = () =>
    start(async () => {
      const value = await revealWebhookSecretAction(endpointId);
      setFailed(value === null);
      setSecret(value);
    });

  const copy = async () => {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  return (
    <span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
      <span className={ui.hint}>Signing secret</span>
      {secret ? <code style={code}>{secret}</code> : <code style={code}>whsec_••••••••</code>}
      {secret ? (
        <>
          <Btn variant="line" size="sm" onClick={copy}>{copied ? "Copied" : "Copy"}</Btn>
          <Btn variant="ghost" size="sm" onClick={() => setSecret(null)}>Hide</Btn>
        </>
      ) : (
        <Btn variant="line" size="sm" onClick={reveal} disabled={pending} aria-busy={pending}>{pending ? "Loading…" : "Show"}</Btn>
      )}
      {failed && <span role="alert" className={ui.hint}>Couldn&apos;t load the secret. Rotate it to make a new one.</span>}
    </span>
  );
}
