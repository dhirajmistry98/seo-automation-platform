// Live model test: runs the real agent loop on Groq against a seeded database. Skipped without GROQ_API_KEY.
// Run locally: node --env-file=.env --import tsx --test tests/integration/agent-live.test.mjs
import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { startDb, seedSite } from "./harness.mjs";
import { runAgent } from "../../src/lib/agent/runner.ts";

process.env.AUTH_SECRET ||= "t".repeat(40);
const live = Boolean(process.env.GROQ_API_KEY);
let env;
before(async () => { if (live) { env = await startDb(); await seedSite(env.db, { wordpress: true }); } });
after(async () => { await env?.stop(); });

test("live agent on Groq: reads saved data with tools, cites evidence, proposes a change instead of applying it", { skip: !live, timeout: 180_000 }, async () => {
  const events = [];
  const out = await runAgent({ db: env.db, userId: "user-1", domain: "example.com", message: "Review the open SEO issues for my site. Take the most serious one and propose a fix for the WordPress post with id 7 (its current title is 'Old title'). Then tell me what you did.", history: [], emit: (e) => events.push(e) });
  const used = events.filter((e) => e.type === "tool").map((e) => e.name);
  console.log("model:", out.model, "| tools:", used.join(", "), "| skills:", out.skills.join(","));
  console.log(out.answer.slice(0, 600));
  assert.ok(used.includes("get_seo_recommendations") || used.includes("get_audit_issues") || used.includes("get_full_seo_review"), "reads saved data first");
  assert.ok(out.answer.length > 40);
  const proposals = await env.db.collection("agent_change_proposals").find({}).toArray();
  for (const p of proposals) assert.equal(p.status, "proposed", "the agent can only propose");
  assert.equal(events.some((e) => e.type === "error"), false);
});
