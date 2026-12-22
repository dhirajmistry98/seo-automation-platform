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
  browser = await chromium.launch();
  context = await browser.newContext();
  await context.addCookies([{ name: "authjs.session-token", value: token, url: ORIGIN, httpOnly: true, sameSite: "Lax" }]);
  page = await context.newPage();
});

test.after(async () => {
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
  await page.getByRole("heading", { name: "SEO agent", exact: true }).waitFor({ timeout: 90_000 });
  for (const tab of ["Agent", "Skills", "Changes", "Site tests"]) await page.getByRole("button", { name: tab, exact: true }).waitFor();
  assert.ok(await page.getByText("example.com").first().isVisible());
  await shot("1-agent");
});

test("chat without a model key shows a clear error instead of failing silently", async () => {
  await page.getByLabel("Message").fill("What are my top SEO issues?");
  await page.getByRole("button", { name: "Send" }).click();
  await page.getByText(/GROQ|not configured|unavailable|API key/i).first().waitFor({ timeout: 30_000 });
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
  await page.unroute("**/api/agent/chat");
});

test("skills tab lists the 14 built-in SEO skills and manages a custom skill (create, disable, enable, delete)", async () => {
  await page.getByRole("button", { name: "Skills", exact: true }).click();
  for (const name of ["technical-seo", "schema-markup", "geo-aeo-llmo", "seo-reporting-strategy"]) await page.getByText(name, { exact: true }).first().waitFor({ timeout: 30_000 });
  const builtIn = await page.locator(".workspace-card", { hasText: "built-in" }).count();
  assert.ok(builtIn >= 14, `expected at least 14 built-in skill cards, saw ${builtIn}`);
  await page.getByText("Create a custom skill").click();
  await page.getByLabel("Skill name").fill("e2e-checklist");
  await page.getByLabel("Description").fill("Use when the user asks for the e2e checklist.");
  await page.getByLabel("Instructions").fill("# Checklist\n1. Check the title.\n");
  await page.getByRole("button", { name: "Create skill" }).click();
  await page.getByText("Created e2e-checklist.").waitFor();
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
  await page.getByRole("button", { name: "Changes", exact: true }).click();
  await page.getByText("No changes yet.").waitFor({ timeout: 30_000 });
  await shot("3-changes");
  await page.getByRole("button", { name: "Site tests", exact: true }).click();
  await page.getByText(/responsive|accessibility|regression/i).first().waitFor({ timeout: 30_000 });
  await shot("4-tests");
});
