import { auth } from "@/auth";
import clientPromise from "@/lib/mongodb";
import { getJobFile } from "@/lib/agent/jobs";

export async function GET(_request: Request, context: { params: Promise<{ jobId: string; name: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return Response.json({ error: "Authentication required." }, { status: 401 });
  const { jobId, name } = await context.params;
  const file = await getJobFile((await clientPromise).db(), session.user.id, jobId, decodeURIComponent(name));
  if (!file) return Response.json({ error: "File not found." }, { status: 404 });
  // Generated files are downloads only: never rendered in the SEO Studio origin.
  return new Response(new Uint8Array(file.data), { headers: { "Content-Type": file.contentType, "Content-Disposition": `attachment; filename="${file.name}"`, "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "sandbox", "Cache-Control": "private, no-store" } });
}
