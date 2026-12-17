import ui from "@/components/ui/ui.module.css";
import { isDbConfigured } from "@/lib/db";
import { listSignatures } from "@/lib/signatureStore";
import { SIGNATURE_LIMIT } from "@/lib/signatures";
import styles from "../app-page.module.css";
import SignaturesManager from "./SignaturesManager";

/** Settings > Signatures: reusable caption endings for the workspace (owner / admins manage them). */
export default async function SignaturesSection({ ownerId }: { ownerId: string }) {
  const signatures = await listSignatures(ownerId);
  return (
    <section className={styles.section} aria-labelledby="signatures-heading">
      <div className={styles.sectionHeader}>
        <h2 id="signatures-heading" className={styles.sectionTitle}>Signatures</h2>
      </div>
      <p className={ui.hint}>
        A signature is a saved ending for your captions: a sign-off, a link, your usual hashtags. Everyone in the
        workspace can add one from the composer with the Signature button. Mark one as &ldquo;Add to new posts&rdquo; and
        it is placed at the end of every new post automatically. You can keep up to {SIGNATURE_LIMIT}.
      </p>
      {isDbConfigured() ? (
        <SignaturesManager signatures={signatures} />
      ) : (
        <p className={ui.hint}>Signatures are available once the database is set up on this server.</p>
      )}
    </section>
  );
}
