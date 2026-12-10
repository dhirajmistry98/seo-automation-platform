import { createHash, randomBytes } from "node:crypto";
import type { Db } from "mongodb";

const globalForMcpOAuth = globalThis as typeof globalThis & { mcpOAuthIndexesPromise?: Promise<void> };

export const MCP_SCOPES = ["seo:read", "seo:research", "seo:write", "offline_access"] as const;
export type McpScope = typeof MCP_SCOPES[number];

export function hashOAuthValue(value: string) { return createHash("sha256").update(value).digest("hex"); }
export function randomOAuthValue(prefix: string) { return `${prefix}${randomBytes(32).toString("base64url")}`; }

export async function ensureMcpOAuthIndexes(db: Db) {
  if (!globalForMcpOAuth.mcpOAuthIndexesPromise) globalForMcpOAuth.mcpOAuthIndexesPromise = Promise.all([
    db.collection("mcp_oauth_clients").createIndex({ clientId: 1 }, { unique: true, name: "mcp_oauth_client_unique" }),
    db.collection("mcp_oauth_codes").createIndex({ codeHash: 1 }, { unique: true, name: "mcp_oauth_code_unique" }),
    db.collection("mcp_oauth_codes").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "mcp_oauth_code_expiry" }),
    db.collection("mcp_oauth_tokens").createIndex({ tokenHash: 1 }, { unique: true, name: "mcp_oauth_token_unique" }),
    db.collection("mcp_oauth_tokens").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "mcp_oauth_token_expiry" }),
    db.collection("mcp_oauth_refresh_tokens").createIndex({ tokenHash: 1 }, { unique: true, name: "mcp_oauth_refresh_token_unique" }),
    db.collection("mcp_oauth_refresh_tokens").createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "mcp_oauth_refresh_token_expiry" }),
    db.collection("mcp_oauth_tokens").createIndex({ userId: 1, clientId: 1 }, { name: "mcp_oauth_user_clients" }),
    db.collection("mcp_oauth_refresh_tokens").createIndex({ userId: 1, clientId: 1 }, { name: "mcp_oauth_refresh_user_clients" }),
  ]).then(() => undefined).catch((error) => { globalForMcpOAuth.mcpOAuthIndexesPromise = undefined; throw error; });
  await globalForMcpOAuth.mcpOAuthIndexesPromise;
}

export function mcpOrigin(requestUrl: string) {
  try { return new URL(process.env.NEXT_PUBLIC_APP_URL || requestUrl).origin; }
  catch { return new URL(requestUrl).origin; }
}

export function mcpResourceUrl(origin: string) { return new URL("/api/mcp", origin).toString(); }
