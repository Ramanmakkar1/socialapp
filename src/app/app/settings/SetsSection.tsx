import ui from "@/components/ui/ui.module.css";
import { isDbConfigured } from "@/lib/db";
import { listSets } from "@/lib/postSetStore";
import { SET_LIMIT } from "@/lib/postSets";
import styles from "../app-page.module.css";
import SetsManager from "./SetsManager";

/** Settings > Sets: the workspace's saved composer presets (owner / admins rename and delete them). */
export default async function SetsSection({ ownerId }: { ownerId: string }) {
  const sets = await listSets(ownerId);
  return (
    <section className={styles.section} aria-labelledby="sets-heading">
      <div className={styles.sectionHeader}>
        <h2 id="sets-heading" className={styles.sectionTitle}>Sets</h2>
      </div>
      <p className={ui.hint}>
        A set is a saved starting point for a post: the channels and accounts, the caption, per-network captions, tags,
        first comment and network options. It never holds media or a date. Make one with &ldquo;Save as set&rdquo; in the
        composer, then pick it under &ldquo;Start from a set&rdquo; on any new post. You can keep up to {SET_LIMIT}.
      </p>
      {isDbConfigured() ? (
        <SetsManager sets={sets} />
      ) : (
        <p className={ui.hint}>Sets are available once the database is set up on this server.</p>
      )}
    </section>
  );
}
