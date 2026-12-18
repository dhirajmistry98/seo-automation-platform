/** Page-by-page views of crawl findings. Pure functions over stored pages and issues. */
import { normalizeInternalUrl } from "./audit.ts";
import { compareText } from "../compare.ts";

const SEVERITY: Record<string, number> = { critical: 0, warning: 1, notice: 2 };

export function rankPages(issues: Array<{ title: string; severity: string; pageUrl?: string }>) {
  const pages = new Map<string, { url: string; critical: number; warning: number; notice: number; titles: string[] }>();
  for (const issue of [...issues].sort((a, b) => (SEVERITY[a.severity] ?? 3) - (SEVERITY[b.severity] ?? 3))) {
    if (!issue.pageUrl) continue;
    const row = pages.get(issue.pageUrl) ?? { url: issue.pageUrl, critical: 0, warning: 0, notice: 0, titles: [] };
    row[issue.severity === "critical" || issue.severity === "warning" ? issue.severity : "notice"] += 1;
    if (!row.titles.includes(issue.title)) row.titles.push(issue.title);
    pages.set(issue.pageUrl, row);
  }
  return [...pages.values()].sort((a, b) => b.critical - a.critical || b.warning - a.warning || b.notice - a.notice || compareText(a.url, b.url));
}

export type StoredIssue = { ruleId: string; title: string; severity: string; description?: string; recommendation?: string; evidence?: string };

export function groupIssues(issues: StoredIssue[]) {
  const groups = new Map<string, StoredIssue & { evidences: string[]; count: number }>();
  for (const issue of issues) {
    const group = groups.get(issue.ruleId) ?? { ...issue, evidences: [], count: 0 };
    group.count += 1;
    if (issue.evidence) group.evidences.push(issue.evidence);
    groups.set(issue.ruleId, group);
  }
  return [...groups.values()].sort((a, b) => (SEVERITY[a.severity] ?? 3) - (SEVERITY[b.severity] ?? 3));
}

/** How many other crawled pages link to this one. */
export function incomingLinks(url: string, pages: Array<{ url: string; internalLinks?: string[] }>) {
  const target = normalizeInternalUrl(url);
  return pages.filter((page) => page.url !== url && (page.internalLinks ?? []).some((link) => normalizeInternalUrl(link) === target)).length;
}
