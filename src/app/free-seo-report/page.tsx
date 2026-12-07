import type { Metadata } from "next";
import { connection } from "next/server";
import { auth } from "@/auth";
import { SiteFooter } from "@/components/marketing/homepage-sections";
import { SiteHeader } from "@/components/marketing/site-header";
import { WebsiteGrade } from "@/components/workspace/website-grade";
import "../home-motion.css";
import "../free-seo-check/free-seo-check.css";

const TITLE = "Free Website SEO Report and Grade | SEO STUDIO";
const DESCRIPTION = "Get a free graded SEO report for any website: scores by category, the problems on each page and how to fix them. No account needed.";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: "/free-seo-report" },
  openGraph: { type: "website", url: "/free-seo-report", title: TITLE, description: DESCRIPTION, siteName: "SEO STUDIO", images: ["/opengraph-image"] },
};

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ url?: string }> }) {
  await connection();
  const { url } = await searchParams;
  const initial = typeof url === "string" ? url.slice(0, 2048) : "";
  const session = await auth().catch(() => null);
  return <>
    <SiteHeader currentUser={session?.user ?? null} />
    <main className="free-check">
      <header><h1>Free website SEO report</h1><p>Enter your website to get a grade, the problems found on each page and how to fix them. Free, no account needed.</p></header>
      <section className="home-graded-report" aria-label="Free graded SEO report"><WebsiteGrade initialUrl={initial} publicMode autoRun /></section>
    </main>
    <SiteFooter />
  </>;
}
