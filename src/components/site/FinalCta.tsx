import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { BRAND } from "@/lib/brand";

// The standard closing panel of an inner page: dark panel, heading, one line, a red "Start free" action and
// the high-five art (the only place cartoon art is used). Defaults are the wording used on /pricing.
export function FinalCta({
  title = "Start free, grow when you are ready",
  text = `Schedule your Instagram posts and turn comments into leads with ${BRAND.name}.`,
}: { title?: ReactNode; text?: ReactNode }) {
  return (
    <section className="ipFinal" style={{ paddingTop: 20 }}>
      <div className="wrap">
        <div className="cta">
          <div>
            <h2>{title}</h2>
            <p>{text}</p>
            <Link className="btn" href="/signup">Start free <span aria-hidden="true">→</span></Link>
          </div>
          <Image sizes="(max-width: 960px) 100vw, 50vw" src="/landing/card-leads.webp" width={900} height={900} loading="lazy" alt="Two friends high-five next to a board of new leads" />
        </div>
      </div>
    </section>
  );
}
