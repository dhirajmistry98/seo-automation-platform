import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { randomOAuthValue, hashOAuthValue, ensureMcpOAuthIndexes, mcpOrigin, mcpResourceUrl } from "@/lib/mcp/oauth";
import { isAllowedBodySize, readTextLimited } from "@/lib/security/request";
import clientPromise from "@/lib/mongodb";
import type { Db } from "mongodb";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Cache-Control": "no-store", Pragma: "no-cache" };
const oauthError = (error: string, status = 400) => NextResponse.json({ error }, { status, headers: cors });

export async function OPTIONS() { return new Response(null, { status: 204, headers: cors }); }

export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/x-www-form-urlencoded" || !isAllowedBodySize(request, 8_192)) return oauthError("invalid_request");
  let body = "";
  try { body = await readTextLimited(request, 8_192); } catch { return oauthError("invalid_request"); }
  const params = new URLSearchParams(body);
  const grantType = params.get("grant_type") || "";
  const clientId = params.get("client_id") || "";
  const resource = params.get("resource") || "";
  if (!clientId) return oauthError("invalid_request");
  if (resource !== mcpResourceUrl(mcpOrigin(request.url))) return oauthError("invalid_target");
  const db = (await clientPromise).db();
  await ensureMcpOAuthIndexes(db);
  if (grantType === "authorization_code") {
    const code = params.get("code") || "";
    const redirectUri = params.get("redirect_uri") || "";
    const verifier = params.get("code_verifier") || "";
    if (!code || !redirectUri || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return oauthError("invalid_request");
    const record = await db.collection("mcp_oauth_codes").findOne({ codeHash: hashOAuthValue(code), clientId, redirectUri, resource, expiresAt: { $gt: new Date() } });
    if (!record || typeof record.codeChallenge !== "string" || typeof record.userId !== "string" || !Array.isArray(record.scopes)) return oauthError("invalid_grant");
    if (createCodeChallenge(verifier) !== record.codeChallenge) return oauthError("invalid_grant");
    const consumed = await db.collection("mcp_oauth_codes").findOneAndDelete({ _id: record._id, codeHash: record.codeHash, expiresAt: { $gt: new Date() } });
    if (!consumed) return oauthError("invalid_grant");
    return issueTokens(db, { userId: record.userId, clientId, clientName: record.clientName, resource, scopes: record.scopes }, record.refreshAllowed === true);
  }
  if (grantType === "refresh_token") {
    const refreshToken = params.get("refresh_token") || "";
    if (!refreshToken) return oauthError("invalid_request");
    const tokenHash = hashOAuthValue(refreshToken);
    const record = await db.collection("mcp_oauth_refresh_tokens").findOne({ tokenHash, clientId, resource, expiresAt: { $gt: new Date() } });
    if (!record || typeof record.userId !== "string" || !Array.isArray(record.scopes)) return oauthError("invalid_grant");
    const requested = params.get("scope")?.split(/\s+/).filter(Boolean);
    const scopes = requested?.length ? requested : record.scopes;
    if (scopes.some((scope) => !record.scopes.includes(scope)) || !scopes.includes("seo:read")) return oauthError("invalid_scope");
    const consumed = await db.collection("mcp_oauth_refresh_tokens").findOneAndDelete({ _id: record._id, tokenHash, expiresAt: { $gt: new Date() } });
    if (!consumed) return oauthError("invalid_grant");
    return issueTokens(db, { userId: record.userId, clientId, clientName: record.clientName, resource, scopes }, true);
  }
  return oauthError("unsupported_grant_type");
}

function createCodeChallenge(verifier: string) {
  return createHash("sha256").update(verifier).digest("base64url");
}

async function issueTokens(db: Db, record: { userId: string; clientId: string; clientName?: string; resource: string; scopes: string[] }, refreshAllowed: boolean) {
  const accessToken = randomOAuthValue("seo_access_");
  const refreshToken = refreshAllowed ? randomOAuthValue("seo_refresh_") : "";
  const now = new Date();
  await db.collection("mcp_oauth_tokens").insertOne({ tokenHash: hashOAuthValue(accessToken), userId: record.userId, clientId: record.clientId, clientName: record.clientName, resource: record.resource, scopes: record.scopes, createdAt: now, expiresAt: new Date(now.getTime() + 60 * 60_000), lastUsedAt: null });
  if (refreshAllowed) await db.collection("mcp_oauth_refresh_tokens").insertOne({ tokenHash: hashOAuthValue(refreshToken), userId: record.userId, clientId: record.clientId, clientName: record.clientName, resource: record.resource, scopes: record.scopes, createdAt: now, expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60_000) });
  return NextResponse.json({ access_token: accessToken, token_type: "Bearer", expires_in: 3600, ...(refreshAllowed ? { refresh_token: refreshToken } : {}), scope: record.scopes.join(" ") }, { headers: cors });
}
