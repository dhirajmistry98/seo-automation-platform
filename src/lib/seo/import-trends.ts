import type { ExplorerTab } from "@/components/workspace/trend-explorer";
import type { ImportRow } from "./research-import";

export function importedTrendTab(rows: ImportRow[], provider: string): ExplorerTab {
  return { key: "imported", label: `${provider} export`, emptyText: "Upload domain trend history to show these metrics.", emptyHref: "/dashboard/research", emptyLabel: "Import data", series: [
    { key: "organicTraffic", label: "Organic traffic (estimate)", color: "var(--data-traffic, #c95400)", axis: "left", defaultOn: true },
    { key: "organicKeywords", label: "Organic keywords", color: "var(--data-keywords, #087f75)", axis: "right", defaultOn: true },
    { key: "referringDomains", label: "Referring domains", color: "var(--data-domains, #2466bd)", axis: "left", defaultOn: false },
    { key: "aiVisibility", label: "AI visibility (%)", color: "var(--data-ai, #7a4dcc)", axis: "right", defaultOn: false },
    { key: "mentions", label: "Mentions", color: "var(--data-mentions, #b53e78)", axis: "left", defaultOn: false },
  ].map((s) => ({ ...s, axis: s.axis as "left" | "right", points: rows.filter((r) => typeof r[s.key] === "number" && Number.isFinite(Date.parse(String(r.date)))).map((r) => ({ t: Date.parse(String(r.date)), label: String(r.date), value: r[s.key] as number })) })) };
}
