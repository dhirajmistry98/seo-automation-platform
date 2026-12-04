import { randomBytes } from "node:crypto";
import { guardSitePost, failure, noStore } from "@/lib/security/site-request";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { ensureSeoIndexes } from "@/lib/seo/indexes";
import { safeGet } from "@/lib/seo/crawler";
import { sameSite } from "@/lib/seo/toolbox";
import { ToolError, bulkReport, compareReport, duplicateReport, externalLinkReport, generateSitemap, imageReport, orphanReport, pageReport, renderingReport, robotsFile, sitemapReport, type Context as ToolContext } from "@/lib/seo/toolbox-server";

export const maxDuration = 60;
type Context = { params: Promise<{ domain: string }> };
type Body = { tool?: unknown; url?: unknown; urls?: unknown; keyword?: unknown };
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const SAVED_TOOLS = new Set(["rendering", "sitemap", "sitemap-generate", "robots", "external-links", "bulk", "orphans", "duplicates", "compare", "page", "images"]);

export async function GET(_request: Request, context: Context) {
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const domain = decodeURIComponent((await context.params).domain).toLowerCase();
  const db = (await clientPromise).db();
  await ensureSeoIndexes(db);
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) return failure("Website not found.", 404);
  const reports = await db.collection("technical_tool_reports").find(
    { organizationId: website.organizationId, websiteDomain: domain },
    { projection: { _id: 0, tool: 1, data: 1, input: 1, generatedAt: 1 } },
  ).toArray();
  return Response.json({ reports }, { headers: noStore });
}

export async function POST(request: Request, context: Context) {
  const guard = await guardSitePost<Body>(request, context.params, { permission: "audit.run", bucket: "technical-tools", limit: 40 });
  if (guard.response) return guard.response;
  const { db, domain, website, body } = guard;
  await ensureSeoIndexes(db);
  if (!website.verifiedAt) return failure("Verify ownership of this website first.", 403);
  let origin: string;
  try { origin = new URL(typeof website.url === "string" && sameSite(website.url, domain) ? website.url : `https://${domain}`).origin; } catch { origin = `https://${domain}`; }
  const tools: ToolContext = { db, get: safeGet, domain, origin, scope: { organizationId: website.organizationId, websiteDomain: domain }, sitemapUrl: typeof website.sitemapUrl === "string" ? website.sitemapUrl : undefined, deadline: Date.now() + 45_000 };
  const url = text(body.url, 2048) || origin + "/";
  const urls = Array.isArray(body.urls) ? body.urls.map((item) => text(item, 2048)).filter(Boolean).slice(0, 100) : [];
  const respondWithSavedReport = async (tool: string, data: unknown) => {
    if (SAVED_TOOLS.has(tool)) {
      await db.collection("technical_tool_reports").updateOne(
        { organizationId: website.organizationId, websiteDomain: domain, tool },
        { $set: {
          ownerId: guard.userId,
          organizationId: website.organizationId,
          websiteDomain: domain,
          tool,
          data,
          input: { url, keyword: text(body.keyword, 120), urls },
          generatedAt: new Date(),
        } },
        { upsert: true },
      );
    }
    return Response.json(data, { headers: noStore });
  };

  try {
    switch (body.tool) {
      case "rendering": return await respondWithSavedReport("rendering", await renderingReport(tools, urls));
      case "sitemap": return await respondWithSavedReport("sitemap", await sitemapReport(tools));
      case "sitemap-generate": return await respondWithSavedReport("sitemap-generate", await generateSitemap(tools));
      case "orphans": return await respondWithSavedReport("orphans", await orphanReport(tools));
      case "external-links": return await respondWithSavedReport("external-links", await externalLinkReport(tools));
      case "bulk": return await respondWithSavedReport("bulk", await bulkReport(tools, urls));
      case "duplicates": return await respondWithSavedReport("duplicates", await duplicateReport(tools));
      case "compare": return await respondWithSavedReport("compare", await compareReport(tools));
      case "page": return await respondWithSavedReport("page", await pageReport(tools, url, text(body.keyword, 120)));
      case "images": return await respondWithSavedReport("images", await imageReport(tools, url));
      case "robots": return await respondWithSavedReport("robots", await robotsFile(tools));
      case "indexnow-key": {
        // The key is public by design: search engines read it from the website to confirm ownership.
        const key = typeof website.indexNowKey === "string" ? website.indexNowKey : randomBytes(16).toString("hex");
        await db.collection("websites").updateOne({ _id: website._id }, { $set: { indexNowKey: key } });
        return Response.json({ key, fileUrl: `${origin}/${key}.txt` }, { headers: noStore });
      }
      case "indexnow-submit": {
        const key = typeof website.indexNowKey === "string" ? website.indexNowKey : "";
        if (!key) return failure("Create your IndexNow key first.", 409);
        const host = new URL(origin).hostname;
        const list = [...new Set(urls)].filter((item) => { try { return new URL(item).hostname === host; } catch { return false; } });
        if (!list.length) return failure(`Enter at least one address on ${host}.`, 400);
        const keyLocation = `${origin}/${key}.txt`;
        const file = await safeGet(keyLocation).catch(() => null);
        if (!file?.response.ok || file.body.trim() !== key) return failure(`Upload the key file first: ${keyLocation} must contain only your key.`, 409);
        const response = await fetch("https://api.indexnow.org/indexnow", { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify({ host, key, keyLocation, urlList: list }), signal: AbortSignal.timeout(15_000) });
        if (response.status !== 200 && response.status !== 202) return failure(`IndexNow did not accept the addresses (${response.status}).`, 502);
        return Response.json({ submitted: list.length }, { headers: noStore });
      }
      default: return failure("Choose a tool.", 400);
    }
  } catch (error) {
    if (error instanceof ToolError) return failure(error.message, 409);
    console.error("technical tool failed", body.tool, error instanceof Error ? error.message : "unknown");
    return failure("The tool could not finish. Please try again.", 502);
  }
}
