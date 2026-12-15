import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Sentry's Node loader resolves its instrumentation hook relative to the installed package.
  serverExternalPackages: ["@sentry/server-runtime-injection"],
  outputFileTracingRoot: path.join(__dirname),
  // The plugin zip route reads these files at request time, so they must ship with the deployment.
  // The MCP route reads the App client it inlines into the in-chat view.
  outputFileTracingIncludes: { "/api/plugin/download": ["./wordpress-plugin/seo-studio/**/*"], "/api/mcp": ["./node_modules/@modelcontextprotocol/ext-apps/dist/src/app-with-deps.js"] },
  async headers() {
    // Scripts load from this site and Google Tag Manager only. Next.js needs inline scripts, and eval while developing.
    // A new outside script, or a Tag Manager tag from another host, has to be added here.
    const contentRules = `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "production" ? "" : " 'unsafe-eval'"} https://www.googletagmanager.com; object-src 'none'; base-uri 'self'`;
    const headers = [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(self)" },
      { key: "Content-Security-Policy", value: `frame-ancestors 'none'; ${contentRules}` },
      ...(process.env.NODE_ENV === "production" ? [{ key: "Strict-Transport-Security", value: "max-age=31536000" }] : []),
    ];
    // The audit form is meant to sit inside other people's pages, so it alone may be framed.
    const embedHeaders = headers.filter((item) => item.key !== "X-Frame-Options" && item.key !== "Content-Security-Policy").concat([{ key: "Content-Security-Policy", value: `frame-ancestors *; ${contentRules}` }]);
    return [{ source: "/", headers }, { source: "/:path((?!embed/).*)", headers }, { source: "/embed/:path*", headers: embedHeaders }, { source: "/reports/:path*", headers: [{ key: "Referrer-Policy", value: "no-referrer" }, { key: "X-Robots-Tag", value: "noindex, nofollow, noarchive" }, { key: "Cache-Control", value: "private, no-store, max-age=0" }] }];
  },
  async redirects() {
    // seostudio.vercel.app is the main address. Pages on the old Vercel address move there; /api/ stays
    // reachable on both so the scheduler, webhooks, OAuth callbacks and WordPress plugins keep working.
    // Removed Google Search pages: send saved links to SEO tips.
    const removed = ["/dashboard/google", "/dashboard/google/checklist"].map((source) => ({ source, destination: "/dashboard/google/tips", permanent: false }));
    // The website grader became part of the site audit page.
    removed.push({ source: "/dashboard/website-grade", destination: "/dashboard/tools/audit?view=graded", permanent: true });
    return [...removed, {
      source: "/:path((?!api/).*)",
      has: [{ type: "host", value: "seo-automation-platform-ten.vercel.app" }],
      destination: "https://seostudio.vercel.app/:path",
      permanent: true,
    }];
  },
  turbopack: {
    root: path.join(__dirname),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
