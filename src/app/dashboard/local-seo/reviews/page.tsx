import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { ReviewTools } from "@/components/workspace/local-tools";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/local-seo/reviews" eyebrow="LOCAL SEO" title="Reviews" description="Make a Google review link for customers and draft replies to the reviews you receive.">
    {(current) => <ReviewTools key={current.domain} domain={current.domain} business={String(current.businessNap?.name ?? current.name ?? current.domain)} />}
  </SiteDataPage>;
}
