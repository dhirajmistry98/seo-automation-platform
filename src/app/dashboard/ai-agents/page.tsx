import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { AgentSetup } from "@/components/workspace/agent-setup";

export const instant = false;

export const metadata = { title: "AI agents | SEO STUDIO" };

export default async function AiAgentsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { tab } = await searchParams;
  const url = `${(process.env.NEXT_PUBLIC_APP_URL ?? "https://seostudio.vercel.app").replace(/\/$/, "")}/api/mcp`;
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> AI AGENTS</p><h1>Agent setup</h1><p>The most powerful way to use SEO Studio is through the AI agent you already use. Set it up once, then ask it anything about your sites.</p></div></header>
    <AgentSetup url={url} tab={tab === "skills" ? "skills" : "setup"} />
  </>;
}
