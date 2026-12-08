import { connection } from "next/server";
import { SiteToolPage } from "@/components/workspace/site-tool-page";

export const instant = false;

export const metadata = { title: "Site audit | SEO STUDIO" };

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string; view?: string; audit?: string; type?: string }> }) {
  await connection();
  const { site, view, audit, type } = await searchParams;
  return <SiteToolPage section="audit" path="/dashboard/tools/audit" eyebrow="TECHNICAL SEO" title="Technical site audit" description="Crawl your verified pages for metadata, indexability, schema, errors and internal-link problems, review every issue, or get a quick graded report with a fix for each problem." selectedSite={typeof site === "string" ? site.toLowerCase() : undefined} view={view === "graded" ? "graded" : undefined} auditId={typeof audit === "string" ? audit : undefined} severity={typeof type === "string" ? type : undefined} />;
}
