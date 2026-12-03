import { connection } from "next/server";
import Link from "next/link";
import { redirect, notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite, hasOrganizationPermission } from "@/lib/organizations";
import { AiVisibilityPanel } from "@/components/workspace/ai-visibility-panel";
import { ResearchImports } from "@/components/workspace/research-imports";
import { DataInsights } from "@/components/workspace/data-insights";
import { ResearchWorkbench, type ResearchHistoryReport } from "@/components/workspace/research-workbench";
import { AuthorityIndexCard, type AuthoritySnapshot } from "@/components/workspace/authority-index-card";
import { CompetitorDiscoveryCard } from "@/components/workspace/competitor-discovery-card";
import { getWebsiteSeoTarget } from "@/lib/seo/target";
import { KEYWORD_REPORT_KINDS } from "@/lib/seo/research-landing";

export const instant = false;
export const metadata = { title: "Website research | SEO STUDIO" };

export default async function WebsiteResearchPage({ params }: { params: Promise<{ domain: string }> }) {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const domain = decodeURIComponent((await params).domain).toLowerCase();
  const db = (await clientPromise).db();
  const { website, membership } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) notFound();
  const reports = await db.collection("seo_research_reports").find({ organizationId: website.organizationId, websiteDomain: domain, kind: { $in: KEYWORD_REPORT_KINDS } }, { projection: { organizationId: 0 } }).sort({ fetchedAt: -1 }).limit(20).toArray();
  const competitorRecord = await db.collection("seo_research_reports").findOne({ organizationId: website.organizationId, websiteDomain: domain, kind: "competitors" }, { sort: { fetchedAt: -1 }, projection: { provider: 1, query: 1, fetchedAt: 1, result: 1, _id: 0 } });
  const authorityRecords = await db.collection("seo_authority_scores")
    .find({ organizationId: website.organizationId, websiteDomain: domain })
    .sort({ calculatedAt: -1 }).limit(12)
    .project({ _id: 0, score: 1, confidence: 1, version: 1, calculatedAt: 1, components: 1, inputs: 1 })
    .toArray();
  const authorityHistory = authorityRecords.map((item) => ({
    score: Number(item.score), confidence: Number(item.confidence), version: String(item.version),
    calculatedAt: item.calculatedAt instanceof Date ? item.calculatedAt.toISOString() : String(item.calculatedAt),
    components: item.components as AuthoritySnapshot["components"], inputs: item.inputs as AuthoritySnapshot["inputs"],
  }));
  const history = reports.map((report) => ({
    _id: String(report._id),
    kind: String(report.kind) as ResearchHistoryReport["kind"],
    competitorDomain: typeof report.competitorDomain === "string" ? report.competitorDomain : undefined,
    backlinkMode: report.backlinkMode === "new" || report.backlinkMode === "lost" ? report.backlinkMode as "new" | "lost" : report.backlinkMode === "all" ? "all" as const : undefined,
    platform: report.platform === "chat_gpt" ? "chat_gpt" as const : report.platform === "google" ? "google" as const : undefined,
    provider: typeof report.provider === "string" ? report.provider : undefined,
    searchConsoleConnected: typeof report.searchConsoleConnected === "boolean" ? report.searchConsoleConnected : undefined,
    providerSummary: Array.isArray(report.providerSummary) ? report.providerSummary as Array<Record<string, unknown>> : undefined,
    query: String(report.query || ""),
    locationCode: Number(report.locationCode || 2840),
    locationName: typeof report.locationName === "string" ? report.locationName : undefined,
    countryCode: typeof report.countryCode === "string" ? report.countryCode : undefined,
    countryName: typeof report.countryName === "string" ? report.countryName : undefined,
    countryLocationCode: Number.isSafeInteger(report.countryLocationCode) ? Number(report.countryLocationCode) : undefined,
    languageCode: String(report.languageCode || "en"),
    device: report.device === "mobile" ? "mobile" as const : report.device === "desktop" ? "desktop" as const : undefined,
    source: report.source === "scheduled" ? "scheduled" : "manual",
    result: Array.isArray(report.result) ? report.result as Array<Record<string, unknown>> : [],
    fetchedAt: report.fetchedAt instanceof Date ? report.fetchedAt.toISOString() : String(report.fetchedAt),
  }));
  const initialCompetitorReport = competitorRecord ? {
    provider: String(competitorRecord.provider || "Google Search"),
    query: String(competitorRecord.query || ""),
    fetchedAt: competitorRecord.fetchedAt instanceof Date ? competitorRecord.fetchedAt.toISOString() : String(competitorRecord.fetchedAt || ""),
    result: Array.isArray(competitorRecord.result) ? competitorRecord.result as Array<{ domain: string; name: string; reason: string; sharedKeywords: string[]; topPosition: number | null; sources: Array<{ title: string; url: string; keyword: string; position?: number }> }> : [],
  } : null;
  const workbench = <ResearchWorkbench domain={domain} verified={Boolean(website.verifiedAt)} initialHistory={history} initialTarget={getWebsiteSeoTarget(website as unknown as Parameters<typeof getWebsiteSeoTarget>[0])} />;
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> SEARCH INTELLIGENCE</p><h1>{website.name || domain}</h1><p>Keyword ideas, search questions and Search Console performance for {domain}.</p></div><Link href="/dashboard/research?all=1" className="workspace-outline-link"><ArrowLeft size={15} /> All websites</Link></header>
    {/* Saved keyword results come first; with none yet, the tool stays below the other panels. */}
    {history.length > 0 && workbench}
    {authorityHistory.length > 0 && <AuthorityIndexCard domain={domain} initialHistory={authorityHistory} />}
    <AiVisibilityPanel domain={domain} />
    <CompetitorDiscoveryCard domain={domain} initialReport={initialCompetitorReport} canRun={hasOrganizationPermission(membership?.role, "research.run")} />
    <ResearchImports key={domain} domain={domain} />
    <DataInsights domain={domain} />
    {history.length === 0 && workbench}
  </>;
}
