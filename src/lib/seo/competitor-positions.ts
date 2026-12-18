import type { ImportRow } from "@/lib/seo/research-import";
import { compareText } from "../compare.ts";

export type CompetitorPositionStatus = "unranked" | "not_in_export" | "competitor_ahead" | "you_ahead" | "tied";
export type CompetitorPositionRow = {
  keyword: string;
  yourPosition: number | null;
  competitorPosition: number;
  status: CompetitorPositionStatus;
  volume: number | null;
  difficulty: number | null;
  intent: string;
  serpFeatures: string;
  url: string;
};

const keywordKey = (value: unknown) => String(value ?? "").trim().replace(/\s+/g, " ").toLowerCase();
const metric = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : null;

/** Compare two observations only after the caller has matched source, market, device and date. */
export function compareCompetitorKeywords(own: ImportRow[], competitor: ImportRow[]): CompetitorPositionRow[] {
  const mine = new Map(own.map((row) => [keywordKey(row.keyword), row]));
  return competitor.flatMap((row) => {
    const competitorPosition = metric(row.position);
    if (!keywordKey(row.keyword) || competitorPosition === null) return [];
    const ownRow = mine.get(keywordKey(row.keyword));
    const yourPosition = metric(ownRow?.position);
    const status: CompetitorPositionStatus = !ownRow ? "not_in_export" : yourPosition === null ? "unranked"
      : competitorPosition < yourPosition ? "competitor_ahead" : competitorPosition > yourPosition ? "you_ahead" : "tied";
    return [{ keyword: String(row.keyword), yourPosition, competitorPosition, status,
      volume: metric(row.volume), difficulty: metric(row.difficulty), intent: String(row.intent ?? ""),
      serpFeatures: String(row.serpFeatures ?? ""), url: String(row.url ?? "") }];
  }).sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1) || a.competitorPosition - b.competitorPosition || compareText(a.keyword, b.keyword));
}

export function comparableKeywordSnapshot(a: { kind: string; provider: string; countryCode: string; device: string; observedDate: string }, b: { kind: string; provider: string; countryCode: string; device: string; observedDate: string }) {
  return a.kind === b.kind && a.provider.toLowerCase() === b.provider.toLowerCase() && a.countryCode === b.countryCode && a.device === b.device && a.observedDate === b.observedDate;
}

export type MatrixRow = { keyword: string; yourPosition: number | null; positions: Record<string, number | null>; volume: number | null; difficulty: number | null; intent: string; status: "potential_gap" | "weak" | "strong" | "tied" };

/** A missing own row is an unknown observation, not proof of an unranked keyword. */
export function compareCompetitorMatrix(own: ImportRow[], competitors: Array<{ domain: string; rows: ImportRow[] }>): MatrixRow[] {
  const mine = new Map(own.map((row) => [keywordKey(row.keyword), row]));
  const all = new Map<string, { keyword: string; rows: Array<{ domain: string; row: ImportRow }> }>();
  for (const competitor of competitors) for (const row of competitor.rows) {
    const key = keywordKey(row.keyword);
    if (!key || metric(row.position) === null) continue;
    const entry = all.get(key) ?? { keyword: String(row.keyword), rows: [] };
    entry.rows.push({ domain: competitor.domain, row });
    all.set(key, entry);
  }
  return [...all.entries()].map(([key, entry]) => {
    const ownRow = mine.get(key);
    const yourPosition = metric(ownRow?.position);
    const positions = Object.fromEntries(competitors.map((item) => [item.domain, null as number | null]));
    for (const { domain, row } of entry.rows) positions[domain] = metric(row.position);
    const ranked = Object.values(positions).filter((value): value is number => value !== null);
    const status: MatrixRow["status"] = yourPosition === null ? "potential_gap" : ranked.some((value) => value < yourPosition) ? "weak"
      : ranked.some((value) => value > yourPosition) ? "strong" : "tied";
    const metrics = entry.rows.find(({ row }) => metric(row.volume) !== null)?.row ?? entry.rows[0].row;
    return { keyword: entry.keyword, yourPosition, positions, volume: metric(metrics.volume), difficulty: metric(metrics.difficulty), intent: String(metrics.intent ?? ""), status };
  }).sort((a, b) => (b.volume ?? -1) - (a.volume ?? -1) || compareText(a.keyword, b.keyword));
}
