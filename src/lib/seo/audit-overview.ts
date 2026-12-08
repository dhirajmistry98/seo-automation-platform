/**
 * Site audit overview. Pure functions over the pages and issues the crawler already stored.
 * A theme score is the share of crawled pages that have no issue in that area, so every number can be explained.
 */
export type Severity = "critical" | "warning" | "notice";
export type PageLite = { url: string; finalUrl?: string; status: number; hreflangCount?: number; issues: Array<{ ruleId: string; title: string; severity: Severity; recommendation?: string; description?: string; evidence?: string; count?: number }> };
export type Counts = { critical: number; warning: number; notice: number };

const THEMES = [
  { key: "https", label: "HTTPS", matches: (id: string) => id === "technical.https_missing" || id === "technical.mixed_content" },
  { key: "international", label: "International SEO", matches: (id: string) => id.startsWith("hreflang.") },
  { key: "internalLinking", label: "Internal linking", matches: (id: string) => id.startsWith("internal.") },
  { key: "markup", label: "Markup", matches: (id: string) => id.startsWith("schema.") || id.startsWith("metadata.og_") || id === "metadata.twitter_card_missing" },
  { key: "crawlability", label: "Crawlability", matches: (id: string) => id.startsWith("technical.") },
  { key: "onPage", label: "On-page SEO", matches: (id: string) => id.startsWith("metadata.") || id.startsWith("headings.") || id.startsWith("images.") },
  { key: "content", label: "Content", matches: (id: string) => id.startsWith("content.") },
] as const;

export type ThemeScore = { key: string; label: string; percent: number | null; pagesWithIssues: number };

function trimmed(url: string) {
  return url.trim().toLowerCase().replace(/#.*$/, "").replace(/\/+$/, "");
}

export function classifyPage(page: PageLite): "broken" | "redirect" | "issues" | "healthy" {
  if (page.status >= 400 || page.status === 0) return "broken";
  if (page.finalUrl && trimmed(page.finalUrl) !== trimmed(page.url)) return "redirect";
  return page.issues.length ? "issues" : "healthy";
}

export type IssueGroup = { ruleId: string; title: string; severity: Severity; description?: string; recommendation?: string; count: number; pages: Array<{ url: string; evidence?: string; count: number }> };

/** Every problem found, once, with the pages it is on. Errors first, then the most frequent. */
export function groupIssues(pages: PageLite[]): IssueGroup[] {
  const byRule = new Map<string, IssueGroup>();
  for (const page of pages) for (const issue of page.issues) {
    const group = byRule.get(issue.ruleId) ?? { ruleId: issue.ruleId, title: issue.title, severity: issue.severity, description: issue.description, recommendation: issue.recommendation, count: 0, pages: [] };
    const count = Math.max(1, issue.count ?? 1);
    group.count += count;
    const last = group.pages[group.pages.length - 1];
    if (last?.url === page.url) last.count += count;
    else group.pages.push({ url: page.url, evidence: issue.evidence, count });
    byRule.set(issue.ruleId, group);
  }
  const order: Record<Severity, number> = { critical: 0, warning: 1, notice: 2 };
  return [...byRule.values()].sort((a, b) => order[a.severity] - order[b.severity] || b.count - a.count);
}

export function buildAuditOverview(input: { pages: PageLite[]; skippedByRobots?: number; previous?: Counts | null; counts: Counts }) {
  const { pages } = input;
  const total = pages.length;
  const breakdown = { healthy: 0, issues: 0, broken: 0, redirect: 0, blocked: Math.max(0, input.skippedByRobots ?? 0) };
  for (const page of pages) breakdown[classifyPage(page)] += 1;

  const themes: ThemeScore[] = THEMES.map((theme) => {
    if (theme.key === "international" && !pages.some((page) => (page.hreflangCount ?? 0) > 0 || page.issues.some((issue) => issue.ruleId.startsWith("hreflang.")))) {
      return { key: theme.key, label: theme.label, percent: null, pagesWithIssues: 0 };
    }
    const claimed = (id: string) => THEMES.find((candidate) => candidate.matches(id))?.key === theme.key;
    const withIssues = pages.filter((page) => page.issues.some((issue) => claimed(issue.ruleId))).length;
    return { key: theme.key, label: theme.label, percent: total ? Math.round(((total - withIssues) / total) * 100) : null, pagesWithIssues: withIssues };
  });

  const deltas = input.previous ? { critical: input.counts.critical - input.previous.critical, warning: input.counts.warning - input.previous.warning, notice: input.counts.notice - input.previous.notice } : null;
  const issueGroups = groupIssues(pages);
  const order: Record<Severity, number> = { critical: 0, warning: 1, notice: 2 };
  const topIssues = issueGroups.map((group) => ({ ruleId: group.ruleId, title: group.title, severity: group.severity, recommendation: group.recommendation, pages: group.pages.length }))
    .sort((a, b) => order[a.severity] - order[b.severity] || b.pages - a.pages).slice(0, 10);
  return { total, breakdown, themes, issueGroups, topIssues, deltas };
}
