import test from "node:test";
import assert from "node:assert/strict";
import { sortKeywords } from "../src/lib/seo/keyword-sort.ts";

const rows = [
  { keyword: "c", clicks: 0, impressions: 1, ctr: 0, position: 30 },
  { keyword: "a", clicks: 0, impressions: 90, ctr: 0, position: 12 },
  { keyword: "b", clicks: 5, impressions: 50, ctr: 0.1, position: 4 },
  { keyword: "d", clicks: 0, impressions: 90, ctr: 0, position: 2 },
];
const order = (sort) => sortKeywords(rows, sort).map((r) => r.keyword).join("");

test("keyword sorts: each option gives its own order, even when many rows tie", () => {
  assert.equal(order("clicks"), "bdac");
  assert.equal(order("impressions"), "dabc");
  assert.equal(order("position"), "dbac");
  assert.equal(order("ctr"), "bdac");
  assert.equal(new Set(["clicks", "impressions", "position"].map(order)).size, 3);
});
test("keyword sorts: the input is not reordered", () => {
  sortKeywords(rows, "position");
  assert.equal(rows[0].keyword, "c");
});
