import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { normalizeResearchDomain } from "@/lib/integrations/research-utils";
import { positioning, type OverviewRow } from "@/lib/seo/domain-report";
import { comparableKeywordSnapshot } from "@/lib/seo/competitor-positions";
import { failure, noStore } from "@/lib/security/site-request";
import { isExcludedCompetitor } from "@/lib/seo/competitor-discovery";

type Context = { params: Promise<{ domain: string }> };
type ImportRecord = { _id: unknown; kind?: unknown; targetDomain?: unknown; provider?: unknown; countryCode?: unknown; device?: unknown; observedDate?: unknown; result?: unknown[] };
const importKinds = ["import_keywords", "import_positions"];
const details = (record: ImportRecord) => ({
  id: String(record._id), kind: String(record.kind || ""), targetDomain: String(record.targetDomain || ""),
  provider: String(record.provider || ""), countryCode: String(record.countryCode || ""),
  device: String(record.device || ""), observedDate: String(record.observedDate || ""),
});

export async function GET(request: Request, context: Context) {
  try {
    return await load(request, context);
  } catch (caught) {
    console.error("position competitors failed", caught instanceof Error ? caught.message : "unknown");
    return failure("Competitors could not be loaded. Please try again shortly.", 502);
  }
}

async function load(request: Request, context: Context) {
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) return failure("Website not found.", 404);
  const scope = { organizationId: website.organizationId, websiteDomain: domain };
  const selected = new URL(request.url).searchParams.get("competitor");
  const [discovery, imports, overviews] = await Promise.all([
    db.collection("seo_research_reports").findOne({ ...scope, kind: "competitors" }, { sort: { fetchedAt: -1 }, projection: { result: 1, provider: 1, fetchedAt: 1 } }),
    db.collection("seo_research_reports").find({ ...scope, kind: { $in: importKinds } }, { projection: { result: 0 } }).sort({ observedDate: -1, fetchedAt: -1 }).limit(100).toArray(),
    db.collection("seo_research_reports").find({ ...scope, kind: "import_overview" }, { projection: { targetDomain: 1, provider: 1, result: selected ? 0 : 1 } }).sort({ observedDate: -1, fetchedAt: -1 }).limit(50).toArray(),
  ]);
  const configured = Array.isArray(website.competitorDomains) ? website.competitorDomains.filter((value: unknown): value is string => typeof value === "string") : [];
  const discovered = Array.isArray(discovery?.result) ? discovery.result.filter((value): value is Record<string, unknown> => Boolean(value) && typeof value === "object" && !isExcludedCompetitor(String(value.domain || ""))) : [];
  const domainNames = [...new Set([...configured, ...discovered.map((item) => item.domain), ...imports.map((item) => item.targetDomain), ...overviews.map((item) => item.targetDomain)].flatMap((value) => {
    const host = typeof value === "string" ? normalizeResearchDomain(value) : null;
    return host && host !== domain ? [host] : [];
  }))].slice(0, 40);
  const domains = domainNames.map((name) => {
    const report = imports.find((item) => item.targetDomain === name);
    const candidate = discovered.find((item) => item.domain === name);
    return { domain: name, source: configured.includes(name) ? "saved" : candidate ? "discovered" : "imported",
      report: report ? details(report) : null,
      name: typeof candidate?.name === "string" ? candidate.name : name,
      reason: typeof candidate?.reason === "string" ? candidate.reason : "",
      visibility: typeof candidate?.visibility === "number" ? candidate.visibility : null,
      sharedKeywords: Array.isArray(candidate?.sharedKeywords) ? candidate.sharedKeywords.filter((value): value is string => typeof value === "string").slice(0, 5) : [],
      topPosition: typeof candidate?.topPosition === "number" ? candidate.topPosition : null,
      evidence: Array.isArray(candidate?.sources) ? candidate.sources.flatMap((source) => source && typeof source === "object" && typeof source.url === "string" && /^https?:\/\//.test(source.url) ? [{ keyword: String(source.keyword || ""), position: typeof source.position === "number" ? source.position : null, url: source.url as string }] : []).slice(0, 5) : [],
    };
  });
  const map = positioning(overviews as Array<{ targetDomain?: unknown; provider?: unknown; result?: OverviewRow[] }>).filter((point) => point.domain === domain || domainNames.includes(point.domain));
  if (!selected) return Response.json({ domains, map, discovery: discovery ? { provider: String(discovery.provider || "Google Search"), fetchedAt: discovery.fetchedAt } : null }, { headers: noStore });
  const host = normalizeResearchDomain(selected);
  if (!host || !domainNames.includes(host)) return failure("Competitor not found for this website.", 404);
  const report = await db.collection("seo_research_reports").findOne({ ...scope, kind: { $in: importKinds }, targetDomain: host }, { sort: { observedDate: -1, fetchedAt: -1 } });
  if (!report) return Response.json({ report: null, baseline: null }, { headers: noStore });
  const source = details(report);
  const own = await db.collection("seo_research_reports").find({ ...scope, kind: report.kind, targetDomain: domain, countryCode: report.countryCode, device: report.device, observedDate: report.observedDate }, { projection: { result: 1, kind: 1, provider: 1, countryCode: 1, device: 1, observedDate: 1, targetDomain: 1 } }).sort({ fetchedAt: -1 }).limit(20).toArray();
  const baseline = own.find((item) => comparableKeywordSnapshot(source, details(item)));
  return Response.json({ report: { ...source, result: Array.isArray(report.result) ? report.result.slice(0, 1000) : [] },
    baseline: baseline ? { ...details(baseline), result: Array.isArray(baseline.result) ? baseline.result.slice(0, 1000) : [] } : null }, { headers: noStore });
}
