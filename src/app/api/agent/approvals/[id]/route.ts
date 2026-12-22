import { NextResponse } from "next/server";
import { guard, fail, noStore } from "@/lib/agent/http";
import { runApproval, truncateResult } from "@/lib/agent/runner";

export const maxDuration = 120;

/** The user's click on an approval card. This is the only place the agent's paid or write calls are confirmed. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const g = await guard(request, "approve", 30);
  if ("response" in g) return g.response;
  const { id } = await context.params;
  try {
    const out = await runApproval(g.db, g.userId, id);
    return NextResponse.json({ tool: out.tool, result: truncateResult(out.result) }, { headers: noStore });
  } catch (error) {
    return fail(error instanceof Error ? error.message : "The approved action failed.", 400);
  }
}
