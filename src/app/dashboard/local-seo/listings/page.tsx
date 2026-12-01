import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { ListingChecker } from "@/components/workspace/local-tools";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/local-seo/listings" eyebrow="LOCAL SEO" title="Listing checker" description="See whether directories and social pages show the same business details as your website.">
    {(current) => <ListingChecker key={current.domain} domain={current.domain} />}
  </SiteDataPage>;
}
