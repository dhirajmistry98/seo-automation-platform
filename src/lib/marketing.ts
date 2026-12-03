export const BRAND = {
  name: "SEO STUDIO",
  /** Mixed-case name for email subjects and senders (all-caps subjects look like spam). */
  displayName: "SEO Studio",
  descriptor: "SEO Automation Platform",
  tagline: "SEARCH, UNDERSTOOD.",
};

/**
 * The company's real social profiles. Add full https:// addresses here: they appear in the footer and in the
 * Organization structured data (sameAs). Never add a profile that does not belong to the company.
 */
export const SOCIAL_PROFILES: Array<{ label: string; url: string }> = [];

export const ROUTES = {
  home: "/",
  signIn: "/login",
};

export const NAV_ITEMS = [
  { label: "Home", href: "/#home" },
  { label: "Free SEO check", href: "/free-seo-check" },
  { label: "Features", href: "/#features" },
  { label: "SEO Application", href: "/#application" },
  { label: "WordPress Plugin", href: "/#wordpress" },
  { label: "Influencer", href: "/#marketplace" },
  { label: "Integrations", href: "/#integrations" },
  { label: "Resources", href: "/#faq" },
];
