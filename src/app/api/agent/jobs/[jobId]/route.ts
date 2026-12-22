import { NextResponse } from "next/server";
import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { getJob } from "@/lib/agent/jobs";

const noStore = { "Cache-Control": "no-store" };

export async function GET(_request: Request, context: { params: Promise<{ jobId: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "Authentication required." }, { status: 401, headers: noStore });
  const { jobId } = await context.params;
  const job = await getJob((await clientPromise).db(), session.user.id, jobId);
  return job ? NextResponse.json({ job }, { headers: noStore }) : NextResponse.json({ error: "Job not found." }, { status: 404, headers: noStore });
}
