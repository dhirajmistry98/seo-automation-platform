import test from "node:test";
import assert from "node:assert/strict";
import { retrieveContext } from "../../src/lib/ai/rag.ts";
import { discoverCompetitors } from "../../src/lib/seo/competitor-discovery.ts";

test("site knowledge: an empty knowledge base is an empty answer, not a database error", async () => {
  const db = (code) => ({ collection: () => ({ find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => { throw Object.assign(new Error("db"), { code }); } }) }) }) }) });
  assert.equal(await retrieveContext(db(27), "u", "a.com", "pricing"), "");
  await assert.rejects(retrieveContext(db(13), "u", "a.com", "pricing"));
});

test("competitors: Gemini redirect links are matched by the domain given as their title", async () => {
  const original = globalThis.fetch, keys = [process.env.SERPAPI_API_KEY, process.env.GEMINI_API_KEY];
  process.env.SERPAPI_API_KEY = ""; process.env.GEMINI_API_KEY = "test-key-not-real";
  const redirect = (n) => `https://vertexaisearch.cloud.google.com/grounding-api-redirect/${n}`;
  globalThis.fetch = async () => new Response(JSON.stringify({ candidates: [{
    content: { parts: [{ text: JSON.stringify([{ domain: "rival.com", name: "Rival", reason: "Sells the same thing", keywords: ["oak tables"] }, { domain: "invented.com", name: "No source", reason: "x" }]) }] },
    groundingMetadata: { groundingChunks: [{ web: { uri: redirect(1), title: "rival.com" } }, { web: { uri: redirect(2), title: "A news article" } }] },
  }] }));
  const empty = { collection: () => ({ findOne: async () => null, find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) }) }) };
  try {
    const found = await discoverCompetitors(empty, { domain: "mine.com", name: "Mine", primaryKeywords: ["oak tables"] }, "IN", "en");
    assert.deepEqual(found.items.map((item) => item.domain), ["rival.com"]);
    assert.equal(found.items[0].sources[0].url, redirect(1));
  } finally { globalThis.fetch = original; [process.env.SERPAPI_API_KEY, process.env.GEMINI_API_KEY] = keys.map((v) => v ?? ""); }
});

test("competitors: marketplaces and brand searches are left out, and only rival businesses are kept", async () => {
  const original = globalThis.fetch, keys = [process.env.SERPAPI_API_KEY, process.env.GEMINI_API_KEY];
  process.env.SERPAPI_API_KEY = "test-key-not-real"; process.env.GEMINI_API_KEY = "test-key-not-real";
  const searched = [];
  globalThis.fetch = async (url) => {
    const address = new URL(String(url));
    if (address.hostname === "serpapi.com") {
      searched.push(address.searchParams.get("q"));
      return new Response(JSON.stringify({ organic_results: ["www.amazon.in", "dir.indiamart.com", "rival.co.in", "blog.example.com"].map((host, index) => ({ title: host, link: `https://${host}/page`, position: index + 1 })) }));
    }
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify([{ domain: "rival.co.in", type: "competitor", name: "Rival", focus: "Teak furniture" }, { domain: "blog.example.com", type: "content" }]) }] } }] }));
  };
  const empty = { collection: () => ({ findOne: async () => null, find: () => ({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) }) }) };
  try {
    const found = await discoverCompetitors(empty, { domain: "mine.in", name: "Mine", primaryKeywords: ["mine furniture", "teak chairs"] }, "IN", "en");
    assert.deepEqual(searched, ["teak chairs"]);
    assert.deepEqual(found.items.map((item) => [item.domain, item.name, item.reason, item.visibility]), [["rival.co.in", "Rival", "Teak furniture", 80]]);
  } finally { globalThis.fetch = original; [process.env.SERPAPI_API_KEY, process.env.GEMINI_API_KEY] = keys.map((v) => v ?? ""); }
});
