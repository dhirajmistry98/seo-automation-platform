import { NextResponse } from "next/server";
import { guard, fail, noStore, siteOr404 } from "@/lib/agent/http";
import { getProposal, listProposals } from "@/lib/agent/proposals";

export async function GET(request: Request) {
  const g = await guard(request, "proposals");
  if ("response" in g) return g.response;
  const url = new URL(request.url);
  const site = await siteOr404(g.db, g.userId, url.searchParams.get("domain"), "reports.read");
  if (!site) return fail("Website not found or not accessible.", 404);
  const id = url.searchParams.get("id");
  if (id) { const proposal = await getProposal(g.db, site, id); return proposal ? NextResponse.json({ proposal }, { headers: noStore }) : fail("Change not found.", 404); }
  return NextResponse.json({ proposals: await listProposals(g.db, site, url.searchParams.get("status") || undefined) }, { headers: noStore });
}
