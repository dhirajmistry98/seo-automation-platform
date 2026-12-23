import { connection } from "next/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { getWorkspaceData } from "@/lib/workspace-data";
import { AgentWorkbench } from "@/components/workspace/agent-workbench";

export const instant = false;
export const metadata = { title: "AI agent | SEO STUDIO" };

export default async function AgentPage({ searchParams }: { searchParams: Promise<{ tab?: string; domain?: string; prompt?: string }> }) {
  await connection();
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const { tab, domain, prompt } = await searchParams;
  const workspace = await getWorkspaceData(session.user.id);
  const websites = workspace.websites.map((site) => ({ domain: site.domain, name: site.name ?? site.domain }));
  return <>
    <header className="workspace-page-heading"><div><p className="workspace-eyebrow"><span /> AI AGENT</p><h1>AI agent</h1><p>An agent that reads your saved SEO data, uses skills, and proposes changes for you to approve. Nothing is published without your approval.</p></div></header>
    <AgentWorkbench initialPrompt={typeof prompt === "string" ? prompt.slice(0, 600) : ""} scope={session.user.id} websites={websites} initialDomain={domain && websites.some((site) => site.domain === domain) ? domain : websites[0]?.domain ?? ""} initialTab={["chat", "skills", "changes", "tests", "connections"].includes(tab ?? "") ? tab! : "chat"} />
  </>;
}
