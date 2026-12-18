import type { ReactNode } from "react";
import { BRAND } from "@/lib/brand";
import { FinalCtaPanel } from "./sections/FinalCtaPanel";

// The standard closing panel of an inner page: the homepage final CTA (dark panel, heading, one line, email bar,
// checks and the high-five art, the only place cartoon art is used). Defaults are the wording used on /pricing;
// the button keeps its "Start free" wording.
export function FinalCta({
  title = "Start free, grow when you are ready",
  text = `Schedule your Instagram posts and turn comments into leads with ${BRAND.name}.`,
  button = "Start free",
}: { title?: ReactNode; text?: ReactNode; button?: ReactNode }) {
  return <FinalCtaPanel title={title} text={text} button={button} />;
}
