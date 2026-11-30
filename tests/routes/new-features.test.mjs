import test from "node:test";
import assert from "node:assert/strict";
import { setup, req, ctx, fakeGemini, json } from "../support/harness.mjs";
import { parseKeywords, parseTags, keywordsCsv, MAX_KEYWORDS_PER_SITE } from "../../src/lib/seo/keyword-lists.ts";
import { parseSentiments } from "../../src/lib/ai/gemini-visibility.ts";

const publicCheck = await import("../../src/app/api/public/seo-check/route.ts");
const lists = await import("../../src/app/api/sites/[domain]/keyword-lists/route.ts");
const prompts = await import("../../src/app/api/sites/[domain]/prompt-suggestions/route.ts");
const visibility = await import("../../src/app/api/sites/[domain]/gemini-visibility/route.ts");
const P = "/api/public/seo-check", L = "/api/sites/example.com/keyword-lists", S = "/api/sites/example.com/prompt-suggestions";
const listPost = (body, opts) => lists.POST(req(L, { body, ...opts }), ctx());

test("free checker: works signed out but refuses other sites, bad addresses and private hosts", async () => {
  setup({ loggedIn: false });
  assert.equal((await publicCheck.POST(req(P, { body: { url: "example.com" }, origin: "https://evil.example" }))).status, 403);
  assert.equal((await publicCheck.POST(req(P, { body: { url: "not a url" } }))).status, 400);
  assert.equal((await publicCheck.POST(req(P, { body: { url: "http://127.0.0.1/" } }))).status, 422);
});
test("free checker: shared hourly limit applies when the visitor address is unknown", async () => {
  const t = setup({ loggedIn: false }); t.rate = { allowed: false, retryAfterSeconds: 120 };
  const res = await publicCheck.POST(req(P, { body: { url: "example.com" } }));
  assert.equal(res.status, 429); assert.equal(res.headers.get("retry-after"), "120");
  assert.equal(t.rateCalls.length, 1); assert.equal(t.rateCalls[0].limit, 100);
});
test("keyword lists: input is cleaned, de-duplicated, capped and safe in spreadsheets", () => {
  assert.deepEqual(parseKeywords(" SEO audit \nseo AUDIT\n\nlocal\u0000seo"), ["SEO audit", "local seo"]);
  assert.equal(parseKeywords(Array.from({ length: 80 }, (_, i) => `k${i}`).join("\n")).length, 50);
  assert.deepEqual(parseTags("Blog, blog , ,priority"), ["blog", "priority"]);
  assert.match(keywordsCsv([{ keyword: "=1+1", tags: [], note: 'say "hi"' }]), /"'=1\+1","","say ""hi"""/);
});
test("keyword lists: needs sign-in, origin and permission", async () => {
  setup({ loggedIn: false }); assert.equal((await lists.GET(req(L, { method: "GET" }), ctx())).status, 401);
  setup(); assert.equal((await listPost({ action: "add", keywords: "a" }, { origin: null })).status, 403);
  setup({ perms: ["reports.read"] }); assert.equal((await listPost({ action: "add", keywords: "a" })).status, 404);
});
test("keyword lists: add, update and delete stay inside the website's workspace", async () => {
  const t = setup();
  assert.equal((await listPost({ action: "add", keywords: "one\ntwo", tags: "blog" })).status, 200);
  assert.equal((await listPost({ action: "update", key: "one", note: "n" })).status, 200);
  assert.equal((await listPost({ action: "delete", key: "one" })).status, 200);
  assert.ok([...t.updates, ...t.deletes].every((u) => u.filter.organizationId === "org-1" && u.filter.websiteDomain === "example.com"));
  assert.equal((await listPost({ action: "add", keywords: " " })).status, 400);
  assert.equal((await listPost({ action: "delete", key: { $ne: "" } })).status, 400);
  t.collections.seo_keyword_lists = Array(MAX_KEYWORDS_PER_SITE).fill({});
  assert.equal((await listPost({ action: "add", keywords: "x" })).status, 409);
});
test("prompt suggestions: cleaned questions come back; failures are reported", async () => {
  setup();
  let calls = fakeGemini({ text: JSON.stringify(["Which SEO audit tool is best?", "short", 5, "Which SEO audit tool is best?"]) });
  try { assert.deepEqual((await json(await prompts.POST(req(S, { body: {} }), ctx()))).questions, ["Which SEO audit tool is best?"]); } finally { calls.restore(); }
  calls = fakeGemini({ text: "not json" });
  try { assert.equal((await prompts.POST(req(S, { body: {} }), ctx())).status, 502); } finally { calls.restore(); }
  setup({ perms: ["reports.read"] }); assert.equal((await prompts.POST(req(S, { body: {} }), ctx())).status, 404);
});
test("sentiment: only known values for real answers are kept", () => {
  const found = parseSentiments([{ index: 0, sentiment: "positive", reason: "good" }, { index: 9, sentiment: "negative" }, { index: 1, sentiment: "great" }, null], 2);
  assert.deepEqual([...found.keys()], [0]);
});
test("sentiment: added to mentioning answers without returning the full answer", async () => {
  setup();
  let n = 0;
  const reply = (text) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
  const calls = fakeGemini({ handler: () => reply(++n === 1 ? "Example Co is excellent." : JSON.stringify([{ index: 0, sentiment: "positive", reason: "Praised" }])) });
  try {
    const body = await json(await visibility.POST(req("/api/sites/example.com/gemini-visibility", { body: { questions: ["What is the best SEO audit tool?"] } }), ctx()));
    assert.equal(body.results[0].sentiment, "positive"); assert.equal(body.results[0].answer, undefined);
  } finally { calls.restore(); }
});
const trend = await import("../../src/components/workspace/trend-explorer.tsx");
test("charts: whole-number axis ticks, and date labels never repeat or overlap", () => {
  for (const [value, max] of [[0, 4], [5, 8], [63, 80], [100, 100], [230, 400]]) { assert.equal(trend.axisMax(value), max); assert.ok(Number.isInteger(trend.axisMax(value) / 4)); }
  assert.deepEqual(trend.spacedTicks([0, 1, 2, 100, 200], (t) => t, (t) => (t < 3 ? "a" : `d${t}`)), [2, 100, 200]);
  assert.deepEqual(trend.spacedTicks([0, 80], (t) => t, () => "same"), [80]);
});
const history = await import("../../src/lib/seo/audit-history.ts");
test("audit history: crawl job summaries fill in missing audit records without duplicates", async () => {
  const rows = {
    seo_audits: [{ auditId: "c", score: 100, completedAt: new Date("2026-11-29") }],
    seo_crawl_jobs: [{ summary: { auditId: "c", score: 1, completedAt: new Date("2026-11-29") } }, { summary: { auditId: "a", score: 97, completedAt: new Date("2026-11-18") } }, { summary: { auditId: "b", score: 98, completedAt: new Date("2026-11-24") } }, {}],
  };
  const db = { collection: (name) => ({ find: () => { const cursor = { sort: () => cursor, limit: () => cursor, toArray: async () => rows[name] }; return cursor; } }) };
  assert.deepEqual((await history.completedAudits(db, {})).map((row) => row.score), [100, 98, 97]);
});
