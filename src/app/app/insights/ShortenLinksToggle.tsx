"use client";

import ui from "@/components/ui/ui.module.css";

export type ShortenLinksValue = boolean | null;

/**
 * Composer control for one post's caption links (scheduled_posts.shorten_links): follow the
 * workspace setting, or force on / off. Shown only when the caption has a link.
 */
export default function ShortenLinksToggle({ value, onChange, workspaceDefault, id = "shorten-links-post" }: {
  value: ShortenLinksValue;
  onChange: (next: ShortenLinksValue) => void;
  workspaceDefault: boolean;
  id?: string;
}) {
  const current = value === true ? "on" : value === false ? "off" : "default";
  return (
    <label htmlFor={id} className={ui.label}>
      Shorten links
      <select
        id={id}
        className={ui.input}
        value={current}
        onChange={(e) => onChange(e.target.value === "on" ? true : e.target.value === "off" ? false : null)}
      >
        <option value="default">Use Settings ({workspaceDefault ? "on" : "off"})</option>
        <option value="on">On for this post</option>
        <option value="off">Off for this post</option>
      </select>
    </label>
  );
}
