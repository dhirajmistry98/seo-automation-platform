import test from "node:test";
import assert from "node:assert/strict";
import { setup } from "../support/harness.mjs";
import { googleConnectMessage, googleReturnReason } from "../../src/lib/integrations/google-connect-errors.ts";
import { encryptGoogleSecret } from "../../src/lib/integrations/google.ts";

process.env.GOOGLE_TOKEN_ENCRYPTION_KEY = Buffer.alloc(32, 1).toString("base64");
process.env.AUTH_GOOGLE_ID = "id.apps.googleusercontent.com";
process.env.AUTH_GOOGLE_SECRET = "secret";
const { GET } = await import("../../src/app/api/integrations/google/callback/route.ts");
const SCOPE = "https://www.googleapis.com/auth/";

async function callback(service, scope, query = "code=abc") {
  const t = setup();
  t.collections.google_oauth_states = [{ service, domain: "example.com", organizationId: "org-1", userId: "user-1", codeVerifierEncrypted: encryptGoogleSecret("v".repeat(43)) }];
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => new Response(JSON.stringify(String(url).includes("/token") ? { access_token: "a", refresh_token: "r", scope } : { email: "x@example.test" }));
  try {
    const response = await GET(new Request(`http://localhost:3000/api/integrations/google/callback?state=s&${query}`));
    return { target: new URL(response.headers.get("location")), saved: t.updates.filter((item) => item.name === "google_connections") };
  } finally { globalThis.fetch = original; }
}

test("google connect: an unticked permission is not saved as connected", async () => {
  const result = await callback("search_console", `openid ${SCOPE}userinfo.email`);
  assert.equal(result.target.searchParams.get("integration"), "permission_not_granted");
  assert.equal(result.target.searchParams.get("service"), "search_console");
  assert.equal(result.saved.length, 0);
});
test("google connect: the granted permission connects each service", async () => {
  for (const [service, scope] of [["search_console", "webmasters"], ["search_console", "webmasters.readonly"], ["analytics", "analytics.readonly"], ["merchant_center", "content"], ["business_profile", "business.manage"]]) {
    const result = await callback(service, `openid ${SCOPE}${scope}`);
    assert.equal(result.target.searchParams.get("integration"), "connected", `${service} ${scope}`);
    assert.equal(result.saved.length, 1);
  }
});
test("google connect: Google's refusal is explained, not shown as a setup error", async () => {
  const result = await callback("analytics", "", "error=access_denied");
  assert.equal(result.target.searchParams.get("integration"), "access_denied");
  assert.match(googleConnectMessage("access_denied"), /Access blocked/);
  assert.equal(googleReturnReason("admin_policy_enforced"), "admin_policy");
  assert.match(googleConnectMessage("something_new"), /could not finish/);
});
