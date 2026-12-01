"use client";

import { useState, type FormEvent } from "react";
import { RingScore } from "@/components/workspace/charts";
import type { Check, DomainFacts, securityChecklist } from "@/lib/seo/domain-check";

type Result = Pick<DomainFacts, "domain" | "registration" | "dns" | "certificate"> & {
  website: { finalUrl: string; status: number; server: string | null } | null;
  security: ReturnType<typeof securityChecklist>;
  history: Array<{ checkedAt: string; score: number | null }> | null;
  changes: Array<{ name: string; from: Check["status"]; to: Check["status"] }>;
  own: { health: number | null; speed: number | null; clicks: number | null; keywords: number | null; position: number | null } | null;
};
const LABELS: Record<Check["status"], string> = { fail: "Fix", warn: "Improve", unknown: "Not checked", pass: "Pass" };
const ORDER: Check["status"][] = ["fail", "warn", "unknown", "pass"];
const day = (value: string | null | undefined) => (value ? new Date(value).toLocaleDateString("en-IN", { dateStyle: "medium" }) : "Not available");
const list = (values: string[] | null) => (values === null ? "Lookup failed" : values.length ? values.join(", ") : "None found");
const figure = (value: number | null) => (value === null ? "No data" : value.toLocaleString("en-IN"));

export function DomainOverview({ initialDomain, view }: { initialDomain: string; view: "overview" | "security" }) {
  const [domain, setDomain] = useState(initialDomain);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [openOnly, setOpenOnly] = useState(false);

  async function check(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setResult(null);
    try {
      const response = await fetch("/api/domain-overview", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ domain }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) setError(data.error || "The domain could not be checked.");
      else setResult(data);
    } catch { setError("Could not reach the server."); }
    finally { setBusy(false); }
  }
  const groups = result ? [...new Set(result.security.checks.map((item) => item.group))] : [];
  const details: Array<[string, string]> = result ? [
    ["Registrar", result.registration?.registrar ?? "Not available"],
    ["Registered", day(result.registration?.created)],
    ["Registration expires", day(result.registration?.expires)],
    ["IP addresses", list(result.dns.addresses)],
    ["Name servers", list(result.dns.nameServers)],
    ["Mail servers", result.dns.mail?.join() === "." ? "None: this domain receives no email" : list(result.dns.mail)],
    ["Certificate issuer", result.certificate?.issuer ?? "Not available"],
    ["Certificate expires", day(result.certificate?.validTo)],
    ["Home page", result.website ? `${result.website.finalUrl} (${result.website.status})` : "Could not be read"],
    ["Web server", result.website?.server ?? "Not disclosed"],
  ] : [];

  return <section className="workspace-panel gin" aria-label={view === "security" ? "Domain security checklist" : "Domain overview"}>
    <form className="gin-filters" onSubmit={check}>
      <label className="is-long">Domain<input value={domain} onChange={(event) => setDomain(event.target.value)} placeholder="example.com" required maxLength={300} /></label>
      <button type="submit" disabled={busy}>{busy ? "Checking…" : "Check domain"}</button>
    </form>
    {error && <p className="gin-error" role="alert">{error}</p>}
    {busy && <p className="gin-empty" role="status">Reading DNS, registration, certificate and home page. This can take up to 30 seconds.</p>}
    {!result && !busy && !error && <p className="gin-empty">{view === "security" ? "Enter any domain to check its registration, email, HTTPS and website security." : "Enter any domain to see its public details. Search figures appear for websites in your workspace."}</p>}
    {result && <>
      {view === "overview" && <>
      {result.own && <><h3>Your SEO figures</h3><div className="gin-grid">
        {([["Site health", result.own.health], ["Speed score", result.own.speed], ["Search clicks", result.own.clicks], ["Search queries", result.own.keywords], ["Average position", result.own.position]] as const).map(([label, value]) => <div className="gin-stat" key={label}><small>{label}</small><strong>{figure(value)}</strong></div>)}
      </div></>}
      <h3>Domain details: {result.domain}</h3>
      <div className="gin-scroll"><table className="gin-table"><tbody>{details.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody></table></div>
      </>}
      {view === "security" && <>
      <h3>Security checklist: {result.domain}</h3>
      <div className="gin-score">{result.security.score !== null && <RingScore value={result.security.score} label="Security score" />}<p className="gin-empty">{result.security.counts.pass} passed · {result.security.counts.warn} to improve · {result.security.counts.fail} to fix · {result.security.counts.unknown} not checked</p></div>
      <div className="gin-grid">{groups.map((group) => {
        const rows = result.security.checks.filter((item) => item.group === group);
        const open = rows.filter((item) => item.status === "fail" || item.status === "warn").length;
        const unread = rows.filter((item) => item.status === "unknown").length;
        return <div className="gin-stat" key={group}><small>{group}</small><strong>{rows.filter((item) => item.status === "pass").length}/{rows.length}</strong><em className={open ? "is-down" : ""}>{open ? `${open} need attention` : unread ? `${unread} not checked` : "All passed"}</em></div>;
      })}</div>
      <label className="gin-empty"><input type="checkbox" checked={openOnly} onChange={(event) => setOpenOnly(event.target.checked)} /> Show only items that need attention</label>
      {groups.map((group) => {
        const rows = result.security.checks.filter((item) => item.group === group && (!openOnly || item.status !== "pass")).sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
        return rows.length ? <div key={group}><h3>{group}</h3><div className="gin-scroll"><table className="gin-table"><thead><tr><th>Check</th><th>Status</th><th>What we found</th><th>What to do</th></tr></thead><tbody>
          {rows.map((item) => <tr key={item.name}><td>{item.name}</td><td><em className={item.status === "pass" ? "is-up" : item.status === "fail" ? "is-down" : ""}>{LABELS[item.status]}</em></td><td>{item.detail}</td><td>{item.fix || "—"}</td></tr>)}
        </tbody></table></div></div> : null;
      })}
      <h3>Monitoring history</h3>
      {!result.history ? <p className="gin-empty">History could not be loaded this time.</p> : result.history.length < 2 ? <p className="gin-empty">This is the first saved check for this domain. Run it again later to see what changed.</p> : <>
        {result.changes.length ? <ul className="gin-findings">{result.changes.map((change) => <li key={change.name}><span>{change.name}: {LABELS[change.from]} → {LABELS[change.to]}</span></li>)}</ul> : <p className="gin-empty">No results changed since the previous check.</p>}
        <div className="gin-scroll"><table className="gin-table"><thead><tr><th>Checked</th><th>Security score</th></tr></thead><tbody>{result.history.map((run) => <tr key={run.checkedAt}><td>{new Date(run.checkedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</td><td>{run.score ?? "No data"}</td></tr>)}</tbody></table></div>
      </>}
      <p className="gin-empty">History is saved when you run a check. Checks do not run automatically.</p>
      <p className="gin-empty">This checks public records and the home page only. It is not a vulnerability scan or a penetration test.</p>
      </>}
      {view === "overview" && <p className="gin-empty">Traffic and backlink estimates for other websites need a paid data provider and are not shown.</p>}
    </>}
  </section>;
}
