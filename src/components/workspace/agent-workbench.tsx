"use client";

import { useCallback, useEffect, useRef, useState } from "react";

type Site = { domain: string; name: string };
type Approval = { id: string; tool: string; args: unknown; estimatedCostUsd?: number; note?: string; state?: "pending" | "running" | "done" | "error"; message?: string };
type Msg = { role: "user" | "assistant"; content: string; tools?: string[]; approvals?: Approval[]; skills?: string[] };
type Skill = { name: string; description: string; origin: "builtin" | "user"; enabled: boolean; license?: string; scripts: string[] };
type Proposal = { proposalId: string; kind: string; method: string; status: string; rationale: string; target?: { url?: string; postId?: number }; before?: unknown; after?: unknown; instructions?: string; pullRequestUrl?: string; failure?: string; verification?: { passed: boolean } };
type Config = { available: boolean; provider: string; models: { id: string; label: string }[]; defaultModel: string; worker: boolean; siteTestSuites: string[] };

const post = (url: string, body: unknown, method = "POST") => fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const show = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value, null, 1));
const TABS = [["chat", "Agent"], ["skills", "Skills"], ["changes", "Changes"], ["tests", "Site tests"]] as const;

export function AgentWorkbench({ websites, initialDomain, initialTab }: { websites: Site[]; initialDomain: string; initialTab: string }) {
  const [tab, setTab] = useState(initialTab);
  const [domain, setDomain] = useState(initialDomain);
  const [config, setConfig] = useState<Config | null>(null);
  useEffect(() => { fetch("/api/agent/config").then((r) => r.json()).then(setConfig).catch(() => undefined); }, []);
  return <section className="workspace-section">
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 16 }}>
      {TABS.map(([id, label]) => <button key={id} type="button" className={tab === id ? "workspace-button" : "workspace-button secondary"} onClick={() => setTab(id)}>{label}</button>)}
      <select aria-label="Website" value={domain} onChange={(e) => setDomain(e.target.value)} style={{ marginLeft: "auto" }}>{websites.length ? websites.map((s) => <option key={s.domain} value={s.domain}>{s.name}</option>) : <option value="">No websites yet</option>}</select>
    </div>
    {config && !config.available && <p role="alert">The AI agent is not configured on this deployment (GROQ_API_KEY).</p>}
    {tab === "chat" && <Chat domain={domain} config={config} />}
    {tab === "skills" && <Skills />}
    {tab === "changes" && <Changes domain={domain} />}
    {tab === "tests" && <Tests domain={domain} config={config} />}
  </section>;
}

function Chat({ domain, config }: { domain: string; config: Config | null }) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [model, setModel] = useState("");
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages]);

  const update = (fn: (last: Msg) => Msg) => setMessages((all) => [...all.slice(0, -1), fn(all[all.length - 1])]);
  async function send() {
    const message = input.trim();
    if (!message || busy) return;
    const history = messages.map(({ role, content }) => ({ role, content })).filter((m) => m.content);
    setMessages((all) => [...all, { role: "user", content: message }, { role: "assistant", content: "", tools: [], approvals: [] }]);
    setInput(""); setBusy(true);
    try {
      const res = await post("/api/agent/chat", { message, domain, history, model: model || undefined });
      if (!res.ok || !res.body) { const e = await res.json().catch(() => ({})); update((m) => ({ ...m, content: e.error || "The agent is unavailable." })); return; }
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
          else if (ev.type === "approval") update((m) => ({ ...m, approvals: [...(m.approvals ?? []), { ...ev, state: "pending" }] }));
          else if (ev.type === "error") update((m) => ({ ...m, content: `${m.content}\n${ev.message}`.trim() }));
        }
      }
    } catch { update((m) => ({ ...m, content: m.content || "The connection was interrupted." })); }
    finally { setBusy(false); }
  }
  async function approve(mi: number, id: string) {
    const set = (patch: Partial<Approval>) => setMessages((all) => all.map((m, i) => i === mi ? { ...m, approvals: m.approvals?.map((a) => a.id === id ? { ...a, ...patch } : a) } : m));
    set({ state: "running" });
    const res = await post(`/api/agent/approvals/${id}`, {});
    const data = await res.json().catch(() => ({}));
    set(res.ok ? { state: "done", message: "Approved and completed." } : { state: "error", message: data.error || "Failed." });
  }
  return <div>
    <div style={{ minHeight: 280, maxHeight: "55vh", overflow: "auto", display: "grid", gap: 12, marginBottom: 12 }} aria-live="polite">
      {!messages.length && <p>Try: “Review my open SEO issues and propose fixes”, “Find quick-win keywords from Search Console”, or “Check my schema markup”.</p>}
      {messages.map((m, i) => <div key={i} style={{ justifySelf: m.role === "user" ? "end" : "start", maxWidth: "90%" }}>
        <strong>{m.role === "user" ? "You" : "Agent"}</strong>
        {m.skills?.length ? <small> · skills: {m.skills.join(", ")}</small> : null}
        <div style={{ whiteSpace: "pre-wrap" }}>{m.content || (busy && i === messages.length - 1 ? "Working…" : "")}</div>
        {m.tools?.length ? <small>Tools used: {[...new Set(m.tools)].join(", ")}</small> : null}
        {m.approvals?.map((a) => <div key={a.id} className="workspace-card" style={{ padding: 12, marginTop: 8 }}>
          <strong>Approval needed: {a.tool}</strong>
          <pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{show(a.args)}</pre>
          {a.estimatedCostUsd ? <p>Estimated provider cost: ${a.estimatedCostUsd.toFixed(3)} (an estimate)</p> : null}
          {a.note ? <p>{a.note}</p> : null}
          {a.state === "pending" && <button type="button" className="workspace-button" onClick={() => approve(i, a.id)}>Approve and run</button>}
          {a.state === "running" && <span>Running…</span>}{a.message && <span> {a.message}</span>}
        </div>)}
      </div>)}
      <div ref={end} />
    </div>
    <form onSubmit={(e) => { e.preventDefault(); void send(); }} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <textarea aria-label="Message" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); void send(); } }} rows={2} maxLength={4000} placeholder="Ask about your website…" style={{ flex: 1, minWidth: 240 }} />
      {config && <select aria-label="Model" value={model} onChange={(e) => setModel(e.target.value)}><option value="">Default ({config.defaultModel})</option>{config.models.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}</select>}
      <button className="workspace-button" disabled={busy || !input.trim() || !domain}>{busy ? "Working…" : "Send"}</button>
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
  return <div style={{ display: "grid", gap: 16 }}>
    <div style={{ display: "grid", gap: 8 }}>
      <strong>Import skills from GitHub</strong>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}><input aria-label="GitHub URL" value={url} onChange={(e) => setUrl(e.target.value)} style={{ flex: 1, minWidth: 260 }} /><button type="button" className="workspace-button" onClick={() => void importUrl()}>Import</button></div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }} aria-label="Recommended skills">{RECOMMENDED_SKILLS.map((item) => <button key={item.label} type="button" className="workspace-button" onClick={() => { setUrl(item.url); void importUrl(item.url); }}>{item.label}</button>)}</div>
      <small>Only public github.com repositories. Skills with no recognised permissive licence (Apache-2.0, MIT, BSD, ISC, CC0) are skipped. Scripts only ever run in the isolated worker.</small>
    </div>
    <details><summary>Create a custom skill</summary><div style={{ display: "grid", gap: 8, marginTop: 8 }}>
      <input aria-label="Skill name" placeholder="my-skill-name" value={name} onChange={(e) => setName(e.target.value)} />
      <input aria-label="Description" placeholder="What it does and when to use it" value={description} onChange={(e) => setDescription(e.target.value)} />
      <textarea aria-label="Instructions" rows={6} placeholder="Instructions (Markdown)" value={body} onChange={(e) => setBody(e.target.value)} />
      <button type="button" className="workspace-button" onClick={create} disabled={!name || !description || !body}>Create skill</button>
    </div></details>
    {note && <p role="status">{note}</p>}
    <div style={{ display: "grid", gap: 8 }}>{skills.map((s) => <div key={s.name} className="workspace-card" style={{ padding: 12, display: "flex", gap: 12, alignItems: "start", flexWrap: "wrap" }}>
      <div style={{ flex: 1, minWidth: 220 }}><strong>{s.name}</strong> <small>{s.origin === "builtin" ? "built-in" : "yours"}{s.license ? ` · ${s.license}` : ""}{s.scripts.length ? ` · ${s.scripts.length} script(s)` : ""}</small><div>{s.description}</div></div>
      <button type="button" className="workspace-button secondary" onClick={() => toggle(s)}>{s.enabled ? "Disable" : "Enable"}</button>
      {s.origin === "user" && <button type="button" className="workspace-button secondary" onClick={() => remove(s)}>Delete</button>}
    </div>)}</div>
  </div>;
}

function Changes({ domain }: { domain: string }) {
  const [items, setItems] = useState<Proposal[]>([]);
  const [open, setOpen] = useState<Proposal | null>(null);
  const [note, setNote] = useState("");
  const load = useCallback(() => { if (domain) fetch(`/api/agent/proposals?domain=${encodeURIComponent(domain)}`).then((r) => r.json()).then((d) => setItems(d.proposals ?? [])); }, [domain]);
  useEffect(() => { void load(); }, [load]);
  async function view(id: string) { const d = await fetch(`/api/agent/proposals?domain=${encodeURIComponent(domain)}&id=${id}`).then((r) => r.json()); setOpen(d.proposal ?? null); }
  async function act(id: string, action: string) {
    const res = await post(`/api/agent/proposals/${id}`, { domain, action }); const d = await res.json();
    setNote(res.ok ? `Done: ${action}.` : d.error); void load(); if (open?.proposalId === id) void view(id);
  }
  return <div style={{ display: "grid", gap: 12 }}>
    <p>Every change the agent or an AI app suggests waits here. Review the before and after, then approve. WordPress changes are applied by SEO Studio and can be rolled back; code changes are implemented by your coding agent in a pull request.</p>
    {note && <p role="status">{note}</p>}
    {!items.length && <p>No changes yet.</p>}
    {items.map((p) => <div key={p.proposalId} className="workspace-card" style={{ padding: 12 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}><strong>{p.kind}</strong><small>{p.method} · {p.status}{p.verification ? (p.verification.passed ? " · verified" : " · check failed") : ""}</small>
        <button type="button" className="workspace-button secondary" onClick={() => view(p.proposalId)} style={{ marginLeft: "auto" }}>Preview</button></div>
      <div>{p.rationale}</div>{p.failure && <div role="alert">{p.failure}</div>}{p.pullRequestUrl && <a href={p.pullRequestUrl} target="_blank" rel="noreferrer">Pull request</a>}
      <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
        {p.status === "proposed" && <><button type="button" className="workspace-button" onClick={() => act(p.proposalId, "approve")}>Approve</button><button type="button" className="workspace-button secondary" onClick={() => act(p.proposalId, "reject")}>Reject</button></>}
        {p.status === "approved" && p.method === "wordpress" && <button type="button" className="workspace-button" onClick={() => act(p.proposalId, "apply")}>Apply to WordPress</button>}
        {p.status === "approved" && p.method === "code" && <small>Approved. Ask your coding agent (Claude Code, Cursor…) to implement it with the SEO Studio connection.</small>}
        {["applied", "verified"].includes(p.status) && p.method === "wordpress" && <button type="button" className="workspace-button secondary" onClick={() => act(p.proposalId, "rollback")}>Roll back</button>}
        {p.status === "failed" && <button type="button" className="workspace-button secondary" onClick={() => act(p.proposalId, "approve")}>Approve again</button>}
      </div>
    </div>)}
    {open && <div className="workspace-card" style={{ padding: 12 }}>
      <strong>Preview: {open.kind}</strong>{open.target?.url && <div><small>{open.target.url}</small></div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(260px,1fr))", gap: 12, marginTop: 8 }}>
        <div><small>Before</small><pre style={{ whiteSpace: "pre-wrap", fontSize: 12, maxHeight: 260, overflow: "auto" }}>{show(open.before ?? "(not captured)")}</pre></div>
        <div><small>After</small><pre style={{ whiteSpace: "pre-wrap", fontSize: 12, maxHeight: 260, overflow: "auto" }}>{show(open.after)}</pre></div>
      </div>
      {open.instructions && <><small>Instructions for the coding agent</small><pre style={{ whiteSpace: "pre-wrap", fontSize: 12 }}>{open.instructions}</pre></>}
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
  return <div style={{ display: "grid", gap: 12 }}>
    {config && !config.worker && <p role="alert">Browser tests need the SEO Studio worker, which is not configured on this deployment (WORKER_SECRET). See docs/AI-AGENT.md.</p>}
    <input aria-label="Page URL" placeholder={`https://${domain || "your-site.com"}/ (blank = home page)`} value={url} onChange={(e) => setUrl(e.target.value)} />
    <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>{(config?.siteTestSuites ?? []).map((s) => <label key={s}><input type="checkbox" checked={suites.includes(s)} onChange={(e) => setSuites(e.target.checked ? [...suites, s] : suites.filter((x) => x !== s))} /> {s}</label>)}</div>
    <div><button type="button" className="workspace-button" onClick={run} disabled={!domain || !suites.length}>Run tests</button></div>
    {note && <p role="alert">{note}</p>}
    {job && <div className="workspace-card" style={{ padding: 12 }}>
      <strong>Status: {job.status}</strong>{job.error && <p role="alert">{job.error}</p>}
      {job.result?.summary && <p>{job.result.passed ? "All suites passed." : "Some suites found problems."}</p>}
      {Object.entries(job.result?.suites ?? {}).map(([name, s]) => <details key={name} open={s.findings.some((f) => f.severity !== "info")}><summary><strong>{name}</strong> — {job.result?.summary?.[name]?.errors ?? 0} errors, {job.result?.summary?.[name]?.warnings ?? 0} warnings</summary><ul>{s.findings.map((f, i) => <li key={i}>{f.severity}: {f.message}{f.detail ? ` (${show(f.detail)})` : ""}</li>)}{!s.findings.length && <li>No problems found.</li>}</ul></details>)}
      {job.files?.map((f) => <div key={f.name}><a href={`/api/agent/jobs/${jobId}/files/${encodeURIComponent(f.name)}`}>{f.name}</a></div>)}
    </div>}
  </div>;
}
