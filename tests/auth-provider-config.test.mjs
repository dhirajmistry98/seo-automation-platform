import test from "node:test";
import assert from "node:assert/strict";
import { hasGoogleAuthProvider } from "../src/lib/auth-provider-config.ts";

test("Google sign-in is registered only when both OAuth settings exist", () => {
  assert.equal(hasGoogleAuthProvider({}), false);
  assert.equal(hasGoogleAuthProvider({ AUTH_GOOGLE_ID: "client" }), false);
  assert.equal(hasGoogleAuthProvider({ AUTH_GOOGLE_SECRET: "secret" }), false);
  assert.equal(hasGoogleAuthProvider({ AUTH_GOOGLE_ID: "client", AUTH_GOOGLE_SECRET: "secret" }), true);
});
