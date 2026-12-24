/** Low-level GitHub HTTP shared by the token and GitHub App connections. Never logs or returns tokens. */
import { readTextLimited } from "@/lib/security/request";

export const API = "https://api.github.com";

export class GithubError extends Error {
  status?: number;
  constructor(message: string, status?: number) { super(message); this.status = status; }
}

type Transport = (method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown, token?: string) => Promise<unknown>;
// Held on globalThis so a test and the app code see one value even when they load this file through different module systems.
const holder = globalThis as typeof globalThis & { __seoStudioGithubTransport?: Transport | null };
/** Test seam: lets tests stand in for GitHub. Never set in production code. */
export const setGithubTransport = (fn: Transport | null) => { holder.__seoStudioGithubTransport = fn; };

export const githubTransport = () => holder.__seoStudioGithubTransport ?? null;

export async function request(token: string, method: "GET" | "POST" | "PUT" | "DELETE", path: string, body?: unknown): Promise<unknown> {
  if (holder.__seoStudioGithubTransport) return holder.__seoStudioGithubTransport(method, path, body, token);
  if (!path.startsWith("/")) throw new GithubError("Bad GitHub request.");
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      method, redirect: "manual", signal: AbortSignal.timeout(20_000),
      headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "SEO-Studio", ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  } catch { throw new GithubError("GitHub could not be reached. Please try again in a moment."); }
  const text = await readTextLimited(response, 2_000_000).catch(() => "");
  let data: Record<string, unknown> = {};
  try { data = text ? JSON.parse(text) : {}; } catch { /* not JSON */ }
  if (response.status === 401) throw new GithubError("GitHub rejected the access token. Reconnect GitHub with a new token.", response.status);
  if (response.status === 403 || response.status === 404) throw new GithubError(typeof data.message === "string" && /rate limit/i.test(data.message) ? "GitHub rate limit reached. Try again in a few minutes." : "GitHub could not find this repository or file, or the token does not have access to it.", response.status);
  if (response.status >= 300) throw new GithubError(typeof data.message === "string" ? `GitHub: ${data.message.slice(0, 200)}` : `GitHub returned an error (${response.status}).`, response.status);
  return data;
}

