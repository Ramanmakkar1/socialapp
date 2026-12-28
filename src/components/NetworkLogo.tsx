import { AtSign } from "lucide-react";
import { BrandLogo, hasBrandLogo } from "@/components/BrandLogo";
import { NEW_NETWORK_ICON } from "@/components/brandIcons";

const SAME_LOGO: Record<string, string> = { ig_personal: "instagram", fb_group: "facebook" };

/** A network's real logo on a small white tile, so the black marks (TikTok, X, Threads) also show in dark mode. */
export function NetworkLogo({ id, size = 22 }: { id: string; size?: number }) {
  const logo = SAME_LOGO[id] ?? id;
  const mark = Math.round(size * 0.62);
  const Icon = (NEW_NETWORK_ICON as Record<string, typeof AtSign>)[id] ?? AtSign;
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.32), border: "1px solid rgb(20 18 26 / .1)", background: "#fff", color: "#1d1b22" }}
      className="inline-grid shrink-0 place-items-center"
    >
      {hasBrandLogo(logo) ? <BrandLogo id={logo} size={mark} /> : <Icon width={mark} height={mark} />}
    </span>
  );
}
