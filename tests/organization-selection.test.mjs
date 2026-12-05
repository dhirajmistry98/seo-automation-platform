import test from "node:test";
import assert from "node:assert/strict";
import { compareWebsiteSelection } from "../src/lib/organizations.ts";

test("duplicate domains prefer the user's owned website", () => {
  const owned = { ownerId: "user-1", organizationId: "personal", role: "owner", _id: "z" };
  const shared = { ownerId: "other-user", organizationId: "team", role: "administrator", _id: "a" };
  assert.ok(compareWebsiteSelection(owned, shared, "user-1") < 0);
});

test("duplicate domains use membership strength then stable IDs", () => {
  const manager = { ownerId: "owner-a", organizationId: "org-a", role: "seo_manager", _id: "b" };
  const analyst = { ownerId: "owner-b", organizationId: "org-b", role: "analyst", _id: "a" };
  assert.ok(compareWebsiteSelection(manager, analyst, "user-1") < 0);
  assert.ok(compareWebsiteSelection({ ...manager, organizationId: "org-a" }, { ...manager, organizationId: "org-b" }, "user-1") < 0);
});
