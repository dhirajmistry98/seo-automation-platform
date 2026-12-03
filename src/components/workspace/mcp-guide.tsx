"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";

const PLACEHOLDER = "YOUR_ACCESS_KEY";

type Step = { text: string; code?: string };
type App = { id: string; name: string; signIn: "Approval screen" | "Access key"; note?: string; steps: Step[] };

/** Setup steps for each AI app. Menu names belong to those apps and can change. */
function apps(url: string, key: string): App[] {
  return [
    { id: "claude", name: "Claude (web and desktop)", signIn: "Approval screen", note: "No access key needed. Plan limits on custom connectors are set by Claude.", steps: [
      { text: "In Claude, open the connectors page (Customize → Connectors, or Settings → Connectors)." },
      { text: "Choose Add, then Custom connector. Name it SEO Studio and paste this address.", code: url },
      { text: "Click Connect. Sign in to SEO Studio and press Allow on the approval screen." },
      { text: "In a new chat, check that SEO Studio is switched on in the tools menu." },
    ] },
    { id: "claude-code", name: "Claude Code", signIn: "Access key", steps: [
      { text: "Create an access key above, then run this in your terminal.", code: `claude mcp add --transport http --scope user seo-studio ${url} --header "Authorization: Bearer ${key}"` },
      { text: "Start Claude Code and type /mcp. seo-studio should show as connected." },
    ] },
    { id: "chatgpt", name: "ChatGPT", signIn: "Approval screen", note: "Custom connectors need Developer mode. Whether you have it depends on your ChatGPT plan and workspace.", steps: [
      { text: "In ChatGPT on the web, turn on Developer mode in Settings (look under Apps or Security)." },
      { text: "Add a custom app or connector. Name it SEO Studio, paste this address and choose OAuth.", code: url },
      { text: "Sign in to SEO Studio and press Allow." },
      { text: "In a new chat, select SEO Studio from the + menu." },
    ] },
    { id: "cursor", name: "Cursor", signIn: "Access key", steps: [
      { text: "Open ~/.cursor/mcp.json (create it if missing) and add:", code: JSON.stringify({ mcpServers: { "seo-studio": { url, headers: { Authorization: `Bearer ${key}` } } } }, null, 2) },
      { text: "Restart Cursor and check the server under its MCP settings." },
    ] },
    { id: "vscode", name: "VS Code", signIn: "Access key", note: "VS Code asks for the key once and keeps it out of the file.", steps: [
      { text: "Create .vscode/mcp.json in your project with:", code: JSON.stringify({ inputs: [{ type: "promptString", id: "seo-studio-key", description: "SEO Studio access key", password: true }], servers: { "seo-studio": { type: "http", url, headers: { Authorization: "Bearer ${input:seo-studio-key}" } } } }, null, 2) },
      { text: "Start the server from that file and paste your access key when asked." },
    ] },
    { id: "gemini", name: "Gemini CLI", signIn: "Access key", note: "This is the command-line tool, not the Gemini chat website.", steps: [
      { text: "Run this in your terminal.", code: `gemini mcp add --transport http --scope user seo-studio ${url} --header "Authorization: Bearer ${key}"` },
      { text: "Start Gemini CLI and type /mcp to check the connection." },
    ] },
    { id: "other", name: "Other apps", signIn: "Access key", note: "The app must support remote MCP servers over HTTP. A chat app without MCP support cannot connect.", steps: [
      { text: "Add a remote (HTTP) MCP server with this address.", code: url },
      { text: "If the app offers OAuth, use it and approve. Otherwise add this request header.", code: `Authorization: Bearer ${key}` },
    ] },
  ];
}

const PROMPTS = [
  "Do a full SEO review of example.com. Read my live Google Search Console, Analytics and Bing data with get_live_seo_data and my saved reports with get_full_seo_review. Then give me a plan to rank higher.",
  "List my websites in SEO Studio.",
  "Give me a snapshot of example.com and tell me what to fix first. Say which data is missing.",
  "Which keywords for example.com are closest to page one? Use only the saved data.",
  "Find competitors for example.com and show the evidence links.",
];

const PROBLEMS = [
  ["401 or “unauthorized”", "The key is wrong, was replaced or was revoked. Create a new key and update the app."],
  ["The tools do not appear", "Check the address ends with /api/mcp, then remove the server, add it again and start a new chat."],
  ["“Request limit reached”", "The limit is 120 requests a minute. Wait a moment."],
  ["The AI says there is no data", "Connect Google and run a site audit first. The AI mostly reads reports already saved."],
  ["The AI answers without reading your data", "Ask: “Run get_full_seo_review first.” If the new tools are missing, remove the server and add it again."],
];

export function McpGuide({ endpoint, token, domain }: { endpoint: string; token: string; domain?: string }) {
  const [selected, setSelected] = useState("claude");
  const [copied, setCopied] = useState("");
  const url = endpoint || "https://YOUR-SITE/api/mcp";
  const list = apps(url, token || PLACEHOLDER);
  const app = list.find((item) => item.id === selected) ?? list[0];

  async function copy(value: string) {
    try { await navigator.clipboard.writeText(value); setCopied(value); setTimeout(() => setCopied(""), 1600); } catch { setCopied(""); }
  }
  const code = (value: string) => <div className="mcp-guide-code"><pre><code>{value}</code></pre><button type="button" onClick={() => void copy(value)} aria-label="Copy">{copied === value ? <Check size={14} /> : <Copy size={14} />}</button></div>;

  return <div className="mcp-guide">
    <h3>How to connect</h3>
    <p>MCP (Model Context Protocol) is a standard way for an AI app to use tools from another service. You add the address above to your AI app once, then ask questions about your websites there.</p>
    <p><b>Two ways to sign in.</b> Apps with an approval screen open SEO Studio and ask you to press Allow, so you do not need a key. Other apps need the access key.</p>
    <div className="mcp-guide-apps" role="group" aria-label="Choose your AI app">{list.map((item) => <button type="button" key={item.id} aria-pressed={item.id === app.id} onClick={() => setSelected(item.id)}>{item.name}</button>)}</div>
    <p className="mcp-guide-method">Sign-in: <b>{app.signIn}</b>{app.note ? ` · ${app.note}` : ""}</p>
    <ol>{app.steps.map((step) => <li key={step.text}><span>{step.text}</span>{step.code && code(step.code)}</li>)}</ol>
    {app.signIn === "Access key" && !token && <p className="mcp-guide-method">Replace {PLACEHOLDER} with your key. A key is shown only when you create it.</p>}

    <h3>Check that it works</h3>
    <p>{domain ? "Ask these one at a time." : "Ask these one at a time, using your own domain instead of example.com."}</p>
    {PROMPTS.map((prompt) => <div key={prompt}>{code(domain ? prompt.replaceAll("example.com", domain) : prompt)}</div>)}

    <h3>What the AI can use</h3>
    <p>It is told to read everything first: what is saved, what is missing and how old it is. Then it reads long lists page by page.</p>
    <ul>
      <li>Audits, open issues, tasks, PageSpeed results, health history, GEO readiness and AI answer checks.</li>
      <li>Live Search Console, Analytics and Bing figures, for the sources you have connected.</li>
      <li>A live graded report of up to 10 pages.</li>
      <li>Your list of websites, the latest audit summary, Search Console and Analytics reports, crawled pages and WordPress posts.</li>
      <li>Keyword opportunities, saved backlink checks, uploaded research reports and your site knowledge.</li>
      <li>Google keyword suggestions and competitor discovery, which runs a live search and saves a report.</li>
      <li>It cannot see passwords, Google sign-in tokens, other people’s websites or your widget leads.</li>
    </ul>

    <h3>Keep it safe</h3>
    <ul>
      <li>Treat the key like a password. Do not share it in screenshots, chats or code repositories.</li>
      <li>If anyone may have seen it, choose Replace access key. The old key stops working.</li>
      <li>Data the AI reads is sent to that AI company, under its privacy terms.</li>
    </ul>

    <h3>If something goes wrong</h3>
    <dl>{PROBLEMS.map(([problem, fix]) => <div key={problem}><dt>{problem}</dt><dd>{fix}</dd></div>)}</dl>
  </div>;
}
