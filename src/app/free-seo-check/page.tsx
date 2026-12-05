import type { Metadata } from "next";
import { connection } from "next/server";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { auth } from "@/auth";
import { SiteFooter } from "@/components/marketing/homepage-sections";
import { SiteHeader } from "@/components/marketing/site-header";
import { SeoChecker } from "@/components/workspace/seo-checker";
import { ROUTES } from "@/lib/marketing";
import { JsonLd } from "@/components/blog/blog-chrome";
import { siteUrl } from "@/lib/site-url";
import "../dashboard/styles/01-base.css";
import "../dashboard/styles/03-polish.css";
import "../dashboard/styles/05-reference.css";
import "./free-seo-check.css";

const TITLE = "Free SEO Checker: Test Any Page | SEO STUDIO";
const DESCRIPTION = "Check any public page for title, meta description, headings, indexing, links, images, schema and AI search readiness. Free, no account needed.";
const UPDATED = "2026-12-05";

export const metadata: Metadata = {
  title: TITLE,
  alternates: { canonical: "/free-seo-check" },
  description: DESCRIPTION,
  authors: [{ name: "SEO Studio Editorial Team" }],
  openGraph: { type: "website", url: "/free-seo-check", title: TITLE, description: DESCRIPTION, siteName: "SEO STUDIO", images: ["/opengraph-image"] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: ["/opengraph-image"] },
};

const CHECKS = [
  ["Title and meta description", "Whether each exists and how long it is. These form your listing in Google."],
  ["Headings", "The main H1 heading and the structure of H2 and H3 headings."],
  ["Indexing signals", "The HTTP status, canonical address and robots rules that decide whether the page can appear in search."],
  ["Content and links", "The amount of visible text and the number of internal and external links."],
  ["Images", "Images that are missing alternative text."],
  ["Structured data and languages", "The JSON-LD types found on the page and any hreflang tags."],
  ["AI search readiness", "Signals that help AI assistants read and cite you, including robots.txt, llms.txt and AI crawler access."],
];

const FAQS = [
  ["Can I test technical SEO audit software before subscribing?", "Yes. Use this checker on any public page without an account or payment details. It checks one page at a time, so you can judge the findings before you sign up."],
  ["Can I check whether AI crawlers can access my page?", "Yes. The checker reads robots.txt rules for supported crawlers, and reports whether robots.txt and llms.txt are available. This shows the site's published access rules; it cannot guarantee that an AI provider will crawl, index or cite the page."],
  ["What is an SEO checker?", "An SEO checker reads a web page the way a search engine does and lists problems that can stop it ranking, such as a missing title, a noindex rule or images without alternative text."],
  ["Is this SEO checker free?", "Yes. You can check public pages without an account. To keep it available to everyone, there is a limit on checks per hour."],
  ["How do I improve my SEO score?", "Fix anything that stops indexing first, then the title and meta description, then headings, content and image text. Run the check again to confirm each fix."],
  ["Does a high score guarantee a top ranking?", "No. A score covers what is on the page. Rankings also depend on how useful the content is, what people search for, competitors and links from other websites."],
  ["Does it check the whole website?", "This tool checks one page at a time. A free account adds site audits that crawl many pages and turn the findings into tasks."],
];

export const instant = false;

export default async function Page({ searchParams }: { searchParams: Promise<{ url?: string }> }) {
  await connection();
  const { url } = await searchParams;
  const session = await auth().catch(() => null);
  return <>
    <SiteHeader currentUser={session?.user ?? null} />
    <main className="free-check">
      <header><h1>Free SEO checker</h1><p>Enter a public page address. We read that page now and show what to fix, plus how ready it looks for AI search. No account needed.</p><p className="free-check-byline">By the SEO Studio Editorial Team · Updated <time dateTime={UPDATED}>{new Date(`${UPDATED}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</time></p></header>
      <div className="workspace-shell free-check-tool"><SeoChecker websites={[]} endpoint="/api/public/seo-check" initialUrl={typeof url === "string" ? url.slice(0, 2048) : undefined} autoRun /></div>
      <aside><div><strong>Want the whole website checked?</strong><p>An account adds full site audits, an action plan and tracking.</p></div><Link href={session?.user ? "/dashboard" : ROUTES.signIn}>{session?.user ? "Open the workspace" : "Create a free account"} <ArrowRight size={15} aria-hidden="true" /></Link></aside>
      <section className="free-check-guide" aria-labelledby="checks-title">
        <h2 id="checks-title">What does this SEO checker look at?</h2>
        <p>It fetches the page you enter at the moment you run it, so you see its current state, not a cached copy. It reads the page’s HTML and the files that tell crawlers what they may visit.</p>
        <dl>{CHECKS.map(([name, text]) => <div key={name}><dt>{name}</dt><dd>{text}</dd></div>)}</dl>
        <h2>How do you use the results?</h2>
        <ol>
          <li>Start with critical findings. A page that cannot be indexed will not rank, however good it is.</li>
          <li>Rewrite weak titles and descriptions so they match what a searcher wants.</li>
          <li>Fix headings, thin content and missing image text.</li>
          <li>Publish the changes, then run the check again.</li>
        </ol>
        <p>For a full site, follow our <Link href="/blog/technical-seo-audit-checklist">technical SEO audit checklist</Link>. To see whether your fixes help, learn <Link href="/blog/how-to-track-keyword-rankings">how to track keyword rankings</Link>.</p>
        <h2>Frequently asked questions</h2>
        {FAQS.map(([question, answer]) => <div key={question}><h3>{question}</h3><p>{answer}</p></div>)}
      </section>
    </main>
    <JsonLd data={[
      { "@context": "https://schema.org", "@type": "WebApplication", name: "Free SEO Checker", url: `${siteUrl()}/free-seo-check`, description: DESCRIPTION, applicationCategory: "BusinessApplication", operatingSystem: "Web", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, dateModified: UPDATED, publisher: { "@type": "Organization", "@id": `${siteUrl()}/#organization`, name: "SEO STUDIO", url: siteUrl() } },
      { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: FAQS.map(([question, answer]) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: answer } })) },
    ]} />
    <SiteFooter />
  </>;
}
