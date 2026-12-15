export const MAX_KEYWORDS_PER_SITE = 500;
export const MAX_KEYWORDS_PER_ADD = 50;

export type SavedKeyword = { keyword: string; tags: string[]; note: string };

const clean = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
export const keywordKey = (keyword: string) => keyword.toLowerCase();

/** One keyword per line; blanks and repeats are dropped. */
export function parseKeywords(value: unknown) {
  if (typeof value !== "string") return [];
  const seen = new Map<string, string>();
  for (const line of value.split(/\r?\n/)) { const keyword = clean(line, 120); if (keyword && !seen.has(keywordKey(keyword))) seen.set(keywordKey(keyword), keyword); }
  return [...seen.values()].slice(0, MAX_KEYWORDS_PER_ADD);
}
/** Comma-separated tags, lower-cased, at most 8. */
export function parseTags(value: unknown) {
  return typeof value === "string" ? [...new Set(value.split(",").map((tag) => clean(tag, 30).toLowerCase()).filter(Boolean))].slice(0, 8) : [];
}
export const parseNote = (value: unknown) => clean(value, 300);

/** Cells that a spreadsheet would run as a formula are prefixed so they stay text. */
export function keywordsCsv(rows: SavedKeyword[]) {
  const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
  return [["Keyword", "Tags", "Note"], ...rows.map((row) => [row.keyword, row.tags.join(", "), row.note])].map((row) => row.map(cell).join(",")).join("\n");
}
