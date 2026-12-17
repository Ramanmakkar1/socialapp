"use client";

import { useId, useState, useTransition } from "react";
import { PenLine, Plus, Signature as SignatureIcon, Trash2 } from "lucide-react";
import { Btn } from "@/components/ui/kit";
import ui from "@/components/ui/ui.module.css";
import { SIGNATURE_LIMIT, SIGNATURE_MAX_CHARS, SIGNATURE_NAME_MAX, cleanSignatureInput, type Signature } from "@/lib/signatures";
import EmptyState from "../EmptyState";
import css from "./presets.module.css";
import { deleteSignatureAction, saveSignatureAction, setAutoSignatureAction } from "./signatureSetActions";

const FAILED = "Something went wrong. Please try again.";

function SignatureForm({
  signature,
  hasAuto,
  onDone,
  onCancel,
}: {
  signature?: Signature;
  /** Another signature is already the auto-add one (only shown when adding). */
  hasAuto: boolean;
  onDone: (message: string) => void;
  onCancel: () => void;
}) {
  const nameId = useId();
  const contentId = useId();
  const errorId = useId();
  const [name, setName] = useState(signature?.name ?? "");
  const [content, setContent] = useState(signature?.content ?? "");
  const [autoAdd, setAutoAdd] = useState(false);
  const [error, setError] = useState("");
  const [pending, startTransition] = useTransition();
  const over = content.length > SIGNATURE_MAX_CHARS;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    const check = cleanSignatureInput({ name, content });
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setError("");
    startTransition(async () => {
      try {
        const result = await saveSignatureAction({ id: signature?.id, name, content, autoAdd });
        if (!result.ok) {
          setError(result.error);
          return;
        }
        onDone(signature ? "Signature saved." : "Signature added.");
      } catch {
        setError(FAILED);
      }
    });
  }

  return (
    <form className={css.form} onSubmit={submit} noValidate aria-label={signature ? `Edit signature ${signature.name}` : "New signature"}>
      <div className={ui.field}>
        <label htmlFor={nameId} className={ui.label}>Name</label>
        <input
          id={nameId}
          className={ui.input}
          value={name}
          maxLength={SIGNATURE_NAME_MAX}
          onChange={(e) => setName(e.target.value)}
          placeholder="For example: Shop link"
          autoComplete="off"
          autoFocus
          required
          aria-describedby={error ? errorId : undefined}
        />
      </div>
      <div className={ui.field}>
        <label htmlFor={contentId} className={ui.label}>Signature text</label>
        <textarea
          id={contentId}
          className={`${ui.input} ${css.textarea} ${over ? ui.inputError : ""}`}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          rows={4}
          placeholder={"Thanks for reading!\nShop the collection: example.com/shop"}
          required
          aria-invalid={over || undefined}
          aria-describedby={error ? errorId : undefined}
        />
      </div>
      {!signature && (
        <label className={ui.checkRow}>
          <input type="checkbox" checked={autoAdd} onChange={(e) => setAutoAdd(e.target.checked)} />
          <span>Add to new posts automatically{hasAuto ? " (replaces the current one)" : ""}</span>
        </label>
      )}
      {error && <p id={errorId} role="alert" className={ui.errorText}>{error}</p>}
      <div className={css.formFoot}>
        <div className={css.formButtons}>
          <Btn type="submit" size="sm" disabled={pending} aria-busy={pending || undefined}>
            {pending ? "Saving…" : signature ? "Save signature" : "Add signature"}
          </Btn>
          <Btn variant="ghost" size="sm" onClick={onCancel} disabled={pending}>Cancel</Btn>
        </div>
        <span className={`${css.counter} ${over ? css.counterOver : ""}`} aria-live="polite">
          {content.length.toLocaleString("en-US")} / {SIGNATURE_MAX_CHARS.toLocaleString("en-US")}
        </span>
      </div>
    </form>
  );
}

/** List + add / edit / delete / auto-add for the workspace's signatures. Rendered for owners and admins only. */
export default function SignaturesManager({ signatures }: { signatures: Signature[] }) {
  // "new" = the add form is open; an id = that signature is being edited.
  const [editing, setEditing] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const atLimit = signatures.length >= SIGNATURE_LIMIT;
  const hasAuto = signatures.some((s) => s.auto_add);

  function run(id: string, okText: string, task: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setNotice(null);
    setBusyId(id);
    startTransition(async () => {
      try {
        const result = await task();
        setNotice(result.ok ? { kind: "ok", text: okText } : { kind: "err", text: result.error });
      } catch {
        setNotice({ kind: "err", text: FAILED });
      } finally {
        setBusyId(null);
      }
    });
  }

  function finish(message: string) {
    setEditing(null);
    setNotice({ kind: "ok", text: message });
  }

  function open(target: string) {
    setNotice(null);
    setEditing(target);
  }

  return (
    <>
      {notice && (
        <p role={notice.kind === "err" ? "alert" : "status"} className={`${ui.notice} ${notice.kind === "err" ? ui.noticeWarn : ""}`}>{notice.text}</p>
      )}

      {signatures.length === 0 && editing !== "new" ? (
        <EmptyState
          icon={SignatureIcon}
          compact
          className={css.emptyTight}
          title="No signatures yet"
          text="Save the ending you type again and again, then add it to any caption in one click."
          art="/illustrations/free-tools.webp"
          artWidth={1536}
          artHeight={1024}
        >
          <Btn size="sm" onClick={() => open("new")} className={css.iconBtn}><Plus aria-hidden="true" /> Add a signature</Btn>
        </EmptyState>
      ) : editing === "new" ? (
        <SignatureForm hasAuto={hasAuto} onDone={finish} onCancel={() => setEditing(null)} />
      ) : atLimit ? (
        <p className={ui.hint}>You are using all {SIGNATURE_LIMIT} signatures. Delete one to add another.</p>
      ) : (
        <div><Btn size="sm" onClick={() => open("new")} className={css.iconBtn}><Plus aria-hidden="true" /> Add a signature</Btn></div>
      )}

      {signatures.length > 0 && (
        <ul className={css.list}>
          {signatures.map((s) => {
            const busy = busyId === s.id;
            return (
              <li key={s.id} className={css.item}>
                {editing === s.id ? (
                  <SignatureForm signature={s} hasAuto={hasAuto} onDone={finish} onCancel={() => setEditing(null)} />
                ) : (
                  <>
                    <div className={css.itemTop}>
                      <h3 className={css.itemName}>
                        {s.name}
                        {s.auto_add && <span className={`${ui.pill} ${ui.pillMint}`}>Added to new posts</span>}
                      </h3>
                      <div className={css.itemActions}>
                        <Btn
                          variant="line"
                          size="sm"
                          disabled={busy}
                          aria-busy={busy || undefined}
                          aria-label={s.auto_add ? `Stop adding ${s.name} to new posts` : `Add ${s.name} to every new post`}
                          onClick={() => run(s.id, s.auto_add ? "New posts start without a signature now." : `“${s.name}” is now added to every new post.`, () => setAutoSignatureAction(s.id, !s.auto_add))}
                        >
                          {s.auto_add ? "Stop auto add" : "Add to new posts"}
                        </Btn>
                        <Btn variant="ghost" size="sm" disabled={busy} onClick={() => open(s.id)} className={css.iconBtn} aria-label={`Edit signature ${s.name}`}>
                          <PenLine aria-hidden="true" /> Edit
                        </Btn>
                        <Btn
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          className={css.iconBtn}
                          aria-label={`Delete signature ${s.name}`}
                          onClick={() => {
                            if (window.confirm(`Delete the signature “${s.name}”? Posts that already use it keep their text.`)) run(s.id, "Signature deleted.", () => deleteSignatureAction(s.id));
                          }}
                        >
                          <Trash2 aria-hidden="true" /> Delete
                        </Btn>
                      </div>
                    </div>
                    <pre className={css.signatureText} tabIndex={0} aria-label={`Text of ${s.name}`}>{s.content}</pre>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
