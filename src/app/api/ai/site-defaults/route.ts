import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { findAccessibleWebsite } from "@/lib/organizations";
import { siteDefaults } from "@/lib/ai/site-defaults";

const noStore = { "Cache-Control": "no-store" };

/** Saved keywords and crawled pages for one website, so AI Studio forms start from real data. */
export async function GET(request: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers: noStore });
  const domain = (new URL(request.url).searchParams.get("domain") ?? "").trim().toLowerCase().slice(0, 253);
  if (!domain) return NextResponse.json({ error: "Choose a website." }, { status: 400, headers: noStore });
  const db = (await clientPromise).db();
  const { website } = await findAccessibleWebsite(db, session.user.id, domain, "reports.read");
  if (!website) return NextResponse.json({ error: "Website not found." }, { status: 404, headers: noStore });
  return NextResponse.json(await siteDefaults(db, website), { headers: noStore });
}
