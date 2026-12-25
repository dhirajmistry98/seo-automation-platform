import { sortByTraffic } from "@/lib/seo/top-queries";
import { IMPORT_LABELS, type ImportKind } from "@/lib/seo/research-import";
import type { ClientSnapshot } from "@/lib/seo/client-report";
type Row = Record<string, unknown>;
const num = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const date = (value: unknown) => (typeof value === "string" && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—");

/** Small inline SVG trend line for score history (oldest → newest). */
function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  if (values.every((value) => value === values[0])) return <small className="report-spark-flat">Steady at {values[0]} across {values.length} audits</small>;
  const width = 220; const height = 48; const max = 100; const step = width / (values.length - 1);
  const points = values.map((value, index) => `${(index * step).toFixed(1)},${(height - (value / max) * (height - 6) - 3).toFixed(1)}`).join(" ");
  return <svg className="report-spark" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Score trend from ${values[0]} to ${values.at(-1)}`}><polyline points={points} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" /></svg>;
}

export function ClientReportView({ snapshot }: { snapshot: ClientSnapshot }) {
  const { domain, audits, issueStats, openIssues, pageSpeed, visibility, gsc, tasks, keywords } = snapshot;

  const latest = audits[0];
  const scoreTrend = audits.map((audit) => num(audit.score)).filter((value): value is number => value !== null).reverse();
  const issuesBy = Object.fromEntries(issueStats.map((row) => [String(row._id), Number(row.count)]));
  const tasksBy = Object.fromEntries(tasks.map((row) => [String(row._id), Number(row.count)]));
  const taskTotal = Object.values(tasksBy).reduce((sum, value) => sum + value, 0);
  const latestSpeed = (strategy: string) => pageSpeed.find((row) => row.strategy === strategy) as Row | undefined;
  const topQueries = sortByTraffic((gsc?.rows as Row[] | undefined) ?? []).slice(0, 15);
  const brand = snapshot.name;
  const readiness = (visibility?.scores ?? {}) as Row;
  const readinessValues = [num(readiness.geo), num(readiness.aeo), num(readiness.llmo)];
  const readinessScore = readinessValues.every((v) => v !== null) ? Math.round(readinessValues.reduce<number>((sum, v) => sum + (v ?? 0), 0) / 3) : null;

  return (
    <article className="site-report">

      <header className="site-report-head">
        <div><p className="workspace-eyebrow">SEO PERFORMANCE REPORT</p><h1>{brand}</h1><p>{domain} · prepared {new Date(snapshot.preparedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</p></div>
        <strong className="site-report-brand">{snapshot.brand}</strong>
      </header>

      <section className="site-report-kpis">
        <div><small>SEO health</small><strong>{num(latest?.score) ?? "—"}<span>/100</span></strong><Sparkline values={scoreTrend} /><em>{latest ? `${latest.pageCount} pages · ${date(latest.completedAt)}` : "No audit yet"}</em></div>
        <div><small>Open issues</small><strong>{issuesBy.open ?? 0}</strong><em>{issuesBy.resolved ?? 0} resolved · {issuesBy.ignored ?? 0} ignored</em></div>
        <div><small>Tasks done</small><strong>{tasksBy.done ?? 0}<span>/{taskTotal}</span></strong><em>{tasksBy.in_progress ?? 0} in progress</em></div>
        <div><small>AI readiness</small><strong>{readinessScore ?? "—"}</strong><em>{readinessScore !== null ? `GEO ${readiness.geo} · AEO ${readiness.aeo} · LLMO ${readiness.llmo}` : "Run a readiness check"}</em></div>
      </section>

      <section className="site-report-section">
        <h2>Page speed (Google PageSpeed Insights)</h2>
        {pageSpeed.length ? <table><thead><tr><th>Device</th><th>Performance</th><th>Accessibility</th><th>Best practices</th><th>SEO</th><th>Date</th></tr></thead><tbody>
          {["mobile", "desktop"].map((strategy) => { const row = latestSpeed(strategy); const categories = (row?.categories ?? {}) as Row; return row ? <tr key={strategy}><td>{strategy}</td><td>{String(categories.performance ?? "—")}</td><td>{String(categories.accessibility ?? "—")}</td><td>{String(categories["best-practices"] ?? "—")}</td><td>{String(categories.seo ?? "—")}</td><td>{date(row.retrievedAt)}</td></tr> : null; })}
        </tbody></table> : <p>No PageSpeed results yet.</p>}
      </section>

      <section className="site-report-section">
        <h2>Top search queries (Google Search Console)</h2>
        {topQueries.length ? <><p>{String(gsc?.startDate)} to {String(gsc?.endDate)}</p><table><thead><tr><th>Query</th><th>Clicks</th><th>Impressions</th><th>CTR</th><th>Position</th></tr></thead><tbody>
          {topQueries.map((row, index) => <tr key={index}><td>{(row.keys as string[] | undefined)?.join(" · ") ?? "—"}</td><td>{String(row.clicks ?? 0)}</td><td>{String(row.impressions ?? 0)}</td><td>{typeof row.ctr === "number" ? `${(row.ctr * 100).toFixed(1)}%` : "—"}</td><td>{typeof row.position === "number" ? row.position.toFixed(1) : "—"}</td></tr>)}
        </tbody></table></> : <p>Connect Search Console and run a query report to include real search data.</p>}
      </section>

      <section className="site-report-section">
        <h2>Tracked keywords</h2>
        {keywords.length ? <table><thead><tr><th>Keyword</th><th>Page</th><th>On-page score</th><th>Change</th><th>Google</th></tr></thead><tbody>
          {keywords.map((row) => { const history = (row.history as Row[]) ?? []; const last = history.at(-1); const first = history[0]; const change = last && first && history.length > 1 ? Number(last.score) - Number(first.score) : 0; return <tr key={`${row.url}-${row.keyword}`}><td>{String(row.keyword)}</td><td>{String(row.url).replace(/^https?:\/\//, "")}</td><td>{String(last?.score ?? "—")}</td><td>{change ? `${change > 0 ? "+" : ""}${change}` : "—"}</td><td>{num(last?.position) ? `#${Math.round(Number(last?.position))}` : "—"}</td></tr>; })}
        </tbody></table> : <p>Use Rank a page to start tracking keywords for this site.</p>}
      </section>

      <section className="site-report-section">
        <h2>Priority issues to fix</h2>
        {openIssues.length ? <table><thead><tr><th>Severity</th><th>Issue</th><th>Page</th><th>Recommendation</th></tr></thead><tbody>
          {openIssues.map((issue, index) => <tr key={index}><td><span className={`site-issue-severity is-${String(issue.severity)}`}>{String(issue.severity)}</span></td><td>{String(issue.title)}</td><td>{String(issue.pageUrl).replace(/^https?:\/\/[^/]+/, "") || "/"}</td><td>{String(issue.recommendation ?? "")}</td></tr>)}
        </tbody></table> : <p>{latest ? "No open issues in the saved audit results." : "Run an audit to identify issues."}</p>}
      </section>

      {visibility && Array.isArray(visibility.recommendations) && visibility.recommendations.length > 0 && (
        <section className="site-report-section">
          <h2>AI search recommendations</h2>
          <ul>{(visibility.recommendations as string[]).slice(0, 6).map((item) => <li key={item}>{item}</li>)}</ul>
        </section>
      )}

      {snapshot.research?.length ? <section className="site-report-section"><h2>Imported research observations</h2><p>Latest saved exports for this domain. Counts describe each upload, which may be a sample.</p><table><thead><tr><th>Report</th><th>Source</th><th>Market / device</th><th>Observed</th><th>Rows</th><th>Highlights</th></tr></thead><tbody>{snapshot.research.map((r, i) => <tr key={i}><td>{IMPORT_LABELS[r.kind as ImportKind] || String(r.kind)}</td><td>{String(r.provider)}</td><td>{String(r.country)} / {String(r.device)}</td><td>{String(r.observedDate)}</td><td>{String(r.rowCount)}</td><td>{r.kind === "import_backlinks" ? `${r.lostLinks} reported lost` : ["import_keywords", "import_positions", "import_maps"].includes(String(r.kind)) ? `${r.ranked} ranked · ${r.top3} top 3` : "Historical metrics"}</td></tr>)}</tbody></table></section> : null}
      <footer className="site-report-foot">Prepared by {snapshot.brand} from saved crawls, connected provider data and uploaded exports. Each section identifies its available observations; the preparation date does not refresh source data.</footer>
    </article>
  );
}
