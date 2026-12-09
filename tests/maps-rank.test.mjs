import test from "node:test";
import assert from "node:assert/strict";
import { gridPoints, rankOf, summarize, searchPlaces, checkGrid } from "../src/lib/seo/maps-rank.ts";

test("grid: centred, evenly spaced in kilometres, and the middle point is the business", () => {
  const points = gridPoints(28.6, 77.2, 3, 2);
  assert.equal(points.length, 9);
  assert.deepEqual([points[4].lat, points[4].lng], [28.6, 77.2]);
  const km = (a, b) => { const dLat = (a.lat - b.lat) * 110.574; const dLng = (a.lng - b.lng) * 111.32 * Math.cos((28.6 * Math.PI) / 180); return Math.hypot(dLat, dLng); };
  assert.ok(Math.abs(km(points[4], points[5]) - 2) < 0.02);
  assert.ok(Math.abs(km(points[4], points[1]) - 2) < 0.02);
  assert.ok(points[0].lat > points[6].lat && points[0].lng < points[2].lng, "top row is north, left column is west");
  assert.equal(gridPoints(0, 0, 5, 1).length, 25);
});

test("rank: place id wins, website host and exact name are fallbacks, and misses are null", () => {
  const list = [{ id: "a", name: "Other Shop", website: "https://other.example" }, { id: "b", name: "Wootique", website: "https://www.wootique.in/about" }, { id: "c", name: "Wootique", website: "" }];
  assert.equal(rankOf(list, { placeId: "b" }), 2);
  assert.equal(rankOf(list, { website: "wootique.in" }), 2);
  assert.equal(rankOf(list, { name: "WOOTIQUE" }), 2);
  assert.equal(rankOf(list, { placeId: "zzz", website: "" }), null);
  assert.equal(rankOf(list, {}), null);
  assert.equal(rankOf([{ id: "x", name: "Wootique Furniture", website: "" }], { placeId: "b", name: "Wootique" }), null, "a different place with a similar name is not a match");
});

test("summary: average only counts spots where the business appears", () => {
  assert.deepEqual(summarize([{ rank: 1 }, { rank: 3 }, { rank: 8 }, { rank: null }]), { total: 4, found: 3, top3: 2, averageRank: 4, visibility: 50 });
  assert.deepEqual(summarize([{ rank: null }]), { total: 1, found: 1 - 1, top3: 0, averageRank: null, visibility: 0 });
});

test("places search: sends the key in a header, never the URL, bias is clamped, and errors are generic", async () => {
  let seen;
  const ok = async (url, init) => { seen = { url: String(url), init }; return Response.json({ places: [{ id: "p1", displayName: { text: "Shop" }, formattedAddress: "Road 1", websiteUri: "https://shop.example", location: { latitude: 1, longitude: 2 } }, { id: "bad" }] }); };
  const places = await searchPlaces("SECRET", "furniture", { lat: 1, lng: 2, radiusMeters: 999_999 }, ok);
  assert.deepEqual(places, [{ id: "p1", name: "Shop", address: "Road 1", website: "https://shop.example", lat: 1, lng: 2 }]);
  assert.ok(!seen.url.includes("SECRET"));
  assert.equal(seen.init.headers["x-goog-api-key"], "SECRET");
  assert.equal(JSON.parse(seen.init.body).locationBias.circle.radius, 50000);
  const denied = async () => Response.json({ error: { message: "API key SECRET is invalid" } }, { status: 403 });
  await assert.rejects(() => searchPlaces("SECRET", "x", undefined, denied), (error) => !error.message.includes("SECRET") && /Places API/.test(error.message));
});

test("grid check: one search per point, bounded concurrency, ranks per point", async () => {
  let active = 0, peak = 0, calls = 0;
  const fetcher = async (_url, init) => {
    calls += 1; active += 1; peak = Math.max(peak, active);
    await new Promise((resolve) => setTimeout(resolve, 2));
    active -= 1;
    const centre = JSON.parse(init.body).locationBias.circle.center;
    const first = Math.abs(centre.latitude - 10) < 1e-9 && Math.abs(centre.longitude - 20) < 1e-9;
    return Response.json({ places: [{ id: first ? "me" : "x", displayName: { text: "n" }, location: { latitude: 0, longitude: 0 } }, { id: "me", displayName: { text: "n" }, location: { latitude: 0, longitude: 0 } }] });
  };
  const cells = await checkGrid("k", "kw", { placeId: "me" }, { lat: 10, lng: 20 }, 3, 1, fetcher);
  assert.equal(calls, 9);
  assert.ok(peak <= 4);
  assert.equal(cells.length, 9);
  assert.equal(cells[4].rank, 1);
  assert.equal(cells[0].rank, 2);
});
