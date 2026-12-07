"use client";

import { useMemo, useState, type ReactNode } from "react";

export type Column<T> = {
  key: string;
  label: string;
  /** Value used for sorting and searching. */
  value: (row: T) => string | number;
  render?: (row: T) => ReactNode;
  numeric?: boolean;
};

/** Table with a search box, click-to-sort headers and pages of 25 rows. Used for Search Console tables and the projects dashboard. */
export function DataTable<T>({ rows, columns, label, defaultSort, pageSize = 25, empty = "No rows." }: {
  rows: T[]; columns: Column<T>[]; label: string; defaultSort?: { key: string; descending: boolean }; pageSize?: number; empty?: string;
}) {
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState(defaultSort ?? { key: columns[0].key, descending: false });
  const [page, setPage] = useState(0);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const column = columns.find((item) => item.key === sort.key) ?? columns[0];
    const matches = needle ? rows.filter((row) => columns.some((item) => String(item.value(row)).toLowerCase().includes(needle))) : rows;
    return [...matches].sort((a, b) => {
      const x = column.value(a), y = column.value(b);
      const order = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
      return sort.descending ? -order : order;
    });
  }, [rows, columns, search, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = filtered.slice(current * pageSize, (current + 1) * pageSize);
  const toggle = (key: string) => { setSort((prev) => ({ key, descending: prev.key === key ? !prev.descending : true })); setPage(0); };

  return <div className="data-table">
    <label className="data-table-search">Search {label.toLowerCase()}<input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} placeholder="Type to filter" /></label>
    {!filtered.length ? <p className="gin-empty">{search ? `Nothing matches “${search}”.` : empty}</p> : <div className="gin-scroll"><table className="gin-table" aria-label={label}>
      <thead><tr>{columns.map((column) => <th key={column.key} aria-sort={sort.key === column.key ? (sort.descending ? "descending" : "ascending") : "none"}>
        <button type="button" onClick={() => toggle(column.key)}>{column.label}{sort.key === column.key ? (sort.descending ? " ↓" : " ↑") : ""}</button>
      </th>)}</tr></thead>
      <tbody>{shown.map((row, index) => <tr key={index}>{columns.map((column) => <td key={column.key} className={column.numeric ? "is-number" : undefined}>{column.render ? column.render(row) : column.value(row)}</td>)}</tr>)}</tbody>
    </table></div>}
    {pages > 1 && <nav className="data-table-pages" aria-label={`${label} pages`}>
      <button type="button" disabled={current === 0} onClick={() => setPage(current - 1)}>Previous</button>
      <span>Page {current + 1} of {pages} · {filtered.length.toLocaleString("en-IN")} rows</span>
      <button type="button" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>Next</button>
    </nav>}
  </div>;
}
