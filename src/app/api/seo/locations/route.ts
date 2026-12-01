import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { COUNTRIES } from "@/lib/seo/countries";

function json(data: Record<string, unknown>, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, max-age=300, stale-while-revalidate=3600" } });
}

export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return json({ error: "Authentication required." }, 401);
  const kind = new URL(request.url).searchParams.get("kind") || "countries";
  if (kind === "search") return json({ locations: [] });
  return json({ countries: COUNTRIES });
}
