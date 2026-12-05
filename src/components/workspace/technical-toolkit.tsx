"use client";

import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { RingScore } from "@/components/workspace/charts";
import { analyseLog, buildRobots, testRobots } from "@/lib/seo/toolbox";
import type * as server from "@/lib/seo/toolbox-server";

type Out<K extends keyof typeof server> = (typeof server)[K] extends (...args: never[]) => Promise<infer R> ? R : never;
const TOOLS = [
  ["rendering", "Server rendering", "Checks that your text and links are in the page before JavaScript runs. Leave the box empty to sample your sitemap, or list up to 24 pages."],
  ["sitemap", "Sitemap check", "Reads your sitemap, finds errors and compares it with your last crawl."],
  ["sitemap-generate", "Sitemap generator", "Builds an XML sitemap from the indexable pages in your last crawl."],
  ["robots", "robots.txt tester", "Load or edit robots.txt, test whether a crawler may open a page, or write a new file."],
  ["external-links", "Broken external links", "Checks up to 80 outgoing links found in your last crawl."],
  ["bulk", "Bulk URL checker", "Check the status of up to 50 addresses."],
  ["orphans", "Orphan pages", "Pages in your sitemap or Search Console that no crawled page links to."],
  ["duplicates", "Duplicate content", "Finds similar pages and repeated titles or descriptions, then suggests the right fix."],
  ["compare", "Compare crawls", "What changed between your last two site audits."],
  ["page", "Page checks", "Search preview, structured data, security headers and readability for one page."],
  ["images", "Image SEO", "Alt text, size, format, dimensions and lazy loading for one page."],
  ["logs", "Log file analysis", "See which search and AI bots visit. The file is read in your browser and never uploaded."],
  ["indexnow", "IndexNow", "Tell Bing and other IndexNow search engines about new or changed pages. Google does not use it."],
] as const;
type ToolId = (typeof TOOLS)[number][0];
type SavedToolkitReport = { tool: ToolId; data: unknown; input?: { url?: string; keyword?: string; urls?: string[] }; generatedAt: string | Date; stale?: boolean };
type ToolkitResult = { tool: ToolId; data: unknown; generatedAt: string | Date; stale: boolean };
const isToolId = (value: unknown): value is ToolId => typeof value === "string" && TOOLS.some(([id]) => id === value);

function Table({ head, rows, empty = "Nothing found." }: { head: string[]; rows: ReactNode[][]; empty?: string }) {
  if (!rows.length) return <p className="gin-empty">{empty}</p>;
  return <div className="gin-scroll"><table className="gin-table"><thead><tr>{head.map((h) => <th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j}>{cell}</td>)}</tr>)}</tbody></table></div>;
}
const mark = (ok: boolean, yes = "Pass", no = "Fix") => <em className={ok ? "is-up" : "is-down"}>{ok ? yes : no}</em>;
const when = (value: unknown) => new Date(String(value)).toLocaleDateString("en-IN", { dateStyle: "medium" });
function download(name: string, content: string) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type: "text/plain" })); link.download = name; link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
const cut = (value: string, max: number) => (value.length > max ? `${value.slice(0, max - 1)}…` : value);

export function TechnicalToolkit({ domain, siteUrl, initialTool }: { domain: string; siteUrl: string; initialTool?: ToolId }) {
  const [tool, setTool] = useState<ToolId>(initialTool ?? "rendering");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ToolkitResult | null>(null);
  const [savedReports, setSavedReports] = useState<Partial<Record<ToolId, SavedToolkitReport>>>({});
  const failedRerunsRef = useRef(new Set<ToolId>());
  const [failedReruns, setFailedReruns] = useState<ToolId[]>([]);
  const [restoring, setRestoring] = useState(true);
  const [browserReady, setBrowserReady] = useState(false);
  const [url, setUrl] = useState(siteUrl);
  const [keyword, setKeyword] = useState("");
  const [list, setList] = useState("");
  const [robots, setRobots] = useState("User-agent: *\nDisallow:\n");
  const [agent, setAgent] = useState("Googlebot");
  const [path, setPath] = useState("/");
  const [blocked, setBlocked] = useState("");
  const [blockAi, setBlockAi] = useState(false);
  const [log, setLog] = useState<ReturnType<typeof analyseLog> | null>(null);
  const [key, setKey] = useState<{ key: string; fileUrl: string } | null>(null);
  const [note, setNote] = useState("");
  const current = TOOLS.find((item) => item[0] === tool)!;
  const lines = () => list.split(/\s+/).filter(Boolean);

  useEffect(() => {
    let active = true;
    const storageKey = `seo-studio:technical-toolkit:${domain}`;
    let selectedTool: ToolId = initialTool ?? "rendering";
    let hasLocalRobotsDraft = false;
    try {
      const draft = JSON.parse(localStorage.getItem(storageKey) || "{}") as Record<string, unknown>;
      if (!initialTool && isToolId(draft.tool)) selectedTool = draft.tool;
      setTool(selectedTool);
      const failedTools = Array.isArray(draft.failedReruns) ? draft.failedReruns.filter(isToolId) : [];
      failedRerunsRef.current = new Set(failedTools);
      setFailedReruns(failedTools);
      if (typeof draft.url === "string") setUrl(draft.url);
      if (typeof draft.keyword === "string") setKeyword(draft.keyword);
      if (typeof draft.list === "string") setList(draft.list);
      if (typeof draft.robots === "string") { setRobots(draft.robots); hasLocalRobotsDraft = true; }
      if (typeof draft.agent === "string") setAgent(draft.agent);
      if (typeof draft.path === "string") setPath(draft.path);
      if (typeof draft.blocked === "string") setBlocked(draft.blocked);
      if (typeof draft.blockAi === "boolean") setBlockAi(draft.blockAi);
      if (typeof draft.note === "string") setNote(draft.note);
      if (draft.key && typeof draft.key === "object") {
        const savedKey = draft.key as Record<string, unknown>;
        if (typeof savedKey.key === "string" && typeof savedKey.fileUrl === "string") setKey({ key: savedKey.key, fileUrl: savedKey.fileUrl });
      }
    } catch {}
    try {
      const cachedLog = sessionStorage.getItem(`seo-studio:technical-toolkit:log:${domain}`);
      if (cachedLog) setLog(JSON.parse(cachedLog) as ReturnType<typeof analyseLog>);
    } catch {}
    setBrowserReady(true);

    fetch(`/api/sites/${encodeURIComponent(domain)}/technical`, { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "Saved technical reports could not be loaded.");
        const reports: SavedToolkitReport[] = Array.isArray(payload.reports) ? payload.reports : [];
        const mapped: Partial<Record<ToolId, SavedToolkitReport>> = {};
        for (const report of reports) if (isToolId(report.tool)) mapped[report.tool] = { ...report, stale: !!report.stale || failedRerunsRef.current.has(report.tool) };
        if (!active) return;
        setSavedReports((currentReports) => {
          const merged = { ...mapped };
          for (const [toolId, currentReport] of Object.entries(currentReports) as Array<[ToolId, SavedToolkitReport]>) {
            const storedReport = merged[toolId];
            if (!storedReport || new Date(currentReport.generatedAt).getTime() >= new Date(storedReport.generatedAt).getTime()) merged[toolId] = currentReport;
          }
          return merged;
        });
        const saved = mapped[selectedTool];
        if (saved) {
          if (selectedTool === "robots" && !hasLocalRobotsDraft && saved.data && typeof saved.data === "object" && "text" in saved.data && typeof saved.data.text === "string") setRobots(saved.data.text);
          if (saved.input?.url && (selectedTool === "page" || selectedTool === "images")) setUrl(saved.input.url);
          if (selectedTool === "page" && saved.input?.keyword) setKeyword(saved.input.keyword);
          if ((selectedTool === "rendering" || selectedTool === "bulk") && saved.input?.urls) setList(saved.input.urls.join("\n"));
        }
      })
      .catch((caught) => { if (active) setError(caught instanceof Error ? caught.message : "Saved technical reports could not be loaded."); })
      .finally(() => { if (active) setRestoring(false); });
    return () => { active = false; };
  }, [domain, initialTool]);

  useEffect(() => {
    if (restoring) return;
    const saved = savedReports[tool];
    if (!saved || tool === "robots" || tool === "logs" || tool === "indexnow") return;
    setResult((currentResult) => currentResult?.tool === tool
      && new Date(currentResult.generatedAt).getTime() === new Date(saved.generatedAt).getTime()
      ? { ...currentResult, stale: !!saved.stale }
      : { tool, data: saved.data, generatedAt: saved.generatedAt, stale: !!saved.stale });
  }, [restoring, savedReports, tool]);

  useEffect(() => {
    if (!browserReady) return;
    try {
      localStorage.setItem(`seo-studio:technical-toolkit:${domain}`, JSON.stringify({ tool, url, keyword, list, robots, agent, path, blocked, blockAi, note, key, failedReruns }));
      if (log) sessionStorage.setItem(`seo-studio:technical-toolkit:log:${domain}`, JSON.stringify(log));
      else sessionStorage.removeItem(`seo-studio:technical-toolkit:log:${domain}`);
    } catch {}
  }, [browserReady, domain, tool, url, keyword, list, robots, agent, path, blocked, blockAi, note, key, log, failedReruns]);

  async function post(body: Record<string, unknown>) {
    setBusy(true); setError(""); setNote("");
    const markPreviousReportStale = () => {
      const failedTool = body.tool;
      if (!isToolId(failedTool) || failedTool === "logs" || failedTool === "indexnow") return;
      failedRerunsRef.current.add(failedTool);
      setFailedReruns([...failedRerunsRef.current]);
      const previous = savedReports[failedTool];
      if (!previous) return;
      setSavedReports((currentReports) => ({ ...currentReports, [failedTool]: { ...previous, stale: true } }));
      setResult((currentResult) => currentResult?.tool === failedTool ? { ...currentResult, stale: true } : currentResult);
    };
    try {
      const response = await fetch(`/api/sites/${encodeURIComponent(domain)}/technical`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setError(data.error || "The tool failed. Please try again."); markPreviousReportStale(); return null; }
      if (isToolId(body.tool) && body.tool !== "logs" && body.tool !== "indexnow") {
        failedRerunsRef.current.delete(body.tool);
        setFailedReruns([...failedRerunsRef.current]);
        const generatedAt = new Date();
        const saved: SavedToolkitReport = {
          tool: body.tool,
          data,
          generatedAt,
          stale: false,
          input: {
            ...(typeof body.url === "string" ? { url: body.url } : {}),
            ...(typeof body.keyword === "string" ? { keyword: body.keyword } : {}),
            ...(Array.isArray(body.urls) ? { urls: body.urls.filter((item): item is string => typeof item === "string") } : {}),
          },
        };
        setSavedReports((current) => ({ ...current, [body.tool as ToolId]: saved }));
        if (body.tool !== "robots") setResult({ tool: body.tool, data, generatedAt, stale: false });
      }
      return data;
    } catch { setError("Could not reach the server."); markPreviousReportStale(); return null; }
    finally { setBusy(false); }
  }
  async function run() {
    await post({ tool, url, keyword, urls: lines() });
  }
  async function readLog(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(""); setLog(null);
    if (file.size > 30 * 1024 * 1024) { setError("Choose a log file under 30 MB."); return; }
    setBusy(true);
    try { setLog(analyseLog(await file.text())); } catch { setError("That file could not be read."); } finally { setBusy(false); }
  }
  const button = (label: string, action: () => void) => <button type="button" disabled={busy} onClick={action}>{busy ? "Working…" : label}</button>;
  const data = result?.tool === tool ? result.data : null;
  const savedReportTools: ToolId[] = ["rendering", "sitemap", "sitemap-generate", "external-links", "bulk", "orphans", "duplicates", "compare", "page", "images"];
  function chooseTool(next: ToolId) {
    setTool(next); setError(""); setNote("");
    const saved = savedReports[next];
    setResult(saved && next !== "robots" && next !== "logs" && next !== "indexnow" ? { tool: next, data: saved.data, generatedAt: saved.generatedAt, stale: !!saved.stale } : null);
    if (saved?.input?.url && (next === "page" || next === "images")) setUrl(saved.input.url);
    if (next === "page" && saved?.input?.keyword) setKeyword(saved.input.keyword);
    if ((next === "rendering" || next === "bulk") && saved?.input?.urls) setList(saved.input.urls.join("\n"));
    if (next === "robots" && saved?.data && typeof saved.data === "object" && "text" in saved.data && typeof saved.data.text === "string") setRobots(saved.data.text);
  }

  return <section className="workspace-panel gin gin-technical-toolkit" aria-label="Technical SEO tools">
    <nav className="gin-tabs is-wrap" aria-label="Choose a tool">{TOOLS.map(([id, label]) => <button type="button" key={id} aria-pressed={tool === id} onClick={() => chooseTool(id)}>{label}</button>)}</nav>
    <h3>{current[1]}</h3><p className="gin-empty">{current[2]}</p>

    {(tool === "page" || tool === "images") && <div className="gin-filters">
      <label className="is-long">Page address<input value={url} onChange={(e) => setUrl(e.target.value)} type="url" /></label>
      {tool === "page" && <label>Target keyword (optional)<input value={keyword} onChange={(e) => setKeyword(e.target.value)} /></label>}
    </div>}
    {(tool === "rendering" || tool === "bulk" || tool === "indexnow") && <textarea className="gin-area" rows={6} value={list} onChange={(e) => setList(e.target.value)} placeholder={`${siteUrl}/page-one\n${siteUrl}/page-two`} aria-label="Addresses, one per line" />}
    {!["robots", "logs", "indexnow"].includes(tool) && <div className="gin-filters">{button("Run", () => void run())}</div>}
    {tool === "duplicates" && <section className="gin-duplicate-guide" aria-labelledby="gin-duplicate-guide-title">
      <h4 id="gin-duplicate-guide-title">How to fix duplicate content</h4>
      <p>Duplicate content is identical or near-identical information available at multiple URLs. Common causes include tracking or filter parameters, alternate URL formats, pagination, and copied pages.</p>
      <p>Similar pages can compete for the same searches and split links between URLs. A match is a review signal, not a Google penalty or an instruction to redirect every page.</p>
      <div className="gin-duplicate-fixes">
        <article><strong>Same purpose, redundant page</strong><span>Combine the strongest material into the URL you want to keep, then 301 redirect the retired URL. Update internal links and your sitemap.</span></article>
        <article><strong>Both URLs must stay available</strong><span>For tracking or filter variants with the same main content, point a canonical tag to the preferred URL. Keep a self-canonical on the preferred page.</span></article>
        <article><strong>Both pages serve different searches</strong><span>Keep both, but replace repeated sections with original examples, details, or advice that make each page useful for its own intent.</span></article>
        <article><strong>Content appears on another site</strong><span>This scan checks your crawled pages only. For authorized syndication, ask the publisher to canonicalize or noindex its copy; request removal of unauthorized copies.</span></article>
      </div>
    </section>}
    {error && <p role="alert" className="gin-error">{error}</p>}
    {restoring && <p role="status" className="gin-empty">Restoring your saved technical toolkit results…</p>}
    {!restoring && !data && savedReportTools.includes(tool) && <p role="status" className="gin-empty">No saved result for this tool yet. Run it once and your result will be here when you return.</p>}
    {data !== null && result?.tool === tool && result.stale && <p role="status" className="gin-empty">The latest run failed. Showing the saved report from {when(result.generatedAt)}; this result may be out of date.</p>}
    {data !== null && result?.tool === tool && !result.stale && <p className="gin-empty">Saved report from {when(result.generatedAt)}.</p>}

    {tool === "robots" && <>
      <textarea className="gin-area" rows={9} value={robots} onChange={(e) => setRobots(e.target.value)} aria-label="robots.txt contents" />
      <div className="gin-filters">{button("Load my robots.txt", () => void post({ tool: "robots" }).then((d: Out<"robotsFile"> | null) => { if (d) { setRobots(d.text); setNote(d.problems.length ? d.problems.join(" ") : "Loaded. No syntax problems found."); } }))}
        <label>Crawler<select value={agent} onChange={(e) => setAgent(e.target.value)}>{["Googlebot", "Bingbot", "GPTBot", "ClaudeBot", "PerplexityBot", "Google-Extended"].map((a) => <option key={a}>{a}</option>)}</select></label>
        <label>Page path<input value={path} onChange={(e) => setPath(e.target.value)} /></label></div>
      {(() => { const test = testRobots(robots, agent, path); return <p role="status">{mark(test.allowed, "Allowed", "Blocked")} {agent} → <code>{path}</code> {test.rule ? `by ${test.rule}` : "(no rule matches)"}</p>; })()}
      <h3>Write a new file</h3>
      <div className="gin-filters"><label className="is-long">Folders to block (space separated)<input value={blocked} onChange={(e) => setBlocked(e.target.value)} placeholder="/admin /cart" /></label><label className="gin-check"><input type="checkbox" checked={blockAi} onChange={(e) => setBlockAi(e.target.checked)} /> Block AI training and answer crawlers</label>
        {button("Create", () => setRobots(buildRobots({ blocked: blocked.split(/\s+/), blockAi, sitemap: `${siteUrl.replace(/\/+$/, "")}/sitemap.xml` })))}{button("Download", () => download("robots.txt", robots))}</div>
    </>}

    {tool === "logs" && <><input type="file" accept=".log,.txt,text/plain" onChange={(e) => void readLog(e)} aria-label="Server access log" />
      {log && <><p className="gin-empty">{log.parsed.toLocaleString("en-IN")} of {log.lines.toLocaleString("en-IN")} lines understood. Bots are identified by their user-agent text, which can be faked.</p>
        <Table head={["Bot", "Visits", "Errors"]} rows={log.bots.map((b) => [b.name, b.hits, b.errors])} empty="No known bot found in this file." />
        <h3>Most crawled paths</h3><Table head={["Path", "Visits"]} rows={log.paths.map((p) => [p.key, p.count])} />
        <h3>Errors bots hit</h3><Table head={["Status and path", "Times"]} rows={log.errors.map((p) => [p.key, p.count])} empty="No errors." /></>}</>}

    {tool === "indexnow" && <>
      <p className="gin-empty">1. Create your key. 2. Upload a text file with that name to your website, containing only the key. 3. Enter changed addresses above and submit.</p>
      <div className="gin-filters">{button("Show my key", () => void post({ tool: "indexnow-key" }).then((d) => { if (d) setKey(d); }))}{button("Submit addresses", () => void post({ tool: "indexnow-submit", urls: lines() }).then((d) => { if (d) setNote(`${d.submitted} address(es) sent to IndexNow.`); }))}</div>
      {key && <p>Key: <code>{key.key}</code><br />File address: <code>{key.fileUrl}</code> {button("Download key file", () => download(`${key.key}.txt`, key.key))}</p>}
    </>}
    {note && <p role="status" className="gin-empty">{note}</p>}

    {data !== null && <Result tool={tool} data={data} />}
  </section>;
}

function Result({ tool, data }: { tool: ToolId; data: unknown }) {
  if (tool === "rendering") { const d = data as Out<"renderingReport">; const label = { missing: "Content missing", check: "Check by hand", ok: "Content present" }; return <div className="gin-result" role="region" aria-label="Technical tool results">
    <p><strong>{d.missing ? `${d.missing} of ${d.checked} pages arrive without their content.` : `No empty pages among the ${d.checked} checked.`}</strong> Pages came from {d.source}.{d.checked < 2 ? " Only one page was checked, so this says little about inner pages." : ""}</p>
    {d.missing > 0 && <p className="gin-empty">Use server-side rendering or static generation so each address returns its own text, title and links. Google can run JavaScript, but it may take longer and can fail, and many other crawlers do not run it.</p>}
    {d.repeated.length > 0 && <><h3>Pages sharing one title</h3><Table head={["Title", "Pages"]} rows={d.repeated.map((r) => [r.title, r.count])} /></>}
    <Table head={["Page", "Result", "Words", "Internal links", "Title", "Main heading"]} rows={d.pages.map((p) => [p.url, <em key="v" className={p.verdict === "ok" ? "is-up" : "is-down"}>{label[p.verdict]}</em>, p.words, p.links, p.title || "—", p.h1 || "—"])} />
    {d.unreadable.length > 0 && <><h3>Could not be read</h3><Table head={["Page", "Status"]} rows={d.unreadable.map((u) => [u.url, u.status ?? "No answer"])} /></>}
  </div>; }
  if (tool === "sitemap") { const d = data as Out<"sitemapReport">; return <div className="gin-result" role="region" aria-label="Technical tool results">
    <p><strong>{d.total}</strong> addresses in {d.files} file(s) at {d.sitemap}.{d.unreadable ? ` ${d.unreadable} file(s) could not be read.` : ""}</p>
    <Table head={["Check", "Found"]} rows={d.problems.map((p) => [p.title, p.count ? <em key="c" className="is-down">{p.count}</em> : mark(true, "None")])} />
    <h3>Status of {d.checked} sampled addresses</h3><Table head={["Address", "Result", "Status"]} rows={d.badUrls.map((b) => [b.url, b.state, b.status ?? "—"])} empty="Every sampled address works." />
    {d.hasCrawl ? <><h3>Indexable pages missing from the sitemap</h3><Table head={["Page"]} rows={d.missingFromSitemap.map((u) => [u])} empty="None." /><h3>In the sitemap but not reached by the last crawl</h3><Table head={["Page"]} rows={d.notCrawled.map((u) => [u])} empty="None." /></> : <p className="gin-empty">Run a site audit to compare the sitemap with your pages.</p>}
  </div>; }
  if (tool === "sitemap-generate") { const d = data as Out<"generateSitemap">; return <div className="gin-result" role="region" aria-label="Technical tool results"><p><strong>{d.count}</strong> pages included. <button type="button" onClick={() => download("sitemap.xml", d.xml)}>Download sitemap.xml</button></p><pre className="gin-pre">{d.xml.slice(0, 3000)}{d.xml.length > 3000 ? "\n…" : ""}</pre></div>; }
  if (tool === "external-links") { const d = data as Out<"externalLinkReport">; return <div className="gin-result" role="region" aria-label="Technical tool results"><p>{d.found} external links found, {d.checked} checked{d.notChecked ? `, ${d.notChecked} not checked` : ""}. “Blocked” means the other site refused an automated visit, so open it yourself.</p><Table head={["Link", "Result", "Status", "Found on"]} rows={d.problems.map((p) => [p.url, p.state, p.status ?? "—", p.on.join(", ")])} empty="Every checked link works." /></div>; }
  if (tool === "bulk") { const d = data as Out<"bulkReport">; return <div className="gin-result" role="region" aria-label="Technical tool results">{d.skipped > 0 && <p>{d.skipped} address(es) were not checked in time.</p>}<Table head={["Address", "Result", "Status", "Ends at"]} rows={d.results.map((r) => [r.url, r.state, r.status ?? "—", r.finalUrl])} /></div>; }
  if (tool === "orphans") { const d = data as Out<"orphanReport">; return <div className="gin-result" role="region" aria-label="Technical tool results"><p>Compared {d.sitemapUrls} sitemap and {d.searchUrls} Search Console addresses with {d.crawledPages} crawled pages. A small crawl limit can make pages look orphaned.</p><Table head={["Page", "Found in", "Crawled"]} rows={d.orphans.map((o) => [o.url, o.foundIn, o.crawled ? "Yes" : "No"])} empty="No orphan pages found." /></div>; }
  if (tool === "duplicates") { const d = data as Out<"duplicateReport">; const pairs = Array.isArray(d.pairs) ? d.pairs : []; const metadataChecked = Array.isArray(d.duplicateTitles) && Array.isArray(d.duplicateDescriptions); const titles = Array.isArray(d.duplicateTitles) ? d.duplicateTitles : []; const descriptions = Array.isArray(d.duplicateDescriptions) ? d.duplicateDescriptions : []; const checked = typeof d.checked === "number" ? d.checked : d.pages; const checkedLabel = typeof d.checked === "number" ? "readable page(s)" : "page URL(s) in the saved report"; const compared = typeof d.compared === "number" ? d.compared : d.pages; const skipped = typeof d.skipped === "number" ? d.skipped : 0; return <div className="gin-result gin-duplicate-results" role="region" aria-label="Duplicate content report">
    <p><strong>{pairs.length} potential duplicate pair(s)</strong> found across {checked} {checkedLabel}; {compared} page(s) had enough text to compare.{skipped ? ` ${skipped} page(s) could not be read.` : ""}</p>
    <p className="gin-empty">Similarity is based on overlapping five-word sequences. It helps prioritize a manual review; it is not Google’s own similarity score.</p>
    {pairs.length ? <div className="gin-duplicate-pairs">{pairs.map((pair) => {
      let parameterVariant = false;
      try {
        const a = new URL(pair.a), b = new URL(pair.b);
        parameterVariant = a.hostname.replace(/^www\./i, "").toLowerCase() === b.hostname.replace(/^www\./i, "").toLowerCase()
          && a.pathname.replace(/\/+$/, "").toLowerCase() === b.pathname.replace(/\/+$/, "").toLowerCase()
          && a.search !== b.search;
      } catch {}
      const recommendation = parameterVariant
        ? "If the query parameters do not change the main content, canonicalize both variants to the clean URL and remove parameter URLs from internal links and the sitemap. Redirect only if the variant should no longer be accessible."
        : pair.similarity >= 85
          ? "Check whether both pages target the same search intent. If they do, merge the best material into the preferred URL and 301 redirect the retired page. If both are needed, add distinct information and rewrite shared sections."
          : "Review the shared sections and search intent before changing either URL. Add unique examples, details, and advice; consolidate only if both pages serve the same purpose.";
      return <article className="gin-duplicate-pair" key={`${pair.a}:${pair.b}`}>
        <div className="gin-duplicate-pair-heading"><strong>{pair.similarity >= 85 ? "High overlap" : "Review overlap"}</strong><span>{pair.similarity}% text overlap</span></div>
        <div className="gin-duplicate-urls"><a href={pair.a} target="_blank" rel="noreferrer">{pair.a}</a><a href={pair.b} target="_blank" rel="noreferrer">{pair.b}</a></div>
        <p><strong>Suggested next step:</strong> {recommendation}</p>
      </article>;
    })}</div> : <p className="gin-duplicate-clear">No similar page pairs were found in the pages checked.</p>}
    <h3>Repeated page titles{metadataChecked ? ` (${titles.length})` : ""}</h3>
    <Table head={["Title", "Pages"]} rows={titles.map((group) => [group.value, group.urls.join(", ")])} empty={metadataChecked ? "No repeated page titles found." : "Run this tool again to check repeated titles."} />
    <h3>Repeated meta descriptions{metadataChecked ? ` (${descriptions.length})` : ""}</h3>
    <Table head={["Description", "Pages"]} rows={descriptions.map((group) => [group.value, group.urls.join(", ")])} empty={metadataChecked ? "No repeated meta descriptions found." : "Run this tool again to check repeated meta descriptions."} />
    <p className="gin-empty">Repeated titles or descriptions are useful to fix, but by themselves they do not prove the page body is duplicate content.</p>
  </div>; }
  if (tool === "compare") { const d = data as Out<"compareReport">; return <div className="gin-result" role="region" aria-label="Technical tool results"><p>{when(d.previous.date)} (score {d.previous.score}) → {when(d.current.date)} (score {d.current.score}). {d.persisting} issue(s) remain.</p>
    <h3>New issues ({d.added.length})</h3><Table head={["Issue", "Page"]} rows={d.added.map((i) => [i.title, i.url])} /><h3>Fixed ({d.fixed.length})</h3><Table head={["Issue", "Page"]} rows={d.fixed.map((i) => [i.title, i.url])} />
    <h3>New pages</h3><Table head={["Page"]} rows={d.newPages.map((u) => [u])} empty="None." /><h3>Pages no longer crawled</h3><Table head={["Page"]} rows={d.missingPages.map((u) => [u])} empty="None." /></div>; }
  if (tool === "images") { const d = data as Out<"imageReport">; return <div className="gin-result" role="region" aria-label="Technical tool results"><p>{d.total} images on the page, {d.checked} checked.</p><Table head={["Image", "Size", "To fix"]} rows={d.images.map((i) => [i.url, i.kilobytes === null ? "Unknown" : `${i.kilobytes} KB`, i.problems.join(", ") || mark(true, "Good")])} /></div>; }
  if (tool === "page") { const d = data as Out<"pageReport">; const r = d.readability; return <div className="gin-result" role="region" aria-label="Technical tool results">
    <h3>Google result preview</h3><div className="gin-serp"><small>{d.url}</small><strong>{cut(d.meta.title || "(no title)", 60)}</strong><p>{cut(d.meta.description || "Google will pick text from the page because there is no description.", 158)}</p></div>
    <p className="gin-empty">Title {d.meta.title.length} characters, description {d.meta.description.length}. Google cuts by width and may rewrite either.</p>
    <h3>Social share preview</h3><div className="gin-serp"><strong>{d.meta.ogTitle || d.meta.title || "(no title)"}</strong><p>{d.meta.ogDescription || d.meta.description || "(no description)"}</p><small>{d.meta.ogImage ? `Image: ${d.meta.ogImage}` : "No share image (og:image) set."}</small></div>
    <h3>Structured data</h3><p className="gin-empty">{d.structured.blocks} block(s), {d.structured.invalid} broken. A basic check of common fields; confirm with Google’s Rich Results Test.</p><Table head={["Type", "Missing required", "Suggested"]} rows={d.structured.items.map((i) => [i.type, i.checked ? i.missing.join(", ") || mark(true, "None") : "Not checked", i.suggested.join(", ") || "—"])} empty="No structured data on this page." />
    <h3>Security headers</h3><div className="gin-score"><RingScore value={d.security.score} suffix="%" label="Security headers" /><span>{d.security.rows.filter((x) => x.ok).length} of {d.security.rows.length} in place</span></div><Table head={["Header", "Result", "How to fix"]} rows={d.security.rows.map((x) => [x.name, mark(x.ok), x.ok ? "—" : x.fix])} />
    <h3>Readability and keyword use</h3>{r ? <><Table head={["Measure", "Value"]} rows={[["Words", r.words], ["Reading ease (English, higher is easier)", r.readingEase], ["Average words per sentence", r.wordsPerSentence], ["Sentences over 25 words", r.longSentences], ...(r.keyword ? [["Keyword uses", r.keyword.uses], ["Keyword density", `${r.keyword.density}%`], ["In first 100 words", r.keyword.inFirst100 ? "Yes" : "No"], ["In page title", d.meta.title.toLowerCase().includes(d.keyword.toLowerCase()) ? "Yes" : "No"], ["In main heading", d.meta.h1.toLowerCase().includes(d.keyword.toLowerCase()) ? "Yes" : "No"]] : [])]} /><p className="gin-empty">Most used words: {r.topWords.map((w) => `${w.word} (${w.count})`).join(", ")}</p></> : <p className="gin-empty">No readable text found.</p>}
  </div>; }
  return null;
}
