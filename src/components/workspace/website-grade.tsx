"use client";

import { useEffect, useState, type FormEvent } from "react";
import { readJson } from "@/lib/read-json";
import type { SiteGrade } from "@/lib/seo/grade-server";
import { BacklinkSummary, KeywordConsistency, OnPageResults, UsabilityResults } from "./website-grade-details";
import { WebsitePreviews } from "./website-previews";
import "./website-grade.css";

const TABS = ["Results", "Recommendations", "Social", "Sub-pages", "Passed checks"] as const;
type Tab = (typeof TABS)[number];
const tone = (score: number) => (score >= 80 ? "good" : score >= 60 ? "ok" : "bad");
const IMPACT = { high: "High priority", medium: "Medium priority", low: "Low priority" } as const;
/** Code the user can paste into their website, with a copy button. */
function Fix({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  return <div className="wg-code"><pre><code>{code}</code></pre><button type="button" onClick={() => { void navigator.clipboard?.writeText(code).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }).catch(() => undefined); }}>{copied ? "Copied" : "Copy"}</button></div>;
}
const path = (url: string) => { try { const value = new URL(url); return value.pathname + value.search; } catch { return url; } };

function Ring({ score, grade, label, size }: { score: number; grade: string; label: string; size: number }) {
  const R = 44, C = 2 * Math.PI * R;
  return <svg className="wg-ring" data-tone={tone(score)} width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={`${label}: grade ${grade}, ${score} out of 100`}>
    <circle cx="50" cy="50" r={R} className="wg-track" />
    <circle cx="50" cy="50" r={R} className="wg-value" strokeDasharray={`${(score / 100) * C} ${C}`} transform="rotate(-90 50 50)" />
    <text x="50" y="59" textAnchor="middle">{grade}</text>
  </svg>;
}

function Radar({ categories }: { categories: SiteGrade["categories"] }) {
  const cx = 160, cy = 130, R = 85;
  const point = (index: number, ratio: number) => {
    const angle = (Math.PI * 2 * index) / categories.length - Math.PI / 2;
    return [cx + Math.cos(angle) * R * ratio, cy + Math.sin(angle) * R * ratio];
  };
  const shape = (ratios: number[]) => ratios.map((ratio, index) => point(index, ratio).join(",")).join(" ");
  return <svg className="wg-radar" viewBox="0 0 320 250" role="img" aria-label={`Scores: ${categories.map((item) => `${item.name} ${item.score}`).join(", ")}`}>
    {[0.25, 0.5, 0.75, 1].map((ring) => <polygon key={ring} className="wg-grid" points={shape(categories.map(() => ring))} />)}
    {categories.map((item, index) => { const [x, y] = point(index, 1); const [tx, ty] = point(index, 1.18); return <g key={item.name}><line className="wg-grid" x1={cx} y1={cy} x2={x} y2={y} /><text x={tx} y={ty + 3} textAnchor={Math.abs(tx - cx) < 10 ? "middle" : tx > cx ? "start" : "end"}>{item.name}</text></g>; })}
    <polygon className="wg-area" points={shape(categories.map((item) => item.score / 100))} />
    {categories.map((item, index) => { const [x, y] = point(index, item.score / 100); return <circle key={item.name} className="wg-dot" cx={x} cy={y} r="3.5"><title>{`${item.name}: ${item.score}`}</title></circle>; })}
  </svg>;
}

export function WebsiteGrade({ initialUrl, publicMode = false, autoRun = false }: { initialUrl: string; publicMode?: boolean; autoRun?: boolean }) {
  const [url, setUrl] = useState(initialUrl);
  const [pages, setPages] = useState(publicMode ? 5 : 10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [report, setReport] = useState<SiteGrade | null>(null);
  const [tab, setTab] = useState<Tab>("Results");
  const [category, setCategory] = useState("");

  async function run(event?: FormEvent) {
    event?.preventDefault();
    setBusy(true); setError("");
    try {
      const response = await fetch(publicMode ? "/api/public/website-grade" : "/api/website-grade", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url, pages }) });
      const data = await readJson(response);
      if (!response.ok) { setReport(null); setError(data.error || "The report could not be created."); }
      else {
        setReport(data as unknown as SiteGrade); setTab("Results"); setCategory("");
        // The public report keeps the address in the link, so it can be reloaded or shared.
        if (publicMode) window.history.replaceState(null, "", `?url=${encodeURIComponent(url)}`);
      }
    } catch { setError("Could not reach the server."); }
    finally { setBusy(false); }
  }
  // A visitor who typed an address on another page gets the report without clicking again.
  useEffect(() => {
    if (!autoRun || !initialUrl) return;
    const timer = setTimeout(() => void run(), 0);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const issues = report?.issues.filter((item) => !category || item.category === category) ?? [];
  const headline = !report ? "" : report.score >= 85 ? "Your website is in good shape" : report.score >= 65 ? "Your website could be better" : "Your website needs work";
  const open = (name: string) => {
    if (publicMode) { document.getElementById(`wg-${name}`)?.scrollIntoView({ behavior: "smooth" }); return; }
    setCategory(name); setTab("Recommendations");
  };
  // The public report is one long page; the workspace keeps its tabs.
  const shows = (name: Tab) => publicMode || tab === name;

  const issueList = (list: SiteGrade["issues"]) => !list.length ? <p className="wg-note">No problems found here.</p> : <div className="wg-issues">{list.map((issue) => <details key={issue.id} className="wg-issue">
    <summary><span className="wg-impact" data-impact={issue.impact}>{IMPACT[issue.impact]}</span><strong>{issue.name}</strong><small>{issue.category} · {issue.checked === 1 ? "whole website" : `${issue.failures.length} of ${issue.checked} pages`}</small></summary>
    <div className="wg-issue-body">
      <p className="wg-why"><b>Why it matters.</b> {issue.why}</p>
      <div><h4>How to fix it</h4><ol>{issue.fix.map((step) => <li key={step}>{step}</li>)}</ol></div>
      <div><h4>Where we found it</h4><ul>{issue.failures.map((failure) => <li key={failure.url}><a href={failure.url} target="_blank" rel="noreferrer">{path(failure.url)}</a><span>{failure.problem}</span>{failure.suggestion && <><small>Suggested code for this page. Check it before you use it.</small><Fix code={failure.suggestion} /></>}</li>)}</ul></div>
    </div>
  </details>)}</div>;

  return <div className="wg">
    <form className="wg-form" onSubmit={run}>
      <label className="wg-url">Website or page address<input value={url} onChange={(event) => setUrl(event.target.value)} placeholder="example.com" required maxLength={2048} /></label>
      {!publicMode && <label>Pages to check<select value={pages} onChange={(event) => setPages(Number(event.target.value))}><option value={1}>This page only</option><option value={5}>Up to 5</option><option value={10}>Up to 10</option><><option value={25}>Up to 25</option><option value={50}>Up to 50</option><option value={100}>Up to 100 (slower)</option></></select></label>}
      <button type="submit" disabled={busy}>{busy ? "Auditing…" : publicMode ? "Audit" : report ? "Check again" : "Check website"}</button>
    </form>
    {error && <p className="wg-error" role="alert">{error}</p>}
    {busy && <p className="wg-note" role="status">Reading the pages. {pages > 25 ? "Large reports can take close to a minute, and stop at the time limit." : "This can take up to a minute."}</p>}
    {!report && !busy && !error && <p className="wg-note">Enter a website to get its grade, the problems found on each page and how to fix them.{publicMode ? " Free, no account needed." : ""}</p>}
    {report && <>
      {!publicMode && <nav className="wg-tabs" aria-label="Report sections">{TABS.map((name) => <button type="button" key={name} aria-pressed={tab === name} onClick={() => { setTab(name); setCategory(""); }}>{name}{name === "Recommendations" ? ` (${report.issues.length})` : name === "Social" ? ` (${report.social.count})` : name === "Sub-pages" ? ` (${report.pages.length})` : ""}</button>)}</nav>}
      <header className="wg-title"><h2>Audit results for {report.domain}</h2><button type="button" onClick={() => window.print()}>Print or save PDF</button></header>
      <p className="wg-note">{report.pages.length} {report.pages.length === 1 ? "page" : "pages"} checked · {report.discovered} found on this website{report.blockedByRobots ? ` · ${report.blockedByRobots} blocked by robots.txt` : ""}{report.stoppedEarly ? " · stopped at the time limit" : ""} · {new Date(report.checkedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</p>
      {publicMode && <nav className="wg-report-nav" aria-label="Jump to report section">{["Results", "Recommendations", "On-page SEO", "Keyword Consistency", "Backlink Summary", "Usability", "GEO", "Links", "Performance", "Social"].map((name) => <a key={name} href={`#wg-${name}`}>{name === "On-page SEO" ? "On-Page SEO" : name}</a>)}</nav>}

      {shows("Results") && <>
        <section className={`wg-hero${publicMode ? " wg-hero-public" : ""}`} id="wg-Results">
          <div className="wg-score-summary"><Ring score={report.score} grade={report.grade} label="Overall" size={publicMode ? 210 : 150} /><h3>{headline}</h3><button type="button" className="wg-count" onClick={() => open("Recommendations")}>Recommended improvements: {report.issues.length}</button></div>
          {publicMode ? <WebsitePreviews key={report.checkedAt} url={report.url} /> : <Radar categories={report.categories} />}
        </section>
        <section className="wg-categories">{report.categories.map((item) => <button type="button" key={item.name} onClick={() => open(item.name)}><Ring score={item.score} grade={item.grade} label={item.name} size={86} /><span>{item.name}</span><small>{report.issues.filter((issue) => issue.category === item.name).length} to fix</small></button>)}</section>
        {report.broken.length > 0 && <div className="wg-broken"><h3>Broken pages</h3><ul>{report.broken.map((item) => <li key={item.url}><a href={item.url} target="_blank" rel="noreferrer">{path(item.url)}</a><span>answered {item.status}. Restore the page, or redirect it and update the links to it.</span></li>)}</ul></div>}
        {!publicMode && <><h3>Fix these first</h3>{issueList(report.issues.slice(0, 5))}</>}
      </>}
      {shows("Recommendations") && <>
        {publicMode ? <h3 id="wg-Recommendations">Recommendations ({report.issues.length}), by category</h3> : <>
          <div className="wg-filters" role="group" aria-label="Category">{["", ...report.categories.map((item) => item.name)].map((name) => <button type="button" key={name || "all"} aria-pressed={category === name} onClick={() => setCategory(name)}>{name || "All"}</button>)}</div>
          {issueList(issues)}
        </>}
      </>}
      {publicMode && <>
        <OnPageResults report={report}>{issueList(report.issues.filter((issue) => issue.category === "On-page SEO"))}</OnPageResults>
        <KeywordConsistency page={report.inspection} />
        <BacklinkSummary />
        <UsabilityResults report={report}>{issueList(report.issues.filter((issue) => issue.category === "Usability"))}</UsabilityResults>
      </>}
      {publicMode && report.categories.filter((item) => item.name !== "On-page SEO" && item.name !== "Usability").map((item) => <section key={item.name} id={`wg-${item.name}`} className="wg-detail-section">
        <h3>{item.name}: {item.grade}</h3>
        {issueList(report.issues.filter((issue) => issue.category === item.name))}
        <ul className="wg-passed">{report.passed.filter((check) => check.category === item.name).map((check) => <li key={check.id}><b>✓</b>{check.name}<small>Passed</small></li>)}</ul>
      </section>)}
      {shows("Social") && <>
        <section className="wg-social-top"><div><b>{report.social.count}</b><span>social {report.social.count === 1 ? "link" : "links"} found</span></div><div><b>{report.social.networks.filter((item) => item.profiles.length).length}/{report.social.networks.length}</b><span>networks linked</span></div><div><b>{report.social.shareTags.filter((item) => item.found).length}/{report.social.shareTags.length}</b><span>share tags set</span></div></section>
        <div className="wg-networks">{report.social.networks.map((item) => <article key={item.name} data-found={item.profiles.length > 0}>
          <header><strong>{item.name}</strong><span>{item.profiles.length ? `${item.profiles.length} linked` : "Not linked"}</span></header>
          {item.profiles.length ? <ul>{item.profiles.map((profile) => <li key={profile.url}><a href={profile.url} target="_blank" rel="noreferrer">{profile.url.replace(/^https?:\/\/(www\.)?/, "")}</a><small>on {profile.pages} {profile.pages === 1 ? "page" : "pages"}</small></li>)}</ul> : <p>No link to a {item.name} page was found on the pages checked.</p>}
        </article>)}</div>
        <h3>Share previews</h3>
        <ul className="wg-passed">{report.social.shareTags.map((item) => <li key={item.name}><b data-ok={item.found}>{item.found ? "✓" : "✗"}</b>{item.name}<small>{item.found ? "Set" : "Missing"}</small></li>)}</ul>
        {report.social.count < 3 && <><h3>How to add your profiles</h3><ol className="wg-steps"><li>Link to each business profile you have from the footer or contact page, using the full web address.</li><li>Also list them in your Organization markup so search engines and AI assistants connect them to your brand.</li></ol><Fix code={'<a href="https://www.facebook.com/yourpage">Facebook</a>\n<a href="https://www.instagram.com/yourpage">Instagram</a>\n<a href="https://www.linkedin.com/company/yourpage">LinkedIn</a>\n\n"sameAs": ["https://www.facebook.com/yourpage", "https://www.instagram.com/yourpage", "https://www.linkedin.com/company/yourpage"]'} /></>}
        {!report.social.sameAs && <p className="wg-note">Your home page does not list these profiles in structured data (<code>sameAs</code>).</p>}
        <p className="wg-note">Counts come from links on the pages checked. We cannot see follower numbers or whether a profile is active.</p>
      </>}
      {shows("Sub-pages") && <div className="wg-issues">{report.pages.map((page) => <details key={page.url} className="wg-issue">
        <summary><span className="wg-grade" data-tone={tone(page.score)}>{page.grade}</span><strong>{path(page.url)}</strong><small>{page.issues.length} to fix · {page.words} words · {page.links} links · {(page.milliseconds / 1000).toFixed(1)}s</small></summary>
        <div className="wg-page">
          <div className="wg-preview"><small>{page.url}</small><b>{page.title || "No title"}</b><p>{page.description || "No meta description"}</p></div>
          {page.issues.length ? <ul>{page.issues.map((item) => <li key={item.id}><span className="wg-impact" data-impact={item.impact}>{item.impact}</span><div><b>{item.name}</b>: {item.problem}<small>{report.issues.find((issue) => issue.id === item.id)?.why}</small>{item.suggestion && <Fix code={item.suggestion} />}<ol className="wg-steps">{report.issues.find((issue) => issue.id === item.id)?.fix.map((step) => <li key={step}>{step}</li>)}</ol></div></li>)}</ul> : <p className="wg-note">No problems found on this page.</p>}
        </div>
      </details>)}</div>}
      {!publicMode && shows("Passed checks") && <ul className="wg-passed">{report.passed.map((item) => <li key={item.id}><b>✓</b>{item.name}<small>{item.category}</small></li>)}</ul>}
      <p className="wg-note">Grades come from the HTML and server replies of the pages checked. They do not run the page in a browser or measure rankings, backlinks or traffic. Use PageSpeed for browser loading speed.</p>
    </>}
  </div>;
}
