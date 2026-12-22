import { NextResponse } from "next/server";
import { guard, fail, noStore } from "@/lib/agent/http";
import { runAgentTool } from "@/lib/agent/tools";
import { readJsonLimited } from "@/lib/security/request";

export async function POST(request: Request) {
  const g = await guard(request, "site-tests", 10);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<Record<string, unknown>>(request, 4_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  try { return NextResponse.json(await runAgentTool({ db: g.db, userId: g.userId, scopes: [] }, "run_site_tests", parsed.value), { headers: noStore }); }
  catch (error) { return fail(error instanceof Error ? error.message.slice(0, 300) : "Could not queue the tests.", 400); }
}
