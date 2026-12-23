export type KeywordRow = { keyword: string; clicks: number; impressions: number; ctr: number; position: number };
export type KeywordSort = "clicks" | "impressions" | "position" | "ctr";

/** Orders keywords by one measure. Ties are common (many keywords have 0 clicks), so the other measures break them. */
export function sortKeywords<T extends KeywordRow>(rows: T[], sort: KeywordSort): T[] {
  return [...rows].sort((a, b) => {
    const first = sort === "position" ? a.position - b.position : b[sort] - a[sort];
    return first || b.clicks - a.clicks || b.impressions - a.impressions || a.position - b.position || a.keyword.localeCompare(b.keyword);
  });
}
