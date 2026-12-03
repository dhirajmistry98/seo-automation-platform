import test from "node:test";
import assert from "node:assert/strict";
import { setup, ctx } from "../support/harness.mjs";

const { GET } = await import("../../src/app/api/sites/[domain]/ai-visibility/route.ts");
const get = async () => (await GET(new Request("http://localhost:3000/api/sites/example.com/ai-visibility"), ctx())).json();

test("ai visibility: the newest check comes back in full, so results stay after a reload", async () => {
  const t = setup();
  assert.equal((await get()).latest, null);
  const row = (engine, mentioned) => ({ engine, question: "Which SEO tool is best?", answered: true, mentioned, cited: false, sources: [], snippet: "Answer", competitors: [] });
  t.collections.ai_visibility_runs = [{ createdAt: "2026-12-03T10:00:00Z", questionCount: 1, summary: [{ engine: "gemini", label: "Gemini", asked: 1, answered: 1, mentioned: 1, cited: 0 }], results: [row("gemini", true), row("chatgpt", false)] }];
  const { latest } = await get();
  assert.equal(latest.results.length, 2);
  assert.equal(latest.results[0].snippet, "Answer");
  assert.equal(latest.checkedAt, "2026-12-03T10:00:00Z");
  assert.equal(latest.shareOfVoice.answered, 2);
});
