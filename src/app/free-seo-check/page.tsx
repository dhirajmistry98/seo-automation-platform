import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { auth } from "@/auth";
import { SiteFooter } from "@/components/marketing/homepage-sections";
import { SiteHeader } from "@/components/marketing/site-header";
import { SeoChecker } from "@/components/workspace/seo-checker";
import { ROUTES } from "@/lib/marketing";
import "../dashboard/styles/01-base.css";
import "../dashboard/styles/03-polish.css";
import "../dashboard/styles/05-reference.css";
import "./free-seo-check.css";

export const metadata: Metadata = {
  title: "Free SEO Checker | SEO STUDIO",
  alternates: { canonical: "/free-seo-check" },
  description: "Check any public web page for titles, descriptions, headings, indexing signals and AI-search readiness. Free, no account needed.",
};

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ url?: string }> }) {
  await connection();
  const { url } = await searchParams;
  const session = await auth().catch(() => null);
  return <>
    <SiteHeader currentUser={session?.user ?? null} />
    <main className="free-check">
      <header><h1>Free SEO checker</h1><p>Enter a public page address. We read that page now and show what to fix, plus how ready it looks for AI search. No account needed.</p></header>
      <div className="workspace-shell free-check-tool"><SeoChecker websites={[]} endpoint="/api/public/seo-check" initialUrl={typeof url === "string" ? url.slice(0, 2048) : undefined} autoRun /></div>
      <aside><div><strong>Want the whole website checked?</strong><p>An account adds full site audits, an action plan and tracking.</p></div><Link href={session?.user ? "/dashboard" : ROUTES.signIn}>{session?.user ? "Open the workspace" : "Create a free account"} <ArrowRight size={15} aria-hidden="true" /></Link></aside>
    </main>
    <SiteFooter />
  </>;
}
