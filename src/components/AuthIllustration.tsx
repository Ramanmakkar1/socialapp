import Image from "next/image";
import a from "@/app/login/auth.module.css";

// Right-hand panel of /login and /signup: a real photo (Pexels, see NOTICE.md) in a rounded panel
// with a short title and three points over a dark gradient. The people are anonymous stock models.
export default function AuthIllustration({ mode }: { mode: "login" | "signup" }) {
  const signup = mode === "signup";
  return (
    <aside className={`${a.panel} ${signup ? a.panelLilac : a.panelPeach}`}>
      <div className={a.art}>
        <Image
          src={signup ? "/landing/photos/site/tiktok-creator-neon-tripod.webp" : "/landing/photos/site/bluesky-laptop-at-outdoor-cafe.webp"}
          alt=""
          width={1200}
          height={1800}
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
