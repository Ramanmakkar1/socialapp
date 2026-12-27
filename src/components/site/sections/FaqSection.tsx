import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, MessageCircle } from "lucide-react";
import { BRAND } from "@/lib/brand";
import type { SectionLink } from "./parts";

/**
 * The homepage FAQ: sticky intro on the left (eyebrow, h2, lede, "Still have a question?" card, optional link
 * list), numbered accordion on the right with the first answer open.
 * `jsonLd` is printed unchanged in a <script type="application/ld+json"> (pass the page's existing FAQPage
 * object; nothing is generated here, so the structured data never changes). Answers render as given.
 */
export function FaqSection({ id = "faq", eyebrow = "Questions", title, lede, faqs, jsonLd, links, help = true, openFirst = true }: {
  id?: string; eyebrow?: ReactNode; title: ReactNode; lede?: ReactNode;
  faqs: { q: ReactNode; a: ReactNode }[];
  jsonLd?: object;
  /** Quiet link list under the help card. */
  links?: SectionLink[];
  /** Show the "Still have a question?" card (default true). */
  help?: boolean;
  openFirst?: boolean;
}) {
  return (
    <section id={id} className="ipSecFaq"><div className="wrap">
      {jsonLd ? <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} /> : null}
      <div className="faqV2 secFaq">
        <div className="faqIntro">
          <div className="head"><p className="eyebrow">{eyebrow}</p><h2>{title}</h2></div>
          {lede ? <p className="faqLede">{lede}</p> : null}
          {help ? (
            <div className="faqHelp">
              <span className="faqHelpIcon" aria-hidden="true"><MessageCircle width={20} height={20} /></span>
              <b>Still have a question?</b>
              <span>A real person replies within one business day.</span>
              <div className="faqHelpLinks">
                <a href={`mailto:${BRAND.supportEmail}`}>Email us</a>
                <Link href="/guides">Read the guides <ArrowRight width={14} height={14} /></Link>
              </div>
            </div>
          ) : null}
          {links?.length ? (
            <ul className="faqLinks">
              {links.map((l) => <li key={l.href}><Link href={l.href}>{l.label} <span aria-hidden="true">→</span></Link></li>)}
            </ul>
          ) : null}
        </div>
        <div className="faq">
          {faqs.map((f, i) => (
            <details key={i} open={openFirst && i === 0}>
              <summary><span className="faqNum">{String(i + 1).padStart(2, "0")}</span><span className="faqQ">{f.q}</span><span className="faqToggle" aria-hidden="true"></span></summary>
              {typeof f.a === "string" ? <p>{f.a}</p> : <div className="faqA">{f.a}</div>}
            </details>
          ))}
        </div>
      </div>
    </div></section>
  );
}
