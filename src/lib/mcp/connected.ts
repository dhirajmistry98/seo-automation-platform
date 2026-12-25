import type { Db } from "mongodb";

/** True while an AI app (ChatGPT, Claude or another) still holds a sign-in to this account. Disconnecting deletes it. */
export async function hasConnectedAiApp(db: Db, userId: string) {
  const live = { userId, expiresAt: { $gt: new Date() } };
  const [access, refresh] = await Promise.all([
    db.collection("mcp_oauth_tokens").findOne(live, { projection: { _id: 1 } }),
    db.collection("mcp_oauth_refresh_tokens").findOne(live, { projection: { _id: 1 } }),
  ]);
  return Boolean(access || refresh);
}
