"use client";

import { useMemo, useState } from "react";
import { Search } from "lucide-react";

import { sortKeywords, type KeywordRow as Row, type KeywordSort as SortKey } from "@/lib/seo/keyword-sort";

const SORTS: Array<{ key: SortKey; label: string }> = [
  { key: "clicks", label: "Most clicks" },
  { key: "impressions", label: "Most impressions" },
  { key: "position", label: "Best position" },
  { key: "ctr", label: "Highest CTR" },
];

const fmt = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });

export function TopKeywordsTable({ rows }: { rows: Row[] }) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("clicks");
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sortKeywords(rows.filter((row) => !q || row.keyword.toLowerCase().includes(q)), sort);
  }, [rows, query, sort]);
  const shown = visible.slice(0, 10);

  return <>
    <div className="ws2-kw-tools">
      <label className="ws2-kw-search"><Search size={14} aria-hidden="true" /><input type="search" placeholder="Search keywords…" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Filter keywords" /></label>
      <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)} aria-label="Sort keywords">{SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
    </div>
    <div className="ws2-kw-scroll">
      <table className="ws2-kw-table">
        <thead><tr><th>Keyword</th><th>Position</th><th>Clicks</th><th>Impressions</th><th>CTR</th></tr></thead>
        <tbody>
          {shown.map((row) => <tr key={row.keyword}>
            <td>{row.keyword}</td>
            <td>{row.position.toFixed(1)}</td>
            <td>{fmt.format(row.clicks)}</td>
            <td>{fmt.format(row.impressions)}</td>
            <td>{(row.ctr * 100).toFixed(1)}%</td>
          </tr>)}
          {!shown.length && <tr><td colSpan={5} className="ws2-kw-empty">No keywords match “{query}”.</td></tr>}
        </tbody>
      </table>
    </div>
    {visible.length > shown.length && <p className="ws2-kw-count">Showing the top {shown.length} of {visible.length} keywords.</p>}
  </>;
}
