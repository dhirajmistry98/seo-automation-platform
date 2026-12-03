import test from "node:test";
import assert from "node:assert/strict";
import { isNewAccount, trackEvent } from "../../src/lib/analytics-events.ts";

const idAt = (ms) => Math.floor(ms / 1000).toString(16).padStart(8, "0") + "a".repeat(16);
test("signup: only an account created minutes ago counts", () => {
  const now = Date.parse("2026-12-04T10:00:00Z");
  assert.equal(isNewAccount(idAt(now - 60_000), now), true);
  assert.equal(isNewAccount(idAt(now - 3_600_000), now), false);
  assert.equal(isNewAccount("user-1", now), false);
  assert.equal(isNewAccount("", now), false);
});
test("events: sent through gtag or Tag Manager, with the name only", () => {
  const calls = [];
  globalThis.window = { gtag: (...args) => calls.push(args), setTimeout };
  trackEvent("sign_up");
  globalThis.window = { dataLayer: calls, google_tag_manager: {}, setTimeout };
  trackEvent("free_seo_check");
  delete globalThis.window;
  assert.deepEqual(calls, [["event", "sign_up"], { event: "free_seo_check" }]);
});
