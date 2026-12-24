import { NextResponse } from "next/server";
import { guard, fail, noStore, siteOr404 } from "@/lib/agent/http";
import { GithubError } from "@/lib/agent/github";
import { listAppRepos } from "@/lib/agent/github-app";

/** Repositories the verified installation can reach. Only the user who verified the installation can list them. */
export async function GET(request: Request) {
  const g = await guard(request, "github-app-repos", 30);
  if ("response" in g) return g.response;
  const site = await siteOr404(g.db, g.userId, new URL(request.url).searchParams.get("domain"), "integrations.manage");
  if (!site) return fail("Website not found or this account may not manage integrations.", 404);
  try { return NextResponse.json(await listAppRepos(g.db, site, g.userId), { headers: noStore }); }
  catch (error) { return fail(error instanceof GithubError ? error.message : "Repositories could not be listed.", 400); }
}
