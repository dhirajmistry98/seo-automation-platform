import { after, NextResponse } from "next/server";
import { guard, fail, noStore, siteOr404 } from "@/lib/agent/http";
import { approveMany, applyMany, resolutionStatus, startRun } from "@/lib/agent/resolution";
import { findAccessibleWebsite } from "@/lib/organizations";
import { queueCrawl } from "@/lib/seo/crawl-queue";
import { processNextCrawlJob } from "@/lib/seo/crawl-worker";
import { readJsonLimited } from "@/lib/security/request";

// The re-audit crawl runs in this function after the response is sent.
export const maxDuration = 300;

export async function GET(request: Request) {
  const g = await guard(request, "resolution-read", 120);
  if ("response" in g) return g.response;
  const site = await siteOr404(g.db, g.userId, new URL(request.url).searchParams.get("domain"), "reports.read");
  if (!site) return fail("Website not found.", 404);
  return NextResponse.json(await resolutionStatus(g.db, site), { headers: noStore });
}

/** Signed-in decisions only: approve selected fixes, apply approved ones, or start a re-audit. Agents and MCP clients cannot reach this route. */
export async function POST(request: Request) {
  const g = await guard(request, "resolution-action", 20);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<{ domain?: unknown; action?: unknown; ids?: unknown }>(request, 10_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const { action, ids, domain } = parsed.value;
  try {
    if (action === "approve") {
      const site = await siteOr404(g.db, g.userId, domain, "content.edit");
      if (!site) return fail("Website not found or content editing is not allowed.", 404);
      return NextResponse.json({ results: await approveMany(g.db, site, ids, g.userId) }, { headers: noStore });
    }
    if (action === "apply") {
      const site = await siteOr404(g.db, g.userId, domain, "content.edit");
      if (!site) return fail("Website not found or content editing is not allowed.", 404);
      return NextResponse.json({ results: await applyMany(g.db, site, ids, g.userId) }, { headers: noStore });
    }
    if (action === "reaudit") {
      const name = typeof domain === "string" ? decodeURIComponent(domain).trim().toLowerCase().slice(0, 253) : "";
      const { website } = name ? await findAccessibleWebsite(g.db, g.userId, name, "audit.run") : { website: null };
      if (!website || website.active === false) return fail("Website not found or this account may not run audits.", 404);
      if (!website.verifiedAt) return fail("Verify domain ownership before running an audit.", 403);
      const queued = await queueCrawl(g.db, website, g.userId, name);
      if (!queued.ok) return fail(queued.error, queued.status, queued.retryAfterSeconds ? { "Retry-After": String(queued.retryAfterSeconds) } : undefined);
      const site = await siteOr404(g.db, g.userId, name, "reports.read");
      if (site) await startRun(g.db, site, g.userId, queued);
      if (queued.needsWorker) after(async () => { try { await processNextCrawlJob(g.db, { jobId: queued.jobId }); } catch (error) { console.error("Re-audit failed:", error instanceof Error ? error.message : error); } });
      return NextResponse.json({ jobId: queued.jobId, auditId: queued.auditId, started: queued.created }, { status: 202, headers: noStore });
    }
    return fail("Unknown action.");
  } catch (error) { return fail(error instanceof Error ? error.message.slice(0, 300) : "The action failed.", 409); }
}
