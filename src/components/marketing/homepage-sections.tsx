import Link from "next/link";
import { SafeImage } from "@/components/ui/safe-image";
import { Activity, ArrowDown, ArrowRight, ArrowUpRight, BadgeCheck, BarChart3, Blocks, Bot, Building2, Camera, ChartLine, ChartNoAxesCombined, ChevronDown, FileCheck2, FileText, Globe, Info, MapPin, SearchCheck, ShieldCheck, UserRound, UsersRound, Waypoints, ZoomIn } from "lucide-react";
import { BRAND, ROUTES, SOCIAL_PROFILES } from "@/lib/marketing";
import { siteUrl } from "@/lib/site-url";
import { getPost } from "@/lib/blog";
import clientPromise from "@/lib/mongodb";
import { LISTABLE_CREATOR_STATUS, profileTier } from "@/lib/marketplace/core";
import { ScrollCue } from "./scroll-cue";
import { HomeMotion } from "./home-motion";
import "@/components/workspace/website-grade.css";
import { BrandLogo } from "./brand-logo";
import { TrackedLink } from "@/components/analytics/tracked-link";
import { faqs } from "@/lib/marketing-faqs";

const capabilities = [
  { icon: BarChart3, title: "Organic search performance", text: "Bring authorized Search Console clicks, impressions, CTR and position reports into your workspace." },
  { icon: Bot, title: "AI search visibility research", text: "Run provider-backed AI mention reports where platform, language and country coverage is available." },
  { icon: FileCheck2, title: "Reports and progress", text: "Keep audits, research snapshots, tasks and approved improvements in one place." },
  { icon: Building2, title: "SEO expert services", text: "Browse professional listings for scoped SEO, local SEO, GEO, AEO, LLMO and WordPress assistance." },
  { icon: UsersRound, title: "Brand and influencer collaborations", text: "Create reviewed profiles, find eligible partners and manage campaign conversations and deliverables." },
];

const workflow = [
  { title: "Connect", text: "Authorize a website and the data sources you want to use." },
  { title: "Understand", text: "Review audits, search signals and issues in one place." },
  { title: "Prioritize", text: "Choose an improvement based on evidence and impact." },
  { title: "Approve", text: "Check proposed changes before anything is applied." },
  { title: "Improve", text: "Apply supported WordPress updates and verify the result." },
];

const integrations = [
  { mark: "G", name: "Search Console", scope: "Queries, impressions and clicks", status: "Connect in workspace" },
  { mark: "↗", name: "PageSpeed Insights", scope: "Page experience and performance", status: "After site verification" },
  { mark: "G", name: "Business Profile", scope: "Local presence information", status: "Connect in workspace" },
  { mark: "G", name: "Merchant Center", scope: "Product visibility signals", status: "Connect in workspace" },
  { mark: "W", name: "WordPress", scope: "Approved on-page and technical updates", status: "Separate plugin" },
  { mark: "S", name: "Shopify", scope: "Possible future integration", status: "Not available" },
];


function SectionIntro({
  index,
  eyebrow,
  title,
  text,
  light = false,
}: {
  index: string;
  eyebrow: string;
  title: string;
  text: string;
  light?: boolean;
}) {
  return (
    <div className={`landing-section-intro${light ? " landing-section-intro-light" : ""}`}>
      <span className="landing-section-index">{index}</span>
      <div>
        <p className="landing-eyebrow">{eyebrow}</p>
        <h2>{title}</h2>
        <p className="landing-section-copy">{text}</p>
      </div>
    </div>
  );
}

export function HeroSection() {
  return (
    <section id="home" className="landing-hero">
      <div className="landing-hero-inner mx-auto max-w-7xl px-5 sm:px-8">
        <div className="landing-hero-copy">
          <p className="landing-eyebrow"><span className="landing-eyebrow-dot" /> SEO AUDITS · KEYWORD TRACKING · AI SEARCH</p>
          <h1 className="landing-hero-oneline" aria-label="SEO, rankings and AI search in one place.">
            <span className="landing-hero-word">SEO,</span>{" "}<span className="landing-hero-word">rankings</span>{" "}<span className="landing-hero-word">and</span>{" "}<em><span className="landing-hero-word">AI</span>{" "}<span className="landing-hero-word">search</span></em>{" "}<span className="landing-hero-word">in</span>{" "}<span className="landing-hero-word">one</span>{" "}<span className="landing-hero-word">place.</span>
          </h1>
          <p className="landing-hero-lede"><strong>SEARCH, UNDERSTOOD.</strong> Get a <Link href="/free-seo-report">graded report</Link> for your website, <Link href="/blog/keyword-research-and-rank-tracking">track keyword rankings</Link> with Search Console, and <Link href="/blog/check-ai-search-readiness-geo-aeo-llmo">prepare for AI search</Link>.</p>
          <section id="graded-report" className="home-graded-report" aria-label="Free graded SEO report">
            <p className="home-graded-report-label">FREE GRADED REPORT</p>
            <div className="wg">
              <form className="wg-form home-report-form" action="/free-seo-report">
                <label className="wg-url">Website or page address<input name="url" placeholder="example.com" required maxLength={2048} /></label>
                <button type="submit">Audit</button>
              </form>
            </div>
          </section>
          <div className="landing-hero-actions">
            <Link href={ROUTES.signIn} className="button-primary">Explore the workspace</Link>
            <a href="#products" className="landing-text-link">See how it works <ArrowDown size={15} aria-hidden="true" /></a>
          </div>
          <p className="landing-hero-note"><span /> The graded report checks public pages. Search performance data appears after you connect an authorized source.</p>
        </div>
      </div>
    </section>
  );
}

export function GettingStartedSection() {
  const steps = [
    { icon: Waypoints, title: "How SEO Studio works", text: "See how website data becomes useful findings, reviewed priorities and practical next steps.", href: "/guide#how-it-works", action: "See the workflow" },
    { icon: ChartNoAxesCombined, title: "What the platform offers", text: "Explore SEO, local search, AI visibility, WordPress tools and expert services.", href: "/guide#offerings", action: "Explore the platform" },
    { icon: SearchCheck, title: "Grow search visibility", text: "Follow a realistic plan for technical health, helpful content, research and measurement.", href: "/guide#grow-rankings", action: "Read the growth guide" },
    { icon: UsersRound, title: "Influencer collaborations", text: "Learn how brands and creators set up profiles, discover partners and run campaigns.", href: "/guide#influencer-marketing", action: "Explore collaborations" },
  ];
  return (
    <section id="guidance" className="landing-guidance">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionIntro index="05" eyebrow="A practical guide" title="Start with your site, market and data." text="New to SEO Studio? Explore how the platform works, what it offers, how to improve search visibility and how creator collaborations fit in." />
        <ol className="landing-guidance-grid">
          {steps.map(({ icon: Icon, title, text, href, action }, index) => (
            <li key={title}>
              <span className="landing-guidance-step">0{index + 1}</span>
              <span className="landing-guidance-icon"><Icon size={18} aria-hidden="true" /></span>
              <h3>{title}</h3>
              <p>{text}</p>
              <Link href={href}>{action}</Link>
            </li>
          ))}
        </ol>
        <p className="landing-guidance-note"><ShieldCheck size={15} aria-hidden="true" /> Read the full first-time-user guide for setup steps, feature details, realistic ranking guidance and creator workflows. <Link href="/guide">Open the complete guide</Link></p>
      </div>
    </section>
  );
}

function PrinciplesSection() {
  const items = [
    { icon: Activity, title: "Evidence first", text: "See the data behind each finding." },
    { icon: ShieldCheck, title: "Honest about limits", text: "Scores describe signals, not guaranteed rankings." },
    { icon: Waypoints, title: "One connected workflow", text: "Move from research to approved action." },
  ];
  return (
    <section id="principles" className="landing-principles">
      <div className="mx-auto grid max-w-7xl px-5 sm:px-8 md:grid-cols-3">
        {items.map(({ icon: Icon, title, text }, index) => (
          <div className="landing-principle" key={title}>
            <span className="landing-principle-number">0{index + 1}</span>
            <Icon size={17} aria-hidden="true" />
            <div><h2>{title}</h2><p>{text}</p></div>
          </div>
        ))}
      </div>
    </section>
  );
}

const tickerTopics = ["Technical SEO", "Local SEO", "AI Visibility", "Keyword Research", "Rank Tracking", "WordPress", "Search Console", "Site Audits"];

function TickerTrack({ label }: { label?: string }) {
  // Two identical halves: the track slides by exactly one half, so the loop never jumps.
  return (
    <div className="landing-ticker-track" {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      {[0, 1].map((half) => (
        <ul key={half} aria-hidden={label ? true : undefined}>
          {tickerTopics.map((topic) => <li key={topic}>{topic}<span aria-hidden="true">✱</span></li>)}
        </ul>
      ))}
    </div>
  );
}

export function TickerSection() {
  return (
    <section className="landing-ticker" aria-label="What SEO Studio covers">
      <div className="landing-ticker-band is-back"><TickerTrack /></div>
      <div className="landing-ticker-band is-front"><TickerTrack label={`Covers ${tickerTopics.join(", ")}`} /></div>
    </section>
  );
}

function AppExample() {
  const rows: [string, number, number][] = [["Technical", 4, 82], ["On-page", 9, 66], ["Content", 6, 72], ["Local presence", 3, 54]];
  return (
    <div className="landing-sp-preview" role="img" aria-label="Example site overview: technical 4 issues, on-page 9, content 6, local presence 3">
      <p className="landing-sp-preview-label">Site overview · Example</p>
      {rows.map(([name, issues, width]) => (
        <div className="landing-sp-row" key={name} aria-hidden="true"><span>{name}</span><i><b style={{ width: `${width}%` }} /></i><em>{issues} issues</em></div>
      ))}
    </div>
  );
}

function PluginExample() {
  return (
    <div className="landing-sp-preview" role="img" aria-label="Example proposed SEO title change awaiting approval">
      <p className="landing-sp-preview-label">SEO title · Proposed change</p>
      <div className="landing-sp-old" aria-hidden="true">Plumbing Services | Home</div>
      <div className="landing-sp-new" aria-hidden="true">Emergency Plumber in Leeds — 24/7, Fixed Prices</div>
      <div className="landing-sp-approve" aria-hidden="true"><span>Awaiting your approval</span><b>Approve change</b></div>
    </div>
  );
}

export function ProductsSection() {
  return (
    <section id="products" className="landing-sp">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="landing-sp-head">
          <div>
            <p className="landing-sp-eyebrow"><i aria-hidden="true" /> The product system</p>
            <h2>Two focused tools.<br /><strong>One clearer way</strong> to work.</h2>
          </div>
          <p>Use the application to find and understand opportunities. Use the WordPress plugin to manage supported changes where you publish.</p>
        </div>
        <div className="landing-sp-grid">
          <article id="application" className="landing-sp-card">
            <span className="landing-sp-pill">Product 01 · Web application</span>
            <h3>See the <strong>whole search</strong> picture.</h3>
            <p>Website health, keyword research and your own Search Console data in one practical workspace.</p>
            <AppExample />
          </article>
          <article className="landing-sp-card">
            <span className="landing-sp-pill">Product 02 · WordPress plugin</span>
            <h3>Make <strong>approved updates</strong> where you publish.</h3>
            <p>Manage metadata and technical SEO settings in WordPress, with a review step and a visible change history.</p>
            <PluginExample />
            <Link href="#wordpress" className="landing-sp-card-link">Explore the WordPress plugin <ArrowRight size={16} aria-hidden="true" /></Link>
          </article>
        </div>
        <p id="ecosystem" className="landing-sp-note"><strong>Connected by authorization.</strong> Shared data and product synchronization depend on implementation and the access you approve.</p>
      </div>
    </section>
  );
}

export function WordPressSection() {
  const steps = [
    { number: "01", title: "Install the connector", text: "Download the plugin from your workspace and activate it on your WordPress site." },
    { number: "02", title: "Connect your website", text: "Verify your website, then pair the plugin with a private token for that site." },
    { number: "03", title: "Manage supported updates", text: "Work on titles, descriptions, sitemaps and redirects from your connected workspace." },
  ];

  return (
    <section id="wordpress" className="landing-wordpress" aria-labelledby="landing-wordpress-title">
      <div className="landing-wordpress-inner mx-auto max-w-7xl px-5 sm:px-8">
        <div className="landing-wordpress-copy">
          <p className="landing-wordpress-eyebrow"><Blocks size={17} aria-hidden="true" /> WORDPRESS PLUGIN</p>
          <h2 id="landing-wordpress-title">Your SEO workspace, <em>connected to WordPress.</em></h2>
          <p className="landing-wordpress-lede">Install the SEO Studio plugin on a site you control, then manage supported on-page and technical SEO settings in one place. Review changes before they are applied and keep a visible history of your work.</p>
          <Link href="/dashboard/wordpress" className="landing-wordpress-cta">Open WordPress tools <ArrowUpRight size={18} aria-hidden="true" /></Link>
          <p className="landing-wordpress-requirements">Requires WordPress 6.2+, PHP 8.0+ and a verified website.</p>
        </div>
        <div className="landing-wordpress-flow" aria-label="How to get started with the WordPress plugin">
          <p className="landing-wordpress-flow-label">GET STARTED IN THREE STEPS</p>
          <ol>
            {steps.map((step) => (
              <li key={step.number}>
                <span>{step.number}</span>
                <div><h3>{step.title}</h3><p>{step.text}</p></div>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

const services = [
  { icon: ChartLine, title: "Technical SEO audits", points: ["Indexing, metadata and links", "Performance and crawl issues"] },
  { icon: FileText, title: "On-page & content", points: ["Titles, headings and structure", "Internal links and content gaps"] },
  { icon: Globe, title: "GEO, AEO & LLMO readiness", points: ["Structure signals for AI answers", "AI answer checks for each engine you connect"], featured: true },
  { icon: MapPin, title: "Keyword tracking", points: ["Positions, clicks and impressions", "From your Search Console data"] },
  { icon: ZoomIn, title: "Keyword & question research", points: ["Ideas for any country and language", "Quick wins and cannibalization"] },
  { icon: Blocks, title: "WordPress SEO management", points: ["Titles, schema, sitemaps, redirects", "Review step and change history"] },
];

export function ServicesSection() {
  return (
    <section id="services" className="landing-sp landing-svc">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="landing-sp-head">
          <div>
            <p className="landing-sp-eyebrow"><i aria-hidden="true" /> Our services</p>
            <h2>Realise your search goals<br />with <strong>one workspace</strong></h2>
          </div>
          <p>Each area answers one practical question about your site and its visibility — from crawl health to AI answers.</p>
        </div>
        <div className="landing-svc-grid">
          {services.map(({ icon: Icon, title, points, featured }) => (
            <Link href="#features" className={`landing-svc-card${featured ? " is-featured" : ""}`} key={title}>
              <span className="landing-svc-icon"><Icon size={30} strokeWidth={1.3} aria-hidden="true" /></span>
              <span className="landing-svc-go" aria-hidden="true"><ArrowUpRight size={14} /></span>
              <h3>{title}</h3>
              <ul>{points.map((point) => <li key={point}>{point}</li>)}</ul>
            </Link>
          ))}
        </div>
        <p className="landing-svc-foot"><Link href={ROUTES.signIn}>Start free</Link> and connect your first site in minutes — reports, expert services and creator collaborations included.</p>
      </div>
    </section>
  );
}

function marketplaceText(value: unknown) {
  return typeof value === "string" ? value : "";
}

function marketplaceCategories(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").slice(0, 3) : [];
}

function marketplaceRate(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value / 100);
}

async function MarketplaceSection() {
  let creators: Record<string, unknown>[] = [];
  let brands: Record<string, unknown>[] = [];
  try {
    const db = (await clientPromise).db();
    const verifiedSince = new Date(Date.now() - 7 * 86_400_000);
    [creators, brands] = await Promise.all([
      db.collection("mp_influencers").find({
        status: LISTABLE_CREATOR_STATUS,
        "instagram.source": "meta_api",
        "instagram.verifiedFollowers": { $gte: 0 },
        "instagram.verifiedAt": { $gte: verifiedSince },
      }, { projection: { displayName: 1, bio: 1, categories: 1, location: 1, ratePaise: 1, "instagramUsername": 1, "instagram.username": 1, "instagram.verifiedFollowers": 1, "instagram.verifiedAt": 1, "instagram.source": 1, "instagram.profilePictureUrl": 1, "instagram.recentMedia": 1 } }).sort({ "instagram.verifiedFollowers": -1 }).limit(3).toArray(),
      db.collection("mp_brands").find({ status: "approved" }, { projection: { ownerId: 0 } }).sort({ createdAt: -1 }).limit(3).toArray(),
    ]);
  } catch {
    // The public marketing page remains available if MongoDB is temporarily offline.
  }

  return (
    <section id="marketplace" className="landing-marketplace">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionIntro index="01" eyebrow="Creator partnerships" title="Meet the people behind the next good campaign." text="Brands can discover verified creators. Influencers can find approved businesses and campaigns. Profiles appear here only after review." />
        <div className="landing-marketplace-directories">
          <article className="landing-marketplace-directory">
            <header>
              <span className="landing-marketplace-heading-icon"><Camera size={18} aria-hidden="true" /></span>
              <div><p className="landing-eyebrow">FOR BRANDS</p><h3>Verified creators</h3></div>
              <span className="landing-marketplace-count">{creators.length ? `${creators.length} featured` : "Directory opening"}</span>
            </header>
            {creators.length ? <div className="landing-marketplace-profiles">{creators.map((creator) => {
              const instagram = creator.instagram && typeof creator.instagram === "object" ? creator.instagram as Record<string, unknown> : {};
              const followers = typeof instagram.verifiedFollowers === "number" ? instagram.verifiedFollowers : 0;
              const tier = profileTier(creator);
              const username = marketplaceText(instagram.username);
              const profilePictureUrl = marketplaceText(instagram.profilePictureUrl);
              const recentMedia = Array.isArray(instagram.recentMedia) ? instagram.recentMedia.filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object").slice(0, 3) : [];
              return <article className="landing-marketplace-profile" key={String(creator._id)}>
                <span className="landing-marketplace-profile-icon">{profilePictureUrl ? <SafeImage src={profilePictureUrl} alt="" fill sizes="38px" unoptimized /> : <UsersRound size={18} aria-hidden="true" />}</span>
                <div className="landing-marketplace-profile-main"><div className="landing-marketplace-profile-title"><strong>{marketplaceText(creator.displayName)}</strong><span><BadgeCheck size={13} aria-label="Verified" /> {tier ? `${tier} creator` : "Creator"}</span></div>
                  <small>{username ? `@${username}` : "Instagram creator"} · {followers.toLocaleString("en-IN")} verified followers</small>
                  <p>{marketplaceText(creator.bio) || marketplaceCategories(creator.categories).join(" · ")}</p>
                  <div className="landing-marketplace-profile-meta"><span><MapPin size={13} aria-hidden="true" /> {marketplaceText(creator.location) || "India"}</span>{marketplaceRate(creator.ratePaise) && <strong>From {marketplaceRate(creator.ratePaise)}</strong>}</div>
                </div>
                {recentMedia.length > 0 && <div className="landing-marketplace-media-preview">{recentMedia.map((media, index) => { const src = marketplaceText(media.thumbnailUrl) || marketplaceText(media.mediaUrl); return src ? <a key={marketplaceText(media.id) || index} href={marketplaceText(media.permalink) || (username ? `https://www.instagram.com/${encodeURIComponent(username)}/` : undefined)} target="_blank" rel="noopener noreferrer" aria-label={`Open a recent Instagram post by ${marketplaceText(creator.displayName)}`}><SafeImage src={src} alt="" fill sizes="(max-width: 800px) 25vw, 120px" unoptimized /></a> : null; })}</div>}
              </article>;
            })}</div> : <div className="landing-marketplace-empty"><UsersRound size={20} aria-hidden="true" /><div><strong>Creator profiles are being reviewed</strong><p>Verified creators will appear here when they join and complete approval.</p></div></div>}
            <Link href="/login?callbackUrl=%2Finfluencer-marketing%2Fdiscover" className="landing-marketplace-directory-link">Discover creators</Link>
          </article>

          <article className="landing-marketplace-directory">
            <header>
              <span className="landing-marketplace-heading-icon"><Building2 size={18} aria-hidden="true" /></span>
              <div><p className="landing-eyebrow">FOR CREATORS</p><h3>Approved brands</h3></div>
              <span className="landing-marketplace-count">{brands.length ? `${brands.length} featured` : "Directory opening"}</span>
            </header>
            {brands.length ? <div className="landing-marketplace-profiles">{brands.map((brand) => {
              const offerings = marketplaceCategories(brand.offerings);
              const website = marketplaceText(brand.website);
              return <article className="landing-marketplace-profile" key={String(brand._id)}>
                <span className="landing-marketplace-profile-icon"><Building2 size={18} aria-hidden="true" /></span>
                <div className="landing-marketplace-profile-main"><div className="landing-marketplace-profile-title"><strong>{marketplaceText(brand.name)}</strong><span><BadgeCheck size={13} aria-label="Approved" /> Approved</span></div>
                  <small>{marketplaceText(brand.category).replaceAll("_", " ") || "Business"} · {marketplaceText(brand.location) || "India"}</small>
                  <p>{marketplaceText(brand.description) || offerings.join(" · ") || "Discover products and services from this business."}</p>
                  <div className="landing-marketplace-profile-meta">{offerings.length > 0 && <span>{offerings.join(" · ")}</span>}{website && <a href={website} target="_blank" rel="noopener noreferrer">Visit website ↗</a>}</div>
                </div>
              </article>;
            })}</div> : <div className="landing-marketplace-empty"><Building2 size={20} aria-hidden="true" /><div><strong>Brand profiles are being reviewed</strong><p>Approved businesses will appear here for creators to explore.</p></div></div>}
            <Link href="/login?callbackUrl=%2Finfluencer-marketing%2Fdiscover" className="landing-marketplace-directory-link">Explore brands and campaigns</Link>
          </article>
        </div>
        <div className="landing-marketplace-start">
          <article><span className="landing-marketplace-start-icon"><UserRound size={18} aria-hidden="true" /></span><div><p className="landing-eyebrow">FOR INFLUENCERS</p><h3>Create your creator profile</h3><p>Connect Instagram, add your portfolio and rates, then apply to open brand campaigns after profile review.</p></div><Link href="/login?callbackUrl=%2Finfluencer-marketing%2Fcreator">Join as an influencer</Link></article>
          <article><span className="landing-marketplace-start-icon"><Building2 size={18} aria-hidden="true" /></span><div><p className="landing-eyebrow">FOR BRANDS</p><h3>Create your brand profile</h3><p>Add your business and offerings. After approval, publish campaigns, discover verified creators and invite them to collaborate.</p></div><Link href="/login?callbackUrl=%2Finfluencer-marketing%2Fbrand">Join as a brand</Link></article>
          <article><span className="landing-marketplace-start-icon"><SearchCheck size={18} aria-hidden="true" /></span><div><p className="landing-eyebrow">FOR BUSINESSES &amp; EXPERTS</p><h3>Hire a search specialist</h3><p>Request scoped help with SEO, GEO, AEO, LLMO, local search or WordPress from reviewed professionals.</p></div><Link href="/login?callbackUrl=%2Fmarketplace%2Fservices">Explore expert services</Link></article>
        </div>
        <p className="landing-marketplace-note"><ShieldCheck size={15} aria-hidden="true" /> Creator follower counts come from a current authorized Instagram connection. No sample profiles or manually entered audience numbers are shown.</p>
      </div>
    </section>
  );
}

export function FeaturesSection() {
  return (
    <section id="features" className="landing-capabilities">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionIntro index="02" eyebrow="And more in the workspace" title="Beyond the core audit." text="Alongside the tools above, the workspace brings in search performance, AI visibility, reports, expert services and creator collaborations." />
        <div className="landing-capability-list">
          {capabilities.map(({ icon: Icon, title, text }, index) => (
            <article className="landing-capability" key={title}>
              <span className="landing-capability-number">{String(index + 1).padStart(2, "0")}</span>
              <span className="landing-capability-icon"><Icon size={17} aria-hidden="true" /></span>
              <h3>{title}</h3>
              <p>{text}</p>
            </article>
          ))}
        </div>
        <p className="landing-footnote"><Info size={14} /> SEO Health and SEO Authority are separate measures, with different purposes and methods.</p>
      </div>
    </section>
  );
}

export function AutomationSection() {
  return (
    <section id="workflow" className="landing-workflow">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <SectionIntro index="03" eyebrow="A careful workflow" title="From finding an issue to making a change." text="Use the evidence, confirm the opportunity, and decide what to do. The review stays with you." light />
        <ol className="landing-workflow-steps">
          {workflow.map(({ title, text }, index) => (
            <li key={title}>
              <span className="landing-workflow-index">0{index + 1}</span>
              <span className="landing-workflow-rule" aria-hidden="true" />
              <h3>{title}</h3>
              <p>{text}</p>
              {index === 3 && <span className="landing-approval-tag"><BadgeCheck size={13} /> Your approval</span>}
            </li>
          ))}
        </ol>
        <div className="landing-approval-note"><ShieldCheck size={17} /><p><strong>Nothing important happens silently.</strong> Supported changes require authorization and your approval before they are applied.</p></div>
      </div>
    </section>
  );
}

export function IntegrationsSection() {
  return (
    <section id="integrations" className="landing-integrations">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="landing-integrations-layout">
          <SectionIntro index="04" eyebrow="Connected data" title="Know where each signal comes from." text="Connectors are presented with clear availability. Data is shown only after an authorized source is connected." />
          <div className="landing-integration-ledger" role="list" aria-label="Data integrations and availability">
            {integrations.map(({ mark, name, scope, status }) => (
              <div className="landing-integration-row" key={name} role="listitem">
                <span className={`landing-integration-mark${mark === "W" ? " is-wordpress" : ""}`} aria-hidden="true">{mark}</span>
                <div className="landing-integration-name"><h3>{name}</h3><p>{scope}</p></div>
                <span className={`landing-integration-status${status === "Not available" ? " is-unavailable" : ""}`}>{status}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function FAQSection() {
  return (
    <section id="faq" className="landing-faq">
      <div className="mx-auto grid max-w-7xl gap-10 px-5 sm:px-8 lg:grid-cols-[0.72fr_1.28fr]">
        <SectionIntro index="06" eyebrow="Questions, answered" title="Clarity before you connect." text="A few details about how the products work and what to expect from the platform." />
        <div className="landing-faq-list">
          {faqs.map(([question, answer]) => (
            <details className="landing-faq-item" key={question}>
              <summary>{question}<ChevronDown size={17} aria-hidden="true" /></summary>
              <p>{answer}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function FinalCTA() {
  return (
    <section className="landing-bigcta">
      <span className="landing-bigcta-dot is-one" aria-hidden="true" />
      <span className="landing-bigcta-dot is-two" aria-hidden="true" />
      <div className="landing-bigcta-inner mx-auto max-w-7xl px-5 sm:px-8">
        <p className="landing-bigcta-eyebrow">Let’s grow together</p>
        <h2 aria-label="Start your search success story today.">Start your search success story today<span className="landing-bigcta-stop" aria-hidden="true" /></h2>
        <TrackedLink href={ROUTES.signIn} className="landing-bigcta-button" label="Start free audit" eventName="start_free_audit">
          <ArrowUpRight size={16} aria-hidden="true" />
          <span>Start free<br />audit</span>
        </TrackedLink>
      </div>
    </section>
  );
}

export function SiteFooter({ updated }: { updated?: string } = {}) {
  const groups = [
    { title: "Explore", links: [["Home", "/#home"], ["Features", "/#features"], ["Marketplace", "/#marketplace"], ["Integrations", "/#integrations"], ["FAQ", "/#faq"]] },
    { title: "Products", links: [["SEO Application", "/#application"], ["WordPress Plugin", "/#wordpress"], ["Influencer Marketing", "/#marketplace"], ["Expert Services", "/#marketplace"]] },
    { title: "Learn", links: [["Blog", "/blog"], ["Graded report", "/free-seo-report"], ["Practical guide", "/guide"], ["Get started", "/guide#first-steps"], ["Use in Claude or ChatGPT", "/mcp"]] },
    ...(SOCIAL_PROFILES.length ? [{ title: "Follow", links: SOCIAL_PROFILES.map((profile) => [profile.label, profile.url]) }] : []),
    { title: "Account", links: [["Sign in", ROUTES.signIn], ["Create account", ROUTES.signIn], ["Terms and Conditions", "/terms"], ["Privacy Policy", "/privacy"]] },
  ];

  return (
    <footer id="footer" className="landing-footer">
      {/* Who is behind the site, for search engines and AI assistants, on every public page. */}
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify({ "@context": "https://schema.org", "@type": "Organization", "@id": `${siteUrl()}/#organization`, name: BRAND.name, alternateName: BRAND.displayName, url: siteUrl(), logo: `${siteUrl()}/seo-studio-icon.png`, description: "Technical SEO audits, keyword tracking and AI search readiness with Search Console insights and approved WordPress updates.", ...(SOCIAL_PROFILES.length ? { sameAs: SOCIAL_PROFILES.map((profile) => profile.url) } : {}) }).replace(/</g, "\\u003c") }} />
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <div className="landing-footer-main">
          <div className="landing-footer-brand">
            <Link href={ROUTES.home} className="flex items-center gap-3">
              <BrandLogo className="footer-brand-logo" />
              <span><strong>{BRAND.name}</strong><small>{BRAND.tagline}</small></span>
            </Link>
            <p>SEO audits, search insights and approved WordPress updates in one focused workspace.</p>
          </div>
          <div className="landing-footer-nav">
            {groups.map((group) => (
              <div className="landing-footer-links" key={group.title}>
                <h2>{group.title}</h2>
                {group.links.map(([label, href]) => <Link key={label} href={href}>{label}</Link>)}
              </div>
            ))}
          </div>
        </div>
        <div className="landing-footer-bottom">
          <span>© 2026 {BRAND.name}. All rights reserved.</span>
          <span>Evidence first. Your approval always.</span>
          {updated && <span>By the SEO Studio Editorial Team · Updated <time dateTime={updated}>{new Date(`${updated}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}</time></span>}
        </div>
        <div className="landing-footer-wordmark" aria-hidden="true">SEO STUDIO</div>
      </div>
    </footer>
  );
}

const HOME_GUIDES = ["technical-seo-audit-checklist", "how-to-track-keyword-rankings", "geo-vs-aeo-vs-llmo"];

/** Links from the homepage to the guides, so visitors and search engines find them quickly. */
export function LatestGuides() {
  const posts = HOME_GUIDES.flatMap((slug) => getPost(slug) ?? []);
  return (
    <section className="home-guides" aria-labelledby="home-guides-title">
      <div className="mx-auto max-w-7xl px-5 sm:px-8">
        <h2 id="home-guides-title">Free guides and tools</h2>
        <div className="home-guides-grid">
          <Link href="/free-seo-report"><strong>Free graded report</strong><span>Grade up to 10 pages and get fixes for the issues found. No account needed.</span></Link>
          {posts.map((post) => <Link key={post.slug} href={`/blog/${post.slug}`}><strong>{post.metaTitle}</strong><span>{post.excerpt}</span></Link>)}
        </div>
        <Link href="/blog" className="home-guides-all">All articles <ArrowRight size={14} aria-hidden="true" /></Link>
      </div>
    </section>
  );
}

export function HomePageContent() {
  return (
    <>
      <HeroSection />
      <ScrollCue />
      <TickerSection />
      <PrinciplesSection />
      <ProductsSection />
      <WordPressSection />
      <ServicesSection />
      <MarketplaceSection />
      <FeaturesSection />
      <AutomationSection />
      <IntegrationsSection />
      <GettingStartedSection />
      <FAQSection />
      <LatestGuides />
      <FinalCTA />
      <HomeMotion />
    </>
  );
}
