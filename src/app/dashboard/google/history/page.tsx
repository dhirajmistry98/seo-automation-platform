import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { SearchHistory } from "@/components/workspace/search-history";

export const instant = false;

export const metadata = { title: "Search Console history | SEO STUDIO" };

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/google/history" eyebrow="GOOGLE SEARCH CONSOLE" title="Search Console history" description="Every day of clicks and impressions since you connected, kept after Google's 16-month limit. Traffic by country, folder, page and query.">
    {(current) => <SearchHistory key={current.domain} domain={current.domain} />}
  </SiteDataPage>;
}
