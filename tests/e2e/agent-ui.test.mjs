// Browser end-to-end test of the SEO agent dashboard: real Next server, real in-memory MongoDB, real Chromium.
// Needs: cd worker && npm ci && npx playwright install chromium
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { once } from "node:events";
import { startDb, seedSite } from "../integration/harness.mjs";
import { encode } from "@auth/core/jwt";

const require = createRequire(new URL("../../worker/package.json", import.meta.url));
const { chromium } = require("playwright");

const PORT = 3217;
const ORIGIN = `http://localhost:${PORT}`;
const SECRET = "e2e-secret-e2e-secret-e2e-secret-1234";
const USER = "e2e-user-1";
const shot = async (name) => { if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png`, fullPage: true }); };
const apiState = async (name) => (await page.evaluate(() => fetch("/api/agent/skills").then((r) => r.json()))).skills.find((s) => s.name === name)?.enabled;
let env, server, browser, context, page, logs = "";

async function waitForServer() {
  const deadline = Date.now() + 180_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Next exited early:\n${logs.slice(-3000)}`);
    try { const res = await fetch(`${ORIGIN}/api/health`); if (res.status < 500) return; } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error(`Next did not start:\n${logs.slice(-3000)}`);
}

test.before(async () => {
  env = await startDb();
  await seedSite(env.db, { userId: USER, domain: "example.com" });
  server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", "-p", String(PORT)], {
    detached: true,
    cwd: new URL("../../", import.meta.url),
    env: { ...process.env, MONGODB_URI: `${env.uri}seo_studio_test`, AUTH_SECRET: SECRET, AUTH_URL: ORIGIN, NEXTAUTH_URL: ORIGIN, NEXT_PUBLIC_APP_URL: ORIGIN, APP_URL: ORIGIN, GROQ_API_KEY: "", OPENROUTER_API_KEY: "", GEMINI_API_KEY: "", NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  server.stdout.on("data", (d) => { logs += d; });
  server.stderr.on("data", (d) => { logs += d; });
  await waitForServer();
  const token = await encode({ token: { sub: USER, jti: "e2e-session-1", email: "e2e@example.com", name: "E2E" }, secret: SECRET, salt: "authjs.session-token", maxAge: 3600 });
  browser = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" })); // falls back to the installed Chrome when the Playwright browser is not downloaded
  context = await browser.newContext();
  await context.addCookies([{ name: "authjs.session-token", value: token, url: ORIGIN, httpOnly: true, sameSite: "Lax" }]);
  // Next compiles routes on first use in dev mode, and a late compile can reload the page under a running test: compile everything first.
  const headers = { origin: ORIGIN, "content-type": "application/json" };
  for (const path of ["/dashboard/agent", "/dashboard/agent?tab=skills", "/dashboard/agent?tab=changes", "/api/agent/config", "/api/agent/skills", "/api/agent/skills/none", "/api/agent/proposals?domain=example.com", "/api/agent/resolution?domain=example.com", "/api/agent/jobs/none", "/dashboard/ai", "/api/ai/site-defaults?domain=example.com", "/dashboard/visibility", "/dashboard/visibility/example.com", "/api/sites/example.com/visibility", "/api/agent/github?domain=example.com"]) await context.request.get(`${ORIGIN}${path}`, { timeout: 180_000 });
  await context.request.post(`${ORIGIN}/api/agent/skills`, { headers, data: {}, timeout: 180_000 });
  await context.request.patch(`${ORIGIN}/api/agent/skills/none`, { headers, data: { enabled: true }, timeout: 180_000 });
  await context.request.delete(`${ORIGIN}/api/agent/skills/none`, { headers, timeout: 180_000 });
  await context.request.post(`${ORIGIN}/api/agent/resolution`, { headers, data: { domain: "example.com", action: "nothing" }, timeout: 180_000 });
  await context.request.post(`${ORIGIN}/api/agent/chat`, { headers, data: { message: "hi", domain: "example.com" }, timeout: 180_000 });
  page = await context.newPage();
  page.on("pageerror", (error) => { logs += `\n[pageerror] ${error.message}`; });
  page.on("console", (m) => { if (m.type() === "error") logs += `\n[console] ${m.text()}`; });
});

test.after(async () => {
  if (process.env.E2E_LOGS) console.log(logs.slice(-4000));
  await browser?.close();
  if (server && server.exitCode === null) { try { process.kill(-server.pid, "SIGTERM"); } catch { server.kill("SIGTERM"); } await Promise.race([once(server, "exit"), new Promise((r) => setTimeout(r, 5000))]); }
  await env?.stop();
});

test("signed-out visitors are sent to login", async () => {
  const anon = await browser.newPage();
  await anon.goto(`${ORIGIN}/dashboard/agent`, { waitUntil: "domcontentloaded" });
  await anon.waitForURL(/\/login/, { timeout: 60_000 });
  await anon.close();
});

test("agent page loads for the signed-in user with their site and the four tabs", async () => {
  await page.goto(`${ORIGIN}/dashboard/agent`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "AI agent", exact: true }).waitFor({ timeout: 90_000 });
  for (const tab of ["Agent", "Skills", "Changes", "Site tests"]) await page.getByRole("button", { name: tab, exact: true }).waitFor();
  assert.ok(await page.getByText("example.com").first().isVisible());
  await shot("1-agent");
  // the sidebar has two clearly different entries with their own icons
  const agent = page.getByRole("link", { name: "AI agent", exact: true }), connect = page.getByRole("link", { name: "Connect AI apps", exact: true });
  assert.equal(await agent.getAttribute("href"), "/dashboard/agent");
  assert.equal(await connect.getAttribute("href"), "/dashboard/ai-agents");
  assert.equal(await agent.getAttribute("aria-current"), "page");
  assert.notEqual(await agent.locator("svg").first().innerHTML(), await connect.locator("svg").first().innerHTML(), "the two entries must not share an icon");
  assert.equal(await page.getByRole("link", { name: "SEO agent", exact: true }).count(), 0);
  if (process.env.E2E_SHOTS) { await agent.scrollIntoViewIfNeeded(); const a = await agent.boundingBox(), c = await connect.boundingBox(); await page.screenshot({ path: `${process.env.E2E_SHOTS}/7-sidebar.png`, clip: { x: 0, y: Math.max(0, a.y - 60), width: 260, height: c.y + c.height - a.y + 120 } }); }
});

test("chat without a model key shows a clear error instead of failing silently", async () => {
  await ownedByReact('textarea[aria-label="Message"]');
  await page.getByLabel("Message").fill("What are my top SEO issues?");
  await page.getByRole("button", { name: "Send" }).click();
  await page.getByText("The AI agent is temporarily unavailable. Please try again later.").first().waitFor({ timeout: 30_000 });
});

test("agent replies render as Markdown (tables, bold, lists, code) and never as raw symbols or HTML", async () => {
  const markdown = [
    "Based on **December 3, 2026** data:", "", "### **Top Search Competitors**", "",
    "| Competitor Domain | Top Position | Key URLs |", "| :--- | :---: | :--- |",
    "| **semrush.com** | #1 | `/siteaudit/` (Rank #1)<br>`/position-tracking/` |", "",
    "- first point", "- second point", "", "<img src=x onerror=\"window.__xss=1\"> [bad](javascript:alert(1)) [ok](https://example.com/page)",
  ].join("\n");
  const events = [{ type: "start", skills: ["competitor-analysis"] }, { type: "tool", name: "propose_change" }, { type: "text", text: markdown }, { type: "done" }].map((e) => JSON.stringify(e)).join("\n") + "\n";
  await page.route("**/api/agent/chat", (route) => route.fulfill({ status: 200, contentType: "application/x-ndjson", body: events }));
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByText(/temporarily unavailable/i).first().waitFor({ timeout: 60_000 }); // the previous test's reply is restored, so the page is hydrated
  await ownedByReact('textarea[aria-label="Message"]');
  await page.getByLabel("Message").fill("give me competitor");
  await page.getByRole("button", { name: "Send" }).click();
  const bubble = page.locator(".ag-md").last();
  await bubble.locator("table").waitFor({ timeout: 30_000 });
  assert.equal(await bubble.locator("th").count(), 3);
  assert.equal(await bubble.locator("td strong", { hasText: "semrush.com" }).count(), 1);
  assert.equal(await bubble.locator("li").count(), 2);
  assert.equal(await bubble.locator("tbody tr").count(), 1, "<br> in a cell must not split the table row");
  assert.equal(await bubble.locator("ul").evaluate((el) => getComputedStyle(el).listStyleType), "disc");
  assert.equal(await bubble.locator("h3").count(), 1);
  const text = await bubble.innerText();
  assert.ok(!text.includes("**") && !text.includes("###") && !text.includes("| :---") && !text.includes("<br>"), `raw markdown leaked: ${text}`);
  assert.equal(await bubble.locator("img").count(), 0, "raw HTML must not render");
  assert.equal(await page.evaluate(() => window.__xss), undefined);
  assert.equal(await bubble.locator('a[href^="javascript"]').count(), 0);
  assert.equal(await bubble.locator('a[href="https://example.com/page"]').count(), 1);
  await shot("0-markdown");
  // "Review changes" opens the Changes tab, and the conversation is still there when coming back
  await page.getByRole("button", { name: "Review changes" }).click();
  await page.getByText("No changes yet.").waitFor();
  await page.getByRole("button", { name: "Agent", exact: true }).click();
  await bubble.locator("table").waitFor();
  // the conversation survives a full page reload (per website, in this browser session) and "New chat" clears it
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.locator(".ag-md table").first().waitFor({ timeout: 60_000 });
  assert.equal(await page.getByRole("button", { name: "Fix these issues" }).count(), 1);
  // follow-up actions: a click sends a ready-made prompt to the agent
  const sent = [];
  await page.unroute("**/api/agent/chat");
  await page.route("**/api/agent/chat", async (route) => { sent.push(JSON.parse(route.request().postData()).message); await route.fulfill({ status: 200, contentType: "application/x-ndjson", body: JSON.stringify({ type: "text", text: "Done." }) + "\n" }); });
  await page.getByRole("button", { name: "Fix these issues" }).click();
  await page.getByText("Done.").waitFor();
  assert.match(sent[0], /Propose fixes for the issues above/);
  assert.equal(await page.getByRole("button", { name: "Review changes" }).count(), 0, "only the last reply shows actions, and only when it proposed a change");
  await page.getByRole("button", { name: "Verify results" }).click();
  await page.waitForFunction(() => document.querySelectorAll(".ag-bubble").length >= 6);
  assert.match(sent[1], /Verify the changes/);
  await page.getByRole("button", { name: "New chat" }).click();
  await page.getByText("Ask your SEO agent").waitFor();
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByText("Ask your SEO agent").waitFor();
  await page.unroute("**/api/agent/chat");
});

/**
 * Server-rendered text (and buttons) appear before React has attached its handlers, and a dev server compiling cold can take a long
 * time to do that. A click in that window is silently lost, so wait until React owns the buttons before clicking.
 */
async function hydrated() {
  await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => Object.keys(b).some((k) => k.startsWith("__reactProps"))), null, { timeout: 120_000 });
}
/** Typing into a controlled field before React owns it is lost (the field is reset when React takes over), so wait for the field itself. */
async function ownedByReact(selector) {
  await page.waitForFunction((sel) => { const el = document.querySelector(sel); return Boolean(el) && Object.keys(el).some((k) => k.startsWith("__reactProps")); }, selector, { timeout: 120_000 });
}
async function openTab(name) {
  await hydrated();
  await page.getByRole("button", { name, exact: true }).click();
}

/** On a failure, say what the page looked like and what the server logged, so a flaky first run can be explained. */
async function diagnose(error) {
  const body = (await page.locator("body").innerText().catch(() => "(no body)")).slice(0, 1200);
  // A new Error: Node prints the stack captured at construction, so editing error.message would not show.
  throw new Error(`${error.message}\n--- page ${page.url()}\n${body}\n--- server log tail\n${logs.slice(-2500)}`, { cause: error });
}

test("skills tab lists the 14 built-in SEO skills and manages a custom skill (create, disable, enable, delete)", async () => {
  await openTab("Skills");
  await page.getByText("technical-seo", { exact: true }).first().waitFor({ timeout: 45_000 }).catch(diagnose);
  for (const name of ["technical-seo", "schema-markup", "geo-aeo-llmo", "seo-reporting-strategy"]) await page.getByText(name, { exact: true }).first().waitFor({ timeout: 90_000 });
  const builtIn = await page.locator(".workspace-card", { hasText: "built-in" }).count();
  assert.ok(builtIn >= 14, `expected at least 14 built-in skill cards, saw ${builtIn}`);
  await page.getByText("Create a custom skill").click();
  await page.getByLabel("Skill name").fill("e2e-checklist");
  await page.getByLabel("Description").fill("Use when the user asks for the e2e checklist.");
  await page.getByLabel("Instructions").fill("# Checklist\n1. Check the title.\n");
  await page.getByRole("button", { name: "Create skill" }).click();
  await page.getByText("Created e2e-checklist.").waitFor({ timeout: 60_000 });
  const card = page.locator(".workspace-card", { hasText: "e2e-checklist" });
  await card.waitFor();
  await card.getByRole("button", { name: "Disable" }).click();
  await card.getByRole("button", { name: "Enable" }).waitFor();
  assert.equal(await apiState("e2e-checklist"), false);
  await card.getByRole("button", { name: "Enable" }).click();
  await card.getByRole("button", { name: "Disable" }).waitFor();
  assert.equal(await apiState("e2e-checklist"), true);
  await shot("2-skills");
  await card.getByRole("button", { name: "Delete" }).click();
  await card.waitFor({ state: "detached" });
  assert.equal(await apiState("e2e-checklist"), undefined);
});

test("skills tab: one-click import of the Anthropic PDF skill from GitHub (real network)", async () => {
  const button = page.getByRole("group", { name: "Recommended skills" }).or(page.locator('[aria-label="Recommended skills"]')).getByRole("button", { name: "PDF", exact: true });
  await button.click();
  await page.getByText(/Imported 1 skill/).waitFor({ timeout: 120_000 });
  const card = page.locator(".workspace-card", { hasText: "pdf" }).first();
  await card.waitFor();
  assert.match(await card.innerText(), /Apache-2\.0/);
  assert.match(await card.innerText(), /script/);
});

test("changes and site-tests tabs render for the selected website", async () => {
  await openTab("Changes");
  await page.getByText("No changes yet.").waitFor({ timeout: 30_000 });
  await shot("3-changes");
  await page.getByRole("button", { name: "Site tests", exact: true }).click();
  await page.getByText(/responsive|accessibility|regression/i).first().waitFor({ timeout: 30_000 });
  // no worker here: users see a plain notice and a disabled button, never an environment variable or a docs path
  await page.getByText("Browser tests are not set up on this server yet, so they cannot run.").waitFor();
  assert.ok(await page.getByRole("button", { name: "Run tests" }).isDisabled());
  for (const tab of ["Agent", "Skills", "Changes", "Site tests"]) {
    await page.getByRole("button", { name: tab, exact: true }).click();
    const visible = await page.locator("main, section").first().innerText();
    assert.doesNotMatch(visible, /GROQ_API_KEY|WORKER_SECRET|OPENROUTER|GEMINI_API_KEY|AI-AGENT\.md|MONGODB|\.env\b/, `${tab} tab leaks setup details`);
  }
  await shot("4-tests");
});

test("resolve all: progress panel, selective bulk approve, WordPress-not-connected state and a real re-audit that closes the issues", async () => {
  const site = await env.db.collection("websites").findOne({ domain: "example.com" });
  const scope = { organizationId: site.organizationId, websiteDomain: "example.com" };
  const proposal = (id, kind, ruleId) => ({ ...scope, ownerId: USER, proposalId: id, method: "code", kind, target: { url: "https://example.com/a" }, after: `new ${kind}`, rationale: "Evidence from the audit", issueRuleId: ruleId, status: "proposed", history: [], createdAt: new Date(), updatedAt: new Date() });
  await env.db.collection("agent_change_proposals").insertMany([proposal("p-title", "meta_title", "metadata.title_missing"), proposal("p-schema", "schema", "schema.missing")]);
  await page.goto(`${ORIGIN}/dashboard/agent?tab=changes`, { waitUntil: "domcontentloaded" });
  const panel = page.locator(".ag-resolution");
  await panel.getByRole("heading", { name: "Issue resolution" }).waitFor({ timeout: 60_000 });
  assert.equal(await panel.locator(".ag-stats > div").first().locator("strong").innerText(), "3");
  await panel.getByText("Missing title").waitFor();
  await panel.getByRole("button", { name: "Approve selected (2)" }).waitFor();
  assert.ok(await panel.getByRole("button", { name: /Apply approved/ }).isDisabled(), "no WordPress: nothing to apply from SEO Studio");
  await panel.getByText(/Nothing is connected for applying fixes/).waitFor();
  // untick one fix, approve only the other
  await page.getByLabel("Select Structured data change").uncheck();
  await panel.getByRole("button", { name: "Approve selected (1)" }).click();
  await panel.getByText("Approved 1 of 1.").waitFor();
  assert.equal((await env.db.collection("agent_change_proposals").findOne({ proposalId: "p-title" })).status, "approved");
  assert.equal((await env.db.collection("agent_change_proposals").findOne({ proposalId: "p-schema" })).status, "proposed");
  // the resolution API is a signed-in, same-origin decision route
  const noOrigin = await page.request.post(`${ORIGIN}/api/agent/resolution`, { data: { domain: "example.com", action: "approve", ids: ["p-schema"] } });
  assert.equal(noOrigin.status(), 403);
  const anon = await (await browser.newContext()).request.get(`${ORIGIN}/api/agent/resolution?domain=example.com`);
  assert.equal(anon.status(), 401);
  assert.equal((await env.db.collection("agent_change_proposals").findOne({ proposalId: "p-schema" })).status, "proposed");
  await shot("5-resolution");
  // re-audit: a real crawl of the site; issues that the new audit does not find are closed and reported before/after
  // an issue on the real home page that example.com does not have: the new crawl re-scans that page and closes it.
  // Issues on pages the crawl did not re-scan (/a, /b) are deliberately left open.
  await env.db.collection("seo_issues").insertOne({ ...scope, ruleId: "metadata.title_missing", title: "Missing title", severity: "critical", status: "open", pageUrl: "https://example.com/", evidence: "No <title> found", lastSeenAt: new Date() });
  await panel.getByRole("button", { name: "Re-audit now" }).click();
  await panel.getByText(/Re-audit started|already running/).waitFor();
  await panel.locator(".ag-result").waitFor({ timeout: 150_000 });
  const run = await env.db.collection("agent_resolution_runs").findOne({ websiteDomain: "example.com" });
  assert.equal(run.phase, "completed");
  assert.equal(run.result.openBefore, 4);
  assert.ok(run.result.resolvedIssues >= 1, `the new audit should close the home-page issue: ${JSON.stringify(run.result)}`);
  assert.ok(run.result.stillOpen.some((r) => r.ruleId === "metadata.title_missing"), "issues on pages that were not re-scanned stay open");
  assert.match(await panel.locator(".ag-result").innerText(), /Resolved \d+ issue/);
  await shot("6-resolution-done");
});

const chatStream = (items) => [{ type: "start", skills: ["technical-seo"] }, { type: "tool", name: "propose_changes" }, { type: "proposals", items }, { type: "text", text: "I recorded **3 fixes**." }, { type: "done" }].map((e) => JSON.stringify(e)).join("\n") + "\n";
async function freshChat() {
  await page.evaluate(() => window.sessionStorage.clear()); // the saved conversation is restored after load, so clear it before navigating
  await page.goto(`${ORIGIN}/dashboard/agent`, { waitUntil: "domcontentloaded" });
  await page.getByText("Ask your SEO agent").waitFor({ timeout: 60_000 });
  await ownedByReact('textarea[aria-label="Message"]');
}

test("chat: fix cards show before/after and one click applies live, verifies the page and offers a re-audit (resolution API mocked)", async () => {
  await freshChat();
  const card = (id, kind, method, before, after) => ({ proposalId: id, kind, method, status: "proposed", url: `https://example.com/${id}/`, before, after, rationale: "The audit found this missing.", issueRuleId: "metadata.title_missing" });
  const calls = [];
  await page.route("**/api/agent/chat", (route) => route.fulfill({ status: 200, contentType: "application/x-ndjson", body: chatStream([card("a", "meta_title", "wordpress", "Old title", "A better title"), card("b", "meta_description", "wordpress", "", "A clear description"), card("c", "schema", "code", "", "{\"@type\":\"Organization\"}")]) }));
  await page.route("**/api/agent/resolution", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const body = JSON.parse(route.request().postData());
    calls.push(body);
    const json = body.action === "approve" ? { results: body.ids.map((id) => ({ id, ok: true })) }
      : body.action === "apply" ? { results: body.ids.map((id) => ({ id, ok: true, verified: id === "a" })) }
      : { jobId: "j", started: true };
    await route.fulfill({ status: body.action === "reaudit" ? 202 : 200, contentType: "application/json", body: JSON.stringify(json) });
  });
  await page.getByLabel("Message").fill("Review my open SEO issues and propose fixes");
  await page.getByRole("button", { name: "Send" }).click();
  const batch = page.locator(".ag-batch");
  await batch.getByText("3 fixes ready for your approval").waitFor({ timeout: 30_000 });
  await batch.getByText("Old title").waitFor();
  await batch.getByText("A better title").waitFor();
  assert.equal(await page.locator(".ag-md strong", { hasText: "3 fixes" }).count(), 1);
  await batch.getByRole("button", { name: "Apply all live (2)" }).waitFor();
  await batch.getByRole("button", { name: "Connect GitHub to apply code fixes" }).waitFor();
  await batch.getByRole("button", { name: "Approve for my coding agent (1)" }).waitFor();
  await shot("8-chat-fixes");
  await batch.getByRole("button", { name: "Apply all live (2)" }).click();
  await batch.getByText("Live and verified").waitFor();
  await batch.getByText(/does not show it yet/).waitFor();
  assert.deepEqual(calls.map((c) => [c.action, c.ids]), [["approve", ["a", "b"]], ["apply", ["a", "b"]]]);
  await batch.getByRole("button", { name: "Approve for my coding agent (1)" }).click();
  await batch.getByText(/Your coding agent can now implement it/).waitFor();
  await batch.getByRole("button", { name: "Re-audit to confirm" }).click();
  await batch.getByText(/Re-audit started/).waitFor();
  assert.equal(calls.at(-1).action, "reaudit");
  await shot("9-chat-applied");
  await page.unroute("**/api/agent/chat");
  await page.unroute("**/api/agent/resolution");
});

test("chat: applying a fix the site cannot take shows the real error and marks the change failed (real backend)", async () => {
  const site = await env.db.collection("websites").findOne({ domain: "example.com" });
  const scope = { organizationId: site.organizationId, websiteDomain: "example.com" };
  await env.db.collection("wordpress_content").updateOne({ ...scope, wordpressPostId: 7 }, { $set: { url: "https://example.com/hello/" } });
  await env.db.collection("websites").updateOne({ _id: site._id }, { $set: { pluginTokenEncrypted: "not-a-real-token", pluginConnectedAt: new Date(), url: "https://example.com/" } });
  await env.db.collection("agent_change_proposals").insertOne({ ...scope, ownerId: USER, proposalId: "wp-fail", method: "wordpress", kind: "meta_title", target: { url: "https://example.com/hello/", postId: 7 }, before: "Old title", after: "New title", rationale: "The audit found a weak title.", status: "proposed", history: [], createdAt: new Date(), updatedAt: new Date() });
  try {
    await freshChat();
    await page.route("**/api/agent/chat", (route) => route.fulfill({ status: 200, contentType: "application/x-ndjson", body: chatStream([{ proposalId: "wp-fail", kind: "meta_title", method: "wordpress", status: "proposed", url: "https://example.com/hello/", before: "Old title", after: "New title", rationale: "The audit found a weak title." }]) }));
    await ownedByReact('textarea[aria-label="Message"]');
    await page.getByLabel("Message").fill("fix my title");
    await page.getByRole("button", { name: "Send" }).click();
    const batch = page.locator(".ag-batch");
    await batch.getByRole("button", { name: "Apply live", exact: true }).click();
    await batch.getByText("Needs attention").waitFor({ timeout: 30_000 });
    await batch.getByRole("alert").waitFor();
    assert.equal((await env.db.collection("agent_change_proposals").findOne({ proposalId: "wp-fail" })).status, "failed");
    assert.equal(await batch.getByRole("button", { name: "Re-audit to confirm" }).count(), 0, "nothing was applied, so there is nothing to confirm");
  } finally {
    await page.unroute("**/api/agent/chat");
    await env.db.collection("websites").updateOne({ _id: site._id }, { $unset: { pluginTokenEncrypted: "" } });
  }
});

const VISIBLE_RICH = `<html lang="en"><head><title>How our verified service helps local businesses</title><meta name="description" content="A clear summary that explains the service, the people responsible, and the evidence customers can review."><script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": [{ "@type": "Organization", name: "Example" }, { "@type": "FAQPage", mainEntity: [] }] })}</script></head><body><h1>Our service</h1><h2>How does this service work?</h2><p>This explanation provides a concise answer with useful context and verifiable steps for readers who need to understand the service.</p></body></html>`;

test("AI Studio: each tool changes the form, and keywords, pages and notes come from the website's saved data", async () => {
  const { auditHtml } = await import("../../src/lib/seo/audit.ts");
  const { persistCrawlResult } = await import("../../src/lib/seo/persist-crawl.ts");
  const site = await env.db.collection("websites").findOne({ domain: "example.com" });
  const pages = [["/", VISIBLE_RICH], ["/about", "<html><head><title>About us page</title></head><body><p>Hi</p></body></html>"]].map(([path, html]) => auditHtml(`https://example.com${path}`, `https://example.com${path}`, 200, html, new Headers()));
  await persistCrawlResult({ db: env.db, site, ownerId: USER, auditId: "e2e-audit", pages, skippedByRobots: 0, failedPages: 0, searchAccess: { robotsTxt: { available: true, statusCode: 200 }, bots: { GPTBot: "allowed_on_root", "OAI-SearchBot": "not_specified", ClaudeBot: "blocked_on_root", PerplexityBot: "unknown", "Google-Extended": "not_specified" }, llmsTxt: { status: "not_found", statusCode: 404, bytes: null } }, startedAt: new Date() });
  await env.db.collection("google_search_console_reports").insertOne({ organizationId: site.organizationId, websiteDomain: "example.com", dimension: "query", generatedAt: new Date(), rows: [{ keys: ["oak dining tables"], clicks: 2, impressions: 300, position: 9 }] });

  await page.goto(`${ORIGIN}/dashboard/ai`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "AI Studio", exact: true }).waitFor({ timeout: 90_000 });
  // no env-var names or setup instructions for end users
  assert.doesNotMatch(await page.locator("body").innerText(), /GROQ_API_KEY|OPENROUTER|GEMINI_API_KEY|\.env\b/);
  const form = page.locator(".ai-generate-form");
  await form.getByRole("heading", { name: "SEO Titles" }).waitFor();
  // keyword chips come from the saved primary keywords and Search Console queries
  await form.getByRole("button", { name: "oak dining tables" }).waitFor({ timeout: 30_000 });
  await form.getByRole("button", { name: "seo audit" }).click();
  assert.equal(await form.getByPlaceholder("e.g. handcrafted wooden furniture").inputValue(), "seo audit");
  // the crawled pages fill url, title and description
  await form.locator("select").nth(1).selectOption({ label: /About us page/ }).catch(async () => { const value = await form.locator("select").nth(1).locator("option", { hasText: "About us page" }).getAttribute("value"); await form.locator("select").nth(1).selectOption(value); });
  assert.equal(await form.getByPlaceholder("https://example.com/page").inputValue(), "https://example.com/about");
  assert.equal(await form.getByPlaceholder("Current or draft title").inputValue(), "About us page");
  // another tool: different heading and different fields
  await page.getByRole("button", { name: /Content Brief/ }).click();
  await form.getByRole("heading", { name: "Content Brief" }).waitFor();
  await form.getByText("Target audience").waitFor();
  assert.equal(await form.getByText("Page URL").count(), 0);
  // data-driven tools say which saved data they use
  await page.getByRole("button", { name: /Audit Summary/ }).click();
  await form.getByText(/Uses this website.s latest completed site audit/).waitFor();
  await page.getByRole("button", { name: /Report Narrative/ }).click();
  await form.getByText(/latest audit and Search Console queries/).waitFor();
  await shot("8-ai-studio");

  // GEO / AEO / LLMO: run the analysis from the saved crawl in the browser
  await page.goto(`${ORIGIN}/dashboard/visibility/example.com`, { waitUntil: "domcontentloaded" });
  await page.getByRole("heading", { name: "GEO, AEO & LLMO" }).waitFor({ timeout: 90_000 });
  await page.getByRole("button", { name: "Run analysis" }).click();
  await page.getByText("Analysis saved from the latest website crawl.").waitFor({ timeout: 60_000 });
  const cards = page.locator(".visibility-score-card");
  assert.equal(await cards.count(), 3);
  const scores = await cards.locator("strong").allInnerTexts();
  assert.ok(scores.every((t) => /^\d+\/100$/.test(t.replace(/\s/g, ""))), scores.join());
  await page.getByText("ClaudeBot").waitFor();
  await page.getByText("Homepage blocked by fetched rules").waitFor();
  await page.getByText("llms.txt").first().waitFor();
  const saved = await env.db.collection("seo_visibility_reports").findOne({ websiteDomain: "example.com" });
  assert.equal(saved.pageCount, 2);
  assert.ok(saved.scores.geo > 0 && saved.scores.geo < 100, `half of the pages carry entity markup: ${JSON.stringify(saved.scores)}`);
  // no engine key in the browser: the answer-engine section does not show setup instructions
  assert.doesNotMatch(await page.locator("body").innerText(), /_API_KEY|\.env\b/);
  await shot("9-visibility");
  // the report hands its weakest signals to the agent as a ready prompt, which is only sent when the user presses Send
  await page.getByRole("link", { name: "Fix these with the AI agent" }).click();
  await page.getByRole("heading", { name: "AI agent", exact: true }).waitFor({ timeout: 90_000 });
  const prompt = await page.getByLabel("Message").inputValue();
  assert.match(prompt, /Improve my GEO, AEO and LLMO readiness \(GEO \d+, AEO \d+, LLMO \d+\)\. Weakest signals: .*Author attribution/);
});

test("agent tables with many columns keep words whole and scroll sideways instead of breaking letters", async () => {
  const table = ["| Priority | Issue / action | Why it's first | Evidence (saved audit) | Expected SEO impact | Verification steps |", "| :-- | :-- | :-- | :-- | :-- | :-- |",
    "| 1 | **Fix long H1 tags** (code change) – 3 pages | High-impact, low-effort: H1 length over 60 chars dilutes keyword relevance. | `headings.h1_long` – 3 URLs flagged | ↑ keyword-to-content relevance | 1. Approve the three proposals. 2. Run **Verify change** on each URL. |"].join("\n");
  const events = [{ type: "start", skills: [] }, { type: "text", text: table }, { type: "done" }].map((e) => JSON.stringify(e)).join("\n") + "\n";
  await page.goto(`${ORIGIN}/dashboard/agent`, { waitUntil: "domcontentloaded" });
  await hydrated();
  await page.route("**/api/agent/chat", (route) => route.fulfill({ status: 200, contentType: "application/x-ndjson", body: events }));
  await ownedByReact('textarea[aria-label="Message"]');
  await page.getByLabel("Message").fill("plan");
  await page.getByRole("button", { name: "Send" }).click();
  const wrap = page.locator(".ag-table-wrap").last();
  await wrap.waitFor({ timeout: 30_000 });
  const priority = wrap.locator("th", { hasText: "Priority" });
  assert.ok((await priority.boundingBox()).height < 50, "the Priority heading must stay on one line");
  const cell = wrap.locator("td").nth(4);
  assert.ok((await cell.boundingBox()).width >= 100, "cells must not be squeezed to a sliver");
  assert.ok(!/keyword-to-c\nontent/.test(await cell.innerText()));
  await shot("10-table");
  await page.unroute("**/api/agent/chat");
});

test("connections: the agent asks for access, GitHub is connected from the page, and code fixes become pull requests", async () => {
  // real backend: signed in, same origin, the token is never echoed back, and bad input is refused before any network call
  const headers = { origin: ORIGIN, "content-type": "application/json" };
  const state = await (await page.request.get(`${ORIGIN}/api/agent/github?domain=example.com`)).json();
  assert.deepEqual(state, { github: { connected: false }, githubApp: { available: false, pending: null }, wordpress: { connected: false, waiting: false }, platform: null, detected: null });
  assert.equal((await page.request.post(`${ORIGIN}/api/agent/github`, { data: { domain: "example.com", repo: "a/b", token: "x".repeat(30) } })).status(), 403, "needs the same origin");
  const bad = await page.request.post(`${ORIGIN}/api/agent/github`, { headers, data: { domain: "example.com", repo: "not a repo", token: "ghp_" + "x".repeat(30) } });
  assert.equal(bad.status(), 400);
  const badText = await bad.text();
  assert.match(badText, /owner\/name/);
  assert.ok(!badText.includes("xxxx"), "the token is never echoed");
  assert.equal((await (await browser.newContext()).request.get(`${ORIGIN}/api/agent/github?domain=example.com`)).status(), 401);

  await page.goto(`${ORIGIN}/dashboard/agent?tab=connections`, { waitUntil: "domcontentloaded" });
  await hydrated();
  await page.getByRole("heading", { name: "GitHub (any code site)" }).waitFor({ timeout: 60_000 });
  await page.getByRole("heading", { name: "WordPress" }).waitFor();
  await page.getByText("Not connected").first().waitFor();
  await page.getByText("How to create the token").click();
  await page.getByText(/Pull requests to Read and write|Contents.*and.*Pull requests.*Read and write/s).first().waitFor();
  assert.doesNotMatch(await page.locator(".ag").innerText(), /WORDPRESS_TOKEN_ENCRYPTION_KEY|GROQ_API_KEY|\.env\b/);
  // a refused token shows GitHub's reason, and the password field keeps no copy of it on the page
  let linked = false;
  await page.route("**/api/agent/github**", async (route) => {
    const method = route.request().method();
    if (method === "GET") return linked ? route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ github: { connected: true, repo: "acme/site", branch: "main", login: "dev-user" }, wordpress: { connected: false } }) }) : route.continue();
    if (method === "POST") {
      const body = JSON.parse(route.request().postData());
      if (body.token.startsWith("ghp_bad")) return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "GitHub rejected the access token. Reconnect GitHub with a new token." }) });
      linked = true;
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ github: { connected: true, repo: "acme/site", branch: "main", login: "dev-user" } }) });
    }
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ github: { connected: false } }) });
  });
  await page.getByLabel("Repository").fill("acme/site");
  await page.getByLabel("Access token").fill("ghp_bad" + "x".repeat(30));
  await page.getByRole("button", { name: "Connect with token" }).click();
  await page.getByRole("alert").filter({ hasText: "GitHub rejected the access token" }).waitFor();
  await page.getByLabel("Access token").fill("ghp_good" + "x".repeat(30));
  await page.getByRole("button", { name: "Connect with token" }).click();
  await page.getByText("Connected to acme/site.").waitFor();
  assert.equal(await page.getByLabel("Access token").count(), 0, "the form (and the token in it) is gone once connected");
  await shot("11-connections");

  // with GitHub connected, code fixes in the chat are pull requests, applied with one click after approval
  await page.unroute("**/api/agent/github**");
  await page.route("**/api/agent/github?*", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ github: { connected: true, repo: "acme/site", branch: "main" }, wordpress: { connected: false } }) }));
  await page.goto(`${ORIGIN}/dashboard/agent`, { waitUntil: "domcontentloaded" });
  await hydrated();
  await freshChat();
  const card = (id) => ({ proposalId: id, kind: "heading", method: "code", status: "proposed", url: `https://example.com/${id}/`, before: "<h1>A very long heading that goes past sixty characters easily</h1>", after: "<h1>Short heading</h1>", rationale: "The H1 is too long.", issueRuleId: "headings.h1_long" });
  const calls = [];
  await page.route("**/api/agent/chat", (route) => route.fulfill({ status: 200, contentType: "application/x-ndjson", body: chatStream([card("x"), card("y")]) }));
  await page.route("**/api/agent/resolution", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    const body = JSON.parse(route.request().postData()); calls.push(body.action);
    const json = body.action === "approve" ? { results: body.ids.map((id) => ({ id, ok: true })) } : { results: body.ids.map((id) => id === "y" ? { id, ok: false, error: "The file changed on GitHub after this preview was made. Ask the agent to propose the change again." } : { id, ok: true, pullRequestUrl: "https://github.com/acme/site/pull/7" }) };
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(json) });
  });
  await page.getByLabel("Message").fill("Resolve all my open SEO issues");
  await page.getByRole("button", { name: "Send" }).click();
  const batch = page.locator(".ag-batch");
  await batch.getByRole("button", { name: "Open pull requests (2)" }).waitFor({ timeout: 30_000 });
  assert.equal(await batch.getByRole("button", { name: /Connect GitHub/ }).count(), 0, "nothing asks to connect once it is connected");
  assert.equal(await batch.getByText("Code · pull request").count(), 2);
  await batch.getByRole("button", { name: "Open pull requests (2)" }).click();
  await batch.getByText("Pull request opened. It goes live when you merge it.").waitFor();
  assert.equal(await batch.getByRole("link", { name: "View pull request" }).getAttribute("href"), "https://github.com/acme/site/pull/7");
  await batch.getByText(/file changed on GitHub/).waitFor();
  assert.deepEqual(calls, ["approve", "apply"]);
  await shot("12-chat-pr");
  await page.unroute("**/api/agent/chat"); await page.unroute("**/api/agent/resolution"); await page.unroute("**/api/agent/github?*");
});
