"use client";

import { SCORE_VERSION } from "@/lib/seo/score-version";
import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, FileSearch, Gauge, ListTodo, LoaderCircle, ChevronDown } from "lucide-react";
import { CrawlProgressPanel } from "@/components/workspace/crawl-progress-panel";
import { readJson } from "@/lib/read-json";
import { VerificationBox, type Verification, type VerificationMethod } from "@/components/workspace/verification-box";
import { useSavedReportAutoRefresh, WEEKLY_REPORT_REFRESH_MS } from "@/lib/use-saved-report-auto-refresh";

export type AuditSummary = { auditId: string; score: number; cleanPages?: number; affectedPages?: number; confidence: number; pageCount: number; issueCounts: { critical: number; warning: number; notice: number }; confidenceNote: string; completedAt?: string | Date; scoreVersion?: string };
type SeoTask = { _id: string; title: string; description: string; severity: string; status: "todo" | "in_progress" | "done"; pageUrl: string; assigneeId: string; dueDate: string; comments: Array<{ userId: string; text: string; createdAt: string }> };
type TaskMember = { id: string; label: string };
type Device = "mobile" | "desktop";
const DEVICES: Device[] = ["mobile", "desktop"];
type PageSpeedResult = { categories: Record<string, number | null>; strategy: string; url: string; retrievedAt?: string | Date; labMetrics: Record<string, { displayValue: string | null }>; fieldMetrics: Record<string, { category?: string; percentile?: number }> | null; fieldDataStatus: string; opportunities: Array<{ id: string; title: string; displayValue: string | null; savingsMs: number | null }> };
export type CrawlJob = { jobId: string; auditId: string; status: string; createdAt?: string | Date; lastAttemptAt?: string | Date; nextAttemptAt?: string | Date; attemptCount?: number; error?: string; progress?: { pagesScanned: number; pagesAttempted: number; pagesQueued: number; failedPages: number; maxPages: number }; summary?: AuditSummary | null };

export type ToolSection = "all" | "audit" | "pagespeed" | "plan";
const VERIFIED_MESSAGE: Record<VerificationMethod, string> = { dns_txt: "Domain ownership verified with DNS TXT.", html_meta: "Domain ownership verified with the homepage meta tag.", html_file: "Domain ownership verified with the uploaded file." };

export function SiteAuditControls({ domain, siteUrl, verifiedAt, lastAudit, canManageSite, canManageTasks, canRunAudit, section = "all" }: { section?: ToolSection; domain: string; siteUrl: string; verifiedAt?: string | Date | null; lastAudit?: AuditSummary | null; canManageSite: boolean; canManageTasks: boolean; canRunAudit: boolean }) {
  const router = useRouter();
  const [verification, setVerification] = useState<Verification | null>(null);
  const [verified, setVerified] = useState(Boolean(verifiedAt));
  const [summary, setSummary] = useState<AuditSummary | null>(lastAudit ?? null);
  const [crawlJob, setCrawlJob] = useState<CrawlJob | null>(null);
  const [recentCrawls, setRecentCrawls] = useState<CrawlJob[]>([]);
  const [tasks, setTasks] = useState<SeoTask[]>([]);
  const [taskMembers, setTaskMembers] = useState<TaskMember[]>([]);
  const [tasksOpen, setTasksOpen] = useState(section === "plan");
  const [pageSpeedUrl, setPageSpeedUrl] = useState(siteUrl);
  const [speedResults, setSpeedResults] = useState<Partial<Record<"mobile" | "desktop", PageSpeedResult>>>({});
  const [pageSpeedChoice, setPageSpeedChoice] = useState<"both" | Device>("both");
  const chosenDevices: Device[] = pageSpeedChoice === "both" ? [...DEVICES] : [pageSpeedChoice];
  const [speedRunning, setSpeedRunning] = useState<Device[]>([]);
  const [speedErrors, setSpeedErrors] = useState<Partial<Record<Device, string>>>({});
  const [speedSeconds, setSpeedSeconds] = useState(0);
  const speedBusy = speedRunning.length > 0;
  useEffect(() => {
    if (!speedBusy) return;
    const started = Date.now();
    const timer = window.setInterval(() => setSpeedSeconds(Math.round((Date.now() - started) / 1000)), 1000);
    return () => window.clearInterval(timer);
  }, [speedBusy]);
  const [busy, setBusy] = useState<"verify" | "audit" | "pagespeed" | "tasks" | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/sites/${encodeURIComponent(domain)}/verify`, { cache: "no-store" })
      .then(async (response) => response.ok ? readJson(response) as Promise<Verification> : null)
      .then((data) => { if (!cancelled && data) { setVerification(data); setVerified(data.verified); } })
      .catch(() => { if (!cancelled) setMessage("Verification instructions could not be loaded."); });
    fetch(`/api/sites/${encodeURIComponent(domain)}/pagespeed`, { cache: "no-store" })
      .then(async (response) => response.ok ? readJson(response) : null)
      .then((data) => {
        // Newest first: keep the latest saved result for each device.
        const saved: PageSpeedResult[] = Array.isArray(data?.reports) ? data.reports : [];
        const latest = (strategy: string) => saved.find((item) => item.strategy === strategy);
        if (!cancelled) setSpeedResults((current) => ({ mobile: latest("mobile"), desktop: latest("desktop"), ...current }));
      })
      .catch(() => undefined);
    fetch(`/api/sites/${encodeURIComponent(domain)}/crawl-jobs`, { cache: "no-store" })
      .then(async (response) => response.ok ? readJson(response) as Promise<{ activeJob: CrawlJob | null; jobs: CrawlJob[] }> : null)
      .then((data) => { if (!cancelled && data) { setRecentCrawls(data.jobs || []); if (data.activeJob) setCrawlJob(data.activeJob); } })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [domain]);

  useEffect(() => {
    if (section !== "plan") return;
    let cancelled = false;
    fetch(`/api/sites/${encodeURIComponent(domain)}/tasks`, { cache: "no-store" })
      .then(async (response) => response.ok ? readJson(response) as Promise<{ tasks: SeoTask[]; members?: TaskMember[] }> : null)
      .then((data) => { if (!cancelled && data) { setTasks(data.tasks || []); setTaskMembers(data.members || []); } })
      .catch(() => { if (!cancelled) setMessage("Tasks could not be loaded."); });
    return () => { cancelled = true; };
  }, [domain, section]);

  useEffect(() => {
    if (!crawlJob?.jobId) return;
    let stopped = false;
    const poll = async () => {
      try {
        const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/crawl-jobs?jobId=${encodeURIComponent(crawlJob.jobId)}`, { cache: "no-store" });
        const data = await readJson(response) as CrawlJob & { error?: string };
        if (!response.ok) throw new Error(data.error || "Crawl status could not be loaded.");
        if (stopped) return;
        if (data.status === "completed") {
          if (data.summary) setSummary(data.summary);
          setMessage(`Audit complete · ${data.summary?.pageCount ?? data.progress?.pagesScanned ?? 0} pages scanned.`);
          setCrawlJob(null);
          router.refresh();
          setTasksOpen(true);
          void fetch(`/api/sites/${encodeURIComponent(domain)}/tasks`, { cache: "no-store" }).then(async (response) => response.ok ? readJson(response) as Promise<{ tasks: SeoTask[]; members?: TaskMember[] }> : null).then((taskData) => { if (!stopped && taskData) { setTasks(taskData.tasks || []); setTaskMembers(taskData.members || []); } }).catch(() => undefined);
          void fetch(`/api/sites/${encodeURIComponent(domain)}/crawl-jobs`, { cache: "no-store" }).then((response) => response.ok ? readJson(response) : null).then((history) => { if (!stopped && history) setRecentCrawls(history.jobs || []); }).catch(() => undefined);
        } else if (["failed", "cancelled"].includes(data.status)) {
          setMessage(data.status === "cancelled" ? "Crawl cancelled safely." : "Crawl failed after its retry limit. Open crawl history for details.");
          setCrawlJob(null);
        } else setCrawlJob(data);
      } catch (error) {
        if (!stopped) setMessage(error instanceof Error ? error.message : "Crawl status could not be loaded.");
      }
    };
    void poll();
    const timer = window.setInterval(() => void poll(), 2_000);
    return () => { stopped = true; window.clearInterval(timer); };
  }, [crawlJob?.jobId, domain, router]);

  async function verify(verificationMethod: VerificationMethod) {
    setBusy("verify"); setMessage("");
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/verify`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ method: verificationMethod }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error ?? "Could not verify this domain.");
      setVerified(true); setMessage(VERIFIED_MESSAGE[verificationMethod]);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Verification failed."); }
    finally { setBusy(null); }
  }

  async function audit() {
    setBusy("audit"); setMessage("");
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/crawl-jobs`, { method: "POST" });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error ?? "The crawl could not be queued.");
      setCrawlJob(data); setMessage(data.status === "queued" ? "" : "A crawl is already running for this website. Showing its progress.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Audit failed."); }
    finally { setBusy(null); }
  }

  async function cancelCrawl() {
    if (!crawlJob) return;
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/crawl-jobs?jobId=${encodeURIComponent(crawlJob.jobId)}`, { method: "DELETE" });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error ?? "The crawl could not be cancelled.");
      setCrawlJob({ ...crawlJob, status: data.status });
      setMessage(data.status === "cancelled" ? "Queued crawl cancelled." : "Cancellation requested. The worker will stop safely after the current page.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "The crawl could not be cancelled."); }
  }

  async function loadTasks() {
    const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/tasks`, { cache: "no-store" });
    const data = await readJson(response);
    if (!response.ok) throw new Error(data.error ?? "Could not load tasks.");
    setTasks(data.tasks); setTaskMembers(data.members || []);
  }

  async function generateTasks() {
    if (!summary) return;
    setBusy("tasks"); setMessage("");
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/tasks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ auditId: summary.auditId }) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error ?? "Could not generate tasks.");
      await loadTasks(); setTasksOpen(true); setMessage(`${data.created} task${data.created === 1 ? "" : "s"} added, ${data.reopened} reopened.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "Could not create tasks."); }
    finally { setBusy(null); }
  }

  async function updateTask(taskId: string, update: Partial<Pick<SeoTask, "status" | "assigneeId" | "dueDate">>) {
    const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/tasks`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ taskId, ...update }) });
    const data = await readJson(response);
    if (!response.ok) { setMessage(data.error ?? "Could not update task."); return; }
    setTasks((current) => current.map((task) => task._id === taskId ? { ...task, ...update } : task));
    setMessage("Task updated.");
  }

  async function addTaskComment(taskId: string, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const comment = String(formData.get("comment") || "");
    const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/tasks`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "comment", taskId, comment }) });
    const data = await readJson(response);
    if (!response.ok) { setMessage(data.error ?? "Could not add comment."); return; }
    form.reset(); await loadTasks(); setMessage("Comment added to the task.");
  }

  /** One device. Leave a little room before the API route's 90-second runtime limit. */
  async function requestPageSpeed(url: string, strategy: Device) {
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/pagespeed`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, strategy }), signal: AbortSignal.timeout(85_000) });
      const data = await readJson(response);
      if (!response.ok) throw new Error(data.error ?? "PageSpeed request failed.");
      setSpeedResults((current) => ({ ...current, [strategy]: data }));
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      throw new Error(name === "TimeoutError" || name === "AbortError" ? "Google took too long to test this page. Try again in a minute." : error instanceof Error ? error.message : "PageSpeed request failed.");
    }
  }

  async function runPageSpeed() {
    const devices = chosenDevices, url = pageSpeedUrl.trim() || siteUrl;
    setMessage(""); setSpeedErrors({}); setSpeedSeconds(0); setSpeedRunning(devices);
    // Both devices run together; each result appears as soon as it arrives, and one failing does not hide the other.
    const results = await Promise.all(devices.map((device) => requestPageSpeed(url, device)
      .then(() => true)
      .catch((error: Error) => { setSpeedErrors((current) => ({ ...current, [device]: error.message })); return false; })
      .finally(() => setSpeedRunning((current) => current.filter((item) => item !== device)))));
    if (results.every(Boolean)) setMessage("PageSpeed data retrieved from Google.");
  }

  // A background refresh keeps the saved result usable and does not lock the Run button.
  async function refreshSavedPageSpeed(strategy: Device) {
    const saved = speedResults[strategy];
    if (!saved || speedRunning.includes(strategy) || !canRunAudit) return;
    try {
      await requestPageSpeed(saved.url, strategy);
    } catch (error) {
      setSpeedErrors((current) => ({ ...current, [strategy]: `Automatic refresh failed; showing the saved result. ${error instanceof Error ? error.message : ""}` }));
    }
  }

  useSavedReportAutoRefresh(speedResults.mobile?.retrievedAt, () => refreshSavedPageSpeed("mobile"), WEEKLY_REPORT_REFRESH_MS);
  useSavedReportAutoRefresh(speedResults.desktop?.retrievedAt, () => refreshSavedPageSpeed("desktop"), WEEKLY_REPORT_REFRESH_MS);

  const showAudit = section !== "pagespeed";
  const showSpeed = section === "all" || section === "pagespeed";
  return <div className="site-audit-controls" id={section === "audit" ? "audit-progress" : undefined}>
    {!verified ? canManageSite ? <VerificationBox domain={domain} siteUrl={siteUrl} verification={verification} checking={busy === "verify"} disabled={busy !== null} error={message} onVerify={verify} onMethodChange={() => setMessage("")} /> : <div className="site-verification-box"><p>Ask a workspace administrator to verify this website before crawling.</p></div> : <div className="site-audit-box">
      <span><CheckCircle2 size={15} /> Ownership verified</span>
      <div>{canRunAudit && showAudit && <button type="button" onClick={audit} disabled={busy !== null || Boolean(crawlJob)}>{busy === "audit" ? <><LoaderCircle className="site-spin" size={14} aria-hidden="true" /> Queueing…</> : <><FileSearch size={14} aria-hidden="true" /> {crawlJob ? "Crawl in progress" : summary ? "Run audit again" : "Run site audit"}</>}</button>}{canRunAudit && showSpeed && section === "pagespeed" && <label className="site-pagespeed-url"><span>Page to test</span><input type="url" value={pageSpeedUrl} onChange={(event) => setPageSpeedUrl(event.target.value)} placeholder={siteUrl} maxLength={2048} /></label>}{canRunAudit && showSpeed && <label className="site-pagespeed-select"><span>PageSpeed device</span><select value={pageSpeedChoice} disabled={speedBusy} onChange={(event) => setPageSpeedChoice(event.target.value as "both" | Device)}><option value="both">Mobile and desktop</option><option value="mobile">Mobile</option><option value="desktop">Desktop</option></select></label>}{canRunAudit && showSpeed && <button type="button" onClick={() => void runPageSpeed()} disabled={speedBusy || busy !== null || Boolean(crawlJob)}>{speedBusy ? <><LoaderCircle className="site-spin" size={14} aria-hidden="true" /> Running PageSpeed… {speedSeconds}s</> : <><Gauge size={14} aria-hidden="true" /> {chosenDevices.some((device) => speedResults[device]) ? "Refresh PageSpeed" : "Run PageSpeed"}</>}</button>}</div>
    </div>}
    {showAudit && crawlJob && <CrawlProgressPanel job={crawlJob} onCancel={cancelCrawl} />}
    {showAudit && recentCrawls.length > 0 && <div className="site-crawl-history"><strong>Recent crawls</strong>{recentCrawls.map((job) => <div key={job.jobId}><span>{job.createdAt ? new Date(job.createdAt).toLocaleString() : "Crawl"}</span><span className={`site-crawl-status status-${job.status}`}>{job.status.replaceAll("_", " ")}</span><span>{job.summary ? `${job.summary.pageCount} pages · ${job.summary.scoreVersion === SCORE_VERSION ? `${job.summary.cleanPages ?? "—"} clean · ${job.summary.score}%` : `earlier score ${job.summary.score} · rerun to compare`}` : job.error || `${job.progress?.pagesScanned ?? 0} pages scanned`}</span></div>)}</div>}
    {showAudit && summary && <div className="site-audit-result"><strong>SEO Health {summary.score}<small>/100</small></strong><span>{summary.scoreVersion === SCORE_VERSION && typeof summary.cleanPages === "number" ? `${summary.cleanPages} of ${summary.pageCount} crawled pages without critical errors or warnings · ` : `${summary.pageCount} pages · `}{summary.issueCounts.critical} critical · {summary.issueCounts.warning} warnings · {summary.issueCounts.notice} notices</span><small>{summary.completedAt ? `Crawled ${new Date(summary.completedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })} · ` : ""}{["seo-health-v3", "seo-health-v4"].includes(summary.scoreVersion ?? "") ? `${summary.confidence}% of attempted URLs fetched · ` : ""}{summary.confidenceNote}{summary.scoreVersion !== SCORE_VERSION ? " Run the audit again to use the updated scoring method." : ""}</small></div>}
    {showAudit && <div className="site-plan-actions">
      {canManageTasks && summary && <button type="button" className="site-plan-button is-primary" onClick={generateTasks} disabled={busy !== null || tasks.length > 0}>{busy === "tasks" ? <><LoaderCircle className="site-spin" size={16} aria-hidden="true" /> Creating plan…</> : tasks.length ? <><CheckCircle2 size={16} aria-hidden="true" /> Action plan ready</> : <><ListTodo size={16} aria-hidden="true" /> Create SEO action plan</>}</button>}
      <button type="button" className="site-plan-button" aria-expanded={tasksOpen} onClick={() => { if (tasksOpen) { setTasksOpen(false); return; } setTasksOpen(true); loadTasks().catch((error) => setMessage(error instanceof Error ? error.message : "Could not load tasks.")); }}>{tasksOpen ? "Hide SEO tasks" : "View SEO tasks"} <ChevronDown className="site-plan-chevron" size={16} aria-hidden="true" /></button>
    </div>}
    {showAudit && tasksOpen && <div className="site-task-list" aria-label="SEO action plan">{tasks.length ? tasks.map((task) => <article key={task._id}><div className="site-task-main"><strong>{task.title}</strong><p>{task.description}</p><a href={task.pageUrl} target="_blank" rel="noreferrer">{task.pageUrl}</a><div className="site-task-meta"><label>Assignee<select aria-label={`Assignee for ${task.title}`} disabled={!canManageTasks} value={task.assigneeId || ""} onChange={(event) => updateTask(task._id, { assigneeId: event.target.value })}><option value="">Unassigned</option>{taskMembers.map((member) => <option key={member.id} value={member.id}>{member.label}</option>)}</select></label><label>Due date<input aria-label={`Due date for ${task.title}`} type="date" disabled={!canManageTasks} value={task.dueDate || ""} onChange={(event) => updateTask(task._id, { dueDate: event.target.value })} /></label><select aria-label={`Status for ${task.title}`} disabled={!canManageTasks} value={task.status} onChange={(event) => updateTask(task._id, { status: event.target.value as SeoTask["status"] })}><option value="todo">To do</option><option value="in_progress">In progress</option><option value="done">Done</option></select></div><details className="site-task-discussion"><summary>Discussion · {task.comments?.length || 0}</summary><div>{(task.comments || []).map((comment, index) => <p key={`${comment.createdAt}-${index}`}><span>{taskMembers.find((member) => member.id === comment.userId)?.label || "Workspace member"} · {new Date(comment.createdAt).toLocaleString()}</span>{comment.text}</p>)}{canManageTasks ? <form onSubmit={(event) => addTaskComment(task._id, event)}><textarea name="comment" aria-label={`Comment on ${task.title}`} maxLength={2000} required placeholder="Add a task comment…" /><button type="submit">Add comment</button></form> : <small>Comments are available to members who can manage tasks.</small>}</div></details></div></article>) : <p>No tasks yet. Generate an action plan from audit findings.</p>}</div>}
    {showSpeed && speedBusy && <p className="site-control-message" role="status">Google is testing your page. This usually takes up to a minute for each device.</p>}
    {showSpeed && <div className="site-pagespeed-pair">{DEVICES.map((device) => {
      const result = speedResults[device], running = speedRunning.includes(device), failed = speedErrors[device];
      return <div className="site-pagespeed-result" key={device}>
        <strong>Google PageSpeed · {device === "mobile" ? "Mobile" : "Desktop"}</strong>
        {running && <p className="site-pagespeed-note" role="status"><LoaderCircle className="site-spin" size={13} aria-hidden="true" /> Testing…</p>}
        {failed && <p className="site-pagespeed-error" role="alert">{failed}</p>}
        {!result && !running && !failed && <p className="site-pagespeed-note">No saved {device} result yet. Choose it above and run PageSpeed.</p>}
        {result && <>
          {result.retrievedAt && <small>Tested {new Date(result.retrievedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</small>}
          <div>{Object.entries(result.categories).map(([key, value]) => <span key={key}>{key.replaceAll("-", " ")} <b>{value === null ? "—" : value}</b></span>)}</div>
          <h4>Lab data</h4>
          <ul>{Object.entries(result.labMetrics).map(([key, value]) => <li key={key}>{key.replaceAll("-", " ")}: {value.displayValue ?? "No display value"}</li>)}</ul>
          <p className="site-pagespeed-note">Field data: {result.fieldDataStatus === "available" ? "Available from the provider" : "Not returned by the provider for this page"}. Saved results refresh weekly after your first run.</p>
          {result.fieldMetrics && <ul>{Object.entries(result.fieldMetrics).map(([key, value]) => <li key={key}>{key.replaceAll("_", " ")}: {value.percentile ?? "—"} {value.category ? `(${value.category})` : ""}</li>)}</ul>}
          {result.opportunities.length > 0 && <><h4>Optimization opportunities</h4><ul>{result.opportunities.slice(0, 4).map((item) => <li key={item.id}>{item.title}{item.displayValue ? ` · ${item.displayValue}` : ""}</li>)}</ul></>}
        </>}
      </div>;
    })}</div>}
    {message && (verified || !canManageSite) && <p className="site-control-message" role="status">{message}</p>}
  </div>;
}
