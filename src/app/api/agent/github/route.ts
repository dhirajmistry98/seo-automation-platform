import { NextResponse } from "next/server";
import { guard, fail, noStore, siteOr404 } from "@/lib/agent/http";
import { connectGithub, disconnectGithub, githubStatus, GithubError } from "@/lib/agent/github";
import { appConfigured, pendingInstallation } from "@/lib/agent/github-app";
import { wordpressReady } from "@/lib/agent/wordpress";
import { platformById, platformForCms } from "@/lib/agent/platforms";
import { readJsonLimited } from "@/lib/security/request";

export const maxDuration = 30;

/** Which connections let SEO Studio apply fixes for this website. The GitHub token is never returned. */
export async function GET(request: Request) {
  const g = await guard(request, "github-read", 120);
  if ("response" in g) return g.response;
  const site = await siteOr404(g.db, g.userId, new URL(request.url).searchParams.get("domain"), "reports.read");
  if (!site) return fail("Website not found.", 404);
  const audit = await g.db.collection("seo_audits").findOne({ organizationId: site.organizationId, websiteDomain: site.domain, status: "completed" }, { sort: { completedAt: -1 }, projection: { detectedCms: 1 } });
  const detected = platformForCms((audit?.detectedCms as { name?: string } | undefined)?.name);
  const pending = appConfigured() ? await pendingInstallation(g.db, site, g.userId) : null;
  return NextResponse.json({ github: await githubStatus(g.db, site), githubApp: { available: appConfigured(), pending: pending ? { account: pending.account } : null }, wordpress: { connected: wordpressReady(site), waiting: Boolean(site.pluginTokenHash && !site.pluginConnectedAt) }, platform: platformById(site.platform)?.id ?? null, detected: detected ? { id: detected.id, label: detected.label, confidence: (audit?.detectedCms as { confidence?: string }).confidence ?? "likely" } : null }, { headers: noStore });
}

/** Connect a repository. The token is checked against GitHub, then stored encrypted. Needs permission to manage integrations. */
export async function POST(request: Request) {
  const g = await guard(request, "github-connect", 10);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<{ domain?: unknown; repo?: unknown; token?: unknown; branch?: unknown }>(request, 4_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const site = await siteOr404(g.db, g.userId, parsed.value.domain, "integrations.manage");
  if (!site) return fail("Website not found or this account may not manage integrations.", 404);
  try {
    const connected = await connectGithub(g.db, site, g.userId, parsed.value);
    return NextResponse.json({ github: { connected: true, ...connected } }, { headers: noStore });
  } catch (error) { return fail(error instanceof GithubError ? error.message : "GitHub could not be connected.", 400); }
}

export async function DELETE(request: Request) {
  const g = await guard(request, "github-connect", 10);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<{ domain?: unknown }>(request, 1_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const site = await siteOr404(g.db, g.userId, parsed.value.domain, "integrations.manage");
  if (!site) return fail("Website not found or this account may not manage integrations.", 404);
  await disconnectGithub(g.db, site, g.userId);
  return NextResponse.json({ github: { connected: false } }, { headers: noStore });
}
