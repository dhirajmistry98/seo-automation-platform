import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { hashMcpToken } from "@/lib/mcp/access-token";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import { readJsonLimited } from "@/lib/security/request";
import { hashOAuthValue, mcpOrigin, mcpResourceUrl } from "@/lib/mcp/oauth";
import { MCP_PROMPTS } from "@/lib/mcp/setup";
import { serveMcp } from "@/lib/mcp/server";
import { cleanDomain, MCP_WRITE_TOOLS, RESEARCH_TOOLS, runTool, TOOLS } from "@/lib/mcp/core-tools";
export { TOOLS };

export const maxDuration = 300;
const SERVER_INFO = { name: "SEO Studio", version: "1.3.0" };
const READ_FIRST = "For a site-wide review, call get_full_seo_review and get_live_seo_data, then page through relevant areas marked more=true with get_site_data. For a focused question, read the relevant saved area and fetch live Search Console, Analytics or Bing data when current performance matters. Say which sources are not connected, failed or missing, and never invent figures or promise a ranking.";
const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store",
  Vary: "Origin",
};

type RpcRequest = { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown };

function response(body: unknown, status = 200) { return NextResponse.json(body, { status, headers: CORS_HEADERS }); }
function unauthorized(request: Request, message: string) {
  const origin = mcpOrigin(request.url);
  return NextResponse.json({ error: message }, { status: 401, headers: { ...CORS_HEADERS, "WWW-Authenticate": `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/api/mcp", scope="seo:read seo:research"` } });
}
function rpcError(id: unknown, code: number, message: string, status = 200) {
  return response({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);
}

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function GET() {
  return new Response(null, { status: 405, headers: { ...CORS_HEADERS, Allow: "POST, OPTIONS" } });
}

function originIsAllowed(request: Request) {
  const value = request.headers.get("origin");
  if (!value) return true;
  if (value === "null") return false;
  try {
    const origin = new URL(value);
    if (!["http:", "https:"].includes(origin.protocol) || origin.origin !== value || origin.username || origin.password) return false;
    const allowlist = (process.env.MCP_ALLOWED_ORIGINS || "").split(",").map((item) => item.trim()).filter(Boolean);
    return !allowlist.length || allowlist.includes(origin.origin);
  } catch { return false; }
}

function acceptsMcpJson(request: Request) {
  const accepted = (request.headers.get("accept") || "").split(",").map((item) => item.split(";", 1)[0].trim().toLowerCase());
  return accepted.includes("application/json") && accepted.includes("text/event-stream");
}

export async function POST(request: Request) {
  if (!originIsAllowed(request)) return response({ error: "This request origin is not allowed." }, 403);
  if (!acceptsMcpJson(request)) return response({ error: "MCP clients must accept application/json and text/event-stream." }, 406);
  const authorization = request.headers.get("authorization") || "";
  const token = /^Bearer\s+([a-zA-Z0-9_-]{24,})$/i.exec(authorization)?.[1] || "";
  if (!token.startsWith("seo_mcp_") && !token.startsWith("seo_access_")) return unauthorized(request, "A valid OAuth access token or bearer key is required.");
  const parsed = await readJsonLimited<RpcRequest>(request, 65_536);
  if (!parsed.ok || !parsed.value || typeof parsed.value !== "object" || parsed.value.jsonrpc !== "2.0" || typeof parsed.value.method !== "string") {
    return rpcError(null, -32700, "Invalid JSON-RPC request.", parsed.ok ? 400 : parsed.status);
  }
  const rpc = parsed.value;
  const db = (await clientPromise).db();
  const personalToken = token.startsWith("seo_mcp_") ? await db.collection("mcp_access_tokens").findOne({ tokenHash: hashMcpToken(token) }) : null;
  const oauthToken = personalToken ? null : await db.collection("mcp_oauth_tokens").findOne({ tokenHash: hashOAuthValue(token), resource: mcpResourceUrl(mcpOrigin(request.url)), expiresAt: { $gt: new Date() } });
  const userId = typeof personalToken?.ownerId === "string" ? personalToken.ownerId : typeof oauthToken?.userId === "string" ? oauthToken.userId : "";
  if (!userId) return unauthorized(request, "Bearer token is invalid, expired, or has been revoked.");
  const scopes = personalToken ? ["seo:read", "seo:research"] : Array.isArray(oauthToken?.scopes) ? oauthToken.scopes.filter((scope): scope is string => typeof scope === "string") : [];
  if (!scopes.includes("seo:read")) return unauthorized(request, "This token does not include the required SEO read scope.");
  const identity = String(personalToken?._id || oauthToken?._id || (personalToken ? hashMcpToken(token) : hashOAuthValue(token)));
  const rate = await consumeRateLimit(db, "mcp", identity, 120, 60_000);
  if (!rate.allowed) return response({ error: "MCP request limit reached. Wait a moment and try again." }, 429);
  if (personalToken) await db.collection("mcp_access_tokens").updateOne({ _id: personalToken._id }, { $set: { lastUsedAt: new Date() } });
  else if (oauthToken) {
    const used = { $set: { lastUsedAt: new Date() } };
    await Promise.all([db.collection("mcp_oauth_tokens").updateOne({ _id: oauthToken._id }, used), db.collection("mcp_oauth_consents").updateMany({ userId, clientId: oauthToken.clientId }, used)]);
  }

  // Only the tools this connection was granted are offered.
  const tools = TOOLS.filter((tool) => (!RESEARCH_TOOLS.has(tool.name) || scopes.includes("seo:research")) && (!MCP_WRITE_TOOLS.has(tool.name) || scopes.includes("seo:write")));
  const reply = await serveMcp(request, rpc, {
    info: SERVER_INFO,
    instructions: READ_FIRST + " SEO Studio lets this account read saved websites and reports. Use list_websites, then request only the website data needed. Writes and paid lookups need the user's approval: show what will happen or what it costs, then call again with confirmed=true. Data access follows current workspace permissions and the granted scopes.",
    tools,
    prompts: MCP_PROMPTS,
    runTool: (name, args) => runTool(db, userId, scopes, name, args, { origin: mcpOrigin(request.url) }),
    cleanDomain,
  });
  const headers = new Headers(reply.headers);
  for (const [key, value] of Object.entries(CORS_HEADERS)) headers.set(key, value);
  return new Response(reply.body, { status: reply.status, headers });
}
