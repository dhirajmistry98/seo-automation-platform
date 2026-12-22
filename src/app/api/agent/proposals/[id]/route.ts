import { NextResponse } from "next/server";
import { guard, fail, noStore, siteOr404 } from "@/lib/agent/http";
import { applyProposal, approveProposal, rejectProposal, rollbackProposal } from "@/lib/agent/proposals";
import { readJsonLimited } from "@/lib/security/request";

export const maxDuration = 60;

/** The signed-in user's decision on a change. Agents and MCP clients have no route to approve, apply or roll back. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const g = await guard(request, "proposal-action", 30);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<{ domain?: unknown; action?: unknown }>(request, 2_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const site = await siteOr404(g.db, g.userId, parsed.value.domain, "content.edit");
  if (!site) return fail("Website not found or content editing is not allowed.", 404);
  const { id } = await context.params;
  const action = parsed.value.action;
  try {
    if (action === "approve") await approveProposal(g.db, site, id, g.userId);
    else if (action === "reject") await rejectProposal(g.db, site, id, g.userId);
    else if (action === "apply") await applyProposal(g.db, site, id, g.userId);
    else if (action === "rollback") await rollbackProposal(g.db, site, id, g.userId);
    else return fail("Unknown action.");
    return NextResponse.json({ ok: true, action }, { headers: noStore });
  } catch (error) { return fail(error instanceof Error ? error.message.slice(0, 300) : "The action failed.", 409); }
}
