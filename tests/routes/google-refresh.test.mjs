import test from "node:test";
import assert from "node:assert/strict";
import { googleRefreshMessage } from "../../src/lib/integrations/google.ts";

test("google refresh: each reason says who can fix it", () => {
  assert.match(googleRefreshMessage("Search Console", "invalid_grant"), /expired or was removed.*Reconnect Search Console/);
  assert.match(googleRefreshMessage("Search Console", "invalid_client"), /Contact support/);
  assert.match(googleRefreshMessage("Google Analytics"), /Try again in a minute/);
});
