import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { ReviewTools } from "@/components/workspace/local-tools";
import { LocalReviewsDashboard } from "@/components/workspace/local-reviews-dashboard";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/local-seo/reviews" eyebrow="LOCAL SEO" title="Reviews" description="Track your Google review progress, rating, and customer feedback in one place.">
    {(current, access) => <div className="local-reviews-page" key={current.domain}><LocalReviewsDashboard domain={current.domain} canConnect={access.canConnect} /><ReviewTools domain={current.domain} business={String(current.businessNap?.name ?? current.name ?? current.domain)} /></div>}
  </SiteDataPage>;
}
