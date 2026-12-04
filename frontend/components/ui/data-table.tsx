"use client";

import { Fragment, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { cn } from "@/lib/utilities/cn";

export interface DataColumn<T> {
  key: string;
  header: string;
  cell: (row: T) => ReactNode;
  /** Makes the column sortable (within the rows given). */
  sortValue?: (row: T) => string | number | null | undefined;
  /** Row header: the cell that names the row for screen readers. One column should set it. */
  rowHeader?: boolean;
  className?: string;
}

type SortState = { key: string; dir: "ascending" | "descending" } | null;

/*
 * Staff list table. Semantic <table> with a caption, column headers and a row header, so
 * screen readers announce each cell with its column and row. Sortable headers are buttons
 * and report the order through aria-sort. On narrow screens the table scrolls sideways
 * inside a focusable region (keyboard users can scroll it too).
 *
 * Sorting reorders the rows it is given (the current page): the list endpoints have no
 * server-side sort yet (docs/15 §4.6).
 */
export function DataTable<T>({
  caption,
  columns,
  rows,
  rowKey,
  expandedKey,
  renderExpanded,
}: {
  caption: string;
  columns: DataColumn<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  /** Key of the row whose detail is open below it. */
  expandedKey?: string | null;
  renderExpanded?: (row: T) => ReactNode;
}) {
  const [sort, setSort] = useState<SortState>(null);

  const sorted = (() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    if (!col?.sortValue) return rows;
    const factor = sort.dir === "ascending" ? 1 : -1;
    return rows
      .map((row, index) => ({ row, index, value: col.sortValue!(row) }))
      .sort((a, b) => {
        const av = a.value ?? "";
        const bv = b.value ?? "";
        const cmp =
          typeof av === "number" && typeof bv === "number"
            ? av - bv
            : String(av).localeCompare(String(bv), undefined, { numeric: true, sensitivity: "base" });
        return cmp !== 0 ? cmp * factor : a.index - b.index;
      })
      .map((x) => x.row);
  })();

  const toggle = (key: string) =>
    setSort((s) =>
      s?.key !== key ? { key, dir: "ascending" } : s.dir === "ascending" ? { key, dir: "descending" } : null
    );

  return (
    <div
      role="region"
      aria-label={caption}
      tabIndex={0}
      // relative: keeps absolutely positioned screen-reader text inside the scroll area,
      // otherwise it widens the page on phones.
      className="relative overflow-x-auto rounded-[var(--hm-radius-lg)] border border-[var(--hm-border-subtle)] bg-white"
    >
      <table className="w-full min-w-[40rem] text-left text-sm">
        <caption className="sr-only">
          {caption}
          {sort ? `, sorted by ${columns.find((c) => c.key === sort.key)?.header} ${sort.dir}` : ""}
        </caption>
        <thead className="border-b border-[var(--hm-border-subtle)] bg-[var(--hm-bg-subtle)] text-xs text-[var(--hm-ink-secondary)]">
          <tr>
            {columns.map((col) => {
              const active = sort?.key === col.key;
              const Icon = !active ? ArrowUpDown : sort.dir === "ascending" ? ArrowUp : ArrowDown;
              return (
                <th
                  key={col.key}
                  scope="col"
                  aria-sort={active ? sort.dir : undefined}
                  className={cn("px-4 py-3 font-semibold", col.className)}
                >
                  {col.sortValue ? (
                    <button
                      type="button"
                      onClick={() => toggle(col.key)}
                      className="-mx-1 inline-flex min-h-8 items-center gap-1 rounded-[var(--hm-radius-sm)] px-1 hover:text-[var(--hm-primary)]"
                    >
                      {col.header}
                      <Icon className={cn("h-3.5 w-3.5", !active && "opacity-50")} aria-hidden="true" />
                      <span className="sr-only">, sort</span>
                    </button>
                  ) : (
                    col.header
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-[var(--hm-border-subtle)]">
          {sorted.map((row) => {
            const key = rowKey(row);
            const open = expandedKey === key && renderExpanded;
            return (
              <Fragment key={key}>
                <tr className={cn("align-top", open ? "bg-[var(--hm-sage)]" : "hover:bg-[var(--hm-bg-subtle)]")}>
                  {columns.map((col) => {
                    const Cell = col.rowHeader ? "th" : "td";
                    return (
                      <Cell
                        key={col.key}
                        scope={col.rowHeader ? "row" : undefined}
                        className={cn("px-4 py-3 font-normal", col.className)}
                      >
                        {col.cell(row)}
                      </Cell>
                    );
                  })}
                </tr>
                {open && (
                  <tr>
                    <td colSpan={columns.length} className="px-4 pb-4">
                      {renderExpanded(row)}
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
