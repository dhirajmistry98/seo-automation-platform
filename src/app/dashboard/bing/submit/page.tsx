import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { BingSubmit } from "@/components/workspace/bing-panel";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/bing/submit" eyebrow="BING SEARCH" title="Sitemaps and pages" description="Tell Bing about your sitemap and about new or changed pages.">
    {(current, access) => <BingSubmit key={current.domain} domain={current.domain} siteUrl={String(current.url ?? `https://${current.domain}`)} canConnect={access.canConnect} />}
  </SiteDataPage>;
}
