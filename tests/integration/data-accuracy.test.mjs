import test from "node:test";
import assert from "node:assert/strict";
import { sortByTraffic } from "../../src/lib/seo/top-queries.ts";

test("top searches: ties on clicks are ranked by impressions, not left in arbitrary order", () => {
  const rows = [{ keys: ["a"], clicks: 0, impressions: 2 }, { keys: ["seo studio"], clicks: 0, impressions: 283 }, { keys: ["b"], clicks: 1, impressions: 5 }];
  assert.deepEqual(sortByTraffic(rows).map((row) => row.keys[0]), ["b", "seo studio", "a"]);
  assert.deepEqual(sortByTraffic(rows, "impressions").map((row) => row.keys[0]), ["seo studio", "b", "a"]);
});

test("AI apps: a live sign-in from ChatGPT or Claude counts as connected; expired or another user's does not", async () => {
  const { hasConnectedAiApp } = await import("../../src/lib/mcp/connected.ts");
  const fake = (rows) => ({ collection: (name) => ({ findOne: async (q) => (rows[name] ?? []).find((r) => r.userId === q.userId && r.expiresAt > q.expiresAt.$gt) ?? null }) });
  const soon = new Date(Date.now() + 60_000), past = new Date(Date.now() - 60_000);
  assert.equal(await hasConnectedAiApp(fake({ mcp_oauth_refresh_tokens: [{ userId: "a", expiresAt: soon }] }), "a"), true);
  assert.equal(await hasConnectedAiApp(fake({ mcp_oauth_tokens: [{ userId: "a", expiresAt: past }] }), "a"), false);
  assert.equal(await hasConnectedAiApp(fake({ mcp_oauth_tokens: [{ userId: "b", expiresAt: soon }] }), "a"), false);
});
