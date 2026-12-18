import type { ReactNode } from "react";
import type { Media } from "@/components/site/media";
import { MediaFill } from "./parts";

/**
 * The homepage "Poskoo at work" strip: three tall (3:4) clips or photos with a white caption over a dark fade.
 * Sideways scroll-snap on phones. Pass tall clips (720x960) where you can; photos are cropped to fit.
 */
export function FootageTiles({ items, label = "Poskoo at work", after }: { items: { media: Media; caption: ReactNode }[]; label?: string; after?: ReactNode }) {
  return (
    <section className="ipBreather" aria-label={label}><div className="wrap">
      <ul className="ipTall">
        {items.map((t, i) => <li key={i}><MediaFill media={t.media} sizes="(max-width: 760px) 76vw, 33vw" /><p>{t.caption}</p></li>)}
      </ul>
      {after}
    </div></section>
  );
}
