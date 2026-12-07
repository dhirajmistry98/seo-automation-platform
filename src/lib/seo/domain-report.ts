/** Domain figures from data the workspace has saved. Nothing is estimated: a missing source stays null. */
export type BacklinkRow = { sourceUrl?: unknown; status?: unknown };

export function backlinkTotals(rows: BacklinkRow[]) {
  const domains = new Set<string>();
  let backlinks = 0;
  for (const row of rows) {
    if (typeof row.sourceUrl !== "string" || /lost|removed|broken/i.test(String(row.status ?? ""))) continue;
    try { domains.add(new URL(row.sourceUrl).hostname.replace(/^www\./i, "").toLowerCase()); } catch { continue; }
    backlinks += 1;
  }
  return { backlinks, referringDomains: domains.size };
}

export type OverviewRow = { date?: unknown; organicTraffic?: unknown; organicKeywords?: unknown };

/** The newest dated row with both figures, per domain, from the newest export for that domain. */
export function positioning(reports: Array<{ targetDomain?: unknown; provider?: unknown; result?: OverviewRow[] }>) {
  const points = new Map<string, { domain: string; provider: string; date: string; traffic: number; keywords: number }>();
  for (const report of reports) {
    const domain = String(report.targetDomain ?? "");
    if (!domain || points.has(domain)) continue;
    const latest = (report.result ?? [])
      .filter((row) => typeof row.organicTraffic === "number" && typeof row.organicKeywords === "number")
      .sort((a, b) => String(b.date).localeCompare(String(a.date)))[0];
    if (latest) points.set(domain, { domain, provider: String(report.provider ?? "import"), date: String(latest.date), traffic: latest.organicTraffic as number, keywords: latest.organicKeywords as number });
  }
  return [...points.values()];
}
