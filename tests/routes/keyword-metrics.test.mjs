import test from "node:test";
import assert from "node:assert/strict";
import { setup, req, ctx, json } from "../support/harness.mjs";
import { dataForSeoMode, parseKeywordOverview, usableKeywords } from "../../src/lib/integrations/dataforseo.ts";

const { POST } = await import("../../src/app/api/sites/[domain]/research/route.ts");
const run = () => POST(req("/api/sites/example.com/research", { body: { kind: "keywords", keywords: ["SEO Audit"], countryCode: "IN" } }), ctx());
const item = { keyword: "seo audit", keyword_info: { search_volume: 1900, cpc: 2.5 }, keyword_properties: { keyword_difficulty: 42 }, search_intent_info: { main_intent: "commercial" } };
const ok = { status_code: 20000, cost: 0.012, tasks: [{ status_code: 20000, result: [{ items: [item] }] }] };

/** Autocomplete is stubbed (it suggests "s1"); only the paid provider uses the network. */
async function withProvider(env, provider, body) {
  const saved = { ...process.env }, original = globalThis.fetch, calls = [];
  Object.assign(process.env, env);
  globalThis.fetch = async (url, init) => {
    if (String(url).includes("dataforseo")) { calls.push({ url: String(url), init }); return new Response(JSON.stringify(provider)); }
    throw new Error("unexpected network call");
  };
  try { await body(calls); } finally { globalThis.fetch = original; for (const key of Object.keys(env)) { if (saved[key] === undefined) delete process.env[key]; else process.env[key] = saved[key]; } }
}
const on = { DATAFORSEO_MODE: "live", DATAFORSEO_LOGIN: "login@example.test", DATAFORSEO_PASSWORD: "not-real" };

test("keyword data: off unless a mode and both credentials are set", () => {
  assert.equal(dataForSeoMode({ DATAFORSEO_LOGIN: "a", DATAFORSEO_PASSWORD: "b" }), null);
  assert.equal(dataForSeoMode({ DATAFORSEO_MODE: "live" }), null);
  assert.equal(dataForSeoMode({ DATAFORSEO_MODE: "Sandbox", DATAFORSEO_LOGIN: "a", DATAFORSEO_PASSWORD: "b" }), "sandbox");
});
test("keyword data: input limits and response parsing", () => {
  assert.deepEqual(usableKeywords([" SEO  Audit ", "seo audit", "x".repeat(81), "a b c d e f g h i j k"]), ["seo audit"]);
  const parsed = parseKeywordOverview(ok);
  assert.deepEqual(parsed.found.get("seo audit"), { volume: 1900, difficulty: 42, cpc: 2.5, intent: "commercial" });
  assert.equal(parsed.costUsd, 0.012);
  assert.throws(() => parseKeywordOverview({ status_code: 40104, status_message: "Please verify your account" }), /verify your account/);
  assert.throws(() => parseKeywordOverview(null));
});
test("keyword data: no provider call while switched off", async () => {
  setup();
  await withProvider({ DATAFORSEO_MODE: "" }, ok, async (calls) => { assert.equal((await run()).status, 200); assert.equal(calls.length, 0); });
});
test("keyword data: adds figures, records the cost and caches every keyword asked", async () => {
  const t = setup();
  await withProvider(on, ok, async (calls) => {
    const body = await json(await run());
    assert.equal(body.report.result[0].metrics["seo audit"].volume, 1900);
    assert.equal(body.report.providerCostUsd, 0.012);
    assert.match(calls[0].url, /^https:\/\/api\.dataforseo\.com\//);
    assert.deepEqual(JSON.parse(calls[0].init.body)[0], { keywords: ["seo audit", "s1"], location_name: "India", language_code: "en" });
    assert.equal(t.updates.filter((u) => u.name === "seo_keyword_metrics").length, 2);
  });
});
test("keyword data: cached keywords are not bought again", async () => {
  const t = setup();
  t.collections.seo_keyword_metrics = ["seo audit", "s1"].map((keyword) => ({ keyword, metrics: { volume: 10, difficulty: 1, cpc: null, intent: null } }));
  await withProvider(on, ok, async (calls) => { assert.equal((await json(await run())).report.providerCostUsd, 0); assert.equal(calls.length, 0); });
});
test("keyword data: sandbox is labelled, and a provider error keeps the free report", async () => {
  setup();
  await withProvider({ ...on, DATAFORSEO_MODE: "sandbox" }, ok, async (calls) => {
    const body = await json(await run());
    assert.match(calls[0].url, /sandbox\.dataforseo\.com/); assert.equal(body.report.metricsMode, "sandbox"); assert.match(body.requestNotice, /not real/);
  });
  setup();
  await withProvider(on, { status_code: 40104, status_message: "Please verify your account" }, async () => {
    const response = await run(); const body = await json(response);
    assert.equal(response.status, 200); assert.match(body.requestNotice, /unavailable/); assert.ok(!JSON.stringify(body).includes("verify your account"));
  });
});
