/** Domain overview sections built from the website's own search data and imported backlink files. */
import { asksForInformation, classifyIntent } from "./keyword-strategy.ts";

type Query = { query: string; clicks: number; impressions: number };
export type LinkRow = { sourceUrl?: unknown; targetUrl?: unknown; anchor?: unknown; nofollow?: unknown; status?: unknown };

const INTENTS = ["navigational", "transactional", "commercial", "informational", "general"] as const;

/** One typing slip: a letter added, dropped, changed or swapped with its neighbour. */
function nearly(word: string, brand: string) {
  if (Math.abs(word.length - brand.length) > 1) return false;
  let i = 0;
  while (i < word.length && word[i] === brand[i]) i += 1;
  const rest = (a: number, b: number) => word.slice(i + a) === brand.slice(i + b);
  return rest(1, 1) || rest(1, 0) || rest(0, 1) || (word[i] === brand[i + 1] && word[i + 1] === brand[i] && rest(2, 2));
}

/**
 * Intent as shown on the domain overview. A search with no telling word is "general" rather than guessed,
 * and a misspelt brand name still counts as a search for the brand.
 */
export function queryIntent(query: string, brandTerms: string[]) {
  const words = query.toLowerCase().split(/\s+/);
  if (brandTerms.some((brand) => brand.length >= 5 && words.some((word) => nearly(word, brand)))) return "navigational";
  const intent = classifyIntent(query, brandTerms);
  return intent === "informational" && !asksForInformation(query) ? "general" : intent;
}

/** Keywords and clicks per search intent. Intent is judged from the words, so it is a guide only. */
export function intentSummary(queries: Query[], brandTerms: string[]) {
  const rows = INTENTS.map((intent) => ({ intent, keywords: 0, clicks: 0, share: 0 }));
  for (const query of queries) {
    const row = rows.find((item) => item.intent === queryIntent(query.query, brandTerms))!;
    row.keywords += 1;
    row.clicks += query.clicks;
  }
  return rows.map((row) => ({ ...row, share: queries.length ? Math.round((row.keywords / queries.length) * 1000) / 10 : 0 }));
}

const host = (value: unknown) => { try { return new URL(String(value)).hostname.replace(/^www\./i, "").toLowerCase(); } catch { return ""; } };

/** Follow and nofollow counts, linking sites and most linked pages of the links that are not lost. */
export function linkSummary(rows: LinkRow[], top = 10) {
  const live = rows.filter((row) => !/lost|removed|broken/i.test(String(row.status ?? "")) && host(row.sourceUrl));
  const group = (key: (row: LinkRow) => string) => {
    const found = new Map<string, { links: number; domains: Set<string> }>();
    for (const row of live) {
      const name = key(row);
      if (!name) continue;
      const entry = found.get(name) ?? { links: 0, domains: new Set<string>() };
      entry.links += 1;
      entry.domains.add(host(row.sourceUrl));
      found.set(name, entry);
    }
    return [...found].map(([name, entry]) => ({ name, links: entry.links, domains: entry.domains.size }));
  };
  return {
    total: live.length,
    follow: live.filter((row) => row.nofollow === "no").length,
    nofollow: live.filter((row) => row.nofollow === "yes").length,
    domains: group((row) => host(row.sourceUrl)).sort((a, b) => b.links - a.links).slice(0, top),
    pages: group((row) => String(row.targetUrl ?? "")).sort((a, b) => b.domains - a.domains || b.links - a.links).slice(0, top),
    links: live.slice(0, top).map((row) => ({ source: String(row.sourceUrl), target: String(row.targetUrl ?? ""), anchor: String(row.anchor ?? ""), type: row.nofollow === "yes" ? "nofollow" : row.nofollow === "no" ? "follow" : "—" })),
  };
}
