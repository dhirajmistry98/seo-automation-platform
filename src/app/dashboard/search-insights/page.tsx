import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { SearchInsightsPanel } from "@/components/workspace/search-insights-panel";

export const instant = false;

export const metadata = { title: "Position tracking | SEO STUDIO" };

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string; tab?: string }> }) {
  await connection();
  const { site, tab } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/search-insights" eyebrow="SEARCH VISIBILITY" title="Position tracking" description="Your Search Console positions, competitor keyword comparisons from matching imports, ranking changes and landing page trends.">
    {(current) => <SearchInsightsPanel key={current.domain} domain={current.domain} initialTab={tab === "competitors" ? "Competitors" : "Positions"} />}
  </SiteDataPage>;
}
