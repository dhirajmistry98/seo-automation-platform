import { NextResponse } from "next/server";
import { guard, fail, noStore, siteOr404 } from "@/lib/agent/http";
import { PLAYBOOK_MAX } from "@/lib/agent/context";
import { readJsonLimited } from "@/lib/security/request";

/** The site owner's instructions for the agent: voice, rules, examples, things to avoid. */
export async function GET(request: Request) {
  const g = await guard(request, "playbook-read", 120);
  if ("response" in g) return g.response;
  const site = await siteOr404(g.db, g.userId, new URL(request.url).searchParams.get("domain"), "reports.read");
  if (!site) return fail("Website not found.", 404);
  return NextResponse.json({ playbook: typeof site.agentPlaybook === "string" ? site.agentPlaybook : "", max: PLAYBOOK_MAX }, { headers: noStore });
}

export async function POST(request: Request) {
  const g = await guard(request, "playbook-write", 30);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<{ domain?: unknown; playbook?: unknown }>(request, 6_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const site = await siteOr404(g.db, g.userId, parsed.value.domain, "content.edit");
  if (!site) return fail("Website not found or content editing is not allowed.", 404);
  if (typeof parsed.value.playbook !== "string") return fail("Send the playbook text.");
  const playbook = parsed.value.playbook.replace(/\r\n/g, "\n").trim();
  if (playbook.length > PLAYBOOK_MAX) return fail(`Keep the playbook under ${PLAYBOOK_MAX} characters so the agent can use it on every request.`);
  await g.db.collection("websites").updateOne({ _id: site._id as never }, { $set: { agentPlaybook: playbook, agentPlaybookUpdatedAt: new Date() } });
  return NextResponse.json({ playbook }, { headers: noStore });
}
