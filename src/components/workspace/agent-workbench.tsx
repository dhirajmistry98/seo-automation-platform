"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { PLATFORMS, PLATFORM_GROUPS, platformById, platformSteps } from "@/lib/agent/platforms";
import remarkGfm from "remark-gfm";
import { ArrowUp, Bot, Cpu, FileSearch, FlaskConical, GitPullRequest, Globe, Layers, ListChecks, MessageSquare, Plug, Search, RefreshCw, ShieldAlert, ShieldCheck, Sparkles, TriangleAlert, User, Wand2, Wrench, Zap } from "lucide-react";

type Site = { domain: string; name: string };
type Approval = { id: string; tool: string; args: unknown; estimatedCostUsd?: number; note?: string; state?: "pending" | "running" | "done" | "error"; message?: string };
type Card = { proposalId: string; kind: string; method: string; status: string; url?: string; before?: string; after?: string; rationale?: string; issueRuleId?: string; state?: "working" | "approved" | "applied" | "verified" | "pr" | "error"; message?: string; link?: string };
type Msg = { role: "user" | "assistant"; content: string; tools?: string[]; approvals?: Approval[]; skills?: string[]; failed?: boolean; proposals?: Card[]; connect?: { platform: string | null; recommended: string | null }; rejected?: { url?: string; error: string }[] };
type Skill = { name: string; description: string; origin: "builtin" | "user"; enabled: boolean; license?: string; scripts: string[] };
type Proposal = { proposalId: string; kind: string; method: string; status: string; issueRuleId?: string; rationale: string; target?: { url?: string; postId?: number }; before?: unknown; after?: unknown; instructions?: string; codeVia?: string; pullRequestUrl?: string; failure?: string; verification?: { passed: boolean } };
type RuleRow = { ruleId: string; title: string; severity: string; pages: number };
type Resolution = {
  openIssues: number; wordpressConnected: boolean; githubConnected?: boolean; scriptConnected?: boolean; proposals: Record<string, number>;
  rules: (RuleRow & { fix: string; automatable: boolean; note?: string })[];
  lastRun?: { phase: "running" | "completed" | "failed"; startedAt: string; error?: string; result?: { openBefore: number; openAfter: number; resolvedIssues: number; resolved: { ruleId: string; title: string; before: number; after: number }[]; stillOpen: RuleRow[]; newIssues: RuleRow[] } };
};
type Config = { available: boolean; provider: string; models: { id: string; label: string }[]; defaultModel: string; worker: boolean; siteTestSuites: string[] };

const post = (url: string, body: unknown, method = "POST") => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const show = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value, null, 1));
const TABS = [["chat", "Agent", MessageSquare], ["skills", "Skills", Layers], ["changes", "Changes", GitPullRequest], ["tests", "Site tests", FlaskConical], ["connections", "Connections", Plug]] as const;
const SUGGESTIONS = [
  { icon: Wrench, text: "Resolve all my open SEO issues" },
  { icon: ShieldAlert, text: "Review my open SEO issues and propose fixes" },
  { icon: Search, text: "Find quick-win keywords from Search Console" },
  { icon: FileSearch, text: "Check my schema markup" },
  { icon: Wand2, text: "Write a technical SEO plan for this site" },
];

type Caps = { platform?: { label: string; apply: string } | null; applyMode?: string; issues: { open: number; fixablePages: number; fixableTypes: number; manualPages: number; manualTypes: number; manual: string[] }; sources: { audit: { ready: boolean; pages: number }; searchConsole: { ready: boolean }; analytics: { ready: boolean }; keywords: { ready: boolean; count: number }; wordpress: { ready: boolean; posts: number }; github: { ready: boolean }; script: { ready: boolean } } };

/** What the agent can do for this website right now, from the user's real data and connections. */
function Capabilities({ domain, busy, onAsk, onConnect }: { domain: string; busy: boolean; onAsk: (prompt: string) => void; onConnect: () => void }) {
  const [caps, setCaps] = useState<Caps | null>(null);
  useEffect(() => { if (domain) fetch(`/api/agent/capabilities?domain=${encodeURIComponent(domain)}`).then((r) => (r.ok ? r.json() : null)).then(setCaps).catch(() => undefined); }, [domain]);
  if (!caps) return null;
  const { issues, sources: src } = caps;
  const ask = (prompt: string) => <button type="button" className="ag-btn is-small" disabled={busy} onClick={() => onAsk(prompt)}>{prompt}</button>;
  const source = (label: string, ready: boolean, detail: string) => <li key={label} className={ready ? "is-on" : "is-off"}><span className="ag-chip">{ready ? "Can read" : "Not connected"}</span> <strong>{label}</strong> <span className="ag-muted">{ready ? detail : "connect to let the agent read it"}</span></li>;
  return <div className="ag-caps">
    <div className="workspace-card ag-card ag-stack"><h3>Fix issues</h3>
      <p className="ag-muted">{issues.open ? `${issues.fixablePages} of ${issues.open} open issue pages (${issues.fixableTypes} issue types) can be fixed by the agent. ${issues.manualTypes ? `${issues.manualTypes} types need a person: ${issues.manual.slice(0, 3).join(", ")}.` : ""}` : "No open issues are saved. Run an audit first."}</p>
      {issues.open > 0 && ask("Resolve all my open SEO issues")}
      <p className="ag-muted">{src.wordpress.ready ? "Approved changes go live through your WordPress plugin." : src.github.ready ? "Approved changes open a pull request on GitHub." : src.script.ready ? "Approved titles, descriptions, canonicals, structured data and image alt text go live through the SEO Studio script on your site." : caps.applyMode === "guide" ? `On ${caps.platform?.label}, the agent gives you the exact values and the steps to paste them.` : "To apply fixes without a coding agent, connect WordPress or GitHub, or tell the agent what your site is built with."}{!src.wordpress.ready && !src.github.ready && caps.applyMode !== "guide" && !src.script.ready && <> <button type="button" className="ag-btn is-small" onClick={onConnect}><Plug size={14} aria-hidden="true" />Connect</button></>}</p></div>
    <div className="workspace-card ag-card ag-stack"><h3>Rank for keywords</h3>
      <p className="ag-muted">{src.searchConsole.ready ? "Uses your real Search Console queries, positions and clicks." : "Connect Search Console so it can use your real queries and positions."}{src.keywords.ready ? ` ${src.keywords.count} saved keywords.` : ""}</p>
      <div className="ag-row">{ask("Find quick-win keywords I can rank for")}{ask("Which pages should I improve to rank for my main keywords?")}{ask("Write titles and descriptions for my top keyword pages")}</div></div>
    <div className="workspace-card ag-card ag-stack"><h3>Data the agent can read</h3>
      <ul className="ag-sources">{source("Site audit", src.audit.ready, `${src.audit.pages} pages crawled`)}{source("Search Console", src.searchConsole.ready, "queries, clicks, positions")}{source("Analytics", src.analytics.ready, "traffic, landing pages")}{source("Saved keywords", src.keywords.ready, `${src.keywords.count} keywords`)}{source("WordPress content", src.wordpress.ready, `${src.wordpress.posts} synced pages and posts`)}{source("Code (GitHub)", src.github.ready, "files in your repository")}{source("SEO Studio script", src.script.ready, "installed on your site")}</ul>
      {(!src.searchConsole.ready || !src.wordpress.ready && !src.github.ready) && <button type="button" className="ag-btn is-small" onClick={onConnect}><Plug size={14} aria-hidden="true" />Open Connections</button>}</div>
  </div>;
}

export function AgentWorkbench({ websites, initialDomain, initialTab, scope, initialPrompt = "" }: { websites: Site[]; initialDomain: string; initialTab: string; scope: string; initialPrompt?: string }) {
  const [tab, setTab] = useState(initialTab);
  const [domain, setDomain] = useState(initialDomain);
  const [config, setConfig] = useState<Config | null>(null);
  useEffect(() => { fetch("/api/agent/config").then((r) => r.json()).then(setConfig).catch(() => undefined); }, []);
  return <section className="workspace-section ag">
    <div className="ag-bar">
      <div className="ag-tabs">
        {TABS.map(([id, label, Icon]) => <button key={id} type="button" className={`ag-tab${tab === id ? " is-active" : ""}`} aria-current={tab === id ? "page" : undefined} onClick={() => setTab(id)}><Icon size={15} aria-hidden="true" />{label}</button>)}
      </div>
      <label className="ag-site"><Globe size={15} aria-hidden="true" /><select aria-label="Website" value={domain} onChange={(e) => setDomain(e.target.value)}>{websites.length ? websites.map((s) => <option key={s.domain} value={s.domain}>{s.name}</option>) : <option value="">No websites yet</option>}</select></label>
    </div>
    {config && !config.available && <p role="alert" className="ag-alert is-error"><TriangleAlert size={16} aria-hidden="true" />The AI agent is temporarily unavailable. Please try again later.</p>}
    <div hidden={tab !== "chat"}><Chat key={domain} scope={scope} domain={domain} initialPrompt={initialPrompt} config={config} openChanges={() => setTab("changes")} openConnections={() => setTab("connections")} /></div>
    {tab === "skills" && <Skills />}
    {tab === "changes" && <Changes domain={domain} />}
    {tab === "tests" && <Tests domain={domain} config={config} />}
    {tab === "connections" && <Connections domain={domain} />}
  </section>;
}

/** Plain-language names for what the agent did and what a fix changes, so internal identifiers are never shown. Tools without a label are not shown. */
const TOOL_LABEL: Record<string, string> = { get_seo_recommendations: "Read your SEO issues", get_audit_issues: "Read your SEO issues", get_full_seo_review: "Reviewed your saved SEO data", get_site_data: "Read your saved site data", list_websites: "Checked your websites", propose_changes: "Prepared fixes", propose_change: "Prepared a fix", verify_change: "Checked the live page", list_change_proposals: "Checked pending fixes", get_resolution_status: "Checked fix progress", get_wordpress_status: "Checked your connections", list_wordpress_content: "Looked up your WordPress pages", read_wordpress_post: "Read a WordPress page", find_repo_files: "Searched your code", read_repo_file: "Read a code file", get_search_console_performance: "Read Search Console data", get_search_opportunities: "Looked for ranking opportunities", get_keyword_opportunities: "Looked for keyword opportunities", get_rank_tracker: "Read your rankings", run_site_tests: "Started browser tests", get_seo_skill: "Used an SEO guide" };
const KIND_LABEL: Record<string, string> = { meta_title: "Page title", meta_description: "Meta description", canonical: "Canonical link", robots: "Robots rule", schema: "Structured data", alt_text: "Image alt text", redirect: "Redirect", content: "Page content", heading: "Heading", internal_link: "Internal link", robots_txt: "robots.txt", sitemap: "Sitemap" };

/** Models often put <br> in table cells, which Markdown cannot express: keep a table row on one line and use a newline elsewhere. */
/** Rule ids and tool names are internal: show a readable phrase instead, wherever the model still lets one through. */
const humanize = (text: string) => text
  .replace(/`?\b(?:metadata|technical|internal|headings|hreflang|content|schema|images|links|external)\.([a-z0-9_]+)\b`?/g, (_m, name: string) => name.replace(/_/g, " "))
  .replace(/`?\b(?:get|list|read|find|propose|record|verify|run)_[a-z_]+\b`?/g, (m) => (/propose/.test(m) ? "a fix proposal" : /verify/.test(m) ? "a live check" : /recommend/.test(m) ? "the saved recommendations" : "a data check"));
const plainFields = (text: string) => text.replace(/`?\blatestAudit\.([A-Za-z]+)`?/g, (_m, field: string) => `latest audit ${field.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`)}`).replace(/`?"([A-Za-z]+)"\s*:\s*false`?/g, "$1 is not connected");
const stripEmoji = (text: string) => text.replace(/(?![©®™])[\p{Extended_Pictographic}\u{FE0F}\u{200D}]+ ?/gu, "");
const cleanBreaks = (text: string) => text.split("\n").map((line) => line.replace(/<br\s*\/?>/gi, line.trimStart().startsWith("|") ? " · " : "\n")).join("\n");

/** Renders the agent's Markdown (tables, lists, code). Raw HTML is never rendered; links open in a new tab. */
function Markdown({ children }: { children: string }) {
  return <ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{
    a: ({ href, children: label }) => (href && /^https?:\/\//i.test(href) ? <a href={href} target="_blank" rel="noreferrer noopener">{label}</a> : <span>{label}</span>),
    table: ({ children: rows }) => <div className="ag-table-wrap"><table>{rows}</table></div>,
  }}>{cleanBreaks(plainFields(humanize(stripEmoji(children))))}</ReactMarkdown>;
}

const RULES_SHOWN = 6;
const FIX_LABEL: Record<string, string> = { none: "No fix yet", proposed: "Awaiting approval", approved: "Approved", pr_open: "Pull request open", applied: "Applied", verified: "Verified", failed: "Failed" };
const FIX_TONE: Record<string, string> = { verified: "is-ok", applied: "is-ok", failed: "is-bad", none: "", proposed: "is-accent", approved: "is-accent", pr_open: "is-accent" };
const RESOLVE_ALL = "Resolve all my open SEO issues. Read the recommendations, then create one change proposal for every issue that can be fixed (use the issue rule id). Tell me which ones need a manual fix and why, and what I should approve first.";
const FOLLOW_UPS = [
  { icon: Wrench, label: "Resolve all issues", prompt: RESOLVE_ALL },
  { icon: Wrench, label: "Fix these issues", prompt: "Propose fixes for the issues above. Create one change proposal for each fix so I can review the before and after and approve it." },
  { icon: ListChecks, label: "Step-by-step plan", prompt: "Turn the findings above into a prioritised implementation plan: what to do first, the evidence, the expected impact and how to verify each step." },
  { icon: ShieldCheck, label: "Verify results", prompt: "Verify the changes that were applied on the live site and tell me what passed, what failed and what is still open." },
];

const STORE_LIMITS = { messages: 40, chars: 20_000 };
function loadChat(key: string): Msg[] {
  try {
    const raw = JSON.parse(window.sessionStorage.getItem(key) ?? "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter((m): m is Msg => (m?.role === "user" || m?.role === "assistant") && typeof m.content === "string")
      .map((m) => ({ ...m, approvals: m.approvals?.map((a) => (a.state === "running" ? { ...a, state: "pending" as const } : a)) }));
  } catch { return []; }
}

const CARD_TONE: Record<string, string> = { verified: "is-ok", applied: "is-ok", pr: "is-accent", approved: "is-accent", error: "is-bad" };
const CARD_LABEL: Record<string, string> = { verified: "Live and verified", applied: "Applied", pr: "Pull request opened", approved: "Approved", error: "Needs attention", working: "Working…" };
const pathOf = (url?: string) => { try { const u = new URL(url ?? ""); return `${u.hostname.replace(/^www\./, "")}${u.pathname === "/" ? "" : u.pathname}`; } catch { return url ?? "site-wide"; } };

/** The fixes the agent just recorded. One click applies them to the live WordPress site and checks the page; code fixes are approved for the coding agent. */
function ProposalBatch({ cards, busy, note, githubConnected, onConnect, onApply, onApprove, onReaudit, onOpenChanges }: { cards: Card[]; busy: boolean; note: string; githubConnected: boolean; onConnect: () => void; onApply: (ids: string[]) => void; onApprove: (ids: string[]) => void; onReaudit: () => void; onOpenChanges: () => void }) {
  const idle = (card: Card) => !card.state || card.state === "error";
  const live = (card: Card) => card.method === "wordpress" || card.method === "script";
  const wp = cards.filter((card) => live(card) && idle(card) && card.status === "proposed");
  const code = cards.filter((card) => !live(card) && idle(card) && card.status === "proposed");
  const prs = githubConnected ? code : [];
  const manual = githubConnected ? [] : code;
  const done = cards.filter((card) => card.state === "verified" || card.state === "applied").length;
  return <div className="ag-batch ag-stack">
    <div className="ag-batch-head"><strong>{cards.length} fix{cards.length === 1 ? "" : "es"} ready for your approval</strong>
      <div className="ag-row">
        {wp.length > 0 && <button type="button" className="ag-btn is-primary is-small" disabled={busy} onClick={() => onApply(wp.map((card) => card.proposalId))}><Zap size={14} aria-hidden="true" />Apply all live ({wp.length})</button>}
        {prs.length > 0 && <button type="button" className="ag-btn is-primary is-small" disabled={busy} onClick={() => onApply(prs.map((card) => card.proposalId))}><GitPullRequest size={14} aria-hidden="true" />Open pull requests ({prs.length})</button>}
        {manual.length > 0 && <button type="button" className="ag-btn is-primary is-small" disabled={busy} onClick={onConnect}><Plug size={14} aria-hidden="true" />Connect GitHub to apply code fixes</button>}
        {manual.length > 0 && <button type="button" className="ag-btn is-small" disabled={busy} onClick={() => onApprove(manual.map((card) => card.proposalId))}>Approve for my coding agent ({manual.length})</button>}
        <button type="button" className="ag-btn is-small" onClick={onOpenChanges}>Review in Changes</button>
      </div></div>
    {cards.map((card) => <div key={card.proposalId} className="ag-fix">
      <div className="ag-fix-top"><span className="ag-chip">{KIND_LABEL[card.kind] ?? "Change"}</span><span className="ag-fix-url">{pathOf(card.url)}</span>
        {card.state ? <span className={`ag-chip ${CARD_TONE[card.state] ?? ""}`}>{CARD_LABEL[card.state]}</span> : <span className="ag-chip is-accent">{card.method === "wordpress" ? "WordPress · live" : card.method === "script" ? "SEO Studio script · live" : githubConnected ? "Code · pull request" : "Code change"}</span>}</div>
      <div className="ag-fix-diff">{card.before ? <div><small>Before</small><span>{card.before}</span></div> : null}<div><small>After</small><span>{card.after}</span></div></div>
      {card.rationale && <p className="ag-muted" style={{ margin: 0 }}>{card.rationale}</p>}
      {card.message && <p className={card.state === "error" ? "ag-alert is-error" : "ag-note"} role={card.state === "error" ? "alert" : undefined} style={{ margin: 0 }}>{card.message}{card.link && <> <a href={card.link} target="_blank" rel="noreferrer noopener">View pull request</a></>}</p>}
      {idle(card) && card.status === "proposed" && <div className="ag-actions" style={{ marginTop: 0 }}>{live(card)
        ? <button type="button" className="ag-btn is-primary is-small" disabled={busy} onClick={() => onApply([card.proposalId])}><Zap size={14} aria-hidden="true" />Apply live</button>
        : githubConnected
          ? <button type="button" className="ag-btn is-primary is-small" disabled={busy} onClick={() => onApply([card.proposalId])}><GitPullRequest size={14} aria-hidden="true" />Open pull request</button>
          : <button type="button" className="ag-btn is-small" disabled={busy} onClick={onConnect}><Plug size={14} aria-hidden="true" />Connect GitHub to apply</button>}</div>}
    </div>)}
    {(done > 0 || cards.some((card) => card.state === "pr")) && <div className="ag-actions" style={{ marginTop: 0 }}><button type="button" className="ag-btn is-small" onClick={onReaudit}><RefreshCw size={14} aria-hidden="true" />Re-audit to confirm</button>{note && <span className="ag-muted">{note}</span>}</div>}
  </div>;
}

const CONNECT_CHOICES = [
  { id: "github", title: "Code on GitHub", who: "Next.js, React, static HTML or any other code", how: "The agent edits your files on a new branch and opens a pull request. It goes live when you merge.", button: "Connect GitHub" },
  { id: "wordpress", title: "WordPress", who: "WordPress and WooCommerce sites", how: "Install the SEO Studio plugin. Approved fixes are applied to your pages and can be rolled back.", button: "Set up WordPress" },
  { id: "script", title: "SEO Studio script", who: "Shopify, Wix, Webflow, Squarespace or any other site", how: "Paste one line into your site. Titles, descriptions, schema and image alt text are applied through it.", button: "Get the script" },
];

/** Shown when a fix is asked for and nothing can apply it yet: the option that fits this website comes first. */
function ConnectChoices({ domain, recommended, busy, onConnect, onManual }: { domain: string; recommended: string | null; busy: boolean; onConnect: () => void; onManual: () => void }) {
  const [opening, setOpening] = useState(false);
  async function connect(id: string) {
    if (id === "github") {
      setOpening(true);
      // With the GitHub App set up this goes straight to GitHub; otherwise the Connections tab offers the access token.
      const res = await post("/api/agent/github/app/start", { domain }).catch(() => null); const data = res?.ok ? await res.json().catch(() => ({})) : {};
      if (typeof data.url === "string" && data.url.startsWith("https://github.com/")) { window.location.assign(data.url); return; }
      setOpening(false);
    }
    onConnect();
  }
  const choices = [...CONNECT_CHOICES].sort((a, b) => Number(b.id === recommended) - Number(a.id === recommended));
  return <div className="ag-connect">
    {choices.map((choice) => <div key={choice.id} className={`workspace-card ag-card ag-stack${choice.id === recommended ? " is-recommended" : ""}`}>
      <header><h3>{choice.title}</h3>{choice.id === recommended && <span className="ag-chip is-accent">Recommended for your site</span>}</header>
      <p className="ag-muted" style={{ margin: 0 }}>{choice.who}. {choice.how}</p>
      <div className="ag-actions"><button type="button" className={`ag-btn is-small${choice.id === recommended ? " is-primary" : ""}`} disabled={opening} onClick={() => void connect(choice.id)}>{choice.button}</button></div>
    </div>)}
    <button type="button" className="ag-btn is-small" style={{ justifySelf: "start" }} disabled={busy} onClick={onManual}>No connection: just show me the fixes to apply myself</button>
  </div>;
}

function Chat({ scope, domain, config, openChanges, openConnections, initialPrompt = "" }: { scope: string; domain: string; config: Config | null; openChanges: () => void; openConnections: () => void; initialPrompt?: string }) {
  const [githubConnected, setGithubConnected] = useState(false);
  useEffect(() => { if (domain) fetch(`/api/agent/github?domain=${encodeURIComponent(domain)}`).then((r) => (r.ok ? r.json() : null)).then((d) => setGithubConnected(Boolean(d?.github?.connected))).catch(() => undefined); }, [domain]);
  const storeKey = `seo-agent-chat:${scope}:${domain}`;
  const [messages, setMessages] = useState<Msg[]>([]);
  const [restored, setRestored] = useState(false);
  const [input, setInput] = useState(initialPrompt);
  const [busy, setBusy] = useState(false);
  const [model, setModel] = useState("");
  const end = useRef<HTMLDivElement>(null);
  // sessionStorage does not exist during server rendering, so the saved chat can only be read after mount.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setMessages(loadChat(storeKey)); setRestored(true); }, [storeKey]);
  // Saved when a reply is complete (not on every streamed token), so a refresh or a visit to another page keeps the conversation.
  useEffect(() => {
    if (!restored || busy) return;
    try {
      if (!messages.length) window.sessionStorage.removeItem(storeKey);
      else window.sessionStorage.setItem(storeKey, JSON.stringify(messages.slice(-STORE_LIMITS.messages).map((m) => ({ ...m, content: m.content.slice(0, STORE_LIMITS.chars) }))));
    } catch { /* storage full or blocked: the chat still works for this visit */ }
  }, [messages, busy, restored, storeKey]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages]);

  const update = (fn: (last: Msg) => Msg) => setMessages((all) => [...all.slice(0, -1), fn(all[all.length - 1])]);
  async function send(text?: string) {
    const message = (text ?? input).trim();
    if (!message || busy) return;
    const history = messages.map(({ role, content }) => ({ role, content })).filter((m) => m.content);
    setMessages((all) => [...all, { role: "user", content: message }, { role: "assistant", content: "", tools: [], approvals: [] }]);
    setInput(""); setBusy(true);
    try {
      const res = await post("/api/agent/chat", { message, domain, history, model: model || undefined });
      if (!res.ok || !res.body) { const e = await res.json().catch(() => ({})); update((m) => ({ ...m, failed: true, content: e.error || "The agent is unavailable." })); return; }
      const reader = res.body.getReader(); const decoder = new TextDecoder(); let buffer = "";
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n"); buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "start") update((m) => ({ ...m, skills: ev.skills }));
          else if (ev.type === "text") update((m) => ({ ...m, content: m.content + ev.text }));
          else if (ev.type === "tool") update((m) => ({ ...m, tools: [...(m.tools ?? []), ev.name] }));
          else if (ev.type === "proposals") update((m) => ({ ...m, proposals: [...(m.proposals ?? []), ...(ev.items as Card[]).filter((item) => !m.proposals?.some((have) => have.proposalId === item.proposalId))] }));
          else if (ev.type === "connect") update((m) => ({ ...m, connect: { platform: ev.platform as string | null, recommended: ev.recommended as string | null } }));
          else if (ev.type === "rejected") update((m) => ({ ...m, rejected: [...(m.rejected ?? []), ...(ev.items as { url?: string; error: string }[])] }));
          else if (ev.type === "approval") update((m) => ({ ...m, approvals: [...(m.approvals ?? []), { ...ev, state: "pending" }] }));
          else if (ev.type === "error") update((m) => ({ ...m, failed: true, content: `${m.content}\n${ev.message}`.trim() }));
        }
      }
    } catch { update((m) => ({ ...m, failed: true, content: m.content || "The connection was interrupted." })); }
    finally { setBusy(false); }
  }
  const patchCards = (mi: number, ids: string[], patch: Partial<Card>) => setMessages((all) => all.map((m, i) => (i === mi ? { ...m, proposals: m.proposals?.map((card) => (ids.includes(card.proposalId) ? { ...card, ...patch } : card)) } : m)));
  /** One click from the user: approve, apply to WordPress, then check the live page. Nothing here is available to the model. */
  async function applyLive(mi: number, ids: string[]) {
    if (!ids.length) return;
    patchCards(mi, ids, { state: "working", message: undefined });
    const approved = await post("/api/agent/resolution", { domain, action: "approve", ids }).then((r) => r.json()).catch(() => ({ error: "The connection was interrupted." }));
    if (approved.error) { patchCards(mi, ids, { state: "error", message: approved.error }); return; }
    const okIds: string[] = [];
    for (const r of approved.results as { id: string; ok: boolean; error?: string }[]) { if (r.ok) okIds.push(r.id); else patchCards(mi, [r.id], { state: "error", message: r.error }); }
    if (!okIds.length) return;
    const applied = await post("/api/agent/resolution", { domain, action: "apply", ids: okIds }).then((r) => r.json()).catch(() => ({ error: "The connection was interrupted." }));
    if (applied.error) { patchCards(mi, okIds, { state: "approved", message: applied.error }); return; }
    for (const r of applied.results as { id: string; ok: boolean; verified?: boolean; error?: string; pullRequestUrl?: string }[]) {
      if (!r.ok) patchCards(mi, [r.id], { state: "error", message: r.error });
      else if (r.pullRequestUrl) patchCards(mi, [r.id], { state: "pr", message: "Pull request opened. It goes live when you merge it.", link: r.pullRequestUrl });
      else patchCards(mi, [r.id], r.verified ? { state: "verified", message: "Applied and confirmed on the live page." } : { state: "applied", message: "Applied. The live page does not show it yet (a cache may need clearing). Re-audit to confirm." });
    }
  }
  async function approveOnly(mi: number, ids: string[]) {
    patchCards(mi, ids, { state: "working", message: undefined });
    const out = await post("/api/agent/resolution", { domain, action: "approve", ids }).then((r) => r.json()).catch(() => ({ error: "The connection was interrupted." }));
    if (out.error) { patchCards(mi, ids, { state: "error", message: out.error }); return; }
    for (const r of out.results as { id: string; ok: boolean; error?: string }[]) patchCards(mi, [r.id], r.ok ? { state: "approved", message: "Approved. Your coding agent can now implement it." } : { state: "error", message: r.error });
  }
  const [reaudit, setReaudit] = useState("");
  async function startReaudit() {
    setReaudit("Starting…");
    const res = await post("/api/agent/resolution", { domain, action: "reaudit" }); const d = await res.json().catch(() => ({}));
    setReaudit(res.ok ? "Re-audit started. Follow the result in the Changes tab." : d.error ?? "Could not start the re-audit.");
  }
  async function approve(mi: number, id: string) {
    const set = (patch: Partial<Approval>) => setMessages((all) => all.map((m, i) => i === mi ? { ...m, approvals: m.approvals?.map((a) => a.id === id ? { ...a, ...patch } : a) } : m));
    set({ state: "running" });
    const res = await post(`/api/agent/approvals/${id}`, {});
    const data = await res.json().catch(() => ({}));
    set(res.ok ? { state: "done", message: "Approved and completed." } : { state: "error", message: data.error || "Failed." });
  }
  return <div className="ag-chat">
    <div className="ag-thread" aria-live="polite">
      {!messages.length && <div className="ag-empty">
        <span className="ag-empty-icon"><Sparkles size={22} aria-hidden="true" /></span>
        <h2>Ask your SEO agent</h2>
        <p>It reads your saved SEO data, picks the right skills and proposes changes. Nothing is published until you approve it.</p>
        <Capabilities domain={domain} busy={busy} onAsk={(prompt) => void send(prompt === "Resolve all my open SEO issues" ? RESOLVE_ALL : prompt)} onConnect={openConnections} />
        <div className="ag-suggest">{SUGGESTIONS.map(({ icon: Icon, text }) => <button key={text} type="button" disabled={busy || !domain} onClick={() => void send(text === "Resolve all my open SEO issues" ? RESOLVE_ALL : text)}><Icon size={16} aria-hidden="true" />{text}</button>)}</div>
      </div>}
      {messages.map((m, i) => <div key={i} className={`ag-msg ${m.role === "user" ? "is-user" : "is-assistant"}`}>
        <span className="ag-avatar" aria-hidden="true">{m.role === "user" ? <User size={16} /> : <Bot size={16} />}</span>
        <div className="ag-msg-body">
          <span className="sr-only">{m.role === "user" ? "You" : "Agent"}</span>
          {m.skills?.length ? <div className="ag-meta">{m.skills.map((name) => <span key={name} className="ag-chip is-accent"><Layers size={11} aria-hidden="true" />{name}</span>)}</div> : null}
          {(m.content || (busy && i === messages.length - 1)) && <div className={`ag-bubble${m.role === "assistant" && m.content ? " ag-md" : ""}`}>{!m.content ? <span className="ag-typing" role="status">Working<i /><i /><i /></span> : m.role === "assistant" ? <Markdown>{m.content}</Markdown> : m.content}</div>}
          {m.tools?.some((name) => TOOL_LABEL[name]) ? <div className="ag-meta" aria-label="Tools used">{[...new Set(m.tools.map((name) => TOOL_LABEL[name]).filter(Boolean))].map((label) => <span key={label} className="ag-chip"><Cpu size={11} aria-hidden="true" />{label}</span>)}</div> : null}
          {i === messages.length - 1 && m.role === "assistant" && m.content && !m.failed && !busy && <div className="ag-follow" aria-label="Next steps">
            {m.tools?.includes("propose_change") && <button type="button" className="ag-btn is-primary is-small" onClick={openChanges}><GitPullRequest size={14} aria-hidden="true" />Review changes</button>}
            {FOLLOW_UPS.map(({ icon: Icon, label, prompt }) => <button key={label} type="button" className="ag-btn is-small" disabled={!domain} onClick={() => void send(prompt)}><Icon size={14} aria-hidden="true" />{label}</button>)}
          </div>}
          {m.proposals?.length ? <ProposalBatch cards={m.proposals} busy={busy} note={reaudit} githubConnected={githubConnected} onConnect={openConnections} onApply={(ids) => void applyLive(i, ids)} onApprove={(ids) => void approveOnly(i, ids)} onReaudit={() => void startReaudit()} onOpenChanges={openChanges} /> : null}
          {m.connect ? <ConnectChoices domain={domain} recommended={m.connect.recommended} busy={busy} onConnect={openConnections} onManual={() => void send("Resolve all my open SEO issues. I will apply them myself: give me the values and steps.")} /> : null}
          {m.rejected?.length ? <div className="ag-alert is-error ag-stack" role="alert"><strong>{m.rejected.length} fix{m.rejected.length === 1 ? "" : "es"} could not be recorded</strong>
            <ul style={{ margin: 0, paddingLeft: 18 }}>{m.rejected.slice(0, 6).map((item, n) => <li key={n}>{item.url ? <code>{pathOf(item.url)}</code> : null} {item.error}</li>)}</ul>
            {m.rejected.some((item) => /connect|synced|plugin|GitHub/i.test(item.error)) && <div className="ag-actions" style={{ marginTop: 0 }}><button type="button" className="ag-btn is-primary is-small" onClick={openConnections}><Plug size={14} aria-hidden="true" />Open Connections</button></div>}
          </div> : null}
          {m.approvals?.map((a) => <div key={a.id} className="workspace-card ag-card ag-approval">
            <strong>Approval needed: {a.tool}</strong>
            <pre className="ag-pre">{show(a.args)}</pre>
            {a.estimatedCostUsd ? <p className="ag-muted">Estimated provider cost: ${a.estimatedCostUsd.toFixed(3)} (an estimate)</p> : null}
            {a.note ? <p className="ag-muted">{a.note}</p> : null}
            <div className="ag-actions">
              {a.state === "pending" && <button type="button" className="ag-btn is-primary is-small" onClick={() => approve(i, a.id)}>Approve and run</button>}
              {a.state === "running" && <span className="ag-chip">Running…</span>}{a.message && <span className={`ag-chip ${a.state === "error" ? "is-bad" : "is-ok"}`}>{a.message}</span>}
            </div>
          </div>)}
        </div>
      </div>)}
      <div ref={end} />
    </div>
    <form className="ag-composer" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <textarea aria-label="Message" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} rows={2} maxLength={4000} placeholder="Ask about your website…" />{input.length > 3500 && <span className="ag-muted" role="status" style={{ fontSize: 12 }}>{input.length} / 4000 characters. Longer messages are not accepted.</span>}
      <div className="ag-composer-row">
        {config ? <label className="ag-model"><Cpu size={14} aria-hidden="true" /><select aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)}><option value="">Default ({config.defaultModel})</option>{config.models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select></label> : <span />}
        <div className="ag-row" style={{ alignItems: "center" }}>{messages.length > 0 && <button type="button" className="ag-btn is-small" disabled={busy} onClick={() => setMessages([])}>New chat</button>}<small>Enter to send · Shift+Enter for a new line</small><button className="ag-btn is-primary" disabled={busy || !input.trim() || !domain}>{busy ? "Working…" : <>Send<ArrowUp size={15} aria-hidden="true" /></>}</button></div>
      </div>
    </form>
  </div>;
}

const ANTHROPIC_SKILLS = "https://github.com/anthropics/skills";
const RECOMMENDED_SKILLS = [
  { label: "All Anthropic skills", url: ANTHROPIC_SKILLS },
  { label: "PDF", url: `${ANTHROPIC_SKILLS}/tree/main/skills/pdf` },
  { label: "Word (DOCX)", url: `${ANTHROPIC_SKILLS}/tree/main/skills/docx` },
  { label: "Excel (XLSX)", url: `${ANTHROPIC_SKILLS}/tree/main/skills/xlsx` },
  { label: "PowerPoint (PPTX)", url: `${ANTHROPIC_SKILLS}/tree/main/skills/pptx` },
  { label: "Frontend design", url: `${ANTHROPIC_SKILLS}/tree/main/skills/frontend-design` },
  { label: "Web app testing", url: `${ANTHROPIC_SKILLS}/tree/main/skills/webapp-testing` },
];

function Skills() {
  const [skills, setSkills] = useState<Skill[]>([]);
  const [url, setUrl] = useState("https://github.com/anthropics/skills");
  const [name, setName] = useState(""); const [description, setDescription] = useState(""); const [body, setBody] = useState("");
  const [note, setNote] = useState("");
  const load = useCallback(() => fetch("/api/agent/skills").then((r) => r.json()).then((d) => setSkills(d.skills ?? [])), []);
  useEffect(() => { void load(); }, [load]);
  async function importUrl(target = url) {
    setNote("Importing…");
    const res = await post("/api/agent/skills", { url: target }); const d = await res.json();
    setNote(res.ok ? `Imported ${d.imported.length} skill(s). ${d.rejected?.length ? `Skipped ${d.rejected.length}: ${d.rejected.map((r: { path: string; reasons: string[] }) => `${r.path} (${r.reasons[0]})`).join("; ")}` : ""}` : d.error);
    void load();
  }
  async function create() {
    const content = `---\nname: ${name}\ndescription: ${JSON.stringify(description)}\n---\n\n${body}\n`;
    const res = await post("/api/agent/skills", { files: [{ path: "SKILL.md", content }] }); const d = await res.json();
    setNote(res.ok ? `Created ${d.saved}.` : d.error); if (res.ok) { setName(""); setDescription(""); setBody(""); } void load();
  }
  const toggle = async (s: Skill) => { await post(`/api/agent/skills/${s.name}`, { enabled: !s.enabled }, "PATCH"); void load(); };
  const remove = async (s: Skill) => { await fetch(`/api/agent/skills/${s.name}`, { method: "DELETE", headers: { "Content-Type": "application/json" } }); void load(); };
  return <div className="ag-stack" style={{ gap: 16 }}>
    <p className="ag-lead">Skills teach the agent how to do a job: SEO audits, schema, reports, PDF, Word, Excel and more. The agent picks the right ones for each request.</p>
    <div className="ag-card ag-stack">
      <h3>Import skills from GitHub</h3>
      <div className="ag-row"><input className="ag-input" aria-label="GitHub URL" value={url} onChange={(e) => setUrl(e.target.value)} /><button type="button" className="ag-btn is-primary" onClick={() => void importUrl()}>Import</button></div>
      <div className="ag-row" aria-label="Recommended skills">{RECOMMENDED_SKILLS.map((item) => <button key={item.label} type="button" className="ag-btn is-small" onClick={() => { setUrl(item.url); void importUrl(item.url); }}>{item.label}</button>)}</div>
      <p className="ag-muted" style={{ margin: 0 }}>Only public github.com repositories. Skills with no recognised permissive licence (Apache-2.0, MIT, BSD, ISC, CC0) are skipped. Scripts only ever run in the isolated worker.</p>
    </div>
    <details className="ag-card ag-panel"><summary>Create a custom skill</summary><div className="ag-stack" style={{ marginTop: 12 }}>
      <input className="ag-input" aria-label="Skill name" placeholder="my-skill-name" value={name} onChange={(e) => setName(e.target.value)} />
      <input className="ag-input" aria-label="Description" placeholder="What it does and when to use it" value={description} onChange={(e) => setDescription(e.target.value)} />
      <textarea className="ag-input" aria-label="Instructions" rows={6} placeholder="Instructions (Markdown)" value={body} onChange={(e) => setBody(e.target.value)} />
      <button type="button" className="ag-btn is-primary" style={{ justifySelf: "start" }} onClick={create} disabled={!name || !description || !body}>Create skill</button>
    </div></details>
    {note && <p role="status" className="ag-note">{note}</p>}
    <div className="ag-grid">{skills.map((s) => <div key={s.name} className={`workspace-card ag-card ag-skill${s.enabled ? "" : " is-off"}`}>
      <header><h3>{s.name}</h3><span className={`ag-chip${s.origin === "builtin" ? " is-accent" : ""}`}>{s.origin === "builtin" ? "built-in" : "yours"}</span></header>
      <p>{s.description}</p>
      <div className="ag-meta">{s.license && s.license !== "unspecified" ? <span className="ag-chip">{s.license}</span> : null}{s.scripts.length ? <span className="ag-chip">{s.scripts.length} script(s)</span> : null}{!s.enabled ? <span className="ag-chip is-bad">disabled</span> : null}</div>
      <div className="ag-actions">
        <button type="button" className="ag-btn is-small" onClick={() => toggle(s)}>{s.enabled ? "Disable" : "Enable"}</button>
        {s.origin === "user" && <button type="button" className="ag-btn is-small is-danger" onClick={() => remove(s)}>Delete</button>}
      </div>
    </div>)}</div>
  </div>;
}

function ResolutionPanel({ domain, selected, approvedCount, onChanged }: { domain: string; selected: string[]; approvedCount: number; onChanged: () => void }) {
  const [data, setData] = useState<Resolution | null>(null);
  const [working, setWorking] = useState("");
  const [note, setNote] = useState("");
  const [allRules, setAllRules] = useState(false);
  const load = useCallback(() => (domain ? fetch(`/api/agent/resolution?domain=${encodeURIComponent(domain)}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setData(d); }).catch(() => undefined) : Promise.resolve()), [domain]);
  useEffect(() => { void load(); }, [load, approvedCount, selected.length]);
  const running = data?.lastRun?.phase === "running";
  useEffect(() => { if (!running) return; const timer = setInterval(() => { void load(); onChanged(); }, 5000); return () => clearInterval(timer); }, [running, load, onChanged]);

  async function run(action: "approve" | "apply" | "reaudit", ids?: string[]) {
    setWorking(action); setNote("");
    const res = await post("/api/agent/resolution", { domain, action, ids }); const d = await res.json().catch(() => ({}));
    if (!res.ok) setNote(d.error ?? "The action failed.");
    else if (action === "approve") { const ok = d.results.filter((r: { ok: boolean }) => r.ok).length; setNote(`Approved ${ok} of ${d.results.length}.${d.results.some((r: { ok: boolean }) => !r.ok) ? ` ${d.results.find((r: { ok: boolean; error?: string }) => !r.ok)?.error ?? ""}` : ""}`); }
    else if (action === "apply") { const applied = d.results.filter((r: { ok: boolean }) => r.ok); const failed = d.results.filter((r: { ok: boolean }) => !r.ok); const prs = applied.filter((r: { pullRequestUrl?: string }) => r.pullRequestUrl).length; setNote(`${applied.length - prs ? `Applied ${applied.length - prs}, verified on the live page ${applied.filter((r: { verified?: boolean }) => r.verified).length}.` : ""}${prs ? ` Opened ${prs} pull request${prs === 1 ? "" : "s"}: merge ${prs === 1 ? "it" : "them"} to publish.` : ""}${failed.length ? ` ${failed.length} failed: ${failed[0].error}` : ""}${applied.length ? " Run a re-audit to confirm the issues are gone." : ""}`); }
    else setNote(d.started ? "Re-audit started. Results appear here when it finishes." : "A re-audit is already running.");
    setWorking(""); await load(); onChanged();
  }
  if (!data) return null;
  const counts = data.proposals;
  const fixes = (counts.proposed ?? 0) + (counts.approved ?? 0) + (counts.pr_open ?? 0) + (counts.applied ?? 0) + (counts.verified ?? 0) + (counts.failed ?? 0);
  const done = (counts.applied ?? 0) + (counts.verified ?? 0);
  const result = data.lastRun?.phase === "completed" ? data.lastRun.result : undefined;
  return <div className="workspace-card ag-card ag-resolution ag-stack">
    <header><div><h3>Issue resolution</h3><p className="ag-muted" style={{ margin: "2px 0 0" }}>An issue counts as resolved only when a new audit no longer finds it.</p></div></header>
    <div className="ag-stats">
      <div><strong>{data.openIssues}</strong><span>Open issues</span></div>
      <div><strong>{counts.proposed ?? 0}</strong><span>Awaiting approval</span></div>
      <div><strong>{counts.approved ?? 0}</strong><span>Ready to apply</span></div>
      <div><strong>{done}</strong><span>Applied</span></div>
      <div><strong>{counts.verified ?? 0}</strong><span>Verified</span></div>
    </div>
    {fixes > 0 && <div className="ag-progress" role="progressbar" aria-label="Fixes applied" aria-valuemin={0} aria-valuemax={fixes} aria-valuenow={done}><span style={{ width: `${Math.round((done / fixes) * 100)}%` }} /></div>}
    <div className="ag-actions" style={{ marginTop: 0 }}>
      <button type="button" className="ag-btn is-primary" disabled={!selected.length || !!working} onClick={() => run("approve", selected)}>Approve selected ({selected.length})</button>
      <button type="button" className="ag-btn is-primary" disabled={!approvedCount || !!working || !(data.wordpressConnected || data.githubConnected || data.scriptConnected)} onClick={() => run("apply")} title={data.wordpressConnected || data.githubConnected || data.scriptConnected ? undefined : "Connect WordPress or GitHub, or add the SEO Studio script (Connections tab), to apply changes from SEO Studio."}>Apply approved ({approvedCount})</button>
      <button type="button" className="ag-btn" disabled={!!working || running} onClick={() => run("reaudit")}><RefreshCw size={14} aria-hidden="true" />{running ? "Re-audit running…" : "Re-audit now"}</button>
    </div>
    {!data.wordpressConnected && !data.githubConnected && !data.scriptConnected && <p className="ag-muted" style={{ margin: 0 }}>Nothing is connected for applying fixes yet. Open the <strong>Connections</strong> tab to connect WordPress (fixes go live after you approve them), GitHub (SEO Studio opens a pull request you merge), or add the SEO Studio script, which works on any website. Until then, approved fixes wait for your coding agent.</p>}
    {!data.wordpressConnected && data.githubConnected && <p className="ag-muted" style={{ margin: 0 }}>GitHub is connected: approved code fixes open pull requests. They go live when you merge them; re-audit after your deploy.</p>}
    {note && <p role="status" className="ag-note">{note}</p>}
    {data.lastRun?.phase === "failed" && <p role="alert" className="ag-alert is-error">The last re-audit failed: {data.lastRun.error}</p>}
    {result && <div className="ag-result" aria-live="polite">
      <strong>{result.resolvedIssues > 0 ? `Resolved ${result.resolvedIssues} issue${result.resolvedIssues === 1 ? "" : "s"}` : "No issues resolved yet"} · {result.openAfter} still open (was {result.openBefore})</strong>
      {result.resolved.length > 0 && <ul>{result.resolved.map((r) => <li key={r.ruleId}><span className="ag-chip is-ok">fixed</span> {r.title}: {r.before} → {r.after} page{r.after === 1 ? "" : "s"}</li>)}</ul>}
      {result.newIssues.length > 0 && <details className="ag-more"><summary>{result.newIssues.length} issue type{result.newIssues.length === 1 ? "" : "s"} found by this audit that were not open before</summary><ul>{result.newIssues.map((r) => <li key={r.ruleId}><span className="ag-chip is-bad">new</span> {r.title} ({r.pages})</li>)}</ul></details>}
    </div>}
    {data.rules.length > 0 && <div className="ag-rules">{(allRules ? data.rules : data.rules.slice(0, RULES_SHOWN)).map((r) => <div key={r.ruleId} className="ag-rule">
      <span className={`ag-chip ${r.severity === "critical" ? "is-bad" : ""}`}>{r.severity}</span>
      <div><strong>{r.title}</strong><small>{r.pages} page{r.pages === 1 ? "" : "s"}{r.note ? ` · ${r.note}` : ""}</small></div>
      <span className={`ag-chip ${r.fix === "none" && !r.automatable ? "" : FIX_TONE[r.fix]}`}>{r.fix === "none" && !r.automatable ? "Manual" : FIX_LABEL[r.fix] ?? r.fix}</span>
    </div>)}{data.rules.length > RULES_SHOWN && <button type="button" className="ag-rules-toggle" onClick={() => setAllRules((value) => !value)}>{allRules ? "Show fewer" : `Show all ${data.rules.length} issue types`}</button>}</div>}
  </div>;
}

function Changes({ domain }: { domain: string }) {
  const [items, setItems] = useState<Proposal[]>([]);
  const [open, setOpen] = useState<Proposal | null>(null);
  const [note, setNote] = useState("");
  const [skipped, setSkipped] = useState<string[]>([]);
  const load = useCallback(() => { if (domain) fetch(`/api/agent/proposals?domain=${encodeURIComponent(domain)}`).then((r) => r.json()).then((d) => setItems(d.proposals ?? [])); }, [domain]);
  useEffect(() => { void load(); }, [load]);
  async function view(id: string) { const d = await fetch(`/api/agent/proposals?domain=${encodeURIComponent(domain)}&id=${id}`).then((r) => r.json()); setOpen(d.proposal ?? null); }
  async function act(id: string, action: string) {
    const res = await post(`/api/agent/proposals/${id}`, { domain, action }); const d = await res.json();
    setNote(res.ok ? `Done: ${action}.` : d.error); void load(); if (open?.proposalId === id) void view(id);
  }
  const selectable = items.filter((p) => p.status === "proposed");
  const selected = selectable.filter((p) => !skipped.includes(p.proposalId)).map((p) => p.proposalId);
  const toggleSelected = (id: string) => setSkipped((all) => (all.includes(id) ? all.filter((x) => x !== id) : [...all, id]));
  const tone = (status: string) => (["applied", "verified"].includes(status) ? "is-ok" : ["failed", "rejected"].includes(status) ? "is-bad" : "is-accent");
  return <div className="ag-stack" style={{ gap: 14 }}>
    <p className="ag-lead">Every change the agent or an AI app suggests waits here. Review the before and after, then approve. WordPress changes are applied by SEO Studio and can be rolled back. Code changes open a pull request in your GitHub repository, and go live when you merge it.</p>
    <ResolutionPanel domain={domain} selected={selected} approvedCount={items.filter((p) => p.status === "approved" && (p.method === "wordpress" || p.method === "script" || p.codeVia === "github")).length} onChanged={() => void load()} />
    {note && <p role="status" className="ag-note">{note}</p>}
    {!items.length && <div className="ag-empty-card"><GitPullRequest size={26} aria-hidden="true" /><strong>No changes yet.</strong><span>Ask the agent to propose a fix and it will appear here for your approval.</span></div>}
    {items.map((p) => <div key={p.proposalId} className="workspace-card ag-card ag-change ag-stack">
      <header>{p.status === "proposed" && <input type="checkbox" className="ag-check" aria-label={`Select ${KIND_LABEL[p.kind] ?? "this"} change`} checked={!skipped.includes(p.proposalId)} onChange={() => toggleSelected(p.proposalId)} />}<h3>{KIND_LABEL[p.kind] ?? "Change"}</h3><span className={`ag-chip ${tone(p.status)}`}>{FIX_LABEL[p.status] ?? p.status}</span><span className="ag-chip">{p.method === "wordpress" ? "WordPress" : p.method === "script" ? "Script" : "Code"}</span>{p.verification ? <span className={`ag-chip ${p.verification.passed ? "is-ok" : "is-bad"}`}>{p.verification.passed ? "verified" : "check failed"}</span> : null}
        <button type="button" className="ag-btn is-small" onClick={() => view(p.proposalId)} style={{ marginLeft: "auto" }}>Preview</button></header>
      {p.target?.url ? <div className="ag-muted"><code>{pathOf(p.target.url)}</code></div> : null}<div style={{ fontSize: 13.5, lineHeight: 1.6 }}>{p.rationale}</div>{p.failure && <div role="alert" className="ag-alert is-error">{p.failure}</div>}{p.pullRequestUrl && <a href={p.pullRequestUrl} target="_blank" rel="noreferrer" className="ag-chip is-accent" style={{ justifySelf: "start" }}>Pull request</a>}
      <div className="ag-actions">
        {p.status === "proposed" && <><button type="button" className="ag-btn is-primary is-small" onClick={() => act(p.proposalId, "approve")}>Approve</button><button type="button" className="ag-btn is-small" onClick={() => act(p.proposalId, "reject")}>Reject</button></>}
        {p.status === "approved" && (p.method === "wordpress" || p.method === "script") && <button type="button" className="ag-btn is-primary is-small" onClick={() => act(p.proposalId, "apply")}>{p.method === "script" ? "Apply with the script" : "Apply to WordPress"}</button>}
        {p.status === "approved" && p.method === "code" && p.codeVia === "github" && <button type="button" className="ag-btn is-primary is-small" onClick={() => act(p.proposalId, "apply")}><GitPullRequest size={14} aria-hidden="true" />Open pull request</button>}
        {p.status === "approved" && p.method === "code" && p.codeVia !== "github" && <span className="ag-muted">Approved. SEO Studio can open a pull request for this once GitHub is connected (Connections tab) and the agent proposes it with the file and edits. Or have your coding agent implement it.</span>}
        {p.status === "pr_open" && <span className="ag-muted">Pull request open. Merge it to publish; this page updates after the merge.</span>}
        {["applied", "verified"].includes(p.status) && (p.method === "wordpress" || p.method === "script") && <button type="button" className="ag-btn is-small" onClick={() => act(p.proposalId, "rollback")}>Roll back</button>}
        {p.status === "failed" && <button type="button" className="ag-btn is-small" onClick={() => act(p.proposalId, "approve")}>Approve again</button>}
        {["approved", "failed"].includes(p.status) && <button type="button" className="ag-btn is-small" onClick={() => act(p.proposalId, "reject")}>Reject</button>}
      </div>
    </div>)}
    {open && <div className="workspace-card ag-card" ref={(node) => { node?.scrollIntoView?.({ block: "nearest", behavior: "smooth" }); }}>
      <h3>Preview: {KIND_LABEL[open.kind] ?? "Change"}</h3>{open.target?.url && <div className="ag-muted">{open.target.url}</div>}
      <div className="ag-compare">
        <div><h4>Before</h4><pre className="ag-pre">{show(open.before ?? "(not captured)")}</pre></div>
        <div><h4>After</h4><pre className="ag-pre">{show(open.after)}</pre></div>
      </div>
      {open.instructions && <><h4 style={{ margin: "14px 0 0" }} className="ag-muted">Instructions for the coding agent</h4><pre className="ag-pre">{open.instructions}</pre></>}
    </div>}
  </div>;
}

type Job = { status: string; result?: { passed?: boolean; summary?: Record<string, { passed: boolean; errors: number; warnings: number }>; suites?: Record<string, { findings: { severity: string; message: string; detail?: unknown }[] }> }; error?: string; files?: { name: string }[]; jobId?: string };
function Tests({ domain, config }: { domain: string; config: Config | null }) {
  const [url, setUrl] = useState("");
  const [suites, setSuites] = useState<string[]>(["seo", "accessibility", "javascript", "performance"]);
  const [job, setJob] = useState<Job | null>(null);
  const [jobId, setJobId] = useState(""); const [note, setNote] = useState("");
  useEffect(() => {
    if (!jobId) return; let live = true;
    const poll = async () => { const d = await fetch(`/api/agent/jobs/${jobId}`).then((r) => r.json()); if (!live) return; setJob(d.job); if (!["succeeded", "failed", "cancelled"].includes(d.job?.status)) setTimeout(poll, 3000); };
    void poll(); return () => { live = false; };
  }, [jobId]);
  async function run() {
    setNote(""); setJob(null);
    const res = await post("/api/agent/site-tests", { domain, url: url || undefined, suites }); const d = await res.json();
    if (res.ok) setJobId(d.jobId); else setNote(d.error);
  }
  return <div className="ag-stack" style={{ gap: 14 }}>
    <p className="ag-lead">Run automated browser tests on one page: SEO checks, responsive layout, broken links, accessibility, JavaScript errors, performance and regression against the last run.</p>
    {config && !config.worker && <p role="alert" className="ag-alert"><TriangleAlert size={16} aria-hidden="true" />Browser tests are not set up on this server yet, so they cannot run.</p>}
    <div className="ag-card ag-stack">
      <input className="ag-input" aria-label="Page URL" placeholder={`https://${domain || "your-site.com"}/ (blank = home page)`} value={url} onChange={(e) => setUrl(e.target.value)} />
      <div className="ag-suites">{(config?.siteTestSuites ?? []).map((s) => <label key={s}><input type="checkbox" checked={suites.includes(s)} onChange={(e) => setSuites(e.target.checked ? [...suites, s] : suites.filter((x) => x !== s))} />{s}</label>)}</div>
      <div><button type="button" className="ag-btn is-primary" onClick={run} disabled={!domain || !suites.length || (config !== null && !config.worker)}>Run tests</button></div>
    </div>
    {note && <p role="alert" className="ag-alert is-error">{note}</p>}
    {job && <div className="workspace-card ag-card ag-results">
      <div className="ag-row" style={{ alignItems: "center" }}><h3>Status</h3><span className={`ag-chip ${job.status === "succeeded" ? "is-ok" : job.status === "failed" ? "is-bad" : "is-accent"}`}>{job.status}</span>{job.result?.summary && <span className={`ag-chip ${job.result.passed ? "is-ok" : "is-bad"}`}>{job.result.passed ? "All suites passed." : "Some suites found problems."}</span>}</div>
      {job.error && <p role="alert" className="ag-alert is-error">{job.error}</p>}
      {Object.entries(job.result?.suites ?? {}).map(([name, s]) => <details key={name} open={s.findings.some((f) => f.severity !== "info")}><summary><strong>{name}</strong> — {job.result?.summary?.[name]?.errors ?? 0} errors, {job.result?.summary?.[name]?.warnings ?? 0} warnings</summary><ul>{s.findings.map((f, i) => <li key={i}>{f.severity}: {f.message}{f.detail ? ` (${show(f.detail)})` : ""}</li>)}{!s.findings.length && <li>No problems found.</li>}</ul></details>)}
      {job.files?.map((f) => <div key={f.name}><a href={`/api/agent/jobs/${jobId}/files/${encodeURIComponent(f.name)}`}>{f.name}</a></div>)}
    </div>}
  </div>;
}



type ConnState = { github: { connected: boolean; repo?: string; branch?: string; login?: string | null; via?: string; reason?: string }; githubApp?: { available: boolean; pending: { account: string } | null }; wordpress: { connected: boolean; waiting?: boolean }; platform?: string | null; detected?: { id: string; label: string; confidence: string } | null } | null;
const GUIDE_KINDS: [string, string][] = [["meta_title", "Page title and description"], ["alt_text", "Image alt text"], ["redirect", "Redirects"], ["schema", "Structured data"], ["robots_txt", "robots.txt"], ["sitemap", "Sitemap"]];

/** What the website is built with. It decides how fixes reach the site, and the agent is taught the matching steps. */
function PlatformPicker({ domain, state, onSaved }: { domain: string; state: ConnState; onSaved: () => void }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const chosen = platformById(state?.platform);
  async function choose(id: string | null) {
    setSaving(true); setError("");
    const res = await post("/api/agent/platform", { domain, platform: id }, "PUT");
    setSaving(false);
    if (res.ok) onSaved(); else setError((await res.json().catch(() => ({}))).error ?? "Could not save.");
  }
  return <div className="workspace-card ag-card ag-stack">
    <header><h3>What is your website built with?</h3>{chosen && <span className="ag-chip is-ok">{chosen.label}</span>}</header>
    <p className="ag-muted" style={{ margin: 0 }}>Pick one so the agent knows how fixes reach your site. WordPress is applied through the plugin and code through GitHub. For website builders and stores the agent gives you the exact new values and the steps for that platform.</p>
    {state?.detected && !chosen && <p className="ag-note" style={{ margin: 0 }}>Your last audit looks like <strong>{state.detected.label}</strong> ({state.detected.confidence}). <button type="button" className="ag-btn is-small" disabled={saving} onClick={() => void choose(state.detected!.id)}>Use {state.detected.label}</button></p>}
    {PLATFORM_GROUPS.map((group) => <div key={group} className="ag-stack" style={{ gap: 6 }}><small className="ag-muted">{group}</small>
      <div className="ag-row" style={{ flexWrap: "wrap" }}>{PLATFORMS.filter((item) => item.group === group).map((item) => <button key={item.id} type="button" className={`ag-btn is-small${chosen?.id === item.id ? " is-primary" : ""}`} aria-pressed={chosen?.id === item.id} disabled={saving} onClick={() => void choose(item.id)}>{item.label}</button>)}</div></div>)}
    {error && <p role="alert" className="ag-alert is-error" style={{ margin: 0 }}>{error}</p>}
    {chosen && <details className="ag-more" open><summary>How the agent fixes things on {chosen.label}</summary>
      {chosen.apply === "plugin" && <p className="ag-muted">After you approve, SEO Studio applies titles, descriptions, headings, schema and redirects through the WordPress plugin, checks the live page, and every change can be rolled back. Connect the plugin below.</p>}
      {chosen.apply === "github" && <p className="ag-muted">The agent finds the file ({chosen.codeHint}), proposes an exact edit, and after you approve it opens a pull request on a new branch. Nothing goes live until you merge. Connect GitHub below.</p>}
      {chosen.apply === "guide" && <><p className="ag-muted">SEO Studio cannot edit {chosen.label} directly, so there is nothing to connect. The agent writes the exact new titles, descriptions and other values for each page and tells you where to paste them:</p>
        <ul className="ag-muted" style={{ margin: "6px 0 0", paddingLeft: 18, display: "grid", gap: 6 }}>{GUIDE_KINDS.map(([kind, label]) => <li key={kind}><strong>{label}:</strong> {platformSteps(chosen, kind)}</li>)}</ul>
        <p className="ag-muted" style={{ margin: "8px 0 0" }}>Menu names can differ by plan and version. After you apply fixes, run a re-audit to confirm.</p></>}
    </details>}
    {chosen && <div className="ag-actions"><button type="button" className="ag-btn is-small" disabled={saving} onClick={() => void choose(null)}>Clear choice</button></div>}
  </div>;
}

type ScriptState = { created: boolean; installed: boolean; checkedAt: string | null; tag: string | null; error?: string | null } | null;

/** The SEO Studio script: one line for the head of any website, so approved fixes can go live without a plugin or a repository. */
function ScriptCard({ domain, platformId, onChanged }: { domain: string; platformId?: string | null; onChanged: () => void }) {
  const [state, setState] = useState<ScriptState>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const chosen = platformById(platformId);
  const load = useCallback(() => { if (domain) fetch(`/api/agent/snippet?domain=${encodeURIComponent(domain)}`).then((r) => (r.ok ? r.json() : null)).then(setState).catch(() => undefined); }, [domain]);
  useEffect(() => { load(); }, [load]);
  async function act(action: "create" | "check" | "remove") {
    setBusy(true);
    const res = await post("/api/agent/snippet", { domain, action });
    setBusy(false);
    if (res.ok) { setState(await res.json()); onChanged(); }
  }
  return <div className="workspace-card ag-card ag-stack">
    <header><h3>SEO Studio script (works on any website)</h3><span className={`ag-chip ${state?.installed ? "is-ok" : ""}`}>{state ? (state.installed ? "Installed" : state.created ? "Not found on your site yet" : "Not created") : "Checking…"}</span></header>
    <p className="ag-muted" style={{ margin: 0 }}>For sites with no plugin and no code access, such as Shopify, Wix, Squarespace, Webflow or a site built by someone else. Paste one line into the head of your site, and approved fixes go live through it: page titles, meta descriptions, canonical links, robots tags, structured data and image alt text. Remove the line, or roll a change back, to undo it.</p>
    <p className="ag-note" style={{ margin: 0 }}>The script runs in the visitor&apos;s browser. Google runs JavaScript and reads these changes, but other crawlers (certain AI and social-preview bots) may read only the raw page. It cannot change redirects, robots.txt, the sitemap or the body text. WordPress and GitHub are more reliable when you have them.</p>
    {!state?.created && <div className="ag-actions"><button type="button" className="ag-btn is-primary" disabled={busy} onClick={() => void act("create")}>Create my script line</button></div>}
    {state?.tag && <div className="ag-stack" style={{ gap: 8 }}>
      <code className="ag-code" style={{ display: "block", overflowX: "auto", whiteSpace: "pre", padding: "10px 12px", border: "1px solid var(--ag-line)", borderRadius: 9, background: "var(--ag-soft)", fontSize: 12.5 }}>{state.tag}</code>
      <p className="ag-muted" style={{ margin: 0 }}>{platformSteps(chosen, "snippet")}</p>
      <div className="ag-actions">
        <button type="button" className="ag-btn is-small" onClick={() => { void navigator.clipboard?.writeText(state.tag!).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1800); }); }}>{copied ? "Copied" : "Copy the line"}</button>
        <button type="button" className="ag-btn is-primary is-small" disabled={busy} onClick={() => void act("check")}>{busy ? "Checking…" : "Check that it is installed"}</button>
        <button type="button" className="ag-btn is-small" disabled={busy} onClick={() => void act("remove")}>Remove</button>
      </div>
      {state.installed && <p role="status" className="ag-note" style={{ margin: 0 }}>Found on your home page. Approved fixes now go live through it.</p>}
      {!state.installed && state.checkedAt && <p className="ag-muted" style={{ margin: 0 }}>The line was not found on your home page. Publish your site after pasting it, then check again.{state.error ? ` (${state.error})` : ""}</p>}
    </div>}
  </div>;
}

/** Where the user gives the agent access: WordPress for live edits, GitHub for pull requests. Tokens are only ever sent, never shown again. */
type AutoFixState = { enabled: boolean; connections: { wordpress: boolean; github: boolean; script: boolean; canApply: boolean }; lastRun?: { note: string; applied: number; verified: number; pullRequests: number; model: string; finishedAt: string; heldForPerson: { url?: string; reason: string }[] } | null } | null;

/** Turns on automatic fixing for this website: the agent proposes, applies and verifies fixes after each audit. */
function AutoFixCard({ domain }: { domain: string }) {
  const [state, setState] = useState<AutoFixState>(null);
  const [agree, setAgree] = useState(false); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  const load = useCallback(() => { if (domain) fetch(`/api/agent/autofix?domain=${encodeURIComponent(domain)}`).then((r) => (r.ok ? r.json() : null)).then(setState).catch(() => undefined); }, [domain]);
  useEffect(() => { load(); }, [load]);
  async function act(action: "enable" | "disable" | "run") {
    setBusy(true); setErr(""); setMsg("");
    const res = await post("/api/agent/autofix", { domain, action, acknowledged: agree }); const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(d.error ?? "That did not work."); return; }
    setMsg(action === "run" ? "Started. Results appear here in a minute or two." : action === "enable" ? "Auto-fix is on." : "Auto-fix is off.");
    if (action !== "run") setState(d); else setTimeout(load, 20_000);
  }
  const last = state?.lastRun;
  return <div className="workspace-card ag-card ag-stack">
    <header><h3>Auto-fix</h3><span className={`ag-chip ${state?.enabled ? "is-ok" : ""}`}>{state ? (state.enabled ? "On" : "Off") : "Checking…"}</span></header>
    <p className="ag-muted" style={{ margin: 0 }}>After each audit the agent reads your saved issues and your site (WordPress content or GitHub code), writes the fixes, applies them, and re-checks every live page. 10 pages per run, repeated until done. WordPress changes can be rolled back from Changes. Code changes open a pull request: nothing is merged for you. Changes that could remove pages from Google (noindex, a robots.txt that blocks everything, redirects off your site) always wait for you.</p>
    {!state?.enabled && <>
      {!state?.connections.canApply && <p className="ag-note" style={{ margin: 0 }}>Connect WordPress or GitHub below first, so there is a way to apply fixes.</p>}
      <label className="ag-row" style={{ gap: 8, alignItems: "flex-start" }}><input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} /><span>I allow SEO Studio to change this website automatically, and I understand the changes are listed under Changes.</span></label>
      <div className="ag-actions"><button type="button" className="ag-btn is-primary" disabled={busy || !agree || !state?.connections.canApply} onClick={() => void act("enable")}>Turn on Auto-fix</button></div></>}
    {state?.enabled && <div className="ag-actions"><button type="button" className="ag-btn is-primary is-small" disabled={busy} onClick={() => void act("run")}>Fix the next batch now</button><button type="button" className="ag-btn is-small" disabled={busy} onClick={() => void act("disable")}>Turn off</button></div>}
    {last && <div className="ag-note" style={{ margin: 0 }}><strong>Last run:</strong> {last.note} <span className="ag-muted">Model {last.model}.</span>{last.heldForPerson?.length ? <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>{last.heldForPerson.slice(0, 4).map((item, n) => <li key={n}>{item.url ? <code>{pathOf(item.url)}</code> : null} {item.reason}</li>)}</ul> : null}</div>}
    {msg && <p role="status" className="ag-note" style={{ margin: 0 }}>{msg}</p>}
    {err && <p role="alert" className="ag-alert is-error" style={{ margin: 0 }}>{err}</p>}
  </div>;
}

const PLAYBOOK_TEMPLATE = `Business and audience: (who you serve, in one line)
Voice: (for example plain, friendly, no hype)
Always: (for example keep the brand name at the end of titles: "… | Acme")
Never: (for example never change pricing pages or legal pages)
Example title I like: Plumber in Leeds | 24-hour callout | Acme
Example description I like: Burst pipe or blocked drain? Our Leeds plumbers arrive within the hour. Call now for a fixed quote.`;

/** The owner's instructions: the agent follows them on every request for this website, in chat and in Auto-fix. */
function PlaybookCard({ domain }: { domain: string }) {
  const [text, setText] = useState(""); const [saved, setSaved] = useState(""); const [max, setMax] = useState(1500); const [busy, setBusy] = useState(false); const [msg, setMsg] = useState(""); const [err, setErr] = useState("");
  useEffect(() => { if (domain) fetch(`/api/agent/playbook?domain=${encodeURIComponent(domain)}`).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) { setText(d.playbook ?? ""); setSaved(d.playbook ?? ""); setMax(d.max ?? 1500); } }).catch(() => undefined); }, [domain]);
  async function save() {
    setBusy(true); setErr(""); setMsg("");
    const res = await post("/api/agent/playbook", { domain, playbook: text }); const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(d.error ?? "Could not save."); return; }
    setSaved(d.playbook); setMsg("Saved. The agent uses this from the next request.");
  }
  return <div className="workspace-card ag-card ag-stack">
    <header><h3>Teach the agent</h3><span className="ag-chip">{text.length}/{max}</span></header>
    <p className="ag-muted" style={{ margin: 0 }}>Write your rules once: who your customers are, your voice, what to always and never do, and one or two examples of a title and description you like. The agent reads this before every chat and every Auto-fix run for this website. It cannot be used to skip approval or the safety limits.</p>
    <textarea className="ag-input" rows={8} maxLength={max} value={text} onChange={(e) => setText(e.target.value)} placeholder={PLAYBOOK_TEMPLATE} />
    <div className="ag-actions"><button type="button" className="ag-btn is-primary is-small" disabled={busy || text === saved} onClick={() => void save()}>Save</button>{!text && <button type="button" className="ag-btn is-small" onClick={() => setText(PLAYBOOK_TEMPLATE)}>Start from a template</button>}</div>
    {msg && <p role="status" className="ag-note" style={{ margin: 0 }}>{msg}</p>}
    {err && <p role="alert" className="ag-alert is-error" style={{ margin: 0 }}>{err}</p>}
  </div>;
}

function Connections({ domain }: { domain: string }) {
  const [state, setState] = useState<ConnState>(null);
  const [repo, setRepo] = useState(""); const [token, setToken] = useState(""); const [branch, setBranch] = useState("");
  const [busy, setBusy] = useState(false); const [note, setNote] = useState(""); const [error, setError] = useState("");
  const [repos, setRepos] = useState<{ repo: string; branch: string }[] | null>(null); const [pick, setPick] = useState(""); const [showToken, setShowToken] = useState(false);
  const loadRepos = useCallback(() => { fetch(`/api/agent/github/app/repos?domain=${encodeURIComponent(domain)}`).then(async (r) => { const d = await r.json().catch(() => ({})); if (r.ok) { setRepos(d.repos ?? []); setPick(d.repos?.[0]?.repo ?? ""); } else setError(d.error ?? "Repositories could not be listed."); }).catch(() => undefined); }, [domain]);
  const load = useCallback(() => { if (domain) fetch(`/api/agent/github?domain=${encodeURIComponent(domain)}`).then((r) => (r.ok ? r.json() : null)).then(setState).catch(() => undefined); }, [domain]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const p = new URLSearchParams(window.location.search); const result = p.get("github");
    if (!result) return;
    const messages: Record<string, string> = { denied: "GitHub access was not granted, so nothing was connected.", not_authorized: "Your GitHub account cannot access that installation, so it was not connected.", invalid_state: "That connection request expired or was started in another sign-in. Choose Connect GitHub again.", session_required: "You were signed out. Sign in and choose Connect GitHub again.", failed: "GitHub could not be connected. Please try again.", not_configured: "Connect GitHub is not set up on this server yet. Use an access token instead." };
    if (messages[result]) queueMicrotask(() => setError(messages[result])); else if (result === "choose") loadRepos();
    window.history.replaceState(null, "", window.location.pathname);
  }, [loadRepos]);
  useEffect(() => { if (state?.githubApp?.pending && repos === null) loadRepos(); }, [state, repos, loadRepos]);
  async function startApp() {
    setBusy(true); setError("");
    const res = await post("/api/agent/github/app/start", { domain }); const d = await res.json().catch(() => ({}));
    if (res.ok && typeof d.url === "string" && d.url.startsWith("https://github.com/")) { window.location.assign(d.url); return; }
    setBusy(false); setError(d.error ?? "GitHub could not be started.");
  }
  async function saveRepo() {
    setBusy(true); setError("");
    const res = await post("/api/agent/github/app/select", { domain, repo: pick }); const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(d.error ?? "The repository could not be saved."); return; }
    setRepos(null); setNote(`Connected to ${d.github.repo}.`); load();
  }
  async function connect(event: React.FormEvent) {
    event.preventDefault(); setBusy(true); setError(""); setNote("");
    const res = await post("/api/agent/github", { domain, repo, token, branch: branch || undefined }); const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setError(d.error ?? "GitHub could not be connected."); return; }
    setToken(""); setNote(`Connected to ${d.github.repo}.`); load();
  }
  async function disconnect() {
    setBusy(true); setError("");
    const res = await post("/api/agent/github", { domain }, "DELETE");
    setBusy(false);
    if (res.ok) { setNote("GitHub disconnected."); load(); } else setError("Could not disconnect.");
  }
  return <div className="ag-stack" style={{ gap: 14 }}>
    <p className="ag-lead">Give the agent access once, and it can read your site and apply fixes itself. Approve each change yourself, or turn on Auto-fix below and let it work through your issues.</p>
    <AutoFixCard domain={domain} />
    <PlaybookCard domain={domain} />
    <PlatformPicker domain={domain} state={state} onSaved={load} />
    <ScriptCard domain={domain} platformId={state?.platform} onChanged={load} />
    <div className="workspace-card ag-card ag-stack">
      <header><h3>WordPress</h3><span className={`ag-chip ${state?.wordpress.connected ? "is-ok" : ""}`}>{state ? (state.wordpress.connected ? "Connected" : state.wordpress.waiting ? "Waiting for the plugin" : "Not connected") : "Checking…"}</span></header>
      <p className="ag-muted" style={{ margin: 0 }}>For WordPress sites. After you approve a fix, SEO Studio applies it through the plugin (titles, descriptions, headings, schema, redirects) and checks the live page. Every change can be rolled back.</p>
      {state?.wordpress.waiting && !state.wordpress.connected && <p className="ag-note" style={{ margin: 0 }}>A connection token was created, but the plugin has not contacted SEO Studio yet. Install the plugin on your WordPress site, paste the token, and run a sync.</p>}
      {!state?.wordpress.connected && <div className="ag-actions"><a className="ag-btn is-small" href="/dashboard/wordpress">Connect the WordPress plugin</a></div>}
    </div>
    <div className="workspace-card ag-card ag-stack">
      <header><h3>GitHub (any code site)</h3><span className={`ag-chip ${state?.github.connected ? "is-ok" : ""}`}>{state ? (state.github.connected ? "Connected" : "Not connected") : "Checking…"}</span></header>
      <p className="ag-muted" style={{ margin: 0 }}>For Next.js, React, static and any other code. The agent finds the right file, proposes an exact edit with a before and after, and after your approval opens a pull request. It never pushes to your main branch: the change goes live only when you merge.</p>
      {state?.github.connected ? <div className="ag-stack" style={{ gap: 8 }}>
        <div><strong>{state.github.repo}</strong> <span className="ag-muted">branch {state.github.branch}{state.github.login ? ` · connected as ${state.github.login}` : ""}{state.github.via === "app" ? " · GitHub App" : " · access token"}</span></div>
        <div className="ag-actions"><button type="button" className="ag-btn is-small" disabled={busy} onClick={() => void disconnect()}>Disconnect</button></div>
      </div> : <>
      {state && !state.github.connected && state.github.reason && <p className="ag-alert is-error" role="alert" style={{ margin: 0 }}>{state.github.reason}</p>}
      {state?.githubApp?.available && (repos ? <div className="ag-stack" style={{ gap: 8 }}>
        <label className="ag-field">Choose the repository for this website<select className="ag-input" value={pick} onChange={(e) => setPick(e.target.value)}>{repos.map((r) => <option key={r.repo} value={r.repo}>{r.repo}</option>)}</select></label>
        {!repos.length && <p className="ag-muted" style={{ margin: 0 }}>The app can see no repositories. Add one to the SEO Studio app on GitHub, then connect again.</p>}
        <div className="ag-actions"><button type="button" className="ag-btn is-primary" disabled={busy || !pick} onClick={() => void saveRepo()}>{busy ? "Saving…" : "Use this repository"}</button></div>
      </div> : <div className="ag-actions"><button type="button" className="ag-btn is-primary" disabled={busy} onClick={() => void startApp()}><GitPullRequest size={14} aria-hidden="true" />{busy ? "Opening GitHub…" : "Connect GitHub"}</button><span className="ag-muted">Installs the SEO Studio app on GitHub. It can only read code, create its own branch and open pull requests, never merge.</span></div>)}
      {state?.githubApp?.available && !showToken && <div className="ag-actions"><button type="button" className="ag-btn is-small" onClick={() => setShowToken(true)}>Use an access token instead</button></div>}
      {(!state?.githubApp?.available || showToken) && <form className="ag-stack" style={{ gap: 8 }} onSubmit={connect}>
        <label className="ag-field">Repository<input className="ag-input" value={repo} onChange={(e) => setRepo(e.target.value)} placeholder="owner/name, for example acme/website" required maxLength={200} /></label>
        <label className="ag-field">Access token<input type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" required maxLength={255} /></label>
        <label className="ag-field">Branch (optional)<input className="ag-input" value={branch} onChange={(e) => setBranch(e.target.value)} placeholder="Default branch" maxLength={100} /></label>
        <details className="ag-more"><summary>How to create the token</summary><ol className="ag-muted" style={{ margin: "6px 0 0", paddingLeft: 18 }}><li>On GitHub open Settings &gt; Developer settings &gt; Personal access tokens &gt; Fine-grained tokens &gt; Generate new token.</li><li>Under Repository access choose Only select repositories and pick this site&apos;s repository.</li><li>Set <strong>Contents</strong> and <strong>Pull requests</strong> to Read and write. Nothing else is needed.</li><li>Paste the token here. It is checked, stored encrypted and never shown again; you can disconnect at any time.</li></ol></details>
        <div className="ag-actions"><button className="ag-btn is-primary" disabled={busy || !repo || !token}>{busy ? "Checking…" : "Connect with token"}</button></div>
      </form>}</>}
    </div>
    {note && <p role="status" className="ag-note">{note}</p>}
    {error && <p role="alert" className="ag-alert is-error">{error}</p>}
  </div>;
}
