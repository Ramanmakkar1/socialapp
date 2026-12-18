import type { ReactNode } from "react";
import { SectionHead } from "./parts";

/** A cell: `true` = check mark, `false` = dash, anything else is shown as given. */
export type Cell = ReactNode | boolean;

/**
 * Comparison table in the homepage card style: sticky header, zebra rows, one highlighted column (mint).
 * On phones every row becomes a card with "column: value" lines (PublicShell's StackTables adds the labels for
 * tables with 3+ columns; on the homepage shell the table scrolls sideways).
 * `true` renders "Included"-style check, `false` a muted "No" (screen readers get the words).
 */
export function ComparisonTable({ id, eyebrow, title, lede, caption, columns, rows, highlight = 1, note, yes = "Yes", no = "No" }: {
  id?: string; eyebrow?: ReactNode; title?: ReactNode; lede?: ReactNode;
  /** Visually hidden table caption (recommended). */
  caption?: ReactNode;
  /** Header cells, first one is the row-label column. */
  columns: ReactNode[];
  rows: { label: ReactNode; cells: Cell[] }[];
  /** Index in `columns` of the highlighted column (default 1, the first value column). -1 for none. */
  highlight?: number;
  /** Small text under the table. */
  note?: ReactNode;
  /** Words for true/false cells. */
  yes?: string; no?: string;
}) {
  const cell = (v: Cell) => (v === true ? <span className="cmpYes">{yes}</span> : v === false ? <span className="cmpNo">{no}</span> : v);
  const table = (
    <div className="cmpWrap secTable">
      <table className="cmpTable">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead><tr>{columns.map((c, i) => <th key={i} scope="col" className={i === highlight ? "cmpPop" : undefined}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, ri) => (
            <tr key={ri}>
              <th scope="row">{r.label}</th>
              {r.cells.map((v, ci) => <td key={ci} className={ci + 1 === highlight ? "cmpPop" : undefined}>{cell(v)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  if (!eyebrow && !title && !lede && !note && !id) return table;
  return (
    <section id={id} className="ipSecTable"><div className="wrap">
      <SectionHead eyebrow={eyebrow} title={title} lede={lede} />
      {table}
      {note ? <p className="small secNote">{note}</p> : null}
    </div></section>
  );
}
