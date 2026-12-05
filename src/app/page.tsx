import type { Metadata } from "next";
import { connection } from "next/server";
import { auth } from "@/auth";
import { HomePageContent, SiteFooter } from "@/components/marketing/homepage-sections";
import { SiteHeader } from "@/components/marketing/site-header";
import { JsonLd } from "@/components/blog/blog-chrome";
import "./home-motion.css";

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL;
const title = "SEO Audits, Keyword Tracking & AI Search | SEO STUDIO";
const description = "Run technical SEO audits, track keyword rankings, and improve AI search readiness with Search Console insights and reviewed WordPress updates.";

export const metadata: Metadata = {
  title,
  description,
  authors: [{ name: "SEO Studio Editorial Team" }],
  // Website ownership verification for this site inside SEO Studio.
  other: { "seo-studio-verification": "157aeaa37e5328168417064c54729deba29a0f5ca8255bbe" },
  ...(siteUrl ? {
    metadataBase: new URL(siteUrl),
    alternates: { canonical: "/" },
    openGraph: { type: "website", url: "/", title, description, siteName: "SEO STUDIO" },
  } : {
    openGraph: { type: "website", title, description, siteName: "SEO STUDIO" },
  }),
};

export const instant = false;

export default async function HomePage() {
  await connection();
  const session = await auth();
  return (
    <>
      <a href="#main-content" className="skip-link">Skip to content</a>
      <SiteHeader currentUser={session?.user ? { name: session.user.name, email: session.user.email } : null} />
      <main id="main-content">
        <HomePageContent />
      </main>
      {/* Change this date when the homepage content changes. */}
      <SiteFooter updated="2026-12-05" />
      {/* Identifies the organization and site for search engines and AI assistants (GEO). */}
      {siteUrl && <JsonLd data={[
        { "@context": "https://schema.org", "@type": "WebSite", "@id": `${siteUrl}/#website`, name: "SEO STUDIO", url: siteUrl, description, publisher: { "@id": `${siteUrl}/#organization` } },
      ]} />}
    </>
  );
}
