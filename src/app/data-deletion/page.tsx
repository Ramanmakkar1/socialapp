import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";
import h from "@/components/help/help.module.css";
import s from "@/components/site.module.css";
import { BRAND } from "@/lib/brand";
import { ldJson } from "@/lib/tool-schema";

const pageTitle = `Delete Your ${BRAND.name} Account Data and Disconnect Instagram`;
const pageDescription =
  "Learn how to disconnect Instagram or Facebook from Poskoo and request deletion of all stored account data, including posts and messages.";

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      name: pageTitle,
      url: `${BRAND.canonicalUrl}/data-deletion`,
      description: pageDescription,
      isPartOf: { "@id": `${BRAND.canonicalUrl}#website` },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${BRAND.canonicalUrl}/` },
        { "@type": "ListItem", position: 2, name: "Data deletion", item: `${BRAND.canonicalUrl}/data-deletion` },
      ],
    },
  ],
};

export const metadata: Metadata = withSocial({
  title: { absolute: `Delete Your ${BRAND.name} Account Data and Disconnect Instagram` },
  description: "Learn how to disconnect Instagram or Facebook from Poskoo and request deletion of all stored account data, including posts, messages and contacts.",
  alternates: { canonical: "/data-deletion" },
});
export default function Page() {
  return (
    <LegalPage
      crumbs={
        <nav aria-label="Breadcrumb" className={s.crumbs}>
          <Link href="/">Home</Link> / Data deletion
        </nav>
      }
      jsonLd={ldJson(jsonLd)}
      title="Delete your data"
    >
      <ol className={h.steps}>
        {[
          <>In {BRAND.name}, open Settings → Connected accounts and click Disconnect, or</>,
          <>Remove {BRAND.name} from your Instagram settings (Settings → Website permissions → Apps and websites). Instagram tells us automatically and we delete your connected-account data. You get a confirmation code you can check on the <Link href="/data-deletion/status">deletion status page</Link>, or</>,
          <>Email {BRAND.supportEmail} from your account email asking us to delete everything.</>,
        ].map((step, i) => (
          <li key={i} className={h.step}>
            <span className={h.stepNum} aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
            <div className={h.stepBody}><p>{step}</p></div>
          </li>
        ))}
      </ol>
      <div className={`${h.callout} ${h.tip}`}>
        <span className={h.calloutIcon} aria-hidden="true">✓</span>
        <div className={h.calloutBody}>
          <p>We delete your connected-account tokens, posts, messages and contacts within 30 days of the request.</p>
        </div>
      </div>
    </LegalPage>
  );
}
