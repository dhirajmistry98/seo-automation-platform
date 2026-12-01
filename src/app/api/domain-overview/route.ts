import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { isSameOriginRequest, readJsonLimited, sameOriginError } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { failure, noStore } from "@/lib/security/site-request";
import { normalizeDomain, securityChecklist } from "@/lib/seo/domain-check";
import { domainFacts } from "@/lib/seo/domain-check-server";
import { loadSiteOverview } from "@/lib/seo/site-overview-data";

export const maxDuration = 60;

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
    return Response.json({
      domain, registration: facts.registration, dns: facts.dns, certificate: facts.certificate,
      website: facts.site && { finalUrl: facts.site.finalUrl, status: facts.site.status, server: facts.site.headers.find(([name]) => name === "server")?.[1] ?? null },
      security: securityChecklist(facts),
      own: overview && { health: overview.scores.health, speed: overview.scores.speed, clicks: overview.search?.clicks ?? null, keywords: overview.search?.keywords ?? null, position: overview.search?.averagePosition ?? null },
    }, { headers: noStore });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    if (/private|restricted/i.test(message)) return failure("That domain points to a private network and cannot be checked.", 400);
    console.error("domain overview failed", message);
    return failure("The domain could not be checked. Please try again.", 502);
  }
}
