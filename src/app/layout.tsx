import type { Metadata } from "next";
import { DM_Sans, Fraunces, Geist_Mono, Lalezar } from "next/font/google";
import "./globals.css";
import { ButtonLoadingFeedback } from "@/components/ui/button-loading-feedback";
import { GoogleTag } from "@/components/analytics/google-tag";
import { SiteAssistant } from "@/components/workspace/site-assistant";
import "@/components/workspace/site-assistant.css";
import { siteUrl } from "@/lib/site-url";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  display: "swap",
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  display: "swap",
  axes: ["opsz"],
});

const lalezar = Lalezar({
  variable: "--font-lalezar",
  weight: "400",
  subsets: ["latin"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const publicSiteUrl = new URL(siteUrl());

export const metadata: Metadata = {
  // Resolves relative canonical and Open Graph URLs to the public domain rather than a deployment URL.
  ...(publicSiteUrl ? { metadataBase: publicSiteUrl } : {}),
  title: "SEO Studio – SEO Audits, Keyword Tracking & AI Search",
  description: "Run technical SEO audits, track keyword rankings, and improve AI search readiness in one connected SEO workspace.",
  icons: { icon: "/seo-studio-icon.png" },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" data-scroll-behavior="smooth" className={`${dmSans.variable} ${fraunces.variable} ${lalezar.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col">{children}<ButtonLoadingFeedback /><GoogleTag /><SiteAssistant /></body>
    </html>
  );
}
