import test from "node:test";
import assert from "node:assert/strict";
import { setup, req, ctx, json } from "../support/harness.mjs";
import { bingDate, findBingSite, isBingKey, sameHost, summarize } from "../../src/lib/integrations/bing.ts";
import { encryptGoogleSecret } from "../../src/lib/integrations/google.ts";

process.env.GOOGLE_TOKEN_ENCRYPTION_KEY ||= Buffer.alloc(32, 7).toString("base64");
const { GET, POST } = await import("../../src/app/api/sites/[domain]/bing/route.ts");
const U = "/api/sites/example.com/bing", KEY = "a1b2c3d4e5f6a7b8c9d0e1f2a3b4c5d6";
const post = (action, body = {}, opts) => POST(req(`${U}?action=${action}`, { body, ...opts }), ctx());
async function bing(reply, run) {
  const original = globalThis.fetch, calls = [];
  globalThis.fetch = async (url, init = {}) => { calls.push({ url: String(url), init }); const [body, status = 200] = reply(); return new Response(JSON.stringify(body), { status }); };
  try { await run(calls); } finally { globalThis.fetch = original; }
}
const sites = { d: [{ Url: "https://example.com/", IsVerified: true }, { Url: "https://other.org/", IsVerified: true }] };

test("bing: keys, hosts, sites and dates are read strictly", () => {
  assert.ok(isBingKey(KEY)); assert.ok(!isBingKey("a&b=c")); assert.ok(!isBingKey("short"));
  assert.ok(sameHost("https://www.example.com/a", "example.com")); assert.ok(!sameHost("https://example.com.evil.org", "example.com"));
  assert.equal(findBingSite([{ Url: "https://example.com/", IsVerified: false }], "example.com"), null);
  assert.equal(bingDate("/Date(1316156400000-0700)/"), "2011-09-16"); assert.equal(bingDate("/Date(-62135568000000-0800)/"), null);
});
test("bing: weekly rows are added up with a weighted position", () => {
  assert.deepEqual(summarize([{ Query: "a", Clicks: 1, Impressions: 10, AvgImpressionPosition: 2 }, { Query: "a", Clicks: 2, Impressions: 30, AvgImpressionPosition: 6 }]), [{ name: "a", clicks: 3, impressions: 40, position: 5 }]);
});
test("bing: needs sign-in, origin, a known action and the right permission", async () => {
  setup({ loggedIn: false }); assert.equal((await GET(req(U, { method: "GET" }), ctx())).status, 401);
  setup(); assert.equal((await post("connect", {}, { origin: null })).status, 403);
  assert.equal((await post("drop-table")).status, 400);
  setup({ perms: ["reports.read"] }); assert.equal((await post("connect", { apiKey: KEY })).status, 404);
});
test("bing: connecting checks the site and stores the key encrypted, never returning it", async () => {
  const t = setup({ perms: ["integrations.manage"] });
  await bing(() => [sites], async (calls) => {
    assert.deepEqual(await json(await post("connect", { apiKey: KEY })), { connected: true, siteUrl: "https://example.com/" });
    assert.match(calls[0].url, /^https:\/\/ssl\.bing\.com\/webmaster\/api\.svc\/json\/GetUserSites\?apikey=/);
    const saved = t.updates.find((u) => u.name === "seo_bing_connections");
    assert.ok(!JSON.stringify(saved).includes(KEY)); assert.equal(saved.filter.organizationId, "org-1");
  });
});
test("bing: a rejected key and a missing site are explained without leaking the key", async () => {
  setup({ perms: ["integrations.manage"] });
  await bing(() => [{ ErrorCode: 3, Message: "InvalidApiKey" }, 400], async () => { const r = await post("connect", { apiKey: KEY }); assert.equal(r.status, 400); assert.ok(!(await r.text()).includes(KEY)); });
  await bing(() => [{ d: [] }], async () => assert.equal((await post("connect", { apiKey: KEY })).status, 409));
});
test("bing: verification distinguishes an invalid key from a temporary outage", async () => {
  const t = setup({ perms: ["integrations.manage"] });
  t.collections.seo_bing_connections = [{ siteUrl: "https://example.com/", keyEncrypted: encryptGoogleSecret(KEY) }];
  await bing(() => [{ ErrorCode: 3, Message: "InvalidApiKey" }, 400], async () => {
    assert.deepEqual(await json(await GET(req(`${U}?verify=1`, { method: "GET" }), ctx())), { connected: false, needsReconnect: true, siteUrl: "https://example.com/" });
  });
  await bing(() => [{ error: "unavailable" }, 503], async () => {
    assert.deepEqual(await json(await GET(req(`${U}?verify=1`, { method: "GET" }), ctx())), { connected: true, checkFailed: true, siteUrl: "https://example.com/" });
  });
});
test("bing: reports need a connection; submissions stay on the website's own domain", async () => {
  setup({ perms: ["reports.read"] }); assert.equal((await post("performance")).status, 409);
  const t = setup({ perms: ["integrations.manage"] });
  await bing(() => [sites], async () => { await post("connect", { apiKey: KEY }); });
  t.collections.seo_bing_connections = [t.updates.at(-1).update.$set];
  await bing(() => [{ d: null }], async (calls) => {
    assert.equal((await post("submit-url", { url: "https://evil.org/x" })).status, 400); assert.equal(calls.length, 0);
    assert.equal((await post("submit-url", { url: "https://example.com/new" })).status, 200);
    assert.deepEqual(JSON.parse(calls[0].init.body), { siteUrl: "https://example.com/", url: "https://example.com/new" });
  });
});
