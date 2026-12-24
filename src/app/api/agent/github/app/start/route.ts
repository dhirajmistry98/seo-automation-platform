import { NextResponse } from "next/server";
import { guard, fail, noStore, siteOr404 } from "@/lib/agent/http";
import { GithubError } from "@/lib/agent/github";
import { startInstall } from "@/lib/agent/github-app";
import { readJsonLimited } from "@/lib/security/request";

/** Starts "Connect GitHub": returns GitHub's install page, with a signed single-use state for this user and website. */
export async function POST(request: Request) {
  const g = await guard(request, "github-app-start", 10);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<{ domain?: unknown }>(request, 1_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const site = await siteOr404(g.db, g.userId, parsed.value.domain, "integrations.manage");
  if (!site) return fail("Website not found or this account may not manage integrations.", 404);
  try { return NextResponse.json(await startInstall(g.db, site, g.userId), { headers: noStore }); }
  catch (error) { return fail(error instanceof GithubError ? error.message : "GitHub could not be started.", 400); }
}
