import test from "node:test";
import assert from "node:assert/strict";
import { setup, req, ctx, json } from "../support/harness.mjs";
const { POST, GET } = await import("../../src/app/api/sites/[domain]/research-imports/route.ts");
const url = "/api/sites/example.com/research-imports";
const valid = { kind: "import_positions", targetDomain: "example.com", provider: "Semrush", countryCode: "IN", device: "desktop", observedDate: "2026-01-01", csv: "Keyword,Position\nseo,3" };
const post = (body = valid, opts = {}) => POST(req(url, { body, ...opts }), ctx());
test("imports require authentication, same origin, and research permission", async () => {
  setup({ loggedIn: false }); assert.equal((await post()).status, 401); assert.equal((await GET(req(url, { method: "GET" }), ctx())).status, 401);
  setup(); assert.equal((await post(valid, { origin: "https://evil.test" })).status, 403);
  setup({ perms: ["reports.read"] }); assert.equal((await post()).status, 404);
  setup({ perms: ["research.run"] }); assert.equal((await GET(req(url, { method: "GET" }), ctx())).status, 404);
});
test("imports validate every boundary before persistence", async () => {
  for (const patch of [{ csv: "Keyword,Position\nseo,nope" }, { observedDate: "2026-02-30" }, { observedDate: "2999-01-01" }, { targetDomain: "localhost" }, { kind: "__proto__" }, { device: "watch" }, { countryCode: "../IN" }, { provider: "" }]) {
    const t = setup(); assert.equal((await post({ ...valid, ...patch })).status, 400, JSON.stringify(patch)); assert.equal(t.inserts.length, 0);
  }
  setup(); assert.equal((await post(null)).status, 400); assert.equal((await post({ ...valid, csv: "a".repeat(1100000) })).status, 413);
});
test("imports save normalized rows in the authorized organization without returning ownership IDs", async () => {
  const t = setup(); const res = await post(); assert.equal(res.status, 201);
  const p = await json(res); assert.equal(p.report.result[0].position, 3); assert.equal(p.report.organizationId, undefined); assert.equal(p.report.ownerId, undefined);
  const saved = t.inserts[0].doc; assert.equal(saved.organizationId, "org-1"); assert.equal(saved.websiteDomain, "example.com"); assert.match(saved.fingerprint, /^[a-f0-9]{64}$/); assert.equal(saved.csv, undefined);
});
test("identical imports return the saved report, rate limits block extra writes", async () => {
  const t = setup(); t.collections.seo_research_reports = [{ _id: "saved", ...valid, result: [{ keyword: "seo", position: 3 }] }];
  const out = await json(await post()); assert.equal(out.duplicate, true); assert.equal(t.inserts.length, 0);
  const limited = setup(); limited.rate = { allowed: false, retryAfterSeconds: 60 }; assert.equal((await post()).status, 429);
});
