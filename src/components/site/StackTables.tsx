"use client";

import { useEffect } from "react";

// Comparison tables with three or more columns read as stacked cards on phones (CSS in site.module.css,
// `table[data-stack]`). Each value cell needs its column name, so this copies the header text into
// `data-label` once the page has loaded. Content, order and markup of the tables are unchanged.
export function StackTables() {
  useEffect(() => {
    document.querySelectorAll<HTMLTableElement>("main table").forEach((table) => {
      const heads = [...table.querySelectorAll("thead tr:last-child th")].map((th) => th.textContent?.trim() ?? "");
      if (heads.length < 3) return;
      table.querySelectorAll("tbody tr").forEach((tr) => {
        [...tr.children].forEach((cell, i) => {
          if (i > 0 && heads[i] && !cell.hasAttribute("data-label")) cell.setAttribute("data-label", heads[i]);
        });
      });
      table.setAttribute("data-stack", "");
    });
  }, []);
  return null;
}
