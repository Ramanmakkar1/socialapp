"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import home from "./home.module.css";

export type FirstSessionChecklistProps = {
  /** An Instagram channel is connected (active social account). */
  connected: boolean;
  /** At least one post exists for this user (any status, including drafts). */
  postCreated: boolean;
  /** A post is scheduled, publishing or already published. */
  postScheduled: boolean;
  /** At least one Auto-DM rule exists for this user (any status). */
  automationCreated: boolean;
};

type Step = { label: string; detail: string; href: string; done: boolean };

// First-session checklist for the dashboard. Completed steps are derived on the
// server from existing account and post data; the whole card hides once every
// step is done.
export default function FirstSessionChecklist({ connected, postCreated, postScheduled, automationCreated }: FirstSessionChecklistProps) {
  const steps: Step[] = [
    { label: "Connect a channel", detail: "Pick a network in the Connect window: one click, then approve on the network's own screen.", href: "/app#connect", done: connected },
    { label: "Create a post", detail: "Compose a caption and add media.", href: "/app/publish#new", done: postCreated },
    { label: "Schedule it", detail: "Pick a date and time on the calendar.", href: "/app/publish", done: postScheduled },
    { label: "Create an auto-DM rule", detail: "Turn a comment or keyword into an automatic DM.", href: "/app/auto-dm", done: automationCreated },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;
  const firstOpen = steps.findIndex((s) => !s.done);

  return (
    <section className={home.fsc} aria-labelledby="first-session-heading">
      <div className={home.fscHead}>
        <div className={home.fscHeadText}>
          <h2 id="first-session-heading" className={home.fscTitle}>
            Your first session
          </h2>
          <p className={home.fscSub}>
            {doneCount} of {steps.length} done — your first post is close.
          </p>
        </div>
      </div>
      <div
        className={home.fscProgress}
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={steps.length}
        aria-valuenow={doneCount}
        aria-label="First session progress"
      >
        <div className={home.fscFill} style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className={home.fscSteps}>
        {steps.map((step, index) => (
          <li key={step.label} className={home.fscStep}>
            <span className={`${home.fscDot} ${step.done ? home.fscDotDone : ""}`} aria-hidden="true">
              {step.done ? <Check width={13} height={13} /> : index + 1}
            </span>
            <span className="sr-only">{step.done ? "Completed: " : ""}</span>
            <span className={home.fscStepText}>
              {step.done ? (
                <span className={home.fscLabelDone}>{step.label}</span>
              ) : (
                <Link href={step.href} className={home.fscLink}>
                  {step.label}
                </Link>
              )}
              <span className={home.fscDetail}>{step.detail}</span>
            </span>
            {index === firstOpen && <span className={home.fscNext}>Next</span>}
          </li>
        ))}
      </ol>
    </section>
  );
}
