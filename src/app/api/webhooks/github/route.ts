import clientPromise from "@/lib/mongodb";
import { handleWebhook, verifyWebhookSignature } from "@/lib/agent/github-app";

const json = (data: unknown, status = 200) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

/** GitHub App webhooks. The signature is checked on the exact bytes received, before anything is parsed. */
export async function POST(request: Request) {
  const secret = process.env.GITHUB_APP_WEBHOOK_SECRET;
  if (!secret) return json({ error: "Webhook is not configured." }, 503);
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 1_000_000) return json({ error: "Payload too large." }, 413);
  const raw = Buffer.from(await request.arrayBuffer());
  if (!raw.length || raw.length > 1_000_000) return json({ error: "Payload too large or empty." }, 413);
  if (!verifyWebhookSignature(raw, request.headers.get("x-hub-signature-256"), secret)) return json({ error: "Invalid webhook signature." }, 401);
  let payload: Record<string, unknown>;
  try { payload = JSON.parse(raw.toString("utf8")); } catch { return json({ error: "Invalid payload." }, 400); }
  const event = request.headers.get("x-github-event") ?? "";
  if (event === "ping") return json({ received: true });
  const db = (await clientPromise).db();
  const result = await handleWebhook(db, event, payload);
  return json({ received: true, ...result });
}
