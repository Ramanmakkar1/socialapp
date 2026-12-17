import { BtnLink } from "@/components/ui/kit";
import styles from "../empty-state.module.css";

export default function CalendarEmptyState({ composeHref }: { composeHref: string }) {
  return (
    <div className={`${styles.empty} ${styles.inline}`}>
      <h2 className={styles.title}>Your calendar is empty</h2>
      <p className={styles.text}>Schedule your first post in under a minute.</p>
      <div className={styles.actions}>
        <BtnLink href={composeHref} scroll={false} variant="line" size="sm">Schedule a post</BtnLink>
      </div>
    </div>
  );
}
