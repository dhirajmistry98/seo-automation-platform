import test from "node:test";
import assert from "node:assert/strict";
import { req, setup } from "../support/harness.mjs";
import { encryptGoogleSecret, getGoogleAccessToken, googleRefreshMessage } from "../../src/lib/integrations/google.ts";

process.env.GOOGLE_TOKEN_ENCRYPTION_KEY ||= Buffer.alloc(32, 7).toString("base64");
process.env.AUTH_GOOGLE_ID = "test-google-id";
process.env.AUTH_GOOGLE_SECRET = "test-google-secret";
process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000";
const { GET: connectionStatus } = await import("../../src/app/api/integrations/google/status/route.ts");

function savedConnection() {
  const updates = [];
  const connection = { _id: "connection-1", status: "connected", refreshTokenEncrypted: encryptGoogleSecret("old-refresh"), accessTokenEncrypted: encryptGoogleSecret("cached-access"), accessTokenExpiresAt: new Date(Date.now() + 3_600_000) };
  const db = { collection: () => ({ findOne: async () => connection, updateOne: async (filter, update) => { updates.push({ filter, update }); } }) };
  return { db, connection, updates };
}

test("google refresh: each reason says who can fix it", () => {
  assert.match(googleRefreshMessage("Search Console", "invalid_grant"), /expired or was removed.*Reconnect Search Console/);
  assert.match(googleRefreshMessage("Search Console", "invalid_client"), /Contact support/);
  assert.match(googleRefreshMessage("Google Analytics"), /Try again in a minute/);
});

test("google refresh: a rejected grant requires reconnecting, even when the cached token has not expired", async () => {
  const { db, connection, updates } = savedConnection();
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
  try {
    await assert.rejects(getGoogleAccessToken(db, "org-1", "example.com", "analytics", true), /Reconnect Google Analytics to continue/);
    const update = updates[0];
    assert.equal(update.update.$set.status, "reconnect_required");
    assert.equal(update.filter.refreshTokenEncrypted, connection.refreshTokenEncrypted);
    assert.ok("accessTokenEncrypted" in update.update.$unset);
  } finally { globalThis.fetch = original; }
});

test("google refresh: temporary provider errors do not disconnect the account", async () => {
  const { db, updates } = savedConnection();
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: "server_error" }), { status: 503 });
  try {
    await assert.rejects(getGoogleAccessToken(db, "org-1", "example.com", "analytics", true), /Try again in a minute/);
    assert.equal(updates.length, 0);
  } finally { globalThis.fetch = original; }
});

test("google status: verification checks only the requested service", async () => {
  const world = setup({ perms: ["integrations.manage"] });
  world.collections.google_connections = [
    { _id: "connection-1", service: "analytics", status: "connected", refreshTokenEncrypted: encryptGoogleSecret("old-refresh"), accessTokenEncrypted: encryptGoogleSecret("cached-access"), accessTokenExpiresAt: new Date(Date.now() + 3_600_000) },
    { _id: "connection-2", service: "search_console", status: "connected", refreshTokenEncrypted: encryptGoogleSecret("search-refresh") },
  ];
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = async () => { requests += 1; return new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 }); };
  try {
    const response = await connectionStatus(req("/api/integrations/google/status?domain=example.com&service=analytics&verify=1", { method: "GET" }));
    assert.equal(response.status, 200);
    const { services } = await response.json();
    assert.equal(services.find((service) => service.service === "analytics").status, "reconnect_required");
    assert.equal(services.find((service) => service.service === "search_console").status, "connected");
    assert.equal(requests, 1);
  } finally { globalThis.fetch = original; }
});
