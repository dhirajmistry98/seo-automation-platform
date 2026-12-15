import { timingSafeEqual } from "node:crypto";

/** True when the request carries "Bearer <CRON_SECRET>". The comparison takes the same time however much of it matches. */
export function cronAuthorized(request: Request) {
  const secret = process.env.CRON_SECRET || "";
  if (secret.length < 32) return false;
  const supplied = Buffer.from(request.headers.get("authorization") || "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}
