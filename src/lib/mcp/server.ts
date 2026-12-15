/**
 * The MCP protocol layer, built on the official SDK. Sign-in, rate limits and permissions stay in the route:
 * this only describes the tools, prompts and view a signed-in client may use, one server per request.
 */
import { McpServer, WebStandardStreamableHTTPServerTransport, createMcpHandler, fromJsonSchema, isLegacyRequest } from "@modelcontextprotocol/server";
import { RESOURCE_MIME_TYPE, registerAppResource, registerAppTool } from "@modelcontextprotocol/ext-apps/server";
import { outputSchemaFor } from "@/lib/mcp/output-schemas";
import { REPORT_WIDGET_URI, WIDGET_TOOLS, reportWidgetHtml } from "@/lib/mcp/widgets";

export type ServerTool = { name: string; title: string; description: string; inputSchema: Record<string, unknown>; annotations: Record<string, unknown> };
export type ServerPrompt = { name: string; title: string; description: string; text: (domain: string) => string };

type Options = {
  info: { name: string; version: string };
  instructions: string;
  tools: ServerTool[];
  prompts: readonly ServerPrompt[];
  runTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  cleanDomain: (value: unknown) => string;
};

function buildServer({ info, instructions, tools, prompts, runTool, cleanDomain }: Options) {
  const server = new McpServer(info, { instructions });
  for (const tool of tools) {
    const config = {
      title: tool.title,
      description: tool.description,
      inputSchema: fromJsonSchema<Record<string, unknown>>(tool.inputSchema),
      outputSchema: fromJsonSchema(outputSchemaFor(tool.name)),
      annotations: tool.annotations,
    };
    const call = async (args: Record<string, unknown>) => {
      try {
        // Through JSON once: dates and database ids become the strings a client receives.
        const data = JSON.parse(JSON.stringify(await runTool(tool.name, args ?? {}))) as Record<string, unknown>;
        return { content: [{ type: "text" as const, text: JSON.stringify(data) }], structuredContent: data };
      } catch (error) {
        return { isError: true, content: [{ type: "text" as const, text: error instanceof Error ? error.message : "The tool could not complete this request." }] };
      }
    };
    if (WIDGET_TOOLS.has(tool.name)) registerAppTool(server, tool.name, { ...config, _meta: { ui: { resourceUri: REPORT_WIDGET_URI } } }, call);
    else server.registerTool(tool.name, config, call);
  }
  for (const prompt of prompts) {
    server.registerPrompt(prompt.name, {
      title: prompt.title,
      description: prompt.description,
      argsSchema: fromJsonSchema<{ domain?: string }>({ type: "object", properties: { domain: { type: "string", description: "The website to use." } } }),
    }, ({ domain }) => ({ description: prompt.description, messages: [{ role: "user" as const, content: { type: "text" as const, text: prompt.text(cleanDomain(domain)) } }] }));
  }
  registerAppResource(server, "SEO Studio report", REPORT_WIDGET_URI, { description: "Figures and tables for SEO Studio results." }, async () => ({
    contents: [{ uri: REPORT_WIDGET_URI, mimeType: RESOURCE_MIME_TYPE, text: await reportWidgetHtml() }],
  }));
  return server;
}

/** Answers one request. Current clients and 2025-era clients both get a single JSON reply. */
export async function serveMcp(request: Request, parsedBody: unknown, options: Options) {
  if (!(await isLegacyRequest(request, parsedBody))) {
    return createMcpHandler(() => buildServer(options), { legacy: "reject", responseMode: "json" }).fetch(request, { parsedBody });
  }
  const server = buildServer(options);
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  try { return await transport.handleRequest(request, { parsedBody }); }
  finally { await server.close(); }
}
