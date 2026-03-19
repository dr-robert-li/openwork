/**
 * explorer.ts
 *
 * OpenAPI spec parsing pipeline for the API Explorer feature.
 * Handles spec input (URL fetch, JSON string, YAML string),
 * $ref resolution, and endpoint extraction.
 *
 * NOTE: This module does NOT call openapiTS() — that is for code generation.
 * This module parses specs for display (API-01, API-02).
 */

import { parse as parseYaml } from "yaml";

// ============================================================
// Types
// ============================================================

export type EndpointEntry = {
  path: string;
  method: string;
  operationId?: string;
  summary?: string;
  parameters?: Array<Record<string, unknown>>;
  requestBody?: Record<string, unknown>;
  responses?: Record<string, unknown>;
};

export type ParsedSpec = {
  info: {
    title: string;
    version: string;
    description?: string;
  };
  endpoints: EndpointEntry[];
  rawSpec: object;
};

// ============================================================
// resolveRef
// ============================================================

/**
 * Resolve a JSON $ref pointer (e.g. "#/components/schemas/Pet") against a spec object.
 * Splits by "/" and walks the spec tree. Returns undefined for missing refs.
 */
export function resolveRef(spec: Record<string, unknown>, ref: string): unknown {
  // Strip leading "#/" or "#"
  const path = ref.startsWith("#/") ? ref.slice(2) : ref.startsWith("#") ? ref.slice(1) : ref;
  const parts = path.split("/").filter(Boolean);

  let current: unknown = spec;
  for (const part of parts) {
    if (current === null || typeof current !== "object") return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

// ============================================================
// extractEndpoints
// ============================================================

const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "head", "options", "trace"];

/**
 * Extract all endpoints from an OpenAPI spec object.
 * Resolves $ref pointers in parameters and requestBody.
 */
export function extractEndpoints(spec: Record<string, unknown>): EndpointEntry[] {
  const paths = spec.paths as Record<string, Record<string, unknown>> | undefined;
  if (!paths || typeof paths !== "object") return [];

  const endpoints: EndpointEntry[] = [];

  for (const [path, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== "object") continue;

    for (const method of HTTP_METHODS) {
      const operation = (pathItem as Record<string, unknown>)[method];
      if (!operation || typeof operation !== "object") continue;

      const op = operation as Record<string, unknown>;

      // Resolve parameters — may be $ref objects
      let parameters: Array<Record<string, unknown>> | undefined;
      if (Array.isArray(op.parameters)) {
        parameters = op.parameters.map((param: unknown) => {
          if (param && typeof param === "object" && "$ref" in (param as object)) {
            const resolved = resolveRef(spec as Record<string, unknown>, (param as Record<string, unknown>)["$ref"] as string);
            return (resolved as Record<string, unknown>) ?? (param as Record<string, unknown>);
          }
          return param as Record<string, unknown>;
        });
      }

      // Resolve requestBody if it's a $ref
      let requestBody: Record<string, unknown> | undefined;
      if (op.requestBody && typeof op.requestBody === "object") {
        if ("$ref" in (op.requestBody as object)) {
          const resolved = resolveRef(spec as Record<string, unknown>, (op.requestBody as Record<string, unknown>)["$ref"] as string);
          requestBody = (resolved as Record<string, unknown>) ?? undefined;
        } else {
          requestBody = op.requestBody as Record<string, unknown>;
        }
      }

      endpoints.push({
        path,
        method,
        operationId: typeof op.operationId === "string" ? op.operationId : undefined,
        summary: typeof op.summary === "string" ? op.summary : undefined,
        parameters,
        requestBody,
        responses: op.responses as Record<string, unknown> | undefined,
      });
    }
  }

  return endpoints;
}

// ============================================================
// parseOpenApiSpec
// ============================================================

type ParseInput = {
  url?: string;
  raw?: string;
};

/**
 * Parse an OpenAPI 3.x spec from a URL, JSON string, or YAML string.
 * Returns a ParsedSpec with info, endpoints, and rawSpec.
 * Throws on invalid input or malformed spec.
 */
export async function parseOpenApiSpec(input: ParseInput): Promise<ParsedSpec> {
  const { url, raw } = input;

  if (!url && !raw) {
    throw new Error("parseOpenApiSpec: either url or raw must be provided");
  }

  let specObj: unknown;

  if (url) {
    // Fetch URL
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`parseOpenApiSpec: failed to fetch spec from ${url} (status ${response.status})`);
    }
    const contentType = response.headers.get("content-type") ?? "";
    const text = await response.text();
    if (contentType.includes("yaml") || contentType.includes("yml") || url.endsWith(".yaml") || url.endsWith(".yml")) {
      specObj = parseYaml(text);
    } else {
      // Try JSON first, fallback to YAML
      try {
        specObj = JSON.parse(text);
      } catch {
        specObj = parseYaml(text);
      }
    }
  } else if (raw) {
    // Detect JSON vs YAML
    const trimmed = raw.trim();
    if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
      // Looks like JSON
      try {
        specObj = JSON.parse(trimmed);
      } catch {
        throw new Error("parseOpenApiSpec: failed to parse raw input as JSON");
      }
    } else {
      // Try YAML
      try {
        specObj = parseYaml(trimmed);
      } catch {
        throw new Error("parseOpenApiSpec: failed to parse raw input as YAML");
      }
      if (!specObj || typeof specObj !== "object") {
        throw new Error("parseOpenApiSpec: YAML parsed to non-object value");
      }
    }
  }

  // Validate the parsed object
  if (!specObj || typeof specObj !== "object") {
    throw new Error("parseOpenApiSpec: spec must be an object");
  }

  const spec = specObj as Record<string, unknown>;

  if (!spec.info || typeof spec.info !== "object") {
    throw new Error("parseOpenApiSpec: spec is missing required 'info' field");
  }

  if (!spec.paths || typeof spec.paths !== "object") {
    throw new Error("parseOpenApiSpec: spec is missing required 'paths' field");
  }

  const info = spec.info as Record<string, unknown>;

  return {
    info: {
      title: typeof info.title === "string" ? info.title : "Unknown",
      version: typeof info.version === "string" ? info.version : "0.0.0",
      description: typeof info.description === "string" ? info.description : undefined,
    },
    endpoints: extractEndpoints(spec),
    rawSpec: spec,
  };
}
