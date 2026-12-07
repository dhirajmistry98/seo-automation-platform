"use client";

import Link from "next/link";
import { DataTable, type Column } from "@/components/workspace/data-table";
import type { ProjectRow } from "@/lib/seo/projects-summary";

const n = (value: number) => value.toLocaleString("en-IN");
const site = (domain: string) => encodeURIComponent(domain);

function Change({ value, lowerIsBetter, unit = "%" }: { value: number | null | undefined; lowerIsBetter?: boolean; unit?: string }) {
  if (value === null || value === undefined) return null;
  const good = lowerIsBetter ? value < 0 : value > 0;
  return <small className={value ? (good ? "is-up" : "is-down") : ""}> {value > 0 ? "+" : ""}{value}{unit}</small>;
}

const columns: Column<ProjectRow>[] = [
  { key: "name", label: "Website", value: (row) => row.name, render: (row) => <Link href={`/dashboard/seo-overview?site=${site(row.domain)}`}>{row.name}</Link> },
  { key: "health", label: "Site health", value: (row) => row.health ?? -1, render: (row) => row.health === null ? (row.verified ? "Not audited" : "Not verified") : <Link href={`/dashboard/tools/audit?site=${site(row.domain)}`}>{row.health}%</Link>, numeric: true },
  { key: "errors", label: "Errors", value: (row) => row.errors ?? -1, render: (row) => row.errors ?? "—", numeric: true },
  { key: "warnings", label: "Warnings", value: (row) => row.warnings ?? -1, render: (row) => row.warnings ?? "—", numeric: true },
  { key: "pages", label: "Pages", value: (row) => row.pages ?? -1, render: (row) => row.pages ?? "—", numeric: true },
  { key: "clicks", label: "Clicks (28 d)", value: (row) => row.search?.clicks ?? -1, render: (row) => row.search ? <>{n(row.search.clicks)}<Change value={row.search.clicksChange} /></> : <Link href={`/dashboard/google/history?site=${site(row.domain)}`}>Connect</Link>, numeric: true },
  { key: "impressions", label: "Impressions", value: (row) => row.search?.impressions ?? -1, render: (row) => row.search ? <>{n(row.search.impressions)}<Change value={row.search.impressionsChange} /></> : "—", numeric: true },
  { key: "position", label: "Avg. position", value: (row) => row.search?.position ?? 999, render: (row) => row.search?.position ? <>{row.search.position}<Change value={row.search.positionChange} lowerIsBetter unit="" /></> : "—", numeric: true },
  { key: "audited", label: "Last audit", value: (row) => row.auditedAt ?? "", render: (row) => row.auditedAt ? new Date(row.auditedAt).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "—" },
];

/** Every website in one table, like the project lists in Ahrefs and Semrush. */
export function ProjectsTable({ rows }: { rows: ProjectRow[] }) {
  return <section className="workspace-section" aria-labelledby="projects-title">
    <div className="workspace-section-heading"><div><p className="workspace-eyebrow">ALL WEBSITES</p><h2 id="projects-title">Overview</h2><p>Site health and issues come from the latest audit of each website. Search numbers are the last 28 saved days of Search Console, compared with the 28 days before.</p></div></div>
    <DataTable rows={rows} columns={columns} label="Websites" defaultSort={{ key: "clicks", descending: true }} empty="Add a website to see it here." />
  </section>;
}
