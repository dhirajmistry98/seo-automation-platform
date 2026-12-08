import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { EXTRA_SITE_COLLECTIONS } from "../../src/lib/seo/site-data-collections.ts";

const files = (dir) => readdirSync(dir).flatMap((name) => { const path = join(dir, name); return statSync(path).isDirectory() ? files(path) : path.endsWith(".ts") ? [path] : []; });
const source = (path) => readFileSync(path, "utf8");

// Kept on purpose: shared/system records, or independently expired data such as the 24-hour public screenshot cache.
const NOT_WEBSITE_DATA = new Set(["accounts", "sessions", "users", "verificationTokens", "active_sessions", "auth_events", "auth_revoked_sessions", "security_rate_limits", "google_api_request_locks", "seo_keyword_metrics", "public_website_previews", "organizations", "organization_memberships", "mcp_oauth_clients", "provider_payment_disputes", "razorpay_webhook_events"]);

test("deletion: every collection the app uses is removed with the account, or is listed as deliberately kept", () => {
  const used = new Set(files("src").flatMap((path) => [...source(path).matchAll(/collection(?:<[^>]*>)?\("([a-z_]+)"\)/g)].map((match) => match[1])));
  const deletion = source("src/app/api/account/delete/route.ts");
  const missing = [...used].filter((name) => !NOT_WEBSITE_DATA.has(name) && !/^(mp_|service_)/.test(name) && !deletion.includes(`"${name}"`) && !EXTRA_SITE_COLLECTIONS.includes(name));
  assert.deepEqual(missing, []);
});
test("deletion: website deletion and workspace moves use the shared list", () => {
  for (const path of ["src/app/api/sites/[domain]/route.ts", "src/app/api/sites/[domain]/organization/route.ts", "src/app/api/account/delete/route.ts"]) assert.match(source(path), /\.\.\.EXTRA_SITE_COLLECTIONS/, path);
});
