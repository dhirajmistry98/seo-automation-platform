/** The AI apps a user approved through the sign-in screen. Every query is limited to that user. */
import type { Db } from "mongodb";

export type Connection = { clientId: string; name: string; connectedAt: Date | null; lastUsedAt: Date | null };
type Row = { clientId?: string; clientName?: string; createdAt?: Date; grantedAt?: Date; lastUsedAt?: Date | null };

const time = (value: unknown) => (value ? new Date(value as Date).getTime() : NaN);
const pick = (values: unknown[], choose: (...numbers: number[]) => number) => {
  const times = values.map(time).filter(Number.isFinite);
  return times.length ? new Date(choose(...times)) : null;
};

export async function listConnections(db: Db, userId: string, now = new Date()): Promise<Connection[]> {
  const live = { userId, expiresAt: { $gt: now } };
  const [access, refresh, consents] = await Promise.all([
    db.collection("mcp_oauth_tokens").find(live, { projection: { clientId: 1, clientName: 1, createdAt: 1, lastUsedAt: 1 } }).limit(500).toArray(),
    db.collection("mcp_oauth_refresh_tokens").find(live, { projection: { clientId: 1, clientName: 1, createdAt: 1 } }).limit(500).toArray(),
    db.collection("mcp_oauth_consents").find({ userId }, { projection: { clientId: 1, grantedAt: 1, lastUsedAt: 1 } }).limit(500).toArray(),
  ]) as unknown as [Row[], Row[], Row[]];
  const tokens = [...access, ...refresh];
  // An approval without a live token is a connection that has ended.
  return [...new Set(tokens.map((row) => String(row.clientId)))].map((clientId) => {
    const mine = tokens.filter((row) => row.clientId === clientId);
    const approvals = consents.filter((row) => row.clientId === clientId);
    return {
      clientId,
      name: mine.find((row) => row.clientName)?.clientName || "AI app",
      connectedAt: pick(approvals.map((row) => row.grantedAt), Math.min) ?? pick(mine.map((row) => row.createdAt), Math.min),
      // Short-lived tokens are deleted when they expire, so the last use is also kept on the approval.
      lastUsedAt: pick([...mine, ...approvals].map((row) => row.lastUsedAt), Math.max),
    };
  }).sort((a, b) => time(b.connectedAt) - time(a.connectedAt));
}

export async function disconnectClient(db: Db, userId: string, clientId: string) {
  const mine = { userId, clientId };
  await Promise.all(["mcp_oauth_tokens", "mcp_oauth_refresh_tokens", "mcp_oauth_codes", "mcp_oauth_consents"].map((name) => db.collection(name).deleteMany(mine)));
}
