/** Public origin of the marketing site, used for canonical URLs, robots.txt and sitemap.xml. */
export function siteUrl() {
  const fallback = process.env.NODE_ENV === "production" ? "https://seostudio.vercel.app" : "http://localhost:3000";
  const configured = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || fallback;
  try {
    return new URL(configured).origin;
  } catch {
    return fallback;
  }
}
