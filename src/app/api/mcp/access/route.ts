import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { createMcpToken, ensureMcpAccessIndexes, hashMcpToken } from "@/lib/mcp/access-token";
import { ensureMcpOAuthIndexes } from "@/lib/mcp/oauth";
import { disconnectClient, listConnections } from "@/lib/mcp/connections";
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
  const connections = await listConnections(db, session.user.id);
  return NextResponse.json({ active: Boolean(record), connections, oauthConnections: connections.length, tokenPrefix: record?.tokenPrefix || null, createdAt: record?.createdAt || null, lastUsedAt: record?.lastUsedAt || null }, { headers: noStore });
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
  // One app, only the access key, or (with neither) everything.
  const query = new URL(request.url).searchParams;
  const client = query.get("client");
  if (client !== null) {
    if (!/^[A-Za-z0-9_-]{1,100}$/.test(client)) return failure("Choose a connected app.", 400);
    await disconnectClient(db, session.user.id, client);
    return NextResponse.json({ ok: true }, { headers: noStore });
  }
  await db.collection("mcp_access_tokens").deleteOne({ ownerId: session.user.id });
  if (query.get("target") === "key") return NextResponse.json({ ok: true }, { headers: noStore });
  await db.collection("mcp_oauth_tokens").deleteMany({ userId: session.user.id });
  await db.collection("mcp_oauth_refresh_tokens").deleteMany({ userId: session.user.id });
  await db.collection("mcp_oauth_codes").deleteMany({ userId: session.user.id });
  return NextResponse.json({ active: false, oauthConnections: 0 }, { headers: noStore });
}
