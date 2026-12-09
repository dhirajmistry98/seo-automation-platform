import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { MapsRankTracker } from "@/components/workspace/maps-rank-tracker";

export const instant = false;

export const metadata = { title: "Maps rank grid | SEO STUDIO" };

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/local-seo/maps-rank" eyebrow="LOCAL SEO" title="Track where you rank on Google Maps" description="See where your business appears in Google Maps when people search from different spots around it.">
    {(current) => {
      const saved = current.businessNap;
      return <MapsRankTracker key={current.domain} domain={current.domain} suggested={[saved?.name ?? current.name ?? "", saved?.address ?? ""].filter(Boolean).join(" ")} />;
    }}
  </SiteDataPage>;
}
