import Link from "next/link";
import n from "./compare/nav.module.css";

export type ComparePageKey = "buffer" | "manychat" | "later" | "metricool" | "planoly" | "sprout" | "hootsuite" | "meta" | "publer" | "agorapulse" | "zoho" | "loomly" | "tailwind" | "socialbee" | "sendible" | "vistasocial" | "linktree" | "influence";

const LINKS: { href: string; label: string; key: ComparePageKey }[] = [
  { href: "/buffer-alternative", label: "Buffer alternative", key: "buffer" },
  { href: "/publer-alternative", label: "Publer alternative", key: "publer" },
  { href: "/loomly-alternative", label: "Loomly alternative", key: "loomly" },
  { href: "/tailwind-alternative", label: "Tailwind alternative", key: "tailwind" },
  { href: "/socialbee-alternative", label: "SocialBee alternative", key: "socialbee" },
  { href: "/sendible-alternative", label: "Sendible alternative", key: "sendible" },
  { href: "/vista-social-alternative", label: "Vista Social alternative", key: "vistasocial" },
  { href: "/agorapulse-alternative", label: "Agorapulse alternative", key: "agorapulse" },
  { href: "/zoho-social-alternative", label: "Zoho Social alternative", key: "zoho" },
  { href: "/manychat-alternative", label: "ManyChat alternative", key: "manychat" },
  { href: "/later-alternative", label: "Later alternative", key: "later" },
  { href: "/planoly-alternative", label: "Planoly alternative", key: "planoly" },
  { href: "/sprout-social-alternative", label: "Sprout Social alternative", key: "sprout" },
  { href: "/metricool-alternative", label: "Metricool alternative", key: "metricool" },
  { href: "/hootsuite-alternative", label: "Hootsuite alternative", key: "hootsuite" },
  { href: "/meta-business-suite-alternative", label: "Meta Business Suite alternative", key: "meta" },
  { href: "/linktree-alternative", label: "Linktree alternative", key: "linktree" },
  { href: "/influence-alternative", label: "Influence.so alternative", key: "influence" },
];

// Tile tints cycle through the homepage palette so the grid does not read as one pale block.
const TINTS = [n.t0, n.t1, n.t2, n.t3];

/** Every comparison page as a grid of small cards (tool initial, name, arrow); the current page is marked. */
export function CompareAlternativesNav({ current }: { current?: ComparePageKey }) {
  return (
    <nav aria-label="Compare alternatives" className={n.nav}>
      <p className={n.label}>Compare</p>
      <div className={n.grid}>
        {LINKS.map((l, i) => {
          const body = (
            <>
              <span className={`${n.tile} ${TINTS[i % TINTS.length]}`} data-initial={l.label.charAt(0)} aria-hidden="true" />
              <span className={n.name}>{l.label}</span>
              <span className={n.arrow} aria-hidden="true" />
            </>
          );
          return l.key === current ? (
            <span key={l.key} className={`${n.card} ${n.active}`} aria-current="page">{body}</span>
          ) : (
            <Link key={l.key} href={l.href} className={n.card}>{body}</Link>
          );
        })}
      </div>
    </nav>
  );
}
