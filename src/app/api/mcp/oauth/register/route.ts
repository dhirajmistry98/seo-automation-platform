import { NextResponse } from "next/server";
import { randomOAuthValue, ensureMcpOAuthIndexes } from "@/lib/mcp/oauth";
import { readJsonLimited, requestClientIp } from "@/lib/security/request";
import { consumeRateLimit } from "@/lib/security/rate-limit";
import clientPromise from "@/lib/mongodb";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Cache-Control": "no-store" };
const fail = (message: string, status = 400) => NextResponse.json({ error: message }, { status, headers: cors });

function validRedirectUri(value: unknown): value is string {
  if (typeof value !== "string" || !value.trim() || value.length > 2048) return false;
  try {
    const url = new URL(value);
    const local = ["localhost", "127.0.0.1", "::1", "[::1]"].includes(url.hostname);
    return !url.username && !url.password && !url.hash && (url.protocol === "https:" || (url.protocol === "http:" && local));
  } catch { return false; }
}

export async function OPTIONS() { return new Response(null, { status: 204, headers: cors }); }

export async function POST(request: Request) {
  const parsed = await readJsonLimited<Record<string, unknown>>(request, 16_384);
  if (!parsed.ok) return fail(parsed.status === 413 ? "Registration request is too large." : "Invalid JSON request.", parsed.status);
  const body = parsed.value;
  const redirectUris = Array.isArray(body.redirect_uris) ? [...new Set(body.redirect_uris)] : [];
  if (!redirectUris.length || redirectUris.length > 10 || redirectUris.some((uri) => !validRedirectUri(uri))) return fail("Register one to ten HTTPS redirect URIs. HTTP is allowed only for localhost or loopback clients.");
  const grantTypes = Array.isArray(body.grant_types) ? [...new Set(body.grant_types)] : ["authorization_code"];
  if (!grantTypes.includes("authorization_code") || grantTypes.some((grant) => grant !== "authorization_code" && grant !== "refresh_token")) return fail("Only authorization_code and refresh_token grants are supported.");
  if (body.response_types && (!Array.isArray(body.response_types) || body.response_types.length !== 1 || body.response_types[0] !== "code")) return fail("Only the code response type is supported.");
  if (body.token_endpoint_auth_method && body.token_endpoint_auth_method !== "none") return fail("Public clients must use PKCE with token endpoint authentication set to none.");
  const db = (await clientPromise).db();
  await ensureMcpOAuthIndexes(db);
  const limit = await consumeRateLimit(db, "mcp-oauth-register", requestClientIp(request), 60, 60_000);
  if (!limit.allowed) return fail("Client registration rate limit reached. Try again later.", 429);
  const clientId = randomOAuthValue("seo_client_");
  const clientName = typeof body.client_name === "string" ? body.client_name.trim().slice(0, 120) : "AI client";
  const now = new Date();
  await db.collection("mcp_oauth_clients").insertOne({ clientId, clientName: clientName || "AI client", redirectUris, grantTypes, createdAt: now });
  return NextResponse.json({
    client_id: clientId,
    client_id_issued_at: Math.floor(now.getTime() / 1000),
    client_name: clientName || "AI client",
    redirect_uris: redirectUris,
    grant_types: grantTypes,
    response_types: ["code"],
    token_endpoint_auth_method: "none",
  }, { status: 201, headers: cors });
}
