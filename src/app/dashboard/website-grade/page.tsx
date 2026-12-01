import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { loadSiteSelection } from "@/lib/dashboard/site-selection";
import { WebsiteGrade } from "@/components/workspace/website-grade";

export const instant = false;
export const metadata = { title: "Website grader | SEO STUDIO" };

export default async function WebsiteGradePage({ searchParams }: { searchParams: Promise<{ site?: string }> }) {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { site: requested } = await searchParams;
  const { site } = await loadSiteSelection(session.user.id, requested);
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> WEBSITE REPORT</p><h1>Website grader</h1><p>Grade a website and its sub-pages, and see how to fix every problem found.</p></div></header>
    <section className="workspace-section"><WebsiteGrade initialUrl={site?.domain ?? ""} /></section>
  </>;
}
