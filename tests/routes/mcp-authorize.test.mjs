import test from "node:test";
import assert from "node:assert/strict";
import { setup } from "../support/harness.mjs";

const { GET, POST } = await import("../../src/app/api/mcp/oauth/authorize/route.ts");
const ORIGIN = "http://localhost:3000";
const params = { client_id: "seo_client_abc", redirect_uri: "https://claude.example/api/callback", response_type: "code", code_challenge: "a".repeat(43), code_challenge_method: "S256", scope: "seo:read seo:research", state: "xyz", resource: `${ORIGIN}/api/mcp` };
const world = () => { const t = setup(); t.collections.mcp_oauth_clients = [{ clientId: params.client_id, clientName: "Claude", redirectUris: [params.redirect_uri], grantTypes: ["authorization_code"] }]; return t; };
const submit = (origin, decision = "allow") => POST(new Request(`${ORIGIN}/api/mcp/oauth/authorize`, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", ...(origin ? { origin } : {}) }, body: new URLSearchParams({ ...params, decision }).toString() }));

test("approval page: the browser may send its origin, and may return to the AI client", async () => {
  world();
  const response = await GET(new Request(`${ORIGIN}/api/mcp/oauth/authorize?${new URLSearchParams(params)}`));
  assert.equal(response.status, 200);
  // "no-referrer" would make the browser send Origin: null and every approval would fail.
  assert.equal(response.headers.get("referrer-policy"), "same-origin");
  assert.match(response.headers.get("content-security-policy"), /form-action 'self' https:\/\/claude\.example;/);
});
test("approval page: ChatGPT can request persistent access", async () => {
  world();
  const response = await GET(new Request(`${ORIGIN}/api/mcp/oauth/authorize?${new URLSearchParams({ ...params, scope: "seo:read offline_access" })}`));
  assert.equal(response.status, 200);
  assert.match(await response.text(), /longer-lived connection when this client supports refresh tokens/);
});
test("approval: Allow returns a code to the registered address", async () => {
  const t = world();
  const response = await submit(ORIGIN);
  assert.equal(response.status, 302);
  const target = new URL(response.headers.get("location"));
  assert.equal(target.origin + target.pathname, params.redirect_uri);
  assert.equal(target.searchParams.get("state"), "xyz");
  assert.match(target.searchParams.get("code"), /^seo_code_/);
  assert.ok(t.inserts.some((item) => item.name === "mcp_oauth_codes"));
});
test("approval: another site, a hidden origin or Cancel never issue a code", async () => {
  const t = world();
  for (const origin of ["https://evil.example", "null", null]) assert.equal((await submit(origin)).status, 403, String(origin));
  const denied = await submit(ORIGIN, "deny");
  assert.equal(new URL(denied.headers.get("location")).searchParams.get("error"), "access_denied");
  assert.ok(!t.inserts.some((item) => item.name === "mcp_oauth_codes"));
});
