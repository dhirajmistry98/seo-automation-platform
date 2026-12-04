import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { VerifyOwnershipLink } from "@/components/workspace/verify-ownership-link";
import { TechnicalToolkit } from "@/components/workspace/technical-toolkit";

export const instant = false;

export const metadata = { title: "Duplicate content | SEO STUDIO" };

export default async function DuplicateContentPage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/technical-tools/duplicates" eyebrow="TECHNICAL SEO" title="Duplicate content" description="Find overlapping pages and repeated page titles or descriptions, then review the best fix for each URL.">
    {(current) => current.verifiedAt
      ? <TechnicalToolkit key={current.domain} domain={current.domain} siteUrl={current.url || `https://${current.domain}`} initialTool="duplicates" />
      : <div className="workspace-alert" role="status">Verify ownership of {current.domain} to use these tools. <VerifyOwnershipLink domain={current.domain} /></div>}
  </SiteDataPage>;
}
