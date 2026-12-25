// Live model scenarios: the real agent on Groq, one test per way a site can be connected. Skipped without GROQ_API_KEY.
// Run: node --env-file=.env --import tsx --test tests/integration/agent-live-scenarios.test.mjs
// Free-tier Groq allows about 8,000 tokens a minute, so the scenarios wait between runs.
import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { startDb, seedSite } from "./harness.mjs";
import { runAgent } from "../../src/lib/agent/runner.ts";
import { ensureKey } from "../../src/lib/agent/snippet.ts";

process.env.AUTH_SECRET ||= "t".repeat(40);
const live = Boolean(process.env.GROQ_API_KEY);
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
let env;
before(async () => { if (live) env = await startDb(); });
after(async () => { await env?.stop(); });
beforeEach(async () => {
  if (!live) return;
  for (const c of await env.db.listCollections().toArray()) await env.db.collection(c.name).deleteMany({});
  await pause(25_000);
});

const ask = async (message) => {
  const events = [];
  const out = await runAgent({ db: env.db, userId: "user-1", domain: "example.com", message, history: [], emit: (e) => events.push(e) });
  const proposals = await env.db.collection("agent_change_proposals").find({}).toArray();
  const tools = events.filter((e) => e.type === "tool").map((e) => e.name);
  console.log(`  tools: ${tools.join(", ") || "none"} | proposals: ${proposals.map((p) => `${p.method}/${p.kind}`).join(", ") || "none"}`);
  return { out, events, proposals, tools };
};
const clean = (events, out) => {
  assert.equal(events.some((e) => e.type === "error"), false, "the run must not fail");
  assert.ok(out.answer.length > 40, "the agent must answer");
};

test("WordPress connected: fixes are recorded as proposals and never applied", { skip: !live, timeout: 240_000 }, async () => {
  await seedSite(env.db, { wordpress: true });
  const { out, events, proposals } = await ask("Resolve all my open SEO issues");
  clean(events, out);
  assert.ok(proposals.length >= 1, "at least one fix is proposed");
  for (const p of proposals) assert.equal(p.status, "proposed", "the agent can only propose");
});

test("script installed: fixes use method script, the only method that works on this site", { skip: !live, timeout: 240_000 }, async () => {
  await seedSite(env.db, { wordpress: false });
  const site = await env.db.collection("websites").findOne({ domain: "example.com" });
  await ensureKey(env.db, site);
  await env.db.collection("websites").updateOne({ _id: site._id }, { $set: { snippetInstalledAt: new Date(), platform: "shopify" } });
  const { out, events, proposals } = await ask("Resolve all my open SEO issues");
  clean(events, out);
  assert.ok(proposals.length >= 1, "at least one fix is proposed");
  for (const p of proposals) { assert.equal(p.method, "script", `unexpected method ${p.method}`); assert.equal(p.status, "proposed"); }
});

test("Shopify with nothing connected: no proposals, exact values and the platform's steps instead", { skip: !live, timeout: 240_000 }, async () => {
  await seedSite(env.db, { wordpress: false });
  await env.db.collection("websites").updateOne({ domain: "example.com" }, { $set: { platform: "shopify" } });
  const { out, events, proposals, tools } = await ask("Resolve all my open SEO issues. I will apply them myself: give me the values and steps.");
  clean(events, out);
  assert.equal(proposals.length, 0, "SEO Studio cannot edit this site, so nothing may be proposed");
  assert.equal(tools.includes("propose_changes"), false);
  assert.match(out.answer, /Online Store|Search engine listing|theme|Shopify/i, "the answer carries the Shopify steps");
});

test("typing 'approved' never reaches the model and points to the buttons", { skip: !live, timeout: 120_000 }, async () => {
  await seedSite(env.db, { wordpress: true });
  const site = await env.db.collection("websites").findOne({ domain: "example.com" });
  await env.db.collection("agent_change_proposals").insertOne({ proposalId: "p1", ownerId: "user-1", organizationId: site.organizationId, websiteDomain: "example.com", kind: "meta_title", method: "wordpress", status: "proposed", target: { url: "https://example.com/hello/", postId: 7 }, after: "New", rationale: "reason for this change", createdAt: new Date() });
  const { out, events } = await ask("approved");
  assert.equal(events.find((e) => e.type === "start").model, "none", "no model call was made");
  assert.match(out.answer, /buttons below/);
  assert.equal(events.some((e) => e.type === "proposals"), true);
});
