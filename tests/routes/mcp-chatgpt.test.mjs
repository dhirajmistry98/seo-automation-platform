import test from "node:test";
import assert from "node:assert/strict";
import { setup } from "../support/harness.mjs";
import * as route from "../../src/app/api/mcp/route.ts";

const send = (method, params = {}, id = 1, version = "2025-06-18") => route.POST(new Request("http://localhost:3000/api/mcp", {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer seo_access_" + "x".repeat(40), ...(version ? { "mcp-protocol-version": version } : {}) },
  body: JSON.stringify(id === null ? { jsonrpc: "2.0", method, params } : { jsonrpc: "2.0", id, method, params }),
}));

test("chatgpt: every call ChatGPT makes after sign-in succeeds, including resource lists", async () => {
  const t = setup();
  t.collections.mcp_oauth_tokens = [{ _id: "tok", userId: "user-1", clientId: "c", scopes: ["seo:read", "seo:research", "offline_access"], resource: "http://localhost:3000/api/mcp", expiresAt: new Date(Date.now() + 1e6) }];
  for (const [method, params, id, version] of [
    ["initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "openai-mcp", version: "1" } }, 1, null],
    ["notifications/initialized", {}, null],
    ["tools/list", {}, 2],
    ["resources/list", {}, 3],
    ["resources/templates/list", {}, 4],
    ["prompts/list", {}, 5],
    ["ping", {}, 6],
  ]) {
    const res = await send(method, params, id, version === undefined ? "2025-06-18" : version);
    if (id === null) { assert.equal(res.status, 202, method); continue; }
    const body = await res.json();
    assert.equal(res.status, 200, method);
    assert.equal(body.error, undefined, `${method} returned an error`);
  }
});
