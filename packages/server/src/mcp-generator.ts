/**
 * mcp-generator.ts
 *
 * TypeScript MCP server code generation from parsed OpenAPI specs.
 * Generates a scaffold MCP server that wraps all spec endpoints,
 * registers one tool per endpoint, and uses fetch() for HTTP calls.
 *
 * The generated code is a scaffold for user review — clarity over completeness.
 */

import type { ParsedSpec, EndpointEntry } from "./explorer.js";

// ============================================================
// Types
// ============================================================

export type GeneratedTool = {
  toolName: string;
  description: string;
  endpointPath: string;
  method: string;
};

export type McpGenerationResult = {
  code: string;
  toolMappings: GeneratedTool[];
  serverName: string;
};

// ============================================================
// Helpers
// ============================================================

/**
 * Sanitize a string into a valid tool name: only alphanumeric and underscores.
 */
function sanitizeToolName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^_+|_+$/g, "").replace(/_+/g, "_") || "tool";
}

/**
 * Derive a tool name from method + path when operationId is not available.
 * e.g. GET /users/profile -> get_users_profile
 */
function toolNameFromMethodPath(method: string, path: string): string {
  const pathPart = path.replace(/\{[^}]+\}/g, (match) => match.slice(1, -1)).replace(/[^a-zA-Z0-9]/g, "_");
  return sanitizeToolName(`${method}_${pathPart}`);
}

/**
 * Derive a server name from spec title or apiName option.
 */
function deriveServerName(spec: ParsedSpec, apiName?: string): string {
  const base = apiName || spec.info.title;
  return `generated-${sanitizeToolName(base.toLowerCase())}-mcp`;
}

/**
 * Check whether the spec has security schemes that require auth.
 */
function hasSecuritySchemes(spec: ParsedSpec): boolean {
  const rawSpec = spec.rawSpec as Record<string, unknown>;
  const components = rawSpec?.components as Record<string, unknown> | undefined;
  if (!components) return false;
  const schemes = components.securitySchemes;
  return Boolean(schemes && typeof schemes === "object" && Object.keys(schemes as object).length > 0);
}

/**
 * Generate a Zod schema string for the given endpoint parameters.
 */
function generateZodSchema(endpoint: EndpointEntry): string {
  const params = endpoint.parameters ?? [];
  if (params.length === 0 && !endpoint.requestBody) {
    return "{}";
  }

  const fields: string[] = [];

  for (const param of params) {
    const name = typeof param.name === "string" ? param.name : "param";
    const required = param.required === true;
    const field = required ? `    ${name}: z.string()` : `    ${name}: z.string().optional()`;
    fields.push(field);
  }

  if (endpoint.requestBody) {
    fields.push("    body: z.string().optional()");
  }

  if (fields.length === 0) return "{}";
  return `{\n${fields.join(",\n")}\n  }`;
}

/**
 * Generate fetch handler code for an endpoint.
 */
function generateFetchHandler(endpoint: EndpointEntry, baseUrl: string, needsAuth: boolean): string {
  const method = endpoint.method.toUpperCase();
  const pathParams = (endpoint.parameters ?? []).filter((p) => p.in === "path");
  const queryParams = (endpoint.parameters ?? []).filter((p) => p.in === "query");

  // Build URL with path param substitution
  let urlExpr = `\`${baseUrl}${endpoint.path.replace(/\{([^}]+)\}/g, "${params.$1}")}\``;

  const lines: string[] = [];

  if (queryParams.length > 0) {
    lines.push(`    const searchParams = new URLSearchParams();`);
    for (const qp of queryParams) {
      const name = typeof qp.name === "string" ? qp.name : "q";
      lines.push(`    if (params.${name}) searchParams.set("${name}", String(params.${name}));`);
    }
    urlExpr = `\`${baseUrl}${endpoint.path.replace(/\{([^}]+)\}/g, "${params.$1}")}?\${searchParams.toString()}\``;
  }

  const headers: string[] = [`"Content-Type": "application/json"`];
  if (needsAuth) {
    headers.push(`"Authorization": \`Bearer \${API_KEY}\``);
  }

  const fetchInit: string[] = [
    `method: "${method}"`,
    `headers: {\n        ${headers.join(",\n        ")}\n      }`,
  ];

  if (endpoint.requestBody && (method === "POST" || method === "PUT" || method === "PATCH")) {
    fetchInit.push(`body: params.body ? JSON.stringify(params.body) : undefined`);
  }

  lines.push(`    const response = await fetch(${urlExpr}, {`);
  for (const init of fetchInit) {
    lines.push(`      ${init},`);
  }
  lines.push(`    });`);
  lines.push(`    const data = await response.text();`);
  lines.push(`    return { content: [{ type: "text" as const, text: data }] };`);

  return lines.join("\n");
}

// ============================================================
// generateMcpCode
// ============================================================

type GenerateOptions = {
  apiName?: string;
  baseUrl?: string;
};

/**
 * Generate a TypeScript MCP server source file from a ParsedSpec.
 * Returns the code string, tool mappings, and server name.
 */
export function generateMcpCode(spec: ParsedSpec, options: GenerateOptions = {}): McpGenerationResult {
  const serverName = deriveServerName(spec, options.apiName);
  const baseUrl = options.baseUrl ?? "";
  const needsAuth = hasSecuritySchemes(spec);
  const toolMappings: GeneratedTool[] = [];

  // Build per-tool code blocks
  const toolBlocks: string[] = [];

  for (const endpoint of spec.endpoints) {
    const rawToolName = endpoint.operationId
      ? sanitizeToolName(endpoint.operationId)
      : toolNameFromMethodPath(endpoint.method, endpoint.path);

    const description = endpoint.summary ?? `${endpoint.method.toUpperCase()} ${endpoint.path}`;
    const zodSchema = generateZodSchema(endpoint);
    const handler = generateFetchHandler(endpoint, baseUrl, needsAuth);

    toolMappings.push({
      toolName: rawToolName,
      description,
      endpointPath: endpoint.path,
      method: endpoint.method,
    });

    toolBlocks.push(`// ${description}
server.tool(
  "${rawToolName}",
  "${description.replace(/"/g, '\\"')}",
  ${zodSchema},
  async (params) => {
${handler}
  }
);`);
  }

  // Build auth section
  const authSection = needsAuth
    ? `\n// Auth: API key from environment\nconst API_KEY = process.env.API_KEY ?? "";\n`
    : "";

  // Build full code
  const code = `/**
 * Generated MCP Server: ${serverName}
 * API: ${spec.info.title} v${spec.info.version}
 * Generated by OpenWork API Explorer
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
${authSection}
const server = new McpServer({
  name: "${serverName}",
  version: "1.0.0",
});

${toolBlocks.join("\n\n")}

// Start the server
const transport = new StdioServerTransport();
await server.connect(transport);
`;

  return { code, toolMappings, serverName };
}
