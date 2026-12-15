import test from "node:test";
import assert from "node:assert/strict";
import { setup } from "../support/harness.mjs";
import * as route from "../../src/app/api/mcp/route.ts";

const PERMS = ["reports.read", "research.run", "websites.manage", "websites.read", "audit.run"];
const SCOPES = ["seo:read", "seo:research", "seo:write"];

function connect({ scopes = SCOPES, site = {} } = {}) {
  const t = setup({ perms: PERMS, site });
  t.collections.mcp_oauth_tokens = [{ _id: "tok", userId: "user-1", clientId: "c", scopes, resource: "http://localhost:3000/api/mcp", expiresAt: new Date(Date.now() + 1e6) }];
  return t;
}
async function rpc(method, params = {}, extra = {}) {
  const res = await route.POST(new Request("http://localhost:3000/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer seo_access_" + "x".repeat(40), "mcp-protocol-version": "2025-06-18", ...extra },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  }));
  return { status: res.status, body: await res.json() };
}
const call = async (name, args) => (await rpc("tools/call", { name, arguments: args })).body.result;
/** Runs with a fake network, recording what would have been sent. */
async function offline(run) {
  const sent = [], original = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => { sent.push({ url: String(url), body: init.body ? JSON.parse(init.body) : null }); return new Response(JSON.stringify({ status_code: 20000, cost: 0.01, tasks: [{ status_code: 20000, result: [{ items: [] }] }] }), { headers: { "content-type": "application/json" } }); };
  try { await run(sent); } finally { globalThis.fetch = original; }
}
const written = (t, name) => t.updates.filter((item) => item.name === name);

test("mcp sdk: every tool is listed with an input and an output schema", async () => {
  connect();
  const { body } = await rpc("tools/list");
  assert.equal(body.result.tools.length, route.TOOLS.length);
  for (const tool of body.result.tools) {
    assert.equal(tool.inputSchema.type, "object", tool.name);
    assert.equal(tool.outputSchema.type, "object", tool.name);
  }
});

test("mcp sdk: a read-only connection is not offered research or write tools", async () => {
  connect({ scopes: ["seo:read"] });
  const names = (await rpc("tools/list")).body.result.tools.map((tool) => tool.name);
  assert.ok(names.includes("list_websites"));
  assert.ok(!names.includes("save_keywords") && !names.includes("get_serp_results"));
});

test("mcp sdk: answers current 2026-07-28 clients", async () => {
  connect();
  const { status, body } = await rpc("tools/call", { name: "whoami", arguments: {}, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": {}, "io.modelcontextprotocol/clientInfo": { name: "t", version: "1" } } }, { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": "whoami" });
  assert.equal(status, 200, JSON.stringify(body));
  assert.equal(body.result.structuredContent.userId, "user-1");
});

test("mcp sdk: the in-chat view is linked from tools and can be read", async () => {
  connect();
  const tool = (await rpc("tools/list")).body.result.tools.find((item) => item.name === "get_ranked_keywords");
  assert.equal(tool._meta.ui.resourceUri, "ui://seo-studio/report.html");
  const { body } = await rpc("resources/read", { uri: "ui://seo-studio/report.html" });
  const [page] = body.result.contents;
  assert.equal(page.mimeType, "text/html;profile=mcp-app");
  assert.match(page.text, /const App = /);
  assert.doesNotMatch(page.text, /\nexport\s*\{/);
});

test("mcp tools: no tool returns a result its own output schema rejects", async () => {
  await offline(async () => {
    for (const tool of route.TOOLS) {
      connect();
      const result = await call(tool.name, tool.inputSchema.properties?.domain ? { domain: "example.com" } : {});
      assert.ok(result, `${tool.name} gave no result`);
      assert.doesNotMatch(result.content[0].text, /output validation|structured content/i, tool.name);
    }
  });
});

test("mcp tools: writes ask first and change nothing until confirmed", async () => {
  const t = connect();
  const result = await call("save_keywords", { domain: "example.com", keywords: ["blue chair"] });
  assert.equal(result.structuredContent.confirmationRequired, true);
  assert.equal(written(t, "seo_keyword_lists").length, 0);
});

test("mcp tools: save_keywords accepts a list", async () => {
  const t = connect();
  const result = await call("save_keywords", { domain: "example.com", keywords: ["blue chair", "oak table"], tags: ["Furniture"], confirmed: true });
  assert.equal(result.structuredContent.saved, 2, result.content[0].text);
  assert.deepEqual(written(t, "seo_keyword_lists")[0].update.$addToSet.tags.$each, ["furniture"]);
});

test("mcp tools: rank tracker edits keep the website's other primary keywords", async () => {
  const saved = Array.from({ length: 30 }, (_, i) => `kw${i + 1}`);
  const t = connect({ site: { primaryKeywords: saved } });
  await call("remove_rank_tracking_keywords", { domain: "example.com", keywords: ["kw1"], confirmed: true });
  assert.deepEqual(written(t, "websites").at(-1).update.$set.primaryKeywords, saved.slice(1));
  const full = await call("add_rank_tracking_keywords", { domain: "example.com", keywords: ["new one"], confirmed: true });
  assert.match(full.content[0].text, /holds 10 keywords/);
});

test("mcp tools: paid searches send DataForSEO's field names and the requested market", async () => {
  Object.assign(process.env, { DATAFORSEO_MODE: "live", DATAFORSEO_LOGIN: "test", DATAFORSEO_PASSWORD: "test" });
  try {
    await offline(async (sent) => {
      connect({ site: { rankTrackingLocationName: "India", rankTrackingCountryCode: "IN" } });
      await call("get_serp_results", { domain: "example.com", keyword: "sofa", countryCode: "US", languageCode: "es", confirmed: true });
      assert.deepEqual(sent[0].body[0], { keyword: "sofa", location_name: "United States", language_code: "es", depth: 20 });
    });
  } finally { delete process.env.DATAFORSEO_MODE; delete process.env.DATAFORSEO_LOGIN; delete process.env.DATAFORSEO_PASSWORD; }
});
