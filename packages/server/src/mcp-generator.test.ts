/**
 * mcp-generator.test.ts
 * Unit tests for the MCP server code generation module.
 * Written in RED phase (TDD) — tests run before implementation exists.
 */

import { describe, test, expect } from "bun:test";
import { generateMcpCode } from "./mcp-generator.js";
import type { ParsedSpec } from "./explorer.js";

// ============================================================
// Fixtures
// ============================================================

const PETSTORE_SPEC: ParsedSpec = {
  info: { title: "Petstore", version: "1.0.0" },
  endpoints: [
    {
      path: "/pets",
      method: "get",
      operationId: "listPets",
      summary: "List all pets",
      parameters: [{ name: "limit", in: "query", required: false }],
      responses: { "200": { description: "OK" } },
    },
    {
      path: "/pets",
      method: "post",
      operationId: "createPet",
      summary: "Create a pet",
      requestBody: { content: { "application/json": { schema: { type: "object" } } } },
      responses: { "201": { description: "Created" } },
    },
    {
      path: "/pets/{petId}",
      method: "get",
      operationId: "showPetById",
      summary: "Get a pet by ID",
      parameters: [{ name: "petId", in: "path", required: true }],
      responses: { "200": { description: "OK" } },
    },
  ],
  rawSpec: {},
};

const AUTH_SPEC: ParsedSpec = {
  info: { title: "Auth API", version: "1.0.0" },
  endpoints: [
    {
      path: "/data",
      method: "get",
      summary: "Get data",
      responses: { "200": { description: "OK" } },
    },
  ],
  rawSpec: {
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer" },
      },
    },
  },
};

const EMPTY_SPEC: ParsedSpec = {
  info: { title: "Empty API", version: "1.0.0" },
  endpoints: [],
  rawSpec: {},
};

// ============================================================
// generateMcpCode tests
// ============================================================

describe("generateMcpCode", () => {
  test("returns an object with code, toolMappings, and serverName", () => {
    const result = generateMcpCode(PETSTORE_SPEC);
    expect(result).toHaveProperty("code");
    expect(result).toHaveProperty("toolMappings");
    expect(result).toHaveProperty("serverName");
    expect(typeof result.code).toBe("string");
    expect(Array.isArray(result.toolMappings)).toBe(true);
    expect(typeof result.serverName).toBe("string");
  });

  test("toolMappings length matches endpoint count", () => {
    const result = generateMcpCode(PETSTORE_SPEC);
    expect(result.toolMappings).toHaveLength(PETSTORE_SPEC.endpoints.length);
  });

  test("each tool mapping has toolName, endpointPath, and method", () => {
    const result = generateMcpCode(PETSTORE_SPEC);
    for (const mapping of result.toolMappings) {
      expect(mapping).toHaveProperty("toolName");
      expect(mapping).toHaveProperty("endpointPath");
      expect(mapping).toHaveProperty("method");
      expect(typeof mapping.toolName).toBe("string");
      expect(mapping.toolName.length).toBeGreaterThan(0);
    }
  });

  test("uses operationId for tool name when available", () => {
    const result = generateMcpCode(PETSTORE_SPEC);
    const mapping = result.toolMappings.find((m) => m.endpointPath === "/pets" && m.method === "get");
    expect(mapping?.toolName).toBe("listPets");
  });

  test("falls back to method_path pattern when no operationId", () => {
    const noOpIdSpec: ParsedSpec = {
      info: { title: "Test", version: "1.0.0" },
      endpoints: [
        {
          path: "/users/profile",
          method: "get",
          summary: "Get user profile",
          responses: {},
        },
      ],
      rawSpec: {},
    };
    const result = generateMcpCode(noOpIdSpec);
    // Should generate a name based on method and path
    const mapping = result.toolMappings[0];
    expect(mapping.toolName).toBeTruthy();
    expect(mapping.toolName).toMatch(/get/i); // should include method
  });

  test("generated code contains McpServer import", () => {
    const result = generateMcpCode(PETSTORE_SPEC);
    expect(result.code).toContain("McpServer");
  });

  test("generated code contains server.tool() calls", () => {
    const result = generateMcpCode(PETSTORE_SPEC);
    expect(result.code).toContain("server.tool(");
  });

  test("generated code contains StdioServerTransport", () => {
    const result = generateMcpCode(PETSTORE_SPEC);
    expect(result.code).toContain("StdioServerTransport");
  });

  test("generated code contains fetch() for HTTP calls", () => {
    const result = generateMcpCode(PETSTORE_SPEC);
    expect(result.code).toContain("fetch(");
  });

  test("generated code includes base URL for API calls", () => {
    const result = generateMcpCode(PETSTORE_SPEC, { baseUrl: "https://api.example.com" });
    expect(result.code).toContain("https://api.example.com");
  });

  test("spec with securitySchemes gets API_KEY env var reference", () => {
    const result = generateMcpCode(AUTH_SPEC);
    expect(result.code).toContain("process.env");
    expect(result.code).toContain("API_KEY");
  });

  test("serverName uses apiName option when provided", () => {
    const result = generateMcpCode(PETSTORE_SPEC, { apiName: "petstore" });
    expect(result.serverName).toContain("petstore");
  });

  test("serverName falls back to spec info title when no apiName", () => {
    const result = generateMcpCode(PETSTORE_SPEC);
    // Server name should be derived from spec title
    expect(result.serverName).toBeTruthy();
    expect(result.serverName.toLowerCase()).toContain("petstore");
  });

  test("handles empty endpoints array (returns code with no tools)", () => {
    const result = generateMcpCode(EMPTY_SPEC);
    expect(result.code).toBeTruthy();
    expect(result.toolMappings).toHaveLength(0);
  });

  test("tool names are sanitized (no special chars except underscore)", () => {
    const result = generateMcpCode(PETSTORE_SPEC);
    for (const mapping of result.toolMappings) {
      expect(mapping.toolName).toMatch(/^[a-zA-Z0-9_]+$/);
    }
  });

  test("description field in toolMappings is set", () => {
    const result = generateMcpCode(PETSTORE_SPEC);
    for (const mapping of result.toolMappings) {
      expect(mapping).toHaveProperty("description");
      expect(typeof mapping.description).toBe("string");
    }
  });
});
