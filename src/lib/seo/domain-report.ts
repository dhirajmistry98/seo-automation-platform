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

export type AuditLinkRow = BacklinkRow & { firstSeen?: unknown };

/** New, lost and broken links as the export labels them. Null when the export has no column to tell. */
export function backlinkAudit(rows: AuditLinkRow[], observed: unknown) {
  const end = Date.parse(String(observed instanceof Date ? observed.toISOString() : observed ?? ""));
  const hasStatus = rows.some((row) => row.status), hasFirstSeen = rows.some((row) => row.firstSeen) && Number.isFinite(end);
  const labelled = (pattern: RegExp) => (hasStatus ? rows.filter((row) => pattern.test(String(row.status ?? ""))).length : null);
  const recent = (row: AuditLinkRow) => { const seen = Date.parse(String(row.firstSeen ?? "")); return Number.isFinite(seen) && seen <= end && end - seen <= 30 * 86_400_000; };
  return { ...backlinkTotals(rows), added: hasFirstSeen ? rows.filter(recent).length : labelled(/new/i), lost: labelled(/lost|removed/i), broken: labelled(/broken/i) };
}
