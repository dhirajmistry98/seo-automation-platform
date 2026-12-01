/** Groups open audit findings into improvement ideas. One idea is one rule on one page. */
export const IDEA_CATEGORIES = ["Technical SEO", "Indexing", "Titles and descriptions", "Content", "Internal links", "Structured data", "Other"] as const;
export type IdeaCategory = (typeof IDEA_CATEGORIES)[number];

export function ideaCategory(ruleId: string): IdeaCategory {
  if (/^(technical\.(canonical|noindex|nofollow|robots|sitemap|duplicate)|indexability\.|hreflang\.)/.test(ruleId)) return "Indexing";
  if (ruleId.startsWith("technical.")) return "Technical SEO";
  if (ruleId.startsWith("metadata.")) return "Titles and descriptions";
  if (/^(content|headings|images)\./.test(ruleId)) return "Content";
  if (ruleId.startsWith("internal.")) return "Internal links";
  if (ruleId.startsWith("schema.")) return "Structured data";
  return "Other";
}

export function buildIdeas(issues: Array<{ title: string; severity: string; ruleId?: string; pageUrl?: string }>) {
  const seen = new Set<string>();
  const pages = new Set<string>();
  const groups = new Map<IdeaCategory, Map<string, number>>();
  for (const issue of issues) {
    const key = `${issue.pageUrl ?? ""}|${issue.ruleId ?? issue.title}`;
    if (issue.pageUrl && seen.has(key)) continue;
    seen.add(key);
    if (issue.pageUrl) pages.add(issue.pageUrl);
    const category = ideaCategory(issue.ruleId ?? "");
    const titles = groups.get(category) ?? new Map<string, number>();
    titles.set(issue.title, (titles.get(issue.title) ?? 0) + 1);
    groups.set(category, titles);
  }
  const categories = IDEA_CATEGORIES.flatMap((name) => {
    const titles = groups.get(name);
    if (!titles) return [];
    const items = [...titles].map(([title, count]) => ({ title, count })).sort((a, b) => b.count - a.count);
    return [{ name, count: items.reduce((sum, item) => sum + item.count, 0), items }];
  });
  return { total: categories.reduce((sum, category) => sum + category.count, 0), pages: pages.size, categories };
}
