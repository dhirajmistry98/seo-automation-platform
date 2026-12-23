"use client";

import { useState, useCallback, useRef, useEffect } from "react";
import { Bot, ChevronDown, Cpu, Database, Layers, Loader2, MessageSquare, RefreshCw, Send, Settings2, Sparkles, Trash2, Upload, Zap } from "lucide-react";
import type { AiConfig, AiMode, AiTask } from "@/lib/ai/types";
import type { GeminiModel } from "@/lib/ai/models";

type UsageStats = {
  totalRequests: number;
  successCount: number;
  totalTokens: number;
  totalCostUsd: number;
  byTask: Record<string, number>;
  recent: Array<{ task: string; mode: string; model: string; tokens: number; costUsd: number; durationMs: number; success: boolean; error?: string; createdAt: string | Date }>;
} | null;

interface Props {
  initialConfig: AiConfig;
  initialStats: UsageStats;
  models: GeminiModel[];
  websites: Array<{ domain: string; name: string }>;
  hasApiKey: boolean;
  initialTask?: string;
}

type SiteDefaults = { keywords: string[]; pages: Array<{ url: string; title: string; description: string }>; hasAudit: boolean; hasSearchConsole: boolean };

type Tab = "tools" | "chat" | "config" | "usage";

const TASKS: Array<{ id: AiTask; label: string; description: string; fields: string[] }> = [
  { id: "seo-titles", label: "SEO Titles", description: "Generate 5 optimised title tags.", fields: ["keyword", "title", "description", "url"] },
  { id: "meta-description", label: "Meta Description", description: "Write 3 click-worthy meta descriptions.", fields: ["keyword", "title", "content"] },
  { id: "keywords", label: "Keyword Ideas", description: "Suggest 15 keywords in three tiers.", fields: ["description", "title"] },
  { id: "content-optimize", label: "Content Optimisation", description: "Analyse content for SEO improvements.", fields: ["keyword", "content"] },
  { id: "content-brief", label: "Content Brief", description: "Full writer brief: outline, schema, CTAs, checklist.", fields: ["keyword", "pageType", "targetAudience", "wordCountTarget", "competitors"] },
  { id: "eeat-audit", label: "E-E-A-T Audit", description: "Score experience, expertise, authority, trust.", fields: ["url", "title", "content"] },
  { id: "schema-suggest", label: "Schema Suggestion", description: "Recommend and generate JSON-LD markup.", fields: ["url", "title", "pageType", "description"] },
  { id: "audit-summary", label: "Audit Summary", description: "Plain-language summary of audit findings.", fields: ["domain"] },
  { id: "report-narrative", label: "Report Narrative", description: "Executive summary for a client report.", fields: ["domain"] },
];

function fmt(n: number, digits = 0) { return n.toLocaleString("en-IN", { maximumFractionDigits: digits }); }
function fmtCost(usd: number) { return usd < 0.001 ? "<$0.001" : `$${usd.toFixed(4)}`; }
function elapsed(ms: number) { return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`; }

export function AiStudio({ initialConfig, initialStats, models, websites, hasApiKey, initialTask }: Props) {
  const [tab, setTab] = useState<Tab>("tools");
  const [config, setConfig] = useState<AiConfig>(initialConfig);
  const [stats, setStats] = useState<UsageStats>(initialStats);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [connectionStatus, setConnectionStatus] = useState<{ ok: boolean; error?: string } | null>(null);

  // Tools tab
  const [selectedTask, setSelectedTask] = useState<AiTask>(TASKS.some((item) => item.id === initialTask) ? (initialTask as AiTask) : "seo-titles");
  const [taskDomain, setTaskDomain] = useState(websites[0]?.domain ?? "");
  const [taskFields, setTaskFields] = useState<Record<string, string>>({});
  const [generating, setGenerating] = useState(false);
  const [taskResult, setTaskResult] = useState("");
  const [taskError, setTaskError] = useState("");
  const [taskMeta, setTaskMeta] = useState<{ model: string; mode: string; tokens: number; costUsd: number; durationMs: number } | null>(null);

  const [defaults, setDefaults] = useState<SiteDefaults | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let active = true;
    if (!taskDomain) return;
    fetch(`/api/ai/site-defaults?domain=${encodeURIComponent(taskDomain)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: SiteDefaults | null) => { if (active) setDefaults(d); })
      .catch(() => { if (active) setDefaults(null); });
    return () => { active = false; };
  }, [taskDomain]);

  // Knowledge Base (config tab)
  const [kbDomains, setKbDomains] = useState<string[]>([]);
  const [kbLoading, setKbLoading] = useState(false);
  const [kbIngestDomain, setKbIngestDomain] = useState(websites[0]?.domain ?? "");
  const [kbIngestType, setKbIngestType] = useState<string>("content");
  const [kbIngestContent, setKbIngestContent] = useState("");
  const [kbIngesting, setKbIngesting] = useState(false);
  const [kbError, setKbError] = useState("");
  const [kbSuccess, setKbSuccess] = useState("");

  const loadKbDomains = useCallback(async () => {
    setKbLoading(true);
    try {
      const res = await fetch("/api/ai/ingest");
      if (res.ok) { const d = await res.json(); setKbDomains(d.domains ?? []); }
    } finally { setKbLoading(false); }
  }, []);

  const ingestContent = useCallback(async () => {
    setKbIngesting(true);
    setKbError("");
    setKbSuccess("");
    try {
      const res = await fetch("/api/ai/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain: kbIngestDomain, type: kbIngestType, content: kbIngestContent }),
      });
      const data = await res.json();
      if (!res.ok) { setKbError(data.error ?? "Content could not be saved to the knowledge base. Please try again."); return; }
      setKbSuccess(`Content ingested for ${kbIngestDomain}.`);
      setKbIngestContent("");
      void loadKbDomains();
    } catch { setKbError("Could not reach the server. Check your internet connection and try again."); }
    finally { setKbIngesting(false); }
  }, [kbIngestDomain, kbIngestType, kbIngestContent, loadKbDomains]);

  const deleteKbDomain = useCallback(async (domain: string) => {
    try {
      const res = await fetch(`/api/ai/ingest?domain=${encodeURIComponent(domain)}`, { method: "DELETE" });
      if (res.ok) setKbDomains((prev) => prev.filter((d) => d !== domain));
    } catch { /* ignore */ }
  }, []);

  // Chat tab
  const [chatDomain, setChatDomain] = useState(websites[0]?.domain ?? "");
  const [chatInput, setChatInput] = useState("");
  const [chatHistory, setChatHistory] = useState<Array<{ role: "user" | "assistant"; content: string }>>([]);
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState("");
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chatHistory]);
  useEffect(() => {
    if (tab !== "config") return;
    let active = true;
    fetch("/api/ai/ingest")
      .then((r) => r.ok ? r.json() : Promise.reject())
      .then((d) => { if (active) setKbDomains(d.domains ?? []); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [tab]);

  const saveConfig = useCallback(async (patch: Partial<Pick<AiConfig, "mode" | "model">>) => {
    setSaving(true);
    try {
      const res = await fetch("/api/ai/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
      const data = await res.json();
      if (data.config) setConfig(data.config);
    } finally { setSaving(false); }
  }, []);

  const testConnection = useCallback(async () => {
    setTesting(true);
    setConnectionStatus(null);
    try {
      const res = await fetch("/api/ai/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ testConnection: true }) });
      const data = await res.json();
      if (data.connectionStatus) setConnectionStatus(data.connectionStatus);
    } finally { setTesting(false); }
  }, []);

  const refreshUsage = useCallback(async () => {
    const res = await fetch("/api/ai/usage?days=30");
    if (res.ok) setStats(await res.json());
  }, []);

  const runTask = useCallback(async () => {
    setGenerating(true);
    setTaskResult("");
    setTaskError("");
    setTaskMeta(null);
    try {
      const context: Record<string, string> = { domain: taskDomain, ...taskFields };
      const res = await fetch("/api/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ task: selectedTask, context }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = typeof data?.error === "string" && data.error.trim() ? data.error : "AI generation failed. Please try again or switch to a different model in settings.";
        setTaskError(detail);
        return;
      }
      setTaskResult(data.result ?? "");
      setTaskMeta({ model: data.model, mode: data.mode, tokens: data.usage?.totalTokens ?? 0, costUsd: data.usage?.estimatedCostUsd ?? 0, durationMs: data.durationMs ?? 0 });
      void refreshUsage();
    } catch (err) {
      void err;
      setTaskError("Could not reach the server. Check your internet connection and try again.");
    } finally { setGenerating(false); }
  }, [selectedTask, taskDomain, taskFields, refreshUsage]);

  const sendChat = useCallback(async () => {
    const q = chatInput.trim();
    if (!q || chatLoading) return;
    setChatInput("");
    setChatError("");
    const newHistory = [...chatHistory, { role: "user" as const, content: q }];
    setChatHistory(newHistory);
    setChatLoading(true);
    try {
      const res = await fetch("/api/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question: q, domain: chatDomain || undefined, history: chatHistory.slice(-10) }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const detail = typeof data?.error === "string" && data.error.trim() ? data.error : "The AI assistant could not respond. Please try again.";
        setChatError(detail);
        setChatHistory(newHistory);
      } else {
        setChatHistory([...newHistory, { role: "assistant" as const, content: data.answer ?? "" }]);
      }
      void refreshUsage();
    } catch (err) {
      void err;
      setChatError("Could not reach the server. Check your internet connection and try again.");
    } finally { setChatLoading(false); }
  }, [chatInput, chatHistory, chatDomain, chatLoading, refreshUsage]);

  const task = TASKS.find((t) => t.id === selectedTask)!;

  return (
    <div className="workspace-section">
      {!hasApiKey && (
        <div className="workspace-alert" role="alert">
          <strong>AI is temporarily unavailable.</strong> Please try again later.
        </div>
      )}

      <nav className="ai-tabs" role="tablist" aria-label="AI Studio sections">
        {(["tools", "chat", "config", "usage"] as Tab[]).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={tab === t ? "is-active" : ""}>
            {t === "tools" && <Sparkles size={14} />}
            {t === "chat" && <MessageSquare size={14} />}
            {t === "config" && <Settings2 size={14} />}
            {t === "usage" && <Zap size={14} />}
            {t === "tools" ? "SEO Tools" : t === "config" ? "Configuration" : t.charAt(0).toUpperCase() + t.slice(1)}
          </button>
        ))}
      </nav>

      {/* ── TOOLS TAB ── */}
      {tab === "tools" && (
        <div className="ai-panel">
          <div className="ai-task-grid">
            {TASKS.map((t) => (
              <button key={t.id} className={`ai-task-card${selectedTask === t.id ? " is-active" : ""}`} aria-pressed={selectedTask === t.id} onClick={() => { setSelectedTask(t.id); setTaskResult(""); setTaskError(""); setTaskMeta(null); window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 0); }}>
                <strong>{t.label}</strong>
                <span>{t.description}</span>
              </button>
            ))}
          </div>

          <div className="ai-generate-form" ref={formRef}>
            <div className="ai-task-head" aria-live="polite">
              <h3>{task.label}</h3>
              <p>{task.description}</p>
            </div>
            <div className="ai-form-row">
              <label>Website</label>
              <div className="ai-select-wrap">
                <select value={taskDomain} onChange={(e) => { setTaskDomain(e.target.value); setTaskFields({}); setDefaults(null); setTaskResult(""); setTaskError(""); }} disabled={!websites.length}>
                  {!websites.length && <option value="">No websites added</option>}
                  {websites.map((w) => <option key={w.domain} value={w.domain}>{w.name}</option>)}
                </select>
                <ChevronDown size={14} />
              </div>
            </div>

            {(task.fields.includes("url") || task.fields.includes("title")) && !!defaults?.pages.length && (
              <div className="ai-form-row">
                <label>Start from a crawled page</label>
                <div className="ai-select-wrap">
                  <select value="" onChange={(e) => { const page = defaults.pages.find((p) => p.url === e.target.value); if (page) setTaskFields((p) => ({ ...p, url: page.url, title: page.title, description: page.description })); }}>
                    <option value="">Choose a page to fill the fields…</option>
                    {defaults.pages.map((p) => <option key={p.url} value={p.url}>{p.title ? `${p.title.slice(0, 60)} — ` : ""}{p.url.replace(/^https?:\/\//, "").slice(0, 60)}</option>)}
                  </select>
                  <ChevronDown size={14} />
                </div>
              </div>
            )}
            {task.fields.includes("keyword") && (
              <div className="ai-form-row">
                <label>Target keyword</label>
                <input type="text" placeholder="e.g. handcrafted wooden furniture" value={taskFields.keyword ?? ""} onChange={(e) => setTaskFields((p) => ({ ...p, keyword: e.target.value }))} />
                {!!defaults?.keywords.length && <div className="ai-chips" aria-label="Keywords from your saved data">{defaults.keywords.map((k) => <button type="button" key={k} className={taskFields.keyword === k ? "is-active" : ""} onClick={() => setTaskFields((p) => ({ ...p, keyword: k }))}>{k}</button>)}</div>}
              </div>
            )}
            {task.fields.includes("title") && (
              <div className="ai-form-row">
                <label>Current page title</label>
                <input type="text" placeholder="Current or draft title" value={taskFields.title ?? ""} onChange={(e) => setTaskFields((p) => ({ ...p, title: e.target.value }))} />
              </div>
            )}
            {task.fields.includes("url") && (
              <div className="ai-form-row">
                <label>Page URL</label>
                <input type="url" placeholder="https://example.com/page" value={taskFields.url ?? ""} onChange={(e) => setTaskFields((p) => ({ ...p, url: e.target.value }))} />
              </div>
            )}
            {task.fields.includes("description") && (
              <div className="ai-form-row">
                <label>Page description</label>
                <textarea placeholder="Brief description of the page or website" rows={2} value={taskFields.description ?? ""} onChange={(e) => setTaskFields((p) => ({ ...p, description: e.target.value }))} />
              </div>
            )}
            {task.fields.includes("content") && (
              <div className="ai-form-row">
                <label>Page content</label>
                <textarea placeholder="Paste the page body text to analyse" rows={5} value={taskFields.content ?? ""} onChange={(e) => setTaskFields((p) => ({ ...p, content: e.target.value }))} />
              </div>
            )}

            {task.fields.includes("pageType") && (
              <div className="ai-form-row">
                <label>Page type</label>
                <input type="text" placeholder="e.g. blog post, product page, landing page" value={taskFields.pageType ?? ""} onChange={(e) => setTaskFields((p) => ({ ...p, pageType: e.target.value }))} />
              </div>
            )}
            {task.fields.includes("targetAudience") && (
              <div className="ai-form-row">
                <label>Target audience</label>
                <input type="text" placeholder="e.g. small business owners, fitness beginners" value={taskFields.targetAudience ?? ""} onChange={(e) => setTaskFields((p) => ({ ...p, targetAudience: e.target.value }))} />
              </div>
            )}
            {task.fields.includes("wordCountTarget") && (
              <div className="ai-form-row">
                <label>Target word count</label>
                <input type="text" placeholder="e.g. 1,000–1,500 words" value={taskFields.wordCountTarget ?? ""} onChange={(e) => setTaskFields((p) => ({ ...p, wordCountTarget: e.target.value }))} />
              </div>
            )}
            {task.fields.includes("competitors") && (
              <div className="ai-form-row">
                <label>Competitor URLs to outperform</label>
                <textarea placeholder="One URL per line (optional)" rows={2} value={taskFields.competitors ?? ""} onChange={(e) => setTaskFields((p) => ({ ...p, competitors: e.target.value }))} />
              </div>
            )}

            {(task.id === "audit-summary" || task.id === "report-narrative") && (
              <p className="ai-data-note">
                {task.id === "audit-summary"
                  ? (defaults ? (defaults.hasAudit ? "Uses this website’s latest completed site audit and its open issues." : "No completed site audit yet for this website. Run a site audit first.") : "Checking saved data…")
                  : (defaults ? (defaults.hasAudit || defaults.hasSearchConsole ? `Uses this website’s ${[defaults.hasAudit && "latest audit", defaults.hasSearchConsole && "Search Console queries"].filter(Boolean).join(" and ")}.` : "No saved audit or Search Console data yet for this website.") : "Checking saved data…")}
              </p>
            )}
            {task.id !== "audit-summary" && task.id !== "report-narrative" && defaults && (defaults.hasAudit || defaults.hasSearchConsole) && config.mode === "langchain" && <p className="ai-data-note">The answer is also grounded in this website’s saved audit and search data.</p>}

            <div className="ai-form-actions">
              <span className="ai-mode-badge">
                {config.mode === "langchain" ? <><Layers size={12} /> With site data</> : <><Cpu size={12} /> Direct</>}
                <span>{models.find((m) => m.id === config.model)?.label ?? config.model}</span>
              </span>
              <button className="workspace-primary-link ai-run-btn" onClick={runTask} disabled={generating || !hasApiKey}>
                {generating ? <><Loader2 size={14} className="ai-spin" /> Generating…</> : <><Sparkles size={14} /> Generate</>}
              </button>
            </div>

            {taskError && <p className="ai-error" role="alert">{taskError}</p>}

            {taskResult && (
              <div className="ai-result">
                {taskMeta && (
                  <p className="ai-result-meta">
                    {taskMeta.model} · {taskMeta.mode} · {fmt(taskMeta.tokens)} tokens · {fmtCost(taskMeta.costUsd)} · {elapsed(taskMeta.durationMs)}
                  </p>
                )}
                <pre className="ai-result-text">{taskResult}</pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── CHAT TAB ── */}
      {tab === "chat" && (
        <div className="ai-panel ai-chat-panel">
          <div className="ai-chat-header">
            <Bot size={16} />
            <strong>AI SEO Assistant</strong>
            <span className="ai-mode-badge">
              {config.mode === "langchain" ? <><Layers size={12} /> With site data</> : <><Cpu size={12} /> Direct</>}
            </span>
            <div className="ai-select-wrap ai-chat-domain">
              <select value={chatDomain} onChange={(e) => setChatDomain(e.target.value)}>
                <option value="">No website context</option>
                {websites.map((w) => <option key={w.domain} value={w.domain}>{w.name}</option>)}
              </select>
              <ChevronDown size={12} />
            </div>
          </div>

          <div className="ai-chat-messages">
            {!chatHistory.length && (
              <div className="ai-chat-empty">
                <Bot size={28} />
                <p>Ask me anything about SEO — keyword strategy, technical fixes, content improvements, or how to read your audit data.</p>
                {config.mode === "langchain" && chatDomain && <p className="ai-chat-rag-hint">RAG active: answers will be grounded in your ingested data for <strong>{chatDomain}</strong>.</p>}
              </div>
            )}
            {chatHistory.map((turn, i) => (
              <div key={i} className={`ai-message ai-message-${turn.role}`}>
                <div className="ai-message-bubble">{turn.content}</div>
              </div>
            ))}
            {chatLoading && (
              <div className="ai-message ai-message-assistant">
                <div className="ai-message-bubble ai-typing"><Loader2 size={13} className="ai-spin" /> Thinking…</div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {chatError && (
            <div className="ai-error" role="alert" style={{ margin: "8px 12px", display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: "8px" }}>
              <span><strong>Error:</strong> {chatError}</span>
              <button type="button" onClick={() => setChatError("")} aria-label="Dismiss error" style={{ background: "none", border: 0, cursor: "pointer", color: "inherit", padding: 0, fontSize: "16px", lineHeight: 1 }}>×</button>
            </div>
          )}

          <form className="ai-chat-input" onSubmit={(e) => { e.preventDefault(); void sendChat(); }}>
            <input type="text" placeholder="Ask an SEO question…" value={chatInput} onChange={(e) => setChatInput(e.target.value)} disabled={chatLoading || !hasApiKey} />
            <button type="submit" disabled={!chatInput.trim() || chatLoading || !hasApiKey} aria-label="Send">
              <Send size={15} />
            </button>
          </form>

          {chatHistory.length > 0 && (
            <button className="ai-clear-chat" onClick={() => setChatHistory([])}>Clear conversation</button>
          )}
        </div>
      )}

      {/* ── CONFIG TAB ── */}
      {tab === "config" && (
        <div className="ai-panel ai-config-panel">
          <div className="ai-config-section">
            <h3>AI provider</h3>
            <p>AI calls go through the Vercel AI SDK: OpenRouter when its key is set, otherwise Google Gemini.</p>
            <div className="ai-status-row">
              <span className={`ai-status-dot ${hasApiKey ? "is-green" : "is-red"}`} />
              <span>{hasApiKey ? "AI is available" : "AI is temporarily unavailable"}</span>
            </div>
          </div>

          <div className="ai-config-section">
            <h3>Execution mode</h3>
            <p>Direct sends only your request. With site data also adds the content saved from your website.</p>
            <div className="ai-mode-toggle">
              {(["raw", "langchain"] as AiMode[]).map((m) => (
                <button key={m} className={config.mode === m ? "is-active" : ""} onClick={() => { setConfig((c) => ({ ...c, mode: m })); void saveConfig({ mode: m }); }} disabled={saving}>
                  {m === "raw" ? <><Cpu size={14} /> Direct</> : <><Layers size={14} /> With site data</>}
                </button>
              ))}
            </div>
          </div>

          <div className="ai-config-section">
            <h3>Gemini model</h3>
            <p>Select the model used for generation. Preview models may change without notice.</p>
            <div className="ai-model-list">
              {models.map((m) => (
                <label key={m.id} className={`ai-model-row${config.model === m.id ? " is-selected" : ""}`}>
                  <input type="radio" name="model" value={m.id} checked={config.model === m.id} onChange={() => { setConfig((c) => ({ ...c, model: m.id })); void saveConfig({ model: m.id }); }} />
                  <span>
                    <strong>{m.label}{m.recommended ? " ✓" : ""}{m.preview ? " (preview)" : ""}</strong>
                    <small>In: ${(m.inputPerMillion).toFixed(3)}/M · Out: ${(m.outputPerMillion).toFixed(3)}/M tokens</small>
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div className="ai-config-section">
            <h3>Connection test</h3>
            <p>Sends a single test prompt to verify the API key and model are working.</p>
            <div className="ai-test-row">
              <button className="workspace-outline-link" onClick={testConnection} disabled={testing || !hasApiKey}>
                {testing ? <><Loader2 size={13} className="ai-spin" /> Testing…</> : <><RefreshCw size={13} /> Test connection</>}
              </button>
              {connectionStatus && (
                <span className={`ai-connection-result ${connectionStatus.ok ? "is-ok" : "is-err"}`}>
                  {connectionStatus.ok ? "Connected ✓" : `Failed: ${connectionStatus.error}`}
                </span>
              )}
            </div>
          </div>

          <div className="ai-config-section">
            <h3><Database size={14} style={{ display: "inline", marginRight: 6 }} />Knowledge Base</h3>
            <p>Ingest website content so the AI can answer grounded questions about your sites. Used by the With site data mode.</p>

            {kbLoading ? (
              <p className="ai-saving"><Loader2 size={13} className="ai-spin" /> Loading…</p>
            ) : kbDomains.length > 0 ? (
              <div className="ai-kb-domains">
                {kbDomains.map((d) => (
                  <div key={d} className="ai-kb-domain-row">
                    <span>{d}</span>
                    <button className="ai-kb-delete" onClick={() => void deleteKbDomain(d)} title={`Remove all ingested data for ${d}`}>
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="ai-empty">No content ingested yet.</p>
            )}

            <div className="ai-kb-form">
              <div className="ai-form-row">
                <label>Website</label>
                <div className="ai-select-wrap">
                  <select value={kbIngestDomain} onChange={(e) => setKbIngestDomain(e.target.value)} disabled={!websites.length}>
                    {!websites.length && <option value="">No websites added</option>}
                    {websites.map((w) => <option key={w.domain} value={w.domain}>{w.name}</option>)}
                  </select>
                  <ChevronDown size={14} />
                </div>
              </div>
              <div className="ai-form-row">
                <label>Content type</label>
                <div className="ai-select-wrap">
                  <select value={kbIngestType} onChange={(e) => setKbIngestType(e.target.value)}>
                    <option value="content">Content / copy</option>
                    <option value="audit">Audit findings</option>
                    <option value="keyword">Keyword data</option>
                    <option value="search_console">Search Console data</option>
                    <option value="research">Research notes</option>
                  </select>
                  <ChevronDown size={14} />
                </div>
              </div>
              <div className="ai-form-row">
                <label>Content to ingest</label>
                <textarea placeholder="Paste page content, audit data, or keyword research…" rows={5} value={kbIngestContent} onChange={(e) => setKbIngestContent(e.target.value)} />
              </div>
              {kbError && <p className="ai-error" role="alert">{kbError}</p>}
              {kbSuccess && <p className="ai-success" role="status">{kbSuccess}</p>}
              <button className="workspace-primary-link ai-run-btn" onClick={ingestContent} disabled={kbIngesting || !kbIngestContent.trim() || !kbIngestDomain || !hasApiKey}>
                {kbIngesting ? <><Loader2 size={14} className="ai-spin" /> Ingesting…</> : <><Upload size={14} /> Ingest content</>}
              </button>
            </div>
          </div>

          {saving && <p className="ai-saving">Saving…</p>}
        </div>
      )}

      {/* ── USAGE TAB ── */}
      {tab === "usage" && (
        <div className="ai-panel">
          <div className="ai-usage-header">
            <h3>Last 30 days</h3>
            <button className="workspace-outline-link ai-refresh-btn" onClick={refreshUsage}><RefreshCw size={13} /> Refresh</button>
          </div>

          {stats ? (
            <>
              <div className="ai-kpi-row">
                <div className="ai-kpi"><strong>{fmt(stats.totalRequests)}</strong><span>Requests</span></div>
                <div className="ai-kpi"><strong>{fmt(stats.successCount)}</strong><span>Successful</span></div>
                <div className="ai-kpi"><strong>{fmt(stats.totalTokens)}</strong><span>Tokens</span></div>
                <div className="ai-kpi"><strong>{fmtCost(stats.totalCostUsd)}</strong><span>Est. cost</span></div>
              </div>

              {Object.keys(stats.byTask).length > 0 && (
                <div className="ai-usage-tasks">
                  <h4>By task</h4>
                  {Object.entries(stats.byTask).sort((a, b) => b[1] - a[1]).map(([t, n]) => (
                    <div key={t} className="ai-usage-task-row">
                      <span>{t}</span><span>{fmt(n)}</span>
                    </div>
                  ))}
                </div>
              )}

              {stats.recent.length > 0 && (
                <div className="ai-usage-log">
                  <h4>Recent requests</h4>
                  <table>
                    <thead><tr><th>Task</th><th>Mode</th><th>Model</th><th>Tokens</th><th>Cost</th><th>Time</th><th>Status</th></tr></thead>
                    <tbody>
                      {stats.recent.map((r, i) => (
                        <tr key={i} className={r.success ? "" : "ai-row-err"}>
                          <td>{r.task}</td>
                          <td>{r.mode}</td>
                          <td>{r.model.replace("gemini-", "").replace("-preview", "…")}</td>
                          <td>{fmt(r.tokens)}</td>
                          <td>{fmtCost(r.costUsd)}</td>
                          <td>{elapsed(r.durationMs)}</td>
                          <td>{r.success ? "✓" : r.error ?? "err"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          ) : (
            <p className="ai-empty">No usage data yet. Run an AI task or chat to see statistics here.</p>
          )}
        </div>
      )}
    </div>
  );
}
