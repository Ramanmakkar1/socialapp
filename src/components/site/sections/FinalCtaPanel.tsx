import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { AnimArt } from "@/components/AnimArt";
import { CheckIcon } from "./parts";

/**
 * The homepage final call to action: near-black panel, eyebrow, headline (use <em className="s"> for the
 * accent words), one line, the dark email bar with the red button (posts to /signup), three checks, an
 * optional login line, and the high-five art (the ONLY place the cartoon is allowed).
 * Keep each page's own wording: pass its title, text and button label.
 */
export function FinalCtaPanel({
  eyebrow = "Ready when you are",
  title,
  text,
  button = "Get started free",
  checks = ["Free plan", "No credit card", "Official Meta API"],
  login,
  inputId = "final-cta-email",
  after,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  text?: ReactNode;
  button?: ReactNode;
  checks?: ReactNode[];
  /** Line under the checks. `true` = "Already have an account? Log in". */
  login?: ReactNode | true;
  /** Unique id of the email input on this page. */
  inputId?: string;
  /** Extra content under the copy (secondary links). */
  after?: ReactNode;
}) {
  return (
    <section className="ipFinal">
      <div className="wrap">
        <div className="cta">
          <div className="ctaCopy">
            {eyebrow ? <p className="ctaEyebrow">{eyebrow}</p> : null}
            <h2>{title}</h2>
            {text ? <p>{text}</p> : null}
            <form className="glassBar ctaBar" action="/signup" method="get">
              <label className="sr-only" htmlFor={inputId}>Email</label>
              <input id={inputId} name="email" type="email" placeholder="Enter your email..." autoComplete="email" required />
              <button type="submit">{button} <ArrowRight size={18} aria-hidden="true" /></button>
            </form>
            {checks.length ? <ul className="ctaChecks">{checks.map((c, i) => <li key={i}><CheckIcon />{c}</li>)}</ul> : null}
            {login === true ? <p className="ctaLogin">Already have an account? <Link href="/login">Log in</Link></p> : login ? <p className="ctaLogin">{login}</p> : null}
            {after}
          </div>
          <AnimArt name="card-leads" keep label="Two friends high-five next to a board of new leads" />
        </div>
      </div>
    </section>
  );
}
