import { connection } from "next/server";
import { BacklinkChecker } from "@/components/workspace/backlink-checker";
import { SiteDataPage } from "@/components/workspace/site-data-page";
import { VerifyOwnershipLink } from "@/components/workspace/verify-ownership-link";

export const instant = false;

export const metadata = { title: "Backlink checker | SEO STUDIO" };

export default async function Page({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const { site } = await searchParams;
  return <SiteDataPage selected={site} path="/dashboard/backlinks" eyebrow="OFF-PAGE SEO" title="Backlink checker" description="Check which websites really link to you, what the link says, and whether search engines may follow it.">
    {(current) => current.verifiedAt
      ? <BacklinkChecker key={current.domain} domain={current.domain} />
      : <div className="workspace-alert" role="status">Verify ownership of {current.domain} to use this tool. <VerifyOwnershipLink domain={current.domain} /></div>}
  </SiteDataPage>;
}
