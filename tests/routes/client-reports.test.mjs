import test from "node:test";
import assert from "node:assert/strict";
import { setup, req, ctx, json } from "../support/harness.mjs";
import { DEFAULT_REPORT_SETTINGS } from "../../src/lib/seo/report-settings.ts";
const { POST, GET } = await import("../../src/app/api/sites/[domain]/client-reports/route.ts");
const url = "/api/sites/example.com/client-reports";
const id = "123456789012345678901234";
const post = (body, opts = {}) => POST(req(url, { body, ...opts }), ctx());
test("reports require manager permission for sharing and settings, reader permission for history", async () => {
  setup({ loggedIn: false }); assert.equal((await post({ action: "share", id, days: 7 })).status, 401);
  setup(); assert.equal((await post({ action: "share", id, days: 7 }, { origin: null })).status, 403);
  setup({ perms: ["reports.read"] }); assert.equal((await post({ action: "settings", ...DEFAULT_REPORT_SETTINGS })).status, 404); assert.equal((await GET(req(url, { method: "GET" }), ctx())).status, 200);
});
test("share links are unguessable, hashed in storage, expiring, and scoped", async () => {
  const t = setup(); const r = await json(await post({ action: "share", id, days: 7 }));
  assert.match(r.path, /^\/reports\/[A-Za-z0-9_-]{43}$/);
  const saved = t.updates[0]; assert.equal(saved.filter.organizationId, "org-1"); assert.equal(saved.filter.websiteDomain, "example.com");
  assert.match(saved.update.$set.shareHash, /^[a-f\d]{64}$/); assert.ok(!JSON.stringify(saved).includes(r.path.split("/").at(-1)));
  assert.ok(Date.parse(r.expiresAt) > Date.now());
});
test("invalid link lifetimes and absent reports cannot be shared", async () => {
  setup(); assert.equal((await post({ action: "share", id, days: 999 })).status, 400); assert.equal((await post({ action: "share", id: "bad", days: 7 })).status, 400);
  const t = setup(); t.matched = 0; assert.equal((await post({ action: "share", id, days: 7 })).status, 404);
});
test("revocation removes the share hash and settings revoke worker leases", async () => {
  let t = setup(); assert.equal((await post({ action: "revoke", id })).status, 200); assert.equal(t.updates[0].update.$unset.shareHash, "");
  t = setup(); assert.equal((await post({ action: "settings", ...DEFAULT_REPORT_SETTINGS, frequency: "weekly" })).status, 200);
  assert.equal(t.updates[0].update.$set.reportSettings.updatedBy, "user-1"); assert.equal(t.updates[0].update.$unset.clientReportLease, "");
});
