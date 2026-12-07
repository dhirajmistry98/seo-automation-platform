import test from "node:test";
import assert from "node:assert/strict";
import { comparableMentionChange, observedMentions } from "../src/lib/ai/visibility/metrics.ts";

const run = (mentioned, questions = ["Where should I buy a table?", "Which shop sells teak?"], answered = true) => ({
  websiteDomain: "example.com", brand: "Example",
  summary: [{ engine: "chatgpt", label: "ChatGPT", asked: questions.length, answered: answered ? questions.length : questions.length - 1, mentioned, cited: 0 }],
  results: questions.map((question, index) => ({ engine: "chatgpt", question, answered: answered || index === 0 })),
});

test("observed mentions add provider counts without estimating platform-wide exposure", () => {
  assert.deepEqual(observedMentions([{ engine: "chatgpt", label: "ChatGPT", asked: 3, answered: 2, mentioned: 1, cited: 1 }, { engine: "gemini", label: "Gemini", asked: 3, answered: 3, mentioned: 2, cited: 1 }]), { answered: 5, mentioned: 3, cited: 2 });
});

test("mention change requires identical questions, engines, brand and complete answers", () => {
  assert.equal(comparableMentionChange(run(2), run(1)), 100);
  assert.equal(comparableMentionChange(run(2), run(1, ["Different question", "Which shop sells teak?"])), null);
  assert.equal(comparableMentionChange(run(2), { ...run(1), brand: "Other" }), null);
  assert.equal(comparableMentionChange(run(2), run(1, undefined, false)), null);
  assert.equal(comparableMentionChange(run(2), run(0)), null);
});
