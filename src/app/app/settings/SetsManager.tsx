"use client";

import { useId, useState, useTransition } from "react";
import { Layers, PenLine, Trash2 } from "lucide-react";
import { Btn, BtnLink } from "@/components/ui/kit";
import ui from "@/components/ui/ui.module.css";
import { PLATFORMS } from "@/lib/platforms";
import { SET_NAME_MAX, cleanSetName, type PostSet } from "@/lib/postSets";
import { signaturePreview } from "@/lib/signatures";
import EmptyState from "../EmptyState";
import css from "./presets.module.css";
import { deleteSetAction, renameSetAction } from "./signatureSetActions";

const FAILED = "Something went wrong. Please try again.";

function RenameForm({ set, onDone, onCancel }: { set: PostSet; onDone: () => void; onCancel: () => void }) {
  const inputId = useId();
  const errorId = useId();
  const [name, setName] = useState(set.name);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const check = cleanSetName(name);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    if (check.name === set.name) {
      onCancel();
      return;
    }
    setError("");
    startTransition(async () => {
      try {
        const result = await renameSetAction(set.id, name);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        onDone();
      } catch {
        setError(FAILED);
      }
    });
  }

  return (
    <form onSubmit={submit} noValidate className={css.form}>
      <div className={ui.field}>
        <label htmlFor={inputId} className={ui.label}>Set name</label>
        <div className={css.renameRow}>
          <input
            id={inputId}
            className={`${ui.input} ${error ? ui.inputError : ""}`}
            value={name}
            maxLength={SET_NAME_MAX}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
            autoFocus
            required
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
          />
          <Btn type="submit" size="sm" disabled={pending} aria-busy={pending || undefined}>{pending ? "Saving…" : "Save name"}</Btn>
          <Btn variant="ghost" size="sm" onClick={onCancel} disabled={pending}>Cancel</Btn>
        </div>
      </div>
      {error && <p id={errorId} role="alert" className={ui.errorText}>{error}</p>}
    </form>
  );
}

function details(set: PostSet): string {
  const c = set.content;
  const parts: string[] = [];
  const overrides = Object.keys(c.overrides).length;
  if (overrides) parts.push(`${overrides} custom caption${overrides === 1 ? "" : "s"}`);
  if (c.tags.length) parts.push(`${c.tags.length} tag${c.tags.length === 1 ? "" : "s"}`);
  if (c.firstComment.trim()) parts.push("first comment");
  const options = Object.keys(c.netOptions).length + (c.youtube ? 1 : 0);
  if (options) parts.push(`options for ${options} network${options === 1 ? "" : "s"}`);
  return parts.join(" · ");
}

/** List + rename / delete / open for the workspace's sets. Rendered for owners and admins only. */
export default function SetsManager({ sets }: { sets: PostSet[] }) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function remove(set: PostSet) {
    if (!window.confirm(`Delete the set “${set.name}”? Posts made from it are not changed.`)) return;
    setNotice(null);
    setBusyId(set.id);
    startTransition(async () => {
      try {
        const result = await deleteSetAction(set.id);
        setNotice(result.ok ? { kind: "ok", text: "Set deleted." } : { kind: "err", text: result.error });
      } catch {
        setNotice({ kind: "err", text: FAILED });
      } finally {
        setBusyId(null);
      }
    });
  }

  if (sets.length === 0) {
    return (
      <>
        {notice && <p role={notice.kind === "err" ? "alert" : "status"} className={`${ui.notice} ${notice.kind === "err" ? ui.noticeWarn : ""}`}>{notice.text}</p>}
        <EmptyState
          icon={Layers}
          compact
          className={css.emptyTight}
          title="No sets yet"
          text="Set up a post the way you usually do, then choose “Save as set” in the composer to reuse it."
          art="/illustrations/empty-calendar.webp"
          artWidth={1536}
          artHeight={1024}
        >
          <BtnLink href="/app/publish?compose=1" size="sm">Open the composer</BtnLink>
        </EmptyState>
      </>
    );
  }

  return (
    <>
      {notice && <p role={notice.kind === "err" ? "alert" : "status"} className={`${ui.notice} ${notice.kind === "err" ? ui.noticeWarn : ""}`}>{notice.text}</p>}
      <ul className={css.list}>
        {sets.map((set) => {
          const busy = busyId === set.id;
          const caption = signaturePreview(set.content.caption, 140);
          const extra = details(set);
          return (
            <li key={set.id} className={css.item}>
              {renaming === set.id ? (
                <RenameForm
                  set={set}
                  onCancel={() => setRenaming(null)}
                  onDone={() => {
                    setRenaming(null);
                    setNotice({ kind: "ok", text: "Set renamed." });
                  }}
                />
              ) : (
                <div className={css.itemTop}>
                  <h3 className={css.itemName}>{set.name}</h3>
                  <div className={css.itemActions}>
                    <BtnLink href={`/app/publish?compose=1&set=${encodeURIComponent(set.id)}`} variant="line" size="sm" aria-label={`Open the set ${set.name} in the composer`}>
                      Open in composer
                    </BtnLink>
                    <Btn
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      className={css.iconBtn}
                      aria-label={`Rename set ${set.name}`}
                      onClick={() => {
                        setNotice(null);
                        setRenaming(set.id);
                      }}
                    >
                      <PenLine aria-hidden="true" /> Rename
                    </Btn>
                    <Btn variant="ghost" size="sm" disabled={busy} aria-busy={busy || undefined} className={css.iconBtn} aria-label={`Delete set ${set.name}`} onClick={() => remove(set)}>
                      <Trash2 aria-hidden="true" /> {busy ? "Deleting…" : "Delete"}
                    </Btn>
                  </div>
                </div>
              )}
              {set.content.platforms.length > 0 ? (
                <ul className={css.chips} aria-label={`Channels in ${set.name}`}>
                  {set.content.platforms.map((p) => (
                    <li key={p} className={ui.pill}>{PLATFORMS[p].label}</li>
                  ))}
                </ul>
              ) : (
                <p className={css.itemMeta}>No channels saved in this set.</p>
              )}
              <p className={css.itemMeta}>{caption || "No caption"}{extra ? ` · ${extra}` : ""}</p>
            </li>
          );
        })}
      </ul>
    </>
  );
}
