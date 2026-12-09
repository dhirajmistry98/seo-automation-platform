import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { auth } from "@/auth";
import { SiteFooter } from "@/components/marketing/homepage-sections";
import { SiteHeader } from "@/components/marketing/site-header";
import "../terms/terms.css";

export const metadata: Metadata = {
  title: "SEO Studio Support | SEO STUDIO",
  alternates: { canonical: "/support" },
  description: "Get help connecting the SEO Studio plugin to ChatGPT and Claude, signing in, and using your SEO reports.",
};

export const instant = false;

export default async function SupportPage() {
  await connection();
  const session = await auth();
  const user = session?.user ? { name: session.user.name, email: session.user.email } : null;
  const email = process.env.NEXT_PUBLIC_LEGAL_CONTACT_EMAIL?.trim();

  return <>
    <a href="#support-content" className="skip-link">Skip to support</a>
    <SiteHeader currentUser={user} />
    <main id="support-content" className="terms-page">
      <article className="terms-document">
        <Link className="terms-back-link" href="/">SEO STUDIO <span aria-hidden="true">/</span> Support</Link>
        <p className="landing-eyebrow"><span className="landing-eyebrow-dot" /> HELP &amp; SUPPORT</p>
        <h1>SEO Studio Support</h1>
        <p className="terms-lead">Get help with the SEO Studio website, the ChatGPT and Claude plugin, or your connected reports. Tell us which app you use and what happened. Never send passwords, access keys, or OAuth tokens.</p>
        <section>
          <h2>Contact support</h2>
          {email ? <p>Email <a href={`mailto:${email}`}>{email}</a> with a brief description of the issue and the website or report involved.</p> : <p>Our public support email is being configured. You can use the connection guide below while we complete this contact channel.</p>}
        </section>
        <section>
          <h2>Plugin connection help</h2>
          <p>Follow the <Link href="/mcp#setup">ChatGPT and Claude setup guide</Link>. If a website is missing after you connect, open <Link href="/dashboard/websites">Websites</Link> and check that it is in the account you authorized.</p>
        </section>
        <section>
          <h2>Privacy and account requests</h2>
          <p>Read our <Link href="/privacy">Privacy Policy</Link> and use <Link href="/dashboard/account">Account settings</Link> to export or delete your data.</p>
        </section>
      </article>
    </main>
    <SiteFooter />
  </>;
}
