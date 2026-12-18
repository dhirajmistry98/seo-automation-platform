import test from "node:test";
import assert from "node:assert/strict";
import { compareText } from "../src/lib/compare.ts";

test("compareText orders by code unit, whatever the machine's locale", () => {
  // localeCompare would give "aäBzZ" in en-US but "aBzZä" in sv-SE; this must never depend on the environment.
  assert.deepEqual(["z", "ä", "a", "Z", "B"].sort(compareText), ["B", "Z", "a", "z", "ä"]);
  assert.equal(compareText("a", "a"), 0);
  assert.equal(compareText("2026-01-02", "2026-01-10"), -1);
});
