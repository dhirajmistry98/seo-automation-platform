import { mcpOrigin } from "@/lib/mcp/oauth";
const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  const origin = mcpOrigin(request.url);
  return Response.json({
    issuer: origin,
    authorization_endpoint: `${origin}/api/mcp/oauth/authorize`,
    token_endpoint: `${origin}/api/mcp/oauth/token`,
    registration_endpoint: `${origin}/api/mcp/oauth/register`,
    revocation_endpoint: `${origin}/api/mcp/oauth/revoke`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none"],
    code_challenge_methods_supported: ["S256"],
    authorization_response_iss_parameter_supported: true,
    scopes_supported: ["seo:read", "seo:research", "seo:write", "offline_access"],
  }, { headers: noStore });
}
