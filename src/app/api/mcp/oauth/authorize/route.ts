import { createHash } from "node:crypto";
import { randomOAuthValue, ensureMcpOAuthIndexes, MCP_SCOPES, mcpOrigin, mcpResourceUrl } from "@/lib/mcp/oauth";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { isAllowedBodySize, readTextLimited } from "@/lib/security/request";

type AuthorizationInput = { clientId: string; redirectUri: string; challenge: string; scope: string[]; state: string; resource: string };
/**
 * "same-origin", not "no-referrer": with no-referrer browsers send `Origin: null` when the approval form is
 * submitted, and the same-origin check below then rejects the real user. Nothing is sent to other sites either way.
 * `form-action` also covers the redirect after submitting, so the AI client's return address must be listed.
 */
const pageHeaders = (returnOrigin?: string) => ({ "Cache-Control": "no-store", "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; form-action 'self'${returnOrigin ? ` ${returnOrigin}` : ""}; base-uri 'none'; frame-ancestors 'none'`, "X-Content-Type-Options": "nosniff", "Referrer-Policy": "same-origin" });
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" })[char]!);

function parseInput(params: URLSearchParams, origin: string): AuthorizationInput | null {
  const clientId = params.get("client_id") || "";
  const redirectUri = params.get("redirect_uri") || "";
  const challenge = params.get("code_challenge") || "";
  const state = params.get("state") || "";
  const resource = params.get("resource") || "";
  const scopeText = params.get("scope") || "seo:read seo:research seo:write";
  const scope = [...new Set(scopeText.split(/\s+/).filter(Boolean))];
  if (!clientId || clientId.length > 100 || !redirectUri || redirectUri.length > 2048 || !/^[A-Za-z0-9_-]{43}$/.test(challenge) || !state || state.length > 512 || resource !== mcpResourceUrl(origin)) return null;
  if (scope.length < 1 || !scope.includes("seo:read") || scope.some((item) => !MCP_SCOPES.includes(item as typeof MCP_SCOPES[number]))) return null;
  return { clientId, redirectUri, challenge, scope, state, resource };
}

function htmlPage(title: string, inner: string, status = 200, returnOrigin?: string) {
  const body = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · SEO Studio</title><style>body{margin:0;background:#f4f1ed;color:#211e1a;font:16px/1.6 system-ui,-apple-system,sans-serif}.card{width:min(100% - 32px,560px);box-sizing:border-box;margin:8vh auto;background:#fffdfa;border:1px solid #ded8d1;border-radius:18px;padding:clamp(22px,5vw,36px);box-shadow:0 18px 55px #211e1a12}.brand{font-size:12px;font-weight:800;letter-spacing:.12em;color:#a84616}.eyebrow{margin:25px 0 5px;color:#70675e;font-size:11px;font-weight:700;letter-spacing:.09em;text-transform:uppercase}h1{margin:0;font-size:27px;line-height:1.2}p{color:#625a53}.scope{border:1px solid #e4ded7;border-radius:10px;background:#faf8f5;padding:14px}.scope li{margin:5px 0}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:22px}button{min-height:44px;border:1px solid #c95400;border-radius:9px;background:#c95400;color:white;padding:9px 15px;font:inherit;font-size:14px;font-weight:700;cursor:pointer}.deny{border-color:#ded8d1;background:white;color:#423b34}small{display:block;color:#70675e;margin-top:14px}code{overflow-wrap:anywhere}</style></head><body><main class="card"><div class="brand">SEO STUDIO · SECURE ACCESS</div>${inner}</main></body></html>`;
  return new Response(body, { status, headers: { ...pageHeaders(returnOrigin), "Content-Type": "text/html; charset=utf-8" } });
}

function errorPage(message: string, status = 400) {
  return htmlPage("Access request", `<p class="eyebrow">ACCESS REQUEST</p><h1>Couldn’t verify this request</h1><p>${escapeHtml(message)}</p><a href="/dashboard/integrations">Return to integrations</a>`, status);
}

async function validateClient(input: AuthorizationInput) {
  const db = (await clientPromise).db();
  await ensureMcpOAuthIndexes(db);
  const client = await db.collection("mcp_oauth_clients").findOne({ clientId: input.clientId, redirectUris: input.redirectUri }, { projection: { clientName: 1, clientId: 1, grantTypes: 1 } });
  return { db, client };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const origin = mcpOrigin(request.url);
  const input = parseInput(url.searchParams, origin);
  if (!input || url.searchParams.get("response_type") !== "code" || url.searchParams.get("code_challenge_method") !== "S256") return errorPage("The AI client sent an incomplete or unsupported OAuth request.");
  const { client } = await validateClient(input);
  if (!client) return errorPage("This AI client or its return address is not registered.", 403);
  const session = await auth();
  if (!session?.user?.id) {
    const callback = `${url.pathname}${url.search}`;
    if (callback.length > 1_800) return errorPage("The AI client sent a connection request that is too long.");
    return Response.redirect(new URL(`/login?callbackUrl=${encodeURIComponent(callback)}`, origin));
  }
  const name = escapeHtml(String(client.clientName || "AI client"));
  const account = escapeHtml(session.user.email || session.user.name || "signed-in account");
  const returnHost = escapeHtml(new URL(input.redirectUri).host);
  const scopeItems = input.scope.map((scope) => scope === "seo:read" ? "Read SEO reports for websites you can access" : scope === "seo:research" ? "Run SEO research and provider queries" : scope === "seo:write" ? "Change approved project settings, save keywords, and start audits or rank checks after separate confirmation" : "Allow a longer-lived connection when this client supports refresh tokens").map((label) => `<li>${escapeHtml(label)}</li>`).join("");
  const html = `<p class="eyebrow">CONNECT AI APP</p><h1>Allow ${name} to access SEO Studio?</h1><p>Signed in as <strong>${account}</strong>. This connection will use your current website and report permissions.</p><div class="scope"><strong>Requested access</strong><ul>${scopeItems}</ul><small>Return address: <code>${returnHost}</code></small></div><p>You can revoke this client later from Integrations. SEO Studio never gives it your Google or WordPress credentials.</p><form method="post" action="/api/mcp/oauth/authorize"><input type="hidden" name="client_id" value="${escapeHtml(input.clientId)}"><input type="hidden" name="redirect_uri" value="${escapeHtml(input.redirectUri)}"><input type="hidden" name="response_type" value="code"><input type="hidden" name="code_challenge" value="${escapeHtml(input.challenge)}"><input type="hidden" name="code_challenge_method" value="S256"><input type="hidden" name="scope" value="${escapeHtml(input.scope.join(" "))}"><input type="hidden" name="state" value="${escapeHtml(input.state)}"><input type="hidden" name="resource" value="${escapeHtml(input.resource)}"><div class="actions"><button type="submit" name="decision" value="allow">Allow access</button><button class="deny" type="submit" name="decision" value="deny">Cancel</button></div></form><small>Access tokens expire after one hour. Clients with refresh access can renew the connection automatically.</small>`;
  // Only a registered return address reaches this point.
  return htmlPage("Approve AI access", html, 200, new URL(input.redirectUri).origin);
}

export async function POST(request: Request) {
  const requestOrigin = request.headers.get("origin");
  let validRequestOrigin = false;
  try { validRequestOrigin = Boolean(requestOrigin && new URL(requestOrigin).origin === mcpOrigin(request.url)); } catch { validRequestOrigin = false; }
  if (!validRequestOrigin || request.headers.get("sec-fetch-site") === "cross-site") return errorPage("This approval must be submitted from the signed-in SEO Studio page.", 403);
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/x-www-form-urlencoded" || !isAllowedBodySize(request, 8_192)) return errorPage("This approval form request is invalid.", 400);
  let text = "";
  try { text = await readTextLimited(request, 8_192); } catch { return errorPage("This approval form request is invalid.", 400); }
  const params = new URLSearchParams(text);
  const origin = mcpOrigin(request.url);
  const input = parseInput(params, origin);
  if (!input || params.get("response_type") !== "code" || params.get("code_challenge_method") !== "S256") return errorPage("The AI client request changed or expired. Start the connection again.");
  const { db, client } = await validateClient(input);
  if (!client) return errorPage("This AI client or its return address is not registered.", 403);
  const session = await auth();
  if (!session?.user?.id) {
    const query = new URLSearchParams({ client_id: input.clientId, redirect_uri: input.redirectUri, response_type: "code", code_challenge: input.challenge, code_challenge_method: "S256", scope: input.scope.join(" "), state: input.state, resource: input.resource });
    const callbackPath = `/api/mcp/oauth/authorize?${query}`;
    if (callbackPath.length > 1_800) return errorPage("The AI client sent a connection request that is too long.");
    return Response.redirect(new URL(`/login?callbackUrl=${encodeURIComponent(callbackPath)}`, origin));
  }
  const callback = new URL(input.redirectUri);
  callback.searchParams.set("state", input.state);
  callback.searchParams.set("iss", origin);
  if (params.get("decision") !== "allow") {
    callback.searchParams.set("error", "access_denied");
    callback.searchParams.set("error_description", "The user did not approve SEO Studio access.");
    return Response.redirect(callback);
  }
  const code = randomOAuthValue("seo_code_");
  const now = new Date();
  await db.collection("mcp_oauth_codes").insertOne({ codeHash: createHash("sha256").update(code).digest("hex"), clientId: input.clientId, clientName: client.clientName, refreshAllowed: Array.isArray(client.grantTypes) && client.grantTypes.includes("refresh_token"), redirectUri: input.redirectUri, codeChallenge: input.challenge, resource: input.resource, scopes: input.scope, userId: session.user.id, createdAt: now, expiresAt: new Date(now.getTime() + 5 * 60_000) });
  await db.collection("mcp_oauth_consents").insertOne({ userId: session.user.id, clientId: input.clientId, clientName: client.clientName, scopes: input.scope, resource: input.resource, grantedAt: now });
  callback.searchParams.set("code", code);
  return Response.redirect(callback);
}
