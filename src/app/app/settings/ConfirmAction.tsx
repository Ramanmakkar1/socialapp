"use client";

import { useId, useRef } from "react";
import SubmitButton from "@/components/ui/SubmitButton";
import { Btn } from "@/components/ui/kit";
import c from "./confirmAction.module.css";

/** A button that asks first, then submits the server action (Disconnect, Delete). */
export default function ConfirmAction({
  action,
  accountId,
  label,
  pendingLabel,
  title,
  text,
}: {
  action: (formData: FormData) => Promise<void>;
  accountId?: string;
  label: string;
  pendingLabel: string;
  title: string;
  text: string;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  return (
    <>
      <Btn type="button" variant="ghost" size="sm" aria-haspopup="dialog" onClick={() => ref.current?.showModal()}>{label}</Btn>
      <dialog
        ref={ref}
        className={c.dialog}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-text`}
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
      >
        <div className={c.inner}>
          <h3 id={`${id}-title`} className={c.title}>{title}</h3>
          <p id={`${id}-text`} className={c.text}>{text}</p>
          <form action={action} className={c.actions}>
            {accountId && <input type="hidden" name="account_id" value={accountId} />}
            <Btn type="button" variant="line" size="sm" onClick={() => ref.current?.close()}>Cancel</Btn>
            <SubmitButton label={label} pendingLabel={pendingLabel} size="sm" />
          </form>
        </div>
      </dialog>
    </>
  );
}
