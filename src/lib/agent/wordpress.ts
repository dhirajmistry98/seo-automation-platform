/** App-initiated WordPress requests to the SEO Studio plugin: pinned DNS, HTTPS only, bounded responses. */
import { Agent } from "undici";
import { decryptWordPressToken } from "@/lib/integrations/wordpress";
import { readTextLimited } from "@/lib/security/request";
import { createPinnedLookup, resolvePublicUrl } from "@/lib/seo/url-security";

export type WpSite = { url?: string; domain: string; pluginTokenEncrypted?: string; verifiedAt?: unknown; pluginConnectedAt?: unknown };

export class WordPressError extends Error {}

/** Connected only once the plugin has actually called SEO Studio. A token that was created but never used is not a connection. */
export function wordpressReady(site: WpSite) {
  return Boolean(site.verifiedAt && site.pluginTokenEncrypted && site.url && site.pluginConnectedAt);
}

type Transport = (site: WpSite, method: "GET" | "POST", route: string, body?: unknown, query?: Record<string, string>) => Promise<unknown>;
// Held on globalThis so a test and the app code see one value even when they load this file through different module systems.
const holder = globalThis as typeof globalThis & { __seoStudioWpTransport?: Transport | null };
/** Test seam: lets tests stand in for the WordPress site. Never set in production code. */
export const setWordPressTransport = (fn: Transport | null) => { holder.__seoStudioWpTransport = fn; };

export async function wpRequest<T = Record<string, unknown>>(site: WpSite, method: "GET" | "POST", route: string, body?: unknown, query?: Record<string, string>): Promise<T> {
  if (holder.__seoStudioWpTransport) return (await holder.__seoStudioWpTransport(site, method, route, body, query)) as T;
  if (!wordpressReady(site)) throw new WordPressError("Connect or reconnect the WordPress plugin before applying changes.");
  const origin = new URL(site.url!);
  if (origin.protocol !== "https:" || origin.hostname.toLowerCase().replace(/^www\./, "") !== site.domain) throw new WordPressError("App-initiated WordPress changes require the verified HTTPS site URL.");
  const endpoint = new URL(`${origin.pathname.replace(/\/$/, "")}/wp-json/seo-studio/v1${route}`, origin.origin);
  for (const [key, value] of Object.entries(query ?? {})) endpoint.searchParams.set(key, value);
  const safe = await resolvePublicUrl(endpoint.href);
  const dispatcher = new Agent({ connect: { lookup: createPinnedLookup(safe.url.hostname, safe.addresses) } });
  try {
    const response = await fetch(safe.url, { method, redirect: "manual", dispatcher, signal: AbortSignal.timeout(25_000), headers: { Authorization: `Bearer ${decryptWordPressToken(site.pluginTokenEncrypted!)}`, "Content-Type": "application/json", Accept: "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) } as RequestInit);
    const text = await readTextLimited(response, 1_000_000);
    const data = text ? JSON.parse(text) : {};
    if (response.status >= 300) throw new WordPressError(typeof data?.message === "string" ? data.message.slice(0, 300) : `WordPress rejected the request (${response.status}).`);
    return data as T;
  } catch (error) {
    if (error instanceof WordPressError) throw error;
    throw new WordPressError("WordPress could not be reached. Check the public HTTPS URL and plugin connection.");
  } finally { await dispatcher.close(); }
}
