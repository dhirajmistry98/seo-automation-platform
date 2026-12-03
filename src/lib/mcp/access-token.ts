import { createHash, randomBytes } from "node:crypto";
import type { Db } from "mongodb";

const globalForMcp = globalThis as typeof globalThis & { mcpAccessIndexPromise?: Promise<void> };

export async function ensureMcpAccessIndexes(db: Db) {
  if (!globalForMcp.mcpAccessIndexPromise) globalForMcp.mcpAccessIndexPromise = Promise.all([
    db.collection("mcp_access_tokens").createIndex({ ownerId: 1 }, { unique: true, name: "mcp_access_owner_unique" }),
    db.collection("mcp_access_tokens").createIndex({ tokenHash: 1 }, { unique: true, name: "mcp_access_token_unique" }),
  ])
    .then(() => undefined)
    .catch((error) => { globalForMcp.mcpAccessIndexPromise = undefined; throw error; });
  await globalForMcp.mcpAccessIndexPromise;
}

export function hashMcpToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function createMcpToken() {
  return `seo_mcp_${randomBytes(32).toString("base64url")}`;
}
