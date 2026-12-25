import { NextResponse } from "next/server";
import { guard, fail, noStore, siteOr404 } from "@/lib/agent/http";
import { siteContext } from "@/lib/agent/context";
import { guideFor } from "@/lib/agent/guides";
import { applyModeFor, platformById } from "@/lib/agent/platforms";

/** What the in-app agent can read and fix for one website, from saved data and connection status only. Read-only. */
export async function GET(request: Request) {
  const g = await guard(request, "capabilities", 60);
  if ("response" in g) return g.response;
  const domain = new URL(request.url).searchParams.get("domain");
  const site = await siteOr404(g.db, g.userId, domain, "reports.read");
  if (!site) return fail("Website not found.", 404);
  const ctx = await siteContext(g.db, g.userId, site.domain);
  if (!ctx) return fail("Website not found.", 404);
  const scope = { organizationId: site.organizationId, websiteDomain: site.domain };
  const [rules, keywords, posts, pages] = await Promise.all([
    g.db.collection("seo_issues").aggregate([{ $match: { ...scope, status: "open" } }, { $group: { _id: "$ruleId", pages: { $sum: 1 }, title: { $first: "$title" } } }, { $limit: 200 }]).toArray(),
    g.db.collection("seo_keyword_lists").countDocuments(scope),
    g.db.collection("wordpress_content").countDocuments({ ...scope, status: "publish" }),
    g.db.collection("seo_audits").findOne({ ...scope, status: "completed" }, { sort: { completedAt: -1 }, projection: { auditId: 1 } }).then((audit) => (audit ? g.db.collection("seo_pages").countDocuments({ ...scope, auditId: audit.auditId }) : 0)),
  ]);
  const fixable = rules.filter((rule) => guideFor(String(rule._id)).kind);
  const manual = rules.filter((rule) => !guideFor(String(rule._id)).kind);
  const sum = (list: { pages?: number }[]) => list.reduce((n, rule) => n + Number(rule.pages ?? 0), 0);
  const connected = ctx.integrations.google.filter((item) => /connected|active/i.test(item)).map((item) => item.split(":")[0].trim().toLowerCase());
  const platform = platformById(site.platform);
  const mode = applyModeFor(platform, { wordpress: ctx.integrations.wordpress === "connected", github: ctx.integrations.github !== "not connected", script: Boolean(site.snippetInstalledAt) });
  return NextResponse.json({
    domain: ctx.domain,
    platform: platform ? { label: platform.label, apply: platform.apply } : null,
    applyMode: mode,
    issues: { open: sum(rules), fixablePages: sum(fixable), fixableTypes: fixable.length, manualPages: sum(manual), manualTypes: manual.length, manual: manual.slice(0, 5).map((rule) => String(rule.title ?? rule._id)) },
    sources: {
      audit: { ready: Boolean(ctx.latestAudit), pages },
      searchConsole: { ready: connected.some((name) => /search.?console|gsc/.test(name)) },
      analytics: { ready: connected.some((name) => /analytics|ga4/.test(name)) },
      keywords: { ready: keywords > 0, count: keywords },
      wordpress: { ready: ctx.integrations.wordpress === "connected", posts },
      github: { ready: ctx.integrations.github !== "not connected" },
      script: { ready: Boolean(site.snippetInstalledAt) },
    },
  }, { headers: noStore });
}
