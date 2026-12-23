import type { Metadata } from "next";
import { withSocial } from "@/lib/page-metadata";
import Link from "next/link";
import { LegalPage, LegalSection } from "@/components/legal/LegalPage";
import l from "@/components/legal/legal.module.css";
import s from "@/components/site.module.css";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = withSocial({
  title: { absolute: `Privacy Policy: How ${BRAND.name} Protects Your Data` },
  description: "Read how Poskoo uses and protects your Google, YouTube, Instagram, Facebook and Threads data, including encryption, access controls and deletion options.",
  alternates: { canonical: "/privacy" },
});

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": BRAND.canonicalUrl + "/privacy#webpage",
      url: BRAND.canonicalUrl + "/privacy",
      name: "Privacy policy",
      inLanguage: "en",
      isPartOf: { "@id": BRAND.canonicalUrl + "#website" },
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: BRAND.canonicalUrl + "/" },
        { "@type": "ListItem", position: 2, name: "Privacy", item: BRAND.canonicalUrl + "/privacy" },
      ],
    },
  ],
};

export default function Page() {
  return (
    <LegalPage
      crumbs={
        <nav aria-label="Breadcrumb" className={s.crumbs}>
          <Link href="/">Home</Link> / Privacy
        </nav>
      }
      jsonLd={JSON.stringify(jsonLd).replace(/</g, "\\u003c")}
      title="Privacy policy"
      meta={<>Last updated: December 23, 2026.</>}
      intro={<><p>{BRAND.name} ({BRAND.company}) helps you schedule social posts and automatically reply to comments and messages on accounts you connect.</p></>}
    >
      <LegalSection title="What we collect">
        <p>Your account email; the social accounts you connect (through each platform&apos;s official login); the posts, comments and messages needed to run the features you turn on; and the contacts (name, email, phone) your followers choose to share.</p>
      </LegalSection>
      <LegalSection title="How we use it">
        <p>Only to provide the service: publishing your posts, sending the replies you set up, and showing you analytics. We never sell your data.</p>
      </LegalSection>
      <LegalSection title="Sign in with Google" id="google-sign-in">
        <p>If you choose Sign in with Google, we receive your Google account identifier, email address, email verification status and name. We use this information to create or identify your {BRAND.name} account and sign you in. Google sign-in does not by itself grant access to your YouTube channel. We never receive or store your Google password.</p>
      </LegalSection>
      <LegalSection title="How we protect Google user data and other sensitive information" id="data-protection">
        <p>We use technical safeguards to protect the confidentiality and integrity of Google user data and other sensitive information against unauthorized access, disclosure, alteration and loss. These safeguards apply to Google sign-in information, YouTube channel information, OAuth credentials and the content you provide for publishing:</p>
        <ul className={l.list}>
        <li><strong>Encryption in transit.</strong> Our website uses HTTPS (TLS) to protect data sent between your browser and {BRAND.name}. Requests to Google&apos;s sign-in, token and YouTube API endpoints also use HTTPS.</li>
        <li><strong>Encryption of stored credentials.</strong> We encrypt YouTube OAuth refresh tokens with AES-256-GCM before storing them in our database. The encryption key and OAuth client secrets are held in server environment configuration, separately from the encrypted database records. Tokens are decrypted on the server only when needed to perform the features you authorize and are not displayed in the interface.</li>
        <li><strong>Account access controls.</strong> Protected account pages and actions require an authenticated session, and connected YouTube channel records are accessed using the signed-in user&apos;s account identifier. Session credentials use Secure, HttpOnly and SameSite cookies in production, with only a hash of the session token stored in the database. If you create a password for {BRAND.name}, it is stored as a salted scrypt hash.</li>
        <li><strong>OAuth safeguards.</strong> Google sign-in and YouTube connection use OAuth authorization codes, PKCE and a state parameter to protect the connection process. Temporary OAuth flow cookies are encrypted and expire after about 10 minutes. Google sign-in also validates the returned identity token and nonce.</li>
        <li><strong>Control over access.</strong> We request permissions for the features described in this policy. You can disconnect YouTube in Settings → Connected accounts, which clears the stored refresh token, or revoke our access in your Google account. You can also request deletion using our <Link href="/data-deletion">data deletion page</Link>.</li>
        </ul>
        <p>No method of transmission or storage can guarantee absolute security. For a privacy or data security concern, contact <a href={`mailto:${BRAND.supportEmail}`}>{BRAND.supportEmail}</a>.</p>
      </LegalSection>
      <LegalSection title="Instagram and Meta data" id="instagram">
        <p>When you connect an Instagram professional account through Instagram&apos;s official login, you choose to give {BRAND.name} these permissions. We only use them for the features you turn on:</p>
        <ul className={l.list}>
        <li><strong>Profile</strong> (instagram_business_basic): your username, profile picture, follower and media counts, to show which account is connected.</li>
        <li><strong>Publishing</strong> (instagram_business_content_publish): to publish the posts you schedule, at the time you pick.</li>
        <li><strong>Comments</strong> (instagram_business_manage_comments): to read new comments on your posts, show them in your inbox, run your comment rules and post the replies you write.</li>
        <li><strong>Messages</strong> (instagram_business_manage_messages): to send the auto-DMs you set up to people who commented or messaged you, show your DM threads and send the replies you write. We only message people who contacted you first, inside the time window Instagram allows.</li>
        <li><strong>Insights</strong> (instagram_business_manage_insights): reach, likes, comments, saves and account activity, shown on your analytics page.</li>
        </ul>
        <p><strong>Storage.</strong> Instagram access tokens are encrypted (AES-256-GCM) before they are stored and are never shown to anyone. Comments, messages and contacts are stored only so the features above work.</p>
        <p><strong>Retention.</strong> We keep this data while your account is connected. When you disconnect, we delete your tokens straight away. When you ask for deletion (or remove the app in Instagram), we delete your connected-account tokens, posts, messages and contacts within 30 days.</p>
        <p><strong>No selling or sharing.</strong> We never sell Instagram or Meta data, never use it for advertising and never share it with third parties, except service providers that host the service for us.</p>
        <p><strong>Disconnect and delete.</strong> Disconnect any time in Settings → Connected accounts, or remove {BRAND.name} in Instagram (Settings → Website permissions → Apps and websites). See the <Link href="/data-deletion">data deletion page</Link> for every option.</p>
      </LegalSection>
      <LegalSection title="Facebook Page data" id="facebook">
        <p>When you connect a Facebook Page through Facebook Login for Business, you choose which Page to share and give {BRAND.name} these permissions. We only use them for the features you turn on:</p>
        <ul className={l.list}>
        <li><strong>Your Pages</strong> (pages_show_list): the names of the Pages you choose to share, so you can pick one, and the Instagram professional account linked to it.</li>
        <li><strong>Page content</strong> (pages_read_engagement): the Page&apos;s own published posts (text, picture, date, link and share count), shown in the Facebook posts tab.</li>
        <li><strong>Publishing</strong> (pages_manage_posts): to publish the posts you schedule to your Page, and to edit or delete a Page post when you ask us to.</li>
        <li><strong>Page events</strong> (pages_manage_metadata): to switch on the notifications that tell us about new comments and messages on the linked account.</li>
        <li><strong>Linked Instagram account</strong> (instagram_basic, instagram_content_publish, instagram_manage_comments, instagram_manage_messages): the same profile, publishing, comment and message features described under Instagram and Meta data.</li>
        </ul>
        <p><strong>Storage and retention.</strong> Page access tokens are encrypted (AES-256-GCM) before they are stored and are never shown to anyone. When you disconnect, we delete them straight away.</p>
        <p><strong>No selling or sharing.</strong> We never sell Facebook data, never use it for advertising and never share it with third parties, except service providers that host the service for us.</p>
        <p><strong>Disconnect.</strong> Disconnect any time in Settings → Connected accounts, or remove {BRAND.name} in Facebook under Settings → Business integrations. See the <Link href="/data-deletion">data deletion page</Link> for every option.</p>
      </LegalSection>
      <LegalSection title="Threads data" id="threads">
        <p>When you connect a Threads account through Threads&apos; official login, you choose to give {BRAND.name} these permissions:</p>
        <ul className={l.list}>
        <li><strong>Profile</strong> (threads_basic): your Threads username, to show which account is connected.</li>
        <li><strong>Publishing</strong> (threads_content_publish): to publish the posts you schedule, at the time you pick.</li>
        </ul>
        <p><strong>Storage and retention.</strong> Your Threads access token is encrypted (AES-256-GCM) before it is stored and is never shown to anyone. When you disconnect, we delete it straight away.</p>
        <p><strong>No selling or sharing.</strong> We never sell Threads data, never use it for advertising and never share it with third parties, except service providers that host the service for us.</p>
        <p><strong>Disconnect.</strong> Disconnect any time in Settings → Connected accounts, or remove {BRAND.name} in your Threads settings.</p>
      </LegalSection>
      <LegalSection title="TikTok data" id="tiktok">
        <p>When you connect a TikTok account through TikTok&apos;s official login, you choose to give {BRAND.name} these permissions. We only use them to post the videos and photos you choose:</p>
        <ul className={l.list}>
        <li><strong>Profile</strong> (user.info.basic): your TikTok display name and profile picture, to show which account is connected.</li>
        <li><strong>Direct posting</strong> (video.publish): to post to your TikTok profile with the audience, comment, Duet, Stitch and disclosure choices you make. Just before posting we ask TikTok for your username, the audience options your account allows, its comment, Duet and Stitch settings, and its maximum video length, so we can show you the right choices.</li>
        <li><strong>Drafts</strong> (video.upload): to send a video to your TikTok inbox so you can finish and post it in the TikTok app.</li>
        </ul>
        <p>We do not read your TikTok videos, followers, comments or messages, and never post anything you did not ask us to post.</p>
        <p><strong>Storage and retention.</strong> TikTok access and refresh tokens are encrypted (AES-256-GCM) before they are stored and are never shown to anyone. When you disconnect, we delete them straight away.</p>
        <p><strong>No selling or sharing.</strong> We never sell TikTok data, never use it for advertising and never share it with third parties, except service providers that host the service for us.</p>
        <p><strong>Disconnect.</strong> Disconnect any time in Settings → Connected accounts, or remove {BRAND.name} from the connected apps in your TikTok settings.</p>
      </LegalSection>
      <LegalSection title="YouTube API Services" id="youtube">
        <p>When you connect a YouTube channel through Google&apos;s official sign-in, you choose to give {BRAND.name} these permissions. We only use them for the features you turn on:</p>
        <ul className={l.list}>
        <li><strong>Upload</strong> (youtube.upload): to upload the videos you schedule to your channel, at the time you pick, with the title, description, tags and visibility you set.</li>
        <li><strong>Read</strong> (youtube.readonly): to show your channel name and avatar in Settings so you know which channel is connected, and to read the statistics (such as views, likes and comments) of videos you published with {BRAND.name}, shown on your analytics page.</li>
        </ul>
        <p><strong>Storage.</strong> Your YouTube refresh token is encrypted (AES-256-GCM) before it is stored and is never shown to anyone. We do not store your videos; YouTube keeps them on your channel.</p>
        <p><strong>Sharing and retention of Google data.</strong> We do not sell, rent or share Google user data (your channel name, avatar and access token) with anyone, and we never use it for advertising or to train AI or machine-learning models. We keep it only while your YouTube channel is connected; when you disconnect or delete your account it is deleted straight away (backups roll off within 30 days). Video files you upload for a scheduled post are deleted from our server as soon as YouTube has published them.</p>
        <p><strong>Limited Use.</strong> {BRAND.name}&apos;s use and transfer of information received from Google APIs to any other app will adhere to the <a href="https://developers.google.com/terms/api-services-user-data-policy" rel="noopener noreferrer" target="_blank">Google API Services User Data Policy</a>, including the Limited Use requirements.</p>
        <p><strong>Revoking access.</strong> Disconnect any time in Settings → Connected accounts. You can also revoke {BRAND.name} from Google directly: go to <a href="https://myaccount.google.com/permissions" rel="noopener noreferrer" target="_blank">myaccount.google.com/permissions</a>, find our app under &ldquo;Third-party apps &amp; add-ons&rdquo; and remove it. When you disconnect, we delete your token straight away.</p>
        <p><strong>Google&apos;s policies.</strong> Google&apos;s <a href="https://policies.google.com/privacy" rel="noopener noreferrer" target="_blank">Privacy Policy</a> and, when you connect YouTube, the <a href="https://www.youtube.com/intl/en_US/Terms" rel="noopener noreferrer" target="_blank">YouTube Terms of Service</a> apply to how Google and YouTube handle your data. We access the Google sign-in and YouTube information described above only when you authorize the corresponding feature.</p>
      </LegalSection>
      <LegalSection title="Pinterest data" id="pinterest">
        <p>When you connect a Pinterest account through Pinterest&apos;s official login, you choose to give {BRAND.name} these permissions. We only use them to publish the Pins you schedule:</p>
        <ul className={l.list}>
        <li><strong>Account</strong> (user_accounts:read): your Pinterest username and profile picture, to show which account is connected.</li>
        <li><strong>Boards</strong> (boards:read, boards:write): the names of your own boards, so you can pick the board a Pin goes to. Pinterest also asks for boards:write to add a Pin to a board; we never create, change or delete your boards.</li>
        <li><strong>Pins</strong> (pins:read, pins:write): to show the statistics of the Pins you published with {BRAND.name}, and to create the Pins you schedule (image or video, title, description and link) on the board you chose, at the time you pick.</li>
        </ul>
        <p>We never read other Pinners&apos; data, never change or delete Pins you did not create with {BRAND.name}, and never post anything you did not schedule.</p>
        <p><strong>Storage and retention.</strong> Pinterest access and refresh tokens are encrypted (AES-256-GCM) before they are stored and are never shown to anyone. We keep them only while your Pinterest account is connected; when you disconnect, we delete them straight away, and when you delete your {BRAND.name} account we delete all Pinterest data within 30 days.</p>
        <p><strong>No selling or sharing.</strong> We never sell Pinterest data, never use it for advertising or to train AI models, and never share it with third parties, except service providers that host the service for us.</p>
        <p><strong>Disconnect.</strong> Disconnect any time in Settings → Connected accounts, or remove {BRAND.name} in Pinterest under Settings → Security and logins → Apps. {BRAND.name} is operated by {BRAND.company}.</p>
      </LegalSection>
      <LegalSection title="LinkedIn data" id="linkedin">
        <p>When you connect LinkedIn through its official login, you choose to give {BRAND.name} these permissions:</p>
        <ul className={l.list}>
        <li><strong>Profile</strong> (openid, profile, email): your name, picture and LinkedIn member ID, to show which account is connected. LinkedIn also sends your email address with this permission; we do not store it.</li>
        <li><strong>Posting</strong> (w_member_social): to publish the posts and first comments you schedule to your own profile.</li>
        <li><strong>Company pages</strong> (w_organization_social, r_organization_social; only if you connect a page): to list the pages you manage, publish the posts you schedule to the page you pick, and show the statistics of those posts.</li>
        </ul>
        <p><strong>Storage and retention.</strong> LinkedIn access and refresh tokens are encrypted (AES-256-GCM) before they are stored and are never shown to anyone. When you disconnect, we delete them straight away.</p>
        <p><strong>No selling or sharing.</strong> We never sell LinkedIn data, never use it for advertising and never share it with third parties, except service providers that host the service for us.</p>
        <p><strong>Disconnect.</strong> Disconnect any time in Settings → Connected accounts, or remove {BRAND.name} in LinkedIn under Settings → Data privacy → Permitted services.</p>
      </LegalSection>
      <LegalSection title="Deleting your data">
        <p>You can disconnect an account or delete everything at any time — see our <Link href="/data-deletion">data deletion page</Link>.</p>
      </LegalSection>
      <LegalSection title="Cookies" id="cookies">
        <p>
        We use only essential cookies — no advertising or cross-site tracking cookies. Specifically:{" "}
        <strong>pf_session</strong> (httpOnly, about 30 days) keeps you logged in after sign-in; and{" "}
        <strong>ig_oauth_state</strong> (httpOnly, up to about 10 minutes, only while you connect Instagram)
        protects the Instagram OAuth flow by matching the state parameter when Meta redirects back to us; and{" "}
        <strong>yt_oauth</strong> (httpOnly, up to about 10 minutes, only while you connect YouTube)
        protects the YouTube OAuth flow the same way when Google redirects back to us. All three are set by our server when you log in or start
        connecting an account.
        </p>
        <p>
        We do not use third-party advertising cookies. Poskoo does not load third-party web analytics scripts today. If we enable
        privacy-friendly, env-driven site analytics before launch, we will describe the provider and what it collects in this section — still without
        selling your data or using your information for ads.
        </p>
        <p>
        You can clear or block cookies anytime in your browser settings (often under Privacy, Security, or Site data). Clearing{" "}
        <strong>pf_session</strong> signs you out; you can sign in again whenever you like.
        </p>
        <p>Questions: {BRAND.supportEmail}</p>

      </LegalSection>
    </LegalPage>
  );
}
