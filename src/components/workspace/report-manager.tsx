"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { DEFAULT_REPORT_SETTINGS, type ReportSettings } from "@/lib/seo/report-settings";
type SavedReport = { id: string; createdAt: string; source: string; sharedUntil: string | null; emailStatus?: string };
export function ReportManager({ domain, canManage }: { domain: string; canManage: boolean }) {
  const [settings, setSettings] = useState<ReportSettings>(DEFAULT_REPORT_SETTINGS); const [reports, setReports] = useState<SavedReport[]>([]);
  const [nextRun, setNextRun] = useState<string | null>(null); const [status, setStatus] = useState(""); const [emailReady, setEmailReady] = useState(false);
  const [busy, setBusy] = useState(true); const [error, setError] = useState(""); const [message, setMessage] = useState(""); const [share, setShare] = useState("");
  const [confirmId, setConfirmId] = useState(""); const [days, setDays] = useState(7);
  const router = useRouter(); const endpoint = `/api/sites/${encodeURIComponent(domain)}/client-reports`;
  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, { signal: controller.signal }).then(async (r) => { const p = await r.json(); if (!r.ok) throw new Error(p.error || "Could not load report settings."); return p; }).then((p) => { setSettings({ ...DEFAULT_REPORT_SETTINGS, ...p.settings }); setReports(p.reports); setNextRun(p.nextReportAt); setStatus(p.lastStatus || ""); setEmailReady(p.emailConfigured); }).catch((e) => { if (!controller.signal.aborted) setError(e.message); }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, [endpoint]);
  async function act(action: string, id?: string) {
    if (busy) return; setBusy(true); setError(""); setMessage(""); setShare("");
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...settings, action, id, days }) });
      const p = await r.json(); if (!r.ok) throw new Error(p.error || "The report action failed.");
      if (action === "settings") { setNextRun(p.nextReportAt); setMessage("Report settings saved. Scheduled delivery and alerts go to the workspace member who saves these settings."); router.refresh(); }
      if (action === "create") { setReports((rows) => [{ id: p.id, createdAt: new Date().toISOString(), source: "manual", sharedUntil: null }, ...rows].slice(0, 30)); setMessage("Snapshot saved. Open it to review before creating a share link."); }
      if (action === "share") { setShare(new URL(p.path, window.location.origin).toString()); setReports((rows) => rows.map((r) => r.id === id ? { ...r, sharedUntil: p.expiresAt } : r)); setMessage(`Read-only link created for ${days} days. Copy it below. Any older link for this snapshot has been replaced.`); }
      if (action === "revoke") { setReports((rows) => rows.map((r) => r.id === id ? { ...r, sharedUntil: null } : r)); setMessage("Share link revoked."); }
      if (action === "delete") { setReports((rows) => rows.filter((r) => r.id !== id)); setMessage("Snapshot and its share link deleted."); }
      setConfirmId("");
    } catch (e) { setError(e instanceof Error ? e.message : "Could not update reports."); } finally { setBusy(false); }
  }
  return <section className="report-manager no-print" aria-label="Saved reports and delivery">
    <h2>Saved reports and delivery</h2><p>Save a dated snapshot, review it, then create an expiring read-only link. Anyone with that link can view the saved report.</p>
    {canManage && <form onSubmit={(e) => { e.preventDefault(); void act("settings"); }}><fieldset disabled={busy} className="report-settings-grid"><legend>Branding, schedule and alerts</legend>
      <label>Prepared by<input value={settings.brand} maxLength={100} required onChange={(e) => setSettings({ ...settings, brand: e.target.value })} /></label>
      <label>Report schedule<select value={settings.frequency} onChange={(e) => setSettings({ ...settings, frequency: e.target.value as ReportSettings["frequency"] })}><option value="off">Off · manual reports</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option></select></label>
      <label className="report-check"><input type="checkbox" checked={settings.email} disabled={!emailReady} onChange={(e) => setSettings({ ...settings, email: e.target.checked })} /> Email scheduled reports to me{!emailReady && <small>Email delivery is not configured.</small>}</label>
      <label className="report-check"><input type="checkbox" checked={settings.alerts} onChange={(e) => setSettings({ ...settings, alerts: e.target.checked })} /> Daily in-app alerts for new critical issues, health declines and imported rank drops</label>
      <label>Rank drop threshold<input type="number" min={1} max={100} value={settings.rankDrop} onChange={(e) => setSettings({ ...settings, rankDrop: Number(e.target.value) })} /></label>
      <label>Health score drop threshold<input type="number" min={1} max={100} value={settings.healthDrop} onChange={(e) => setSettings({ ...settings, healthDrop: Number(e.target.value) })} /></label>
      <button type="submit">Save settings</button>
    </fieldset></form>}
    {nextRun && <p>Next scheduled report · {new Date(nextRun).toLocaleString()}</p>}{status && <p>Last worker status · {status.replaceAll("_", " ")}</p>}
    {canManage && <div className="import-actions"><button type="button" disabled={busy} onClick={() => void act("create")}>Save current report snapshot</button><label>Share link expiry<select value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>7 days</option><option value={30}>30 days</option></select></label></div>}
    {error && <p role="alert" className="research-error">{error}</p>}{message && <p role="status" className="research-success">{message}</p>}
    {share && <label>Share link · copy and send when ready<input value={share} readOnly onFocus={(e) => e.target.select()} /></label>}
    <ul className="saved-report-list">{reports.map((r) => <li key={r.id}><div><Link href={`/dashboard/report/${encodeURIComponent(domain)}?snapshot=${r.id}`}>{new Date(r.createdAt).toLocaleString()}</Link><small>{r.source} snapshot{r.sharedUntil ? ` · shared until ${new Date(r.sharedUntil).toLocaleDateString()}` : " · private"}{r.emailStatus ? ` · email ${r.emailStatus.replaceAll("_", " ")}` : ""}</small></div>{canManage && <div className="import-actions"><button type="button" disabled={busy} onClick={() => void act("share", r.id)}>{r.sharedUntil ? "Replace share link" : "Create share link"}</button>{r.sharedUntil && <button type="button" disabled={busy} onClick={() => void act("revoke", r.id)}>Revoke link</button>}{confirmId === r.id ? <><button type="button" disabled={busy} onClick={() => void act("delete", r.id)}>Confirm deletion</button><button type="button" onClick={() => setConfirmId("")}>Cancel</button></> : <button type="button" disabled={busy} onClick={() => setConfirmId(r.id)}>Delete</button>}</div>}</li>)}</ul>
    {!reports.length && <p>No saved snapshots yet.</p>}
    <p>Scheduled reports use stored results. Run audits, refresh Google data and upload new exports to keep them current. Email includes a sign-in link. Public sharing is enabled separately for each snapshot.</p>
  </section>;
}
