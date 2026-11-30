import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { VerifyOwnershipLink } from "@/components/workspace/verify-ownership-link";
import { TechnicalToolkit } from "@/components/workspace/technical-toolkit";

export const instant = false;

export const metadata = { title: "Technical toolkit | SEO STUDIO" };

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/technical-tools" eyebrow="TECHNICAL SEO" title="Technical toolkit" description="Sitemaps, robots.txt, links, duplicates, crawl changes, page checks, images, server logs and IndexNow.">
    {(current) => current.verifiedAt
      ? <TechnicalToolkit key={current.domain} domain={current.domain} siteUrl={current.url || `https://${current.domain}`} />
      : <div className="workspace-alert" role="status">Verify ownership of {current.domain} to use these tools. <VerifyOwnershipLink domain={current.domain} /></div>}
  </SiteDataPage>;
}
