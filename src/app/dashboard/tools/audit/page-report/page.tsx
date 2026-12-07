import { connection } from "next/server";
import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/auth";
import { loadSiteSelection } from "@/lib/dashboard/site-selection";
import { completedAudits } from "@/lib/seo/audit-history";
import { groupIssues, incomingLinks, type StoredIssue } from "@/lib/seo/audit-pages";

export const instant = false;
export const metadata = { title: "Page report | SEO STUDIO" };

type StoredPage = { url: string; status?: number; title?: string; canonical?: string; internalLinks?: string[]; externalLinks?: string[]; structuredData?: string[]; issues?: StoredIssue[] };
const LABEL: Record<string, string> = { critical: "Error", warning: "Warning", notice: "Notice" };

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string; url?: string; audit?: string }> }) {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { site: requested, url, audit: wanted } = await searchParams;
  const { workspace, site } = await loadSiteSelection(session.user.id, requested);
  const back = `/dashboard/tools/audit${site ? `?site=${encodeURIComponent(site.domain)}` : ""}`;
  const missing = <section className="workspace-panel gin"><p className="gin-empty">This page is not in a saved crawl. <Link href={back}>Back to Site audit</Link></p></section>;
  // The requested site must be one this user can read; never fall back to another site's page.
  if (!site || !workspace.db || typeof url !== "string" || site.domain !== requested?.toLowerCase()) return missing;
  const scope = { organizationId: site.organizationId, websiteDomain: site.domain };
  const audits = await completedAudits(workspace.db, scope) as Array<{ auditId: string; completedAt?: Date }>;
  const audit = audits.find((item) => item.auditId === wanted) ?? audits[0];
  if (!audit) return missing;
  const pages = await workspace.db.collection("seo_pages").find({ ...scope, auditId: audit.auditId } as never).limit(500)
    .project({ _id: 0, url: 1, status: 1, title: 1, canonical: 1, internalLinks: 1, externalLinks: 1, structuredData: 1, issues: 1 }).toArray() as unknown as StoredPage[];
  const page = pages.find((item) => item.url === url);
  if (!page) return missing;
  const issues = groupIssues(page.issues ?? []);
  const facts: Array<[string, string | number]> = [
    ["Incoming internal links", incomingLinks(page.url, pages)],
    ["Outgoing internal links", page.internalLinks?.length ?? 0],
    ["Outgoing external links", page.externalLinks?.length ?? 0],
    ["Canonical", page.canonical || "Not set"],
    ["JSON-LD blocks", page.structuredData?.length ?? 0],
  ];
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> PAGE REPORT · HTTP {page.status}</p><h1>{page.url}</h1><p>{page.title || "No title"}{audit.completedAt ? ` · Crawled ${new Date(audit.completedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}` : ""}</p></div></header>
    <section className="workspace-panel gin">
      <p><Link href={back}>← Back to Site audit</Link> · <a href={page.url} target="_blank" rel="noopener noreferrer">Open page ↗</a></p>
      <h3>Summary</h3>
      <div className="gin-scroll"><table className="gin-table"><tbody>{facts.map(([name, value]) => <tr key={name}><th scope="row">{name}</th><td>{value}</td></tr>)}</tbody></table></div>
      <h3>Issues found ({issues.reduce((sum, item) => sum + item.count, 0)})</h3>
      {!issues.length && <p className="gin-empty">No issues found on this page.</p>}
      {issues.map((issue) => <details key={issue.ruleId} className="gin-query-changes">
        <summary><span className={`aud-sev is-${issue.severity}`}>{LABEL[issue.severity] ?? issue.severity}</span> {issue.title} ({issue.count})</summary>
        {issue.description && <p>{issue.description}</p>}
        {issue.recommendation && <p><strong>How to fix:</strong> {issue.recommendation}</p>}
        {issue.evidences.length > 0 && <ul>{issue.evidences.slice(0, 20).map((item, index) => <li key={index}>{item}</li>)}</ul>}
      </details>)}
    </section>
  </>;
}
