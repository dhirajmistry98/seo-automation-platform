// Integration harness: a real MongoDB (in memory) and the app's real library code, no stubs.
import { MongoMemoryServer } from "mongodb-memory-server";
import { MongoClient } from "mongodb";
import { ensurePersonalOrganization } from "../../src/lib/organizations.ts";

export async function startDb() {
  const server = await MongoMemoryServer.create();
  const client = await MongoClient.connect(server.getUri());
  const uri = server.getUri();
  const db = client.db("seo_studio_test");
  return { db, uri, stop: async () => { await client.close(); await server.stop(); } };
}

/** A user, their workspace and one verified website with a saved crawl. */
export async function seedSite(db, { userId = "user-1", domain = "example.com", wordpress = false } = {}) {
  const org = await ensurePersonalOrganization(db, userId);
  const orgId = org._id;
  const site = { domain, name: "Example Co", url: `https://${domain}/`, organizationId: orgId, ownerId: userId, verifiedAt: new Date(), primaryKeywords: ["seo audit"], active: true, ...(wordpress ? { pluginConnectedAt: new Date(), pluginTokenEncrypted: "enc", pluginLastSyncAt: new Date() } : {}) };
  await db.collection("websites").insertOne(site);
  const scope = { organizationId: orgId, websiteDomain: domain };
  await db.collection("seo_issues").insertMany([
    { ...scope, ruleId: "metadata.title_missing", title: "Missing title", severity: "critical", status: "open", pageUrl: `https://${domain}/a`, evidence: "No <title> found", recommendation: "Add a title", lastSeenAt: new Date() },
    { ...scope, ruleId: "metadata.title_missing", title: "Missing title", severity: "critical", status: "open", pageUrl: `https://${domain}/b`, evidence: "No <title> found", lastSeenAt: new Date() },
    { ...scope, ruleId: "schema.missing", title: "No structured data", severity: "notice", status: "open", pageUrl: `https://${domain}/`, evidence: "No JSON-LD", lastSeenAt: new Date() },
  ]);
  await db.collection("wordpress_content").insertOne({ ...scope, ownerId: userId, wordpressPostId: 7, title: "Hello", url: `https://${domain}/hello/`, postType: "post", status: "publish", meta: { title: "Old title", description: "" }, syncedAt: new Date() });
  return { orgId, site, scope };
}
