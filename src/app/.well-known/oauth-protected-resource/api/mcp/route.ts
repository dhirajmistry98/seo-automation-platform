import { mcpOrigin } from "@/lib/mcp/oauth";

export async function GET(request: Request) {
  const origin = mcpOrigin(request.url);
  return Response.json({
    resource: `${origin}/api/mcp`,
    authorization_servers: [origin],
    scopes_supported: ["seo:read", "seo:research", "seo:write", "offline_access"],
    bearer_methods_supported: ["header"],
    resource_documentation: `${origin}/dashboard/integrations`,
  }, { headers: { "Cache-Control": "no-store" } });
}
