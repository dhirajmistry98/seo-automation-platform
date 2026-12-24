import { after, NextResponse } from "next/server";
import { guard, fail, noStore, siteOr404 } from "@/lib/agent/http";
import { autoFixReady, autoFixStatus, runAutoFix, setAutoFix } from "@/lib/agent/autofix";
import { readJsonLimited } from "@/lib/security/request";

export const maxDuration = 300;

export async function GET(request: Request) {
  const g = await guard(request, "autofix-read", 120);
  if ("response" in g) return g.response;
  const site = await siteOr404(g.db, g.userId, new URL(request.url).searchParams.get("domain"), "reports.read");
  if (!site) return fail("Website not found.", 404);
  return NextResponse.json(await autoFixStatus(g.db, site), { headers: noStore });
}

/** Signed-in owner decisions only: turn Auto-fix on (with explicit consent), off, or run one batch now. */
export async function POST(request: Request) {
  const g = await guard(request, "autofix-action", 20);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<{ domain?: unknown; action?: unknown; acknowledged?: unknown }>(request, 2_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const { action, acknowledged, domain } = parsed.value;
  const site = await siteOr404(g.db, g.userId, domain, "integrations.manage");
  if (!site) return fail("Website not found or this account may not manage integrations.", 404);
  if (action === "enable") {
    if (acknowledged !== true) return fail("Confirm that SEO Studio may change this website automatically.");
    if (!site.verifiedAt) return fail("Verify domain ownership first.", 403);
    if (!(await autoFixReady(g.db, site)).canApply) return fail("Connect WordPress or GitHub first, so SEO Studio has a way to apply fixes.");
    await setAutoFix(g.db, site, g.userId, true);
    return NextResponse.json(await autoFixStatus(g.db, { ...site, autoFix: { enabled: true } }), { headers: noStore });
  }
  if (action === "disable") { await setAutoFix(g.db, site, g.userId, false); return NextResponse.json(await autoFixStatus(g.db, { ...site, autoFix: { enabled: false } }), { headers: noStore }); }
  if (action === "run") {
    if (site.autoFix?.enabled !== true) return fail("Turn Auto-fix on first.", 409);
    after(async () => { try { await runAutoFix(g.db, site, { userId: g.userId }); } catch (error) { console.error("Auto-fix run failed:", error instanceof Error ? error.message : error); } });
    return NextResponse.json({ started: true }, { status: 202, headers: noStore });
  }
  return fail("Unknown action.");
}
