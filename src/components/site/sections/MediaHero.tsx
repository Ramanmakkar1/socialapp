import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { MediaBlock } from "@/components/site/MediaBlock";
import type { Media } from "@/components/site/media";
import { CheckIcon } from "./parts";

export type EmailBar = {
  /** Unique input id on the page (default "hero-email"). */
  id?: string;
  /** Button wording (default "Get started free"). */
  button?: ReactNode;
  placeholder?: string;
  /** Small line under the bar, e.g. "Free plan · no credit card". Shown with a check mark. */
  fine?: ReactNode;
};

/**
 * Inner-page hero: copy on the left (badge, h1, lede, actions or an email bar), a large rounded photo or clip
 * on the right with one product mock-up floating over a face-free corner. Stacks on phones.
 * Server component (MediaBlock is the only client part).
 */
export function MediaHero({ badge, title, lede, actions, emailBar, media, mock, ratio, children, className }: {
  /** Pill above the h1. Pass `<><span>NEW</span>Text</>` for the two-part pill, or plain text. */
  badge?: ReactNode;
  title: ReactNode;
  lede?: ReactNode;
  /** Buttons/links row, e.g. `<Link className="btn" href="/signup">Start free</Link>`. */
  actions?: ReactNode;
  /** Shows the homepage email bar posting to /signup. `true` for defaults. */
  emailBar?: EmailBar | boolean;
  media: Media;
  mock?: ReactNode;
  /** Aspect ratio of the picture on phones/tablets (default 4 / 3). */
  ratio?: string;
  /** Extra content under the actions (chips, notes). */
  children?: ReactNode;
  className?: string;
}) {
  const bar = emailBar === true ? {} : emailBar || null;
  const id = bar?.id ?? "hero-email";
  return (
    <header className={className ? `hero ipSecHero ${className}` : "hero ipSecHero"}>
      <div className="ipSecHeroCopy">
        {badge ? <span className="pill">{badge}</span> : null}
        <h1>{title}</h1>
        {lede ? <p className="lede">{lede}</p> : null}
        {bar ? (
          <>
            <form className="glassBar glass schedBar" action="/signup" method="get">
              <label className="sr-only" htmlFor={id}>Email</label>
              <input id={id} name="email" type="email" placeholder={bar.placeholder ?? "Enter your email..."} autoComplete="email" required />
              <button type="submit">{bar.button ?? "Get started free"} <ArrowRight size={18} aria-hidden="true" /></button>
            </form>
            {bar.fine ? <p className="heroFine schedFine ipSecFine"><CheckIcon size={16} />{bar.fine}</p> : null}
          </>
        ) : null}
        {actions ? <div className="ctas">{actions}</div> : null}
        {children}
      </div>
      <div className="hero-art">
        <MediaBlock priority media={media} mock={mock} ratio={ratio} />
      </div>
    </header>
  );
}
