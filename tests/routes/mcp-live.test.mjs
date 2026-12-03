import test from "node:test";
import assert from "node:assert/strict";
import { liveData, opportunities } from "../../src/lib/mcp/live.ts";

const site = { domain: "mine.com", organizationId: "org-1" };
const filters = [];
const db = (docs = {}) => ({ collection: (name) => ({ findOne: async (filter) => { filters.push({ name, filter }); return docs[name] ?? null; } }) });
const deps = (connected) => ({ token: async (_db, org, domain, service) => { assert.deepEqual([org, domain], ["org-1", "mine.com"]); if (!connected.includes(service)) throw new Error("Search Console is not connected."); return "secret-token"; }, decrypt: () => "SECRETBINGKEY000000000000" });
async function withFetch(handler, run) {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, init = {}) => { const body = init.body ? JSON.parse(init.body) : undefined; calls.push({ url: String(url), body }); const [status, data] = handler(String(url)); return new Response(JSON.stringify(data), { status }); };
  try { return await run(calls); } finally { globalThis.fetch = original; }
}
const google = (sites, properties) => (url) => {
  if (url.endsWith("/webmasters/v3/sites")) return [200, { siteEntry: sites }];
  if (url.includes("searchAnalytics")) return [200, { rows: [{ keys: ["oak table"], clicks: 4, impressions: 400, ctr: 0.01, position: 7.2 }] }];
  if (url.includes("accountSummaries")) return [200, { accountSummaries: [{ propertySummaries: properties }] }];
  if (url.includes("runReport")) return [200, { rows: [{ dimensionValues: [{ value: "Organic Search" }], metricValues: [5, 6, 4, 0.5, 9, 1].map((v) => ({ value: String(v) })) }] }];
  return [200, { d: [] }];
};
const property = (id, name) => ({ property: `properties/${id}`, displayName: name });

test("live data: reads only this website's own property and never returns keys", async () => {
  await withFetch(google([{ siteUrl: "https://other.com/" }, { siteUrl: "https://www.mine.com/" }, { siteUrl: "sc-domain:mine.com" }], [property(1111, "Mine")]), async (calls) => {
    const result = await liveData(db({ seo_bing_connections: { keyEncrypted: "x", siteUrl: "https://mine.com/" } }), site, { days: 28 }, deps(["search_console", "analytics"]));
    assert.equal(result.searchConsole.data.property, "sc-domain:mine.com");
    assert.equal(result.searchConsole.data.topQueries[0].query, "oak table");
    assert.equal(result.analytics.data.propertyId, "1111");
    assert.equal(result.bing.status, "ok");
    assert.ok(!calls.some((call) => call.url.includes("other.com")));
    assert.ok(!/secret-token|SECRETBINGKEY|keyEncrypted/i.test(JSON.stringify(result)));
    assert.ok(filters.every(({ filter }) => filter.organizationId === "org-1" && filter.websiteDomain === "mine.com"));
  });
});
test("live data: not connected, failed and no property are told apart, and one failure does not hide the rest", async () => {
  await withFetch(google([{ siteUrl: "https://other.com/" }], [property(1111, "Mine")]), async () => {
    const result = await liveData(db(), site, {}, deps(["search_console"]));
    assert.equal(result.searchConsole.status, "failed");
    assert.match(result.searchConsole.message, /no Search Console property/);
    assert.equal(result.analytics.status, "not_connected");
    assert.equal(result.bing.status, "not_connected");
  });
});
test("live data: with several Analytics properties it asks, and accepts only one the account has", async () => {
  await withFetch(google([], [property(1111, "Mine"), property(2222, "Another")]), async (calls) => {
    const ask = await liveData(db(), site, {}, deps(["analytics"]));
    assert.equal(ask.analytics.status, "needs_choice");
    assert.deepEqual(ask.analytics.choices.map((item) => item.propertyId), ["1111", "2222"]);
    assert.ok(!calls.some((call) => call.url.includes("runReport")));
    assert.equal((await liveData(db(), site, { analyticsPropertyId: "9999" }, deps(["analytics"]))).analytics.status, "needs_choice");
    assert.equal((await liveData(db(), site, { analyticsPropertyId: "2222" }, deps(["analytics"]))).analytics.data.propertyName, "Another");
  });
});
test("opportunities: grouped from the returned rows only", () => {
  const row = (query, position, impressions, ctr = 0.05) => ({ keys: [query], position, impressions, ctr, clicks: 1 });
  const found = opportunities([row("a", 2, 50), row("b", 8, 500, 0.001), row("c", 15, 40), row("d", 40, 900), row("e", 6, 3)]);
  assert.deepEqual(found.topThree.map((r) => r.query), ["a"]);
  assert.deepEqual(found.closeToTheTop.map((r) => r.query), ["b", "c"]);
  assert.deepEqual(found.seenButRarelyClicked.map((r) => r.query), ["b"]);
});
