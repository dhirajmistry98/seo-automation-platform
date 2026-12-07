import Link from "next/link";
import type { rankPages } from "@/lib/seo/audit-pages";

const path = (url: string) => { try { const value = new URL(url); return value.pathname + value.search; } catch { return url; } };

export function PagesToImprove({ domain, auditId, pages }: { domain: string; auditId?: string; pages: ReturnType<typeof rankPages> }) {
  if (!pages.length) return <p className="gin-empty">No pages with open findings.</p>;
  const href = (url: string) => `/dashboard/tools/audit/page-report?site=${encodeURIComponent(domain)}&url=${encodeURIComponent(url)}${auditId ? `&audit=${encodeURIComponent(auditId)}` : ""}`;
  return <div className="gin-scroll"><table className="gin-table"><thead><tr><th>Page</th><th>What is wrong</th><th>Errors</th><th>Warnings</th><th>Notices</th></tr></thead><tbody>
    {pages.slice(0, 25).map((page) => <tr key={page.url}><td><Link href={href(page.url)}>{path(page.url)}</Link></td><td>{page.titles.slice(0, 3).join(", ")}{page.titles.length > 3 ? ` +${page.titles.length - 3} more` : ""}</td><td>{page.critical}</td><td>{page.warning}</td><td>{page.notice}</td></tr>)}
  </tbody></table></div>;
}
