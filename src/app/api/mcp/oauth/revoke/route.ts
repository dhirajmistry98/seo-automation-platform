import { NextResponse } from "next/server";
import { hashOAuthValue, ensureMcpOAuthIndexes } from "@/lib/mcp/oauth";
import { isAllowedBodySize, readTextLimited } from "@/lib/security/request";
import clientPromise from "@/lib/mongodb";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Cache-Control": "no-store" };
export async function OPTIONS() { return new Response(null, { status: 204, headers: cors }); }
export async function POST(request: Request) {
  if (request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase() !== "application/x-www-form-urlencoded" || !isAllowedBodySize(request, 8_192)) return new Response(null, { status: 200, headers: cors });
  try {
    const params = new URLSearchParams(await readTextLimited(request, 8_192));
    const token = params.get("token") || "";
    if (token) {
      const db = (await clientPromise).db();
      await ensureMcpOAuthIndexes(db);
      const tokenHash = hashOAuthValue(token);
      const access = await db.collection("mcp_oauth_tokens").findOne({ tokenHash }, { projection: { userId: 1, clientId: 1 } });
      const refresh = await db.collection("mcp_oauth_refresh_tokens").findOne({ tokenHash }, { projection: { userId: 1, clientId: 1 } });
      if (access || refresh) {
        const owner = access || refresh;
        const identity = { userId: owner!.userId, clientId: owner!.clientId };
        await Promise.all([
          db.collection("mcp_oauth_tokens").deleteMany(identity),
          db.collection("mcp_oauth_refresh_tokens").deleteMany(identity),
        ]);
      }
    }
  } catch { /* RFC 7009 revocation is intentionally idempotent. */ }
  return new Response(null, { status: 200, headers: cors });
}
