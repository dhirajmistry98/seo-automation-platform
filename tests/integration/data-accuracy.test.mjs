import test from "node:test";
import assert from "node:assert/strict";
import { sortByTraffic } from "../../src/lib/seo/top-queries.ts";

test("top searches: ties on clicks are ranked by impressions, not left in arbitrary order", () => {
  const rows = [{ keys: ["a"], clicks: 0, impressions: 2 }, { keys: ["seo studio"], clicks: 0, impressions: 283 }, { keys: ["b"], clicks: 1, impressions: 5 }];
  assert.deepEqual(sortByTraffic(rows).map((row) => row.keys[0]), ["b", "seo studio", "a"]);
  assert.deepEqual(sortByTraffic(rows, "impressions").map((row) => row.keys[0]), ["seo studio", "b", "a"]);
});
