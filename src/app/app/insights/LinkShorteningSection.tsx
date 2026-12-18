import ui from "@/components/ui/ui.module.css";
import { isDbConfigured, query } from "@/lib/db";
import styles from "../app-page.module.css";
import LinkShorteningForm from "./LinkShorteningForm";

/** Settings > Link shortening (rendered by settings/page.tsx). The composer can override it per post. */
export default async function LinkShorteningSection({ ownerId }: { ownerId: string }) {
  let enabled = false;
  let ready = isDbConfigured();
  if (ready) {
    try {
      const rows = await query<{ shorten_links: boolean }>("select shorten_links from socialapp.users where id=$1", [ownerId]);
      enabled = rows[0]?.shorten_links === true;
    } catch {
      ready = false; // migration 085 not applied yet
    }
  }
  return (
    <section className={styles.section} aria-labelledby="links-heading">
      <div className={styles.sectionHeader}>
        <h2 id="links-heading" className={styles.sectionTitle}>Link shortening</h2>
      </div>
      <p className={ui.hint}>
        When this is on, links in your captions are swapped for a short Poskoo link when the post goes out, and every
        click is counted on that post in Insights. Your saved caption keeps the original link. Instagram, YouTube and
        Pinterest always get the original link. You can turn it on or off for a single post in the composer.
      </p>
      {ready ? <LinkShorteningForm enabled={enabled} /> : <p className={ui.hint}>Link shortening is available once the database is set up on this server.</p>}
    </section>
  );
}
