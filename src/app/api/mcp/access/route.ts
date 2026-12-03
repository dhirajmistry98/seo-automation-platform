import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { createMcpToken, ensureMcpAccessIndexes, hashMcpToken } from "@/lib/mcp/access-token";
import { ensureMcpOAuthIndexes } from "@/lib/mcp/oauth";
import { isSameOriginRequest, sameOriginError } from "@/lib/security/request";

const noStore = { "Cache-Control": "no-store" };
function failure(message: string, status: number) { return NextResponse.json({ error: message }, { status, headers: noStore }); }

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const db = (await clientPromise).db();
  await ensureMcpAccessIndexes(db);
  await ensureMcpOAuthIndexes(db);
  const record = await db.collection("mcp_access_tokens").findOne({ ownerId: session.user.id }, { projection: { tokenPrefix: 1, createdAt: 1, lastUsedAt: 1, _id: 0 } });
  const now = new Date();
  const [activeClients, refreshClients] = await Promise.all([
    db.collection("mcp_oauth_tokens").distinct("clientId", { userId: session.user.id, expiresAt: { $gt: now } }),
    db.collection("mcp_oauth_refresh_tokens").distinct("clientId", { userId: session.user.id, expiresAt: { $gt: now } }),
  ]);
  const oauthConnections = new Set([...activeClients, ...refreshClients]).size;
  return NextResponse.json({ active: Boolean(record), oauthConnections, tokenPrefix: record?.tokenPrefix || null, createdAt: record?.createdAt || null, lastUsedAt: record?.lastUsedAt || null }, { headers: noStore });
}

export async function POST(request: Request) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const db = (await clientPromise).db();
  await ensureMcpAccessIndexes(db);
  const token = createMcpToken();
  const now = new Date();
  await db.collection("mcp_access_tokens").updateOne(
    { ownerId: session.user.id },
    { $set: { ownerId: session.user.id, tokenHash: hashMcpToken(token), tokenPrefix: token.slice(0, 16), createdAt: now, lastUsedAt: null } },
    { upsert: true },
  );
  return NextResponse.json({ token, createdAt: now }, { headers: noStore });
}

export async function DELETE(request: Request) {
  if (!isSameOriginRequest(request)) return sameOriginError();
  const session = await auth();
  if (!session?.user?.id) return failure("Authentication required.", 401);
  const db = (await clientPromise).db();
  await ensureMcpAccessIndexes(db);
  await ensureMcpOAuthIndexes(db);
  await db.collection("mcp_access_tokens").deleteOne({ ownerId: session.user.id });
  await db.collection("mcp_oauth_tokens").deleteMany({ userId: session.user.id });
  await db.collection("mcp_oauth_refresh_tokens").deleteMany({ userId: session.user.id });
  await db.collection("mcp_oauth_codes").deleteMany({ userId: session.user.id });
  return NextResponse.json({ active: false, oauthConnections: 0 }, { headers: noStore });
}
