import Image from "next/image";
import a from "@/app/login/auth.module.css";

// Right-hand panel of /login and /signup: a real photo (Pexels, see NOTICE.md) in a rounded panel
// with a short title and three points over a dark gradient. The people are anonymous stock models.
// /forgot-password keeps the login wording over a photo of its own.
const PHOTOS = {
  login: "/landing/photos/site/pinterest-photographing-breakfast.webp",
  signup: "/landing/photos/site/tiktok-creator-neon-tripod.webp",
  forgot: "/landing/photos/site/threads-phone-and-coffee-card.webp",
} as const;

export default function AuthIllustration({ mode }: { mode: "login" | "signup" | "forgot" }) {
  const signup = mode === "signup";
  return (
    <aside className={`${a.panel} ${signup ? a.panelLilac : a.panelPeach}`}>
      <div className={a.art}>
        <Image
          src={PHOTOS[mode]}
          alt=""
          width={mode === "forgot" ? 1120 : 1200}
          height={mode === "forgot" ? 1400 : 1800}
          sizes="(max-width: 1100px) 340px, 400px"
          priority
        />
      </div>
      <h2 className={a.panelTitle}>
        {signup ? (
          <>Start posting and replying <em className="s">on autopilot</em></>
        ) : (
          <>Welcome back to your <em className="s">calendar and inbox</em></>
        )}
      </h2>
      <ul className={a.points}>
        <li>Schedule posts on a week or month calendar</li>
        <li>Auto-DM people who comment a keyword</li>
        <li>Capture leads from your DMs</li>
      </ul>
    </aside>
  );
}
