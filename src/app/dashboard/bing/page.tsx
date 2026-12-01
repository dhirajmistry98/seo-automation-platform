import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { BingPerformance } from "@/components/workspace/bing-panel";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/bing" eyebrow="BING SEARCH" title="Bing performance" description="Your clicks, impressions, searches and pages from Bing Webmaster Tools.">
    {(current) => <BingPerformance key={current.domain} domain={current.domain} />}
  </SiteDataPage>;
}
