import { NextResponse } from "next/server";
import { guard, fail, noStore, siteOr404 } from "@/lib/agent/http";
import { checkInstalled, ensureKey, scriptTag } from "@/lib/agent/snippet";
import { readJsonLimited } from "@/lib/security/request";

export const maxDuration = 30;

const status = (site: Record<string, unknown>, origin: string) => ({
  created: typeof site.snippetKey === "string",
  installed: Boolean(site.snippetInstalledAt),
  checkedAt: site.snippetCheckedAt ?? null,
  tag: typeof site.snippetKey === "string" ? scriptTag(origin, site.snippetKey) : null,
});

/** The SEO Studio script for this website: the line to paste, and whether it has been found on the site. */
export async function GET(request: Request) {
  const g = await guard(request, "snippet-read", 120);
  if ("response" in g) return g.response;
  const url = new URL(request.url);
  const site = await siteOr404(g.db, g.userId, url.searchParams.get("domain"), "reports.read");
  if (!site) return fail("Website not found.", 404);
  return NextResponse.json(status(site, url.origin), { headers: noStore });
}

/** create: make the script line. check: look for it on the site's home page. remove: stop serving it (the key is retired). */
export async function POST(request: Request) {
  const g = await guard(request, "snippet-action", 20);
  if ("response" in g) return g.response;
  const parsed = await readJsonLimited<{ domain?: unknown; action?: unknown }>(request, 1_000);
  if (!parsed.ok) return fail("Invalid request.", parsed.status);
  const site = await siteOr404(g.db, g.userId, parsed.value.domain, "integrations.manage");
  if (!site) return fail("Website not found or this account may not manage integrations.", 404);
  const origin = new URL(request.url).origin;
  const action = parsed.value.action;
  if (action === "create") {
    const key = await ensureKey(g.db, site);
    return NextResponse.json(status({ ...site, snippetKey: key }, origin), { headers: noStore });
  }
  if (action === "check") {
    const key = await ensureKey(g.db, site);
    const result = await checkInstalled(g.db, { ...site, snippetKey: key });
    return NextResponse.json({ ...status({ ...site, snippetKey: key, snippetInstalledAt: result.installed ? new Date() : null, snippetCheckedAt: result.checkedAt }, origin), error: result.error }, { headers: noStore });
  }
  if (action === "remove") {
    await g.db.collection("websites").updateOne({ _id: site._id }, { $unset: { snippetKey: "", snippetInstalledAt: "", snippetCheckedAt: "" } });
    return NextResponse.json(status({}, origin), { headers: noStore });
  }
  return fail("Unknown action.");
}
