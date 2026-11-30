import { connection } from "next/server";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { KeywordLists } from "@/components/workspace/keyword-lists";

export const instant = false;

export const metadata = { title: "Keyword lists | SEO STUDIO" };

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/keyword-lists" eyebrow="KEYWORDS" title="Keyword lists" description="Save the searches you care about, group them with tags and keep notes.">
    {(current) => <KeywordLists key={current.domain} domain={current.domain} />}
  </SiteDataPage>;
}
