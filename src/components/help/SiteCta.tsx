import type { ReactNode } from "react";
import Image from "next/image";
import { ArrowRight } from "lucide-react";

// The homepage's closing panel for the help, guide and company pages: dark card, eyebrow, heading, one line,
// the email bar that opens signup, three checks and the high-five art (the only place cartoon art is used).
// Same markup and classes as the final panel on / and /instagram-scheduler. `id` keeps the email field unique.
export function SiteCta({
  id,
  eyebrow = "Ready when you are",
  title = <>Schedule your next post <em className="s">in minutes</em></>,
  text = "Start free. Connect your social accounts in one tap, plan your posts on the calendar and let Poskoo publish them, then DM everyone who comments.",
}: {
  id: string;
  eyebrow?: ReactNode;
  title?: ReactNode;
  text?: ReactNode;
}) {
  const ok = (
    <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
      <circle cx="9" cy="9" r="9" fill="currentColor" />
      <path d="M5 9.3l2.6 2.5L13 6.4" stroke="#151312" strokeWidth="2.2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  return (
    <section className="ipFinal">
      <div className="wrap">
        <div className="cta">
          <div className="ctaCopy">
            <p className="ctaEyebrow">{eyebrow}</p>
            <h2>{title}</h2>
            <p>{text}</p>
            <form className="glassBar ctaBar" action="/signup" method="get">
              <label className="sr-only" htmlFor={`${id}-email`}>Email</label>
              <input id={`${id}-email`} name="email" type="email" placeholder="Enter your email..." autoComplete="email" required />
              <button type="submit">Get started free <ArrowRight size={18} aria-hidden="true" /></button>
            </form>
            <ul className="ctaChecks">
              <li>{ok}Free plan</li>
              <li>{ok}No credit card</li>
              <li>{ok}Official Meta API</li>
            </ul>
          </div>
          <Image sizes="(max-width: 960px) 100vw, 50vw" src="/landing/card-leads.webp" width={900} height={900} loading="lazy" alt="Two friends high-five next to a board of new leads" />
        </div>
      </div>
    </section>
  );
}
