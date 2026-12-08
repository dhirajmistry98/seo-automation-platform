import test from "node:test";
import assert from "node:assert/strict";
import { req, setup } from "../support/harness.mjs";
import { captureWebsitePreview, lighthouseScreenshot } from "../../src/lib/seo/website-preview.ts";

const image = "data:image/jpeg;base64,QUJD";

test("website preview accepts Lighthouse image data and rejects external image URLs", () => {
  assert.equal(lighthouseScreenshot({ lighthouseResult: { audits: { "final-screenshot": { details: { data: image } } } } }), image);
  assert.equal(lighthouseScreenshot({ lighthouseResult: { fullPageScreenshot: { screenshot: { data: image } } } }), image);
  assert.equal(lighthouseScreenshot({ lighthouseResult: { audits: { "final-screenshot": { details: { data: "https://other.example/image.jpg" } } } } }), null);
});

test("website preview requests the selected device from PageSpeed", async () => {
  let requested;
  const fetcher = async (url) => {
    requested = new URL(url);
    return new Response(JSON.stringify({ lighthouseResult: { audits: { "final-screenshot": { details: { data: image } } } } }), { status: 200 });
  };
  assert.equal(await captureWebsitePreview("https://example.com/", "mobile", fetcher), image);
  assert.equal(requested.searchParams.get("strategy"), "mobile");
  assert.equal(requested.searchParams.get("url"), "https://example.com/");
});

const { POST } = await import("../../src/app/api/public/website-preview/route.ts");

test("public website preview rejects cross-origin requests", async () => {
  setup({ loggedIn: false });
  const response = await POST(req("/api/public/website-preview", { origin: "https://other.example", body: { url: "https://example.com/" } }));
  assert.equal(response.status, 403);
});

test("public website preview rejects invalid addresses before provider work", async () => {
  setup({ loggedIn: false });
  const response = await POST(req("/api/public/website-preview", { body: { url: "invalid" } }));
  assert.equal(response.status, 400);
});
