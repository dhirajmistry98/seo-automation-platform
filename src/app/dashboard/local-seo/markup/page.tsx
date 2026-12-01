import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { LocalMarkup } from "@/components/workspace/local-tools";

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/local-seo/markup" eyebrow="LOCAL SEO" title="Business markup" description="Build LocalBusiness structured data so search engines can read your details.">
    {(current) => <LocalMarkup key={current.domain} initial={{ name: String(current.businessNap?.name ?? current.name ?? ""), address: String(current.businessNap?.address ?? ""), phone: String(current.businessNap?.phone ?? ""), url: String(current.url ?? `https://${current.domain}`) }} />}
  </SiteDataPage>;
}
