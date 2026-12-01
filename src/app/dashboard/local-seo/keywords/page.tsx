import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { LocalKeywords } from "@/components/workspace/local-tools";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/local-seo/keywords" eyebrow="LOCAL SEO" title="Local keyword ideas" description="Find how people word searches for your services in your area.">
    {(current) => <LocalKeywords key={current.domain} domain={current.domain} />}
  </SiteDataPage>;
}
