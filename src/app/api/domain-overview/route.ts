import type { Db } from "mongodb";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { isSameOriginRequest, readJsonLimited, sameOriginError } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { failure, noStore } from "@/lib/security/site-request";
import { changedChecks, normalizeDomain, securityChecklist, type CheckSnapshot } from "@/lib/seo/domain-check";
import { domainFacts } from "@/lib/seo/domain-check-server";
import { loadSiteOverview } from "@/lib/seo/site-overview-data";

export const maxDuration = 60;
const KEPT = 20;

/** Saves this run and returns the newest runs, this one first. Each user keeps their own history. */
async function saveSnapshot(db: Db, userId: string, domain: string, snapshot: CheckSnapshot) {
  const collection = db.collection<CheckSnapshot & { userId: string; domain: string }>("domain_check_history");
  await collection.insertOne({ userId, domain, ...snapshot });
  const runs = await collection.find({ userId, domain }).sort({ checkedAt: -1 }).limit(KEPT).toArray();
  if (runs.length === KEPT) await collection.deleteMany({ userId, domain, checkedAt: { $lt: runs[KEPT - 1].checkedAt } });
  return runs;
}

/** Public facts and a security checklist for any domain, plus saved SEO figures when it is one of the user's websites. */
export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const db = (await clientPromise).db();
  const limit = await consumeRateLimit(db, "domain-overview", session.user.id, 20, 10 * 60_000);
  if (!limit.allowed) return failure("Too many requests. Please wait a few minutes.", 429, { "Retry-After": String(limit.retryAfterSeconds) });
  const parsed = await readJsonLimited<{ domain?: unknown }>(request, 1_024);
  const domain = parsed.ok && typeof parsed.value?.domain === "string" ? normalizeDomain(parsed.value.domain) : null;
  if (!domain) return failure("Enter a domain such as example.com.", 400);

  try {
    const facts = await domainFacts(domain);
    if (!facts.registration && !facts.dns.addresses?.length && !facts.dns.nameServers?.length && !facts.dns.mail?.length) return failure(`${domain} could not be found. Check the spelling.`, 404);
    const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
    const overview = website ? await loadSiteOverview(db, website as unknown as Parameters<typeof loadSiteOverview>[1]).catch(() => null) : null;
    const security = securityChecklist(facts);
    const snapshot: CheckSnapshot = { checkedAt: new Date().toISOString(), score: security.score, statuses: security.checks.map((check) => [check.name, check.status]) };
    // History is extra: the result is still returned if it cannot be read or saved.
    const history = await saveSnapshot(db, session.user.id, domain, snapshot).catch(() => null);
    return Response.json({
      domain, registration: facts.registration, dns: facts.dns, certificate: facts.certificate,
      website: facts.site && { finalUrl: facts.site.finalUrl, status: facts.site.status, server: facts.site.headers.find(([name]) => name === "server")?.[1] ?? null },
      security,
      history: history && history.map(({ checkedAt, score }) => ({ checkedAt, score })),
      changes: history?.[1] ? changedChecks(history[1].statuses, snapshot.statuses) : [],
      own: overview && { health: overview.scores.health, speed: overview.scores.speed, clicks: overview.search?.clicks ?? null, keywords: overview.search?.keywords ?? null, position: overview.search?.averagePosition ?? null },
    }, { headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    if (/private|restricted/i.test(message)) return failure("That domain points to a private network and cannot be checked.", 400);
    console.error("domain overview failed", message);
    return failure("The domain could not be checked. Please try again.", 502);
  }
}
