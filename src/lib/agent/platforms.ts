/**
 * What a website is built with, and how SEO fixes reach it. Client-safe (no server imports): the Connections tab shows it
 * and the agent reads it, so the user and the agent are taught the same thing.
 *
 * apply:
 *  - "plugin": SEO Studio applies approved fixes through the WordPress plugin.
 *  - "github": SEO Studio edits files on a new branch of the connected GitHub repository and opens a pull request.
 *  - "guide":  SEO Studio cannot edit this platform. The agent gives the exact new values and the clicks for the platform.
 * Menu names change between versions and plans, so every guide tells the user to look for the named setting.
 */
export type ApplyMode = "plugin" | "github" | "script" | "guide";
export type PlatformGroup = "WordPress" | "Code" | "Website builders" | "Online stores" | "Other CMS";
type StepKey = "snippet" | "seo" | "alt" | "redirect" | "schema" | "robots_txt" | "sitemap" | "canonical" | "edit";
export type Platform = { id: string; label: string; group: PlatformGroup; apply: ApplyMode; /** Names the site audit may report for this platform. */ detects?: string[]; /** Code platforms: where titles, descriptions and headings live, to find the right file. */ codeHint?: string; steps?: Partial<Record<StepKey, string>> };

const GENERIC: Partial<Record<StepKey, string>> = {
  snippet: "Paste the line into the <head> of every page: your theme or layout template, or the site settings area named Custom code, Code injection or Header scripts.",
  seo: "Open the page in your editor or admin and look for its SEO or Search engine listing settings: set the page title and meta description there.",
  alt: "Select the image in the editor and fill in its alt text (description) field.",
  redirect: "Look for a Redirects or URL redirects setting in the site admin and add a 301 from the old URL to the new one.",
  schema: "Add the JSON-LD script in the page's custom code or head code area.",
  robots_txt: "Look for a robots.txt setting in the SEO area of the site admin.",
  sitemap: "Make sure an XML sitemap is enabled, then submit it in Google Search Console.",
  canonical: "Look for a Canonical URL field in the page's SEO settings, or add a canonical link in the head code.",
  edit: "Edit the text, headings and links in the page editor.",
};

export const PLATFORMS: Platform[] = [
  { id: "wordpress", label: "WordPress", group: "WordPress", apply: "plugin", detects: ["WordPress"] },

  { id: "nextjs", label: "Next.js", group: "Code", apply: "github", detects: ["Next.js"], codeHint: "app/**/page.tsx or pages/**: the metadata export or generateMetadata sets title, description and canonical; headings are in the page components" },
  { id: "react", label: "React, Vite or Remix", group: "Code", apply: "github", codeHint: "index.html or the route component: title and meta tags (react-helmet, Remix meta export); headings in components" },
  { id: "vue", label: "Vue or Nuxt", group: "Code", apply: "github", codeHint: "pages/*.vue: useHead or useSeoMeta (Nuxt), or index.html; headings in the page template" },
  { id: "angular", label: "Angular", group: "Code", apply: "github", codeHint: "the route component using the Title and Meta services, and src/index.html" },
  { id: "astro", label: "Astro, Gatsby or Eleventy", group: "Code", apply: "github", codeHint: "the layout's <head> (src/layouts) and the page or markdown front matter" },
  { id: "static", label: "Static HTML", group: "Code", apply: "github", codeHint: "each .html file: <title>, <meta name=description>, <link rel=canonical> in <head>" },
  { id: "php", label: "PHP or Laravel", group: "Code", apply: "github", codeHint: "the layout or template that prints <head> (Blade views in Laravel), and the per-page view" },
  { id: "python", label: "Django, Flask or Rails", group: "Code", apply: "github", codeHint: "the base template's <head> block and each page template" },

  { id: "wix", label: "Wix", group: "Website builders", apply: "guide", detects: ["Wix"], steps: { snippet: "Settings, Custom code, Add custom code: paste the line, choose Head and All pages, then publish (custom code needs a connected domain on a paid plan).", seo: "Editor: open Pages, click the page's three dots, choose SEO basics, and set the Title tag and Meta description.", alt: "Click the image, open its Settings, and fill in the alt text field.", redirect: "Dashboard: Marketing & SEO, SEO tools, URL Redirect Manager.", schema: "Page SEO, Advanced SEO tab, Structured data markup.", robots_txt: "Marketing & SEO, SEO tools, Robots.txt Editor.", sitemap: "Wix creates /sitemap.xml itself: submit it in Google Search Console.", canonical: "Wix sets canonical tags itself. If a page needs a different one, use the page's Advanced SEO tab.", edit: "Edit the text and headings in the Wix editor, then publish." } },
  { id: "squarespace", label: "Squarespace", group: "Website builders", apply: "guide", detects: ["Squarespace"], steps: { snippet: "Settings, Developer Tools, Code Injection (or Advanced, Code Injection), Header: paste the line and save. Code injection needs a Business plan or higher.", seo: "Pages: hover the page, click the gear icon, open the SEO tab, and set the SEO Title and SEO Description.", alt: "Edit the image block and fill in the image's alt text field.", redirect: "Settings, Developer Tools, URL Mappings (in some versions under Website, Pages, Utilities): one line per redirect, like /old -> /new 301.", schema: "Page gear icon, Advanced, Page Header Code Injection for one page; Settings, Developer Tools, Code Injection for the whole site.", robots_txt: "Squarespace writes robots.txt itself and it cannot be edited. To keep a page out of search, use the page's SEO tab option to hide it from search results.", sitemap: "Squarespace creates /sitemap.xml itself: submit it in Google Search Console.", canonical: "Squarespace sets canonical tags itself and they cannot be edited per page.", edit: "Edit the text and headings in the page editor, then save." } },
  { id: "webflow", label: "Webflow", group: "Website builders", apply: "guide", detects: ["Webflow"], steps: { snippet: "Site settings, Custom code, Head code: paste the line, save, then publish the site.", seo: "Pages panel: click the page's gear icon, open SEO settings, and set the Title tag and Meta description.", alt: "Select the image, open its settings, and fill in the Alt text field (or set it in the Assets panel).", redirect: "Site settings, Hosting, 301 redirects.", schema: "Page settings, Custom code, Inside <head> tag: paste the JSON-LD script.", robots_txt: "Site settings, SEO, Indexing: robots.txt.", sitemap: "Site settings, SEO, Indexing: turn on Auto-generate sitemap, then submit it in Google Search Console.", canonical: "Page settings, Custom code, Inside <head> tag: add the canonical link.", edit: "Edit the text and headings in the Designer or Editor, then publish." } },
  { id: "ghost", label: "Ghost", group: "Website builders", apply: "guide", detects: ["Ghost"], steps: { snippet: "Settings, Code injection, Site header: paste the line and save.", seo: "In the editor open Post settings (gear icon), then Meta data: set the Meta title and Meta description.", alt: "Click the image in the post and fill in its alt text field.", redirect: "Settings, Labs, Redirects: upload a redirects.json or redirects.yaml file.", schema: "Post settings, Code injection, Post header.", robots_txt: "robots.txt comes from your theme: edit it in the theme files.", sitemap: "Ghost creates /sitemap.xml itself: submit it in Google Search Console.", canonical: "Post settings, Canonical URL.", edit: "Edit the post or page in the Ghost editor." } },
  { id: "framer", label: "Framer", group: "Website builders", apply: "guide", steps: { seo: "Select the page, open Page settings, and set the Title and Description under General.", redirect: "Site settings, Redirects.", edit: "Edit the text and headings on the canvas, then publish." } },
  { id: "weebly", label: "Weebly, GoDaddy or Duda", group: "Website builders", apply: "guide", steps: { seo: "Open the page's settings and look for the SEO tab: set the page title and meta description.", edit: "Edit the text and headings in the site builder, then publish." } },

  { id: "shopify", label: "Shopify", group: "Online stores", apply: "guide", detects: ["Shopify"], steps: { snippet: "Online Store, Themes, Edit code, layout/theme.liquid: paste the line just before </head> and save.", seo: "Online Store, Pages (or Products, Collections, Blog posts): open the item, scroll to Search engine listing, click Edit, and set the Page title and Meta description.", alt: "Products: open the product, click the image, and choose Edit alt text.", redirect: "Online Store, Navigation, View URL redirects, Create URL redirect.", schema: "Online Store, Themes, Edit code: add the JSON-LD to the product or page template, or theme.liquid.", robots_txt: "Online Store, Themes, Edit code: add a template named robots.txt (robots.txt.liquid).", sitemap: "Shopify creates /sitemap.xml itself: submit it in Google Search Console.", canonical: "Shopify prints canonical tags itself. Duplicates usually come from theme code: check the canonical link in theme.liquid.", edit: "Edit the text and headings in the page, product or blog post editor." } },
  { id: "bigcommerce", label: "BigCommerce", group: "Online stores", apply: "guide", detects: ["BigCommerce"], steps: { seo: "Products: edit the product, open Storefront, Search engine listing: set the page title and meta description. For pages: Storefront, Web Pages, edit, SEO.", redirect: "Settings, Server settings, 301 redirects.", edit: "Edit the text and headings in the product or web page editor." } },
  { id: "magento", label: "Magento or Adobe Commerce", group: "Online stores", apply: "guide", detects: ["Magento"], steps: { seo: "Content, Pages (or Catalog, Products): open the item, Search Engine Optimization section: set the Meta Title and Meta Description.", redirect: "Marketing, SEO & Search, URL Rewrites.", edit: "Edit the text in the page or product editor." } },

  { id: "drupal", label: "Drupal", group: "Other CMS", apply: "guide", detects: ["Drupal"], steps: { seo: "Edit the content item and use its Meta tags section (Metatag module): set the title and description.", redirect: "Configuration, Search and metadata, URL redirects (Redirect module).", edit: "Edit the text and headings in the content editor." } },
  { id: "joomla", label: "Joomla", group: "Other CMS", apply: "guide", detects: ["Joomla"], steps: { seo: "Edit the article, open the Publishing tab: set the Meta Description. Page titles come from the menu item's Page Display tab.", redirect: "Components, Redirects.", edit: "Edit the text and headings in the article editor." } },
  { id: "hubspot", label: "HubSpot CMS", group: "Other CMS", apply: "guide", steps: { seo: "Open the page, Settings, Advanced options (or SEO): set the Page title and Meta description.", redirect: "Settings, Content, Website, URL Redirects.", edit: "Edit the text and headings in the page editor." } },
  { id: "blogger", label: "Blogger", group: "Other CMS", apply: "guide", steps: { seo: "Edit the post, open Post settings, then Search description to set the meta description. The post title is the page title.", redirect: "Settings, Custom redirects.", edit: "Edit the post in the Blogger editor." } },
  { id: "other", label: "Something else", group: "Other CMS", apply: "guide" },
];

export const PLATFORM_GROUPS: PlatformGroup[] = ["WordPress", "Code", "Website builders", "Online stores", "Other CMS"];
export const platformById = (id: unknown) => (typeof id === "string" ? PLATFORMS.find((platform) => platform.id === id) ?? null : null);
export const platformForCms = (name: unknown) => (typeof name === "string" ? PLATFORMS.find((platform) => platform.detects?.some((item) => item.toLowerCase() === name.toLowerCase())) ?? null : null);

const KIND_STEP: Record<string, StepKey> = { meta_title: "seo", meta_description: "seo", alt_text: "alt", redirect: "redirect", schema: "schema", robots_txt: "robots_txt", sitemap: "sitemap", canonical: "canonical", robots: "seo", content: "edit", heading: "edit", internal_link: "edit" };

/** The click-by-click steps for one kind of change on one platform, or a generic version when the platform has none. */
export function platformSteps(platform: Platform | null, kind: string | null | undefined) {
  const key = (kind && KIND_STEP[kind]) || "edit";
  return platform?.steps?.[key] ?? GENERIC[key] ?? GENERIC.edit!;
}

/**
 * How approved fixes reach this site right now. A connected WordPress plugin or GitHub repository always wins, because
 * those can apply changes; otherwise the chosen platform decides ("guide" means the user applies them with the agent's steps).
 */
export function applyModeFor(platform: Platform | null, connections: { wordpress: boolean; github: boolean; script?: boolean }): ApplyMode | "unknown" {
  if (connections.wordpress) return "plugin";
  if (connections.github) return "github";
  if (connections.script) return "script";
  return platform?.apply === "guide" ? "guide" : "unknown"; // WordPress or code chosen but nothing connected yet: the agent asks the user to connect it
}
