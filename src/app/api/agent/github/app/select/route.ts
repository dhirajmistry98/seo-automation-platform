import { NextResponse } from "next/server";
import { guard, fail, noStore, siteOr404 } from "@/lib/agent/http";
import { GithubError } from "@/lib/agent/github";
import { selectAppRepo } from "@/lib/agent/github-app";
import { readJsonLimited } from "@/lib/security/request";

/** Saves the one repository this website will use. */
export async function POST(request: Request) {
  const g = await guard(request, "github-app-select", 10);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<{ domain?: unknown; repo?: unknown }>(request, 2_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const site = await siteOr404(g.db, g.userId, parsed.value.domain, "integrations.manage");
  if (!site) return fail("Website not found or this account may not manage integrations.", 404);
  try { return NextResponse.json({ github: { connected: true, ...(await selectAppRepo(g.db, site, g.userId, parsed.value)) } }, { headers: noStore }); }
  catch (error) { return fail(error instanceof GithubError ? error.message : "The repository could not be saved.", 400); }
}
