import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { setup, req } from "../support/harness.mjs";
import { listConnections } from "../../src/lib/mcp/connections.ts";
import { checklist } from "../../src/lib/mcp/checklist.ts";

const { GET: access, DELETE: remove } = await import("../../src/app/api/mcp/access/route.ts");
const { GET: data } = await import("../../src/app/api/mcp/data/route.ts");

test("connections: one entry per app with first approval and latest use; ended apps are left out", async () => {
  const t = setup();
  t.collections.mcp_oauth_tokens = [{ clientId: "c1", clientName: "Claude", createdAt: new Date("2026-12-03T10:00:00Z"), lastUsedAt: null }];
  t.collections.mcp_oauth_refresh_tokens = [{ clientId: "c1", clientName: "Claude", createdAt: new Date("2026-12-03T10:00:00Z") }, { clientId: "c2", clientName: "ChatGPT", createdAt: new Date("2026-12-01T10:00:00Z") }];
  t.collections.mcp_oauth_consents = [{ clientId: "c1", grantedAt: new Date("2026-12-02T09:00:00Z"), lastUsedAt: new Date("2026-12-03T11:00:00Z") }, { clientId: "gone", grantedAt: new Date() }];
  const stub = createRequire(import.meta.url)("../support/stubs/mongodb.cjs");
  const db = (await stub.default).db();
  const list = await listConnections(db, "user-1");
  assert.deepEqual(list.map((item) => item.name), ["Claude", "ChatGPT"]);
  assert.equal(list[0].connectedAt.toISOString(), "2026-12-02T09:00:00.000Z");
  assert.equal(list[0].lastUsedAt.toISOString(), "2026-12-03T11:00:00.000Z");
  assert.equal(list[1].lastUsedAt, null);
  const body = await (await access()).json();
  assert.equal(body.oauthConnections, 2);
  assert.ok(!JSON.stringify(body).includes("tokenHash"));
});
test("connections: disconnecting one app, or only the key, leaves the rest", async () => {
  const t = setup();
  assert.equal((await remove(req(`/api/mcp/access?client=c1`, { method: "DELETE", origin: "https://evil.test" }))).status, 403);
  assert.equal((await remove(req(`/api/mcp/access?client=bad%20id`, { method: "DELETE" }))).status, 400);
  assert.equal(t.deletes, undefined);
  await remove(req(`/api/mcp/access?client=c1`, { method: "DELETE" }));
  assert.ok(t.deletes.length === 4 && t.deletes.every((item) => item.filter.userId === "user-1" && item.filter.clientId === "c1"));
  t.deletes = [];
  await remove(req(`/api/mcp/access?target=key`, { method: "DELETE" }));
  assert.deepEqual(t.deletes.map((item) => item.name), ["mcp_access_tokens"]);
  t.deletes = [];
  await remove(req("/api/mcp/access", { method: "DELETE" }));
  assert.ok(t.deletes.some((item) => item.name === "mcp_oauth_refresh_tokens") && t.deletes.some((item) => item.name === "mcp_access_tokens"));
});
test("data checklist: ready, old, missing and unreadable are told apart", () => {
  const now = Date.parse("2026-12-03T00:00:00Z");
  const items = checklist("mine.com", [
    { area: "audits", label: "a", status: "available", total: 2, newest: "2026-12-01T00:00:00Z" },
    { area: "pagespeed", label: "b", status: "available", total: 1, newest: "2026-09-01T00:00:00Z" },
    { area: "backlinks", label: "c", status: "missing", howToGet: "do x" },
    { area: "analytics", label: "d", status: "could_not_read" },
  ], now);
  assert.deepEqual(items.map((item) => item.status), ["ready", "old", "missing", "unknown"]);
  assert.match(items[0].href, /site=mine\.com/);
});
test("data checklist route: signed in and only your own websites; no rows are returned", async () => {
  const t = setup({ loggedIn: false });
  const get = (domain) => data(new Request(`http://localhost:3000/api/mcp/data?domain=${domain}`));
  assert.equal((await get("example.com")).status, 401);
  t.session = { user: { id: "user-1" } };
  assert.equal((await get("notmine.com")).status, 404);
  const response = await get("example.com");
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.ok(body.items.length >= 14 && body.items.every((item) => !("rows" in item)));
});
