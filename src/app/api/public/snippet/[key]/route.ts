import clientPromise from "@/lib/mongodb";
import { buildScript, loadOverrides } from "@/lib/agent/snippet";

const script = (body: string, status = 200) => new Response(body, { status, headers: { "Content-Type": "application/javascript; charset=utf-8", "Cache-Control": status === 200 ? "public, max-age=60, s-maxage=60, stale-while-revalidate=300" : "public, max-age=60", "X-Content-Type-Options": "nosniff" } });

/**
 * The SEO Studio script, loaded by the customer's own pages. It carries only the changes the website owner approved
 * (titles, descriptions, canonicals, structured data, image alt text), which are public on the page anyway. The key
 * selects the site and grants nothing else. A short cache keeps page views from reaching the database.
 */
export async function GET(_request: Request, context: { params: Promise<{ key: string }> }) {
  const { key } = await context.params;
  if (!/^[a-f0-9]{32}$/.test(key)) return script("/* SEO Studio: unknown key */", 404);
  const db = (await clientPromise).db();
  const site = await db.collection("websites").findOne({ snippetKey: key, active: { $ne: false } }, { projection: { organizationId: 1, domain: 1 } });
  if (!site) return script("/* SEO Studio: unknown key */", 404);
  return script(buildScript(await loadOverrides(db, site as never)));
}
