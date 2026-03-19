/**
 * mcp-discovery.test.ts
 *
 * Integration tests for GET /workspace/:id/mcp/discover route.
 * Tests response shape, query param filtering, and auth scope enforcement.
 */

import { describe, it, expect, beforeAll, afterAll, mock } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { ServerConfig, WorkspaceInfo } from "./types.js";
import { TokenService } from "./tokens.js";
import { startServer } from "./server.js";

// ============================================================
// Helpers
// ============================================================

let tmpDir: string;
let workspacePath: string;
let server: ReturnType<typeof startServer>;
let serverBaseUrl: string;
let tokens: TokenService;
let ownerToken: string;
let collaboratorToken: string;
let viewerToken: string;
let workspaceId: string;

let originalFetch: typeof globalThis.fetch;

function buildConfig(workspaceDir: string, configDir: string): ServerConfig {
  const wsId = `ws-${randomBytes(4).toString("hex")}`;
  workspaceId = wsId;
  const workspace: WorkspaceInfo = {
    id: wsId,
    name: "test-workspace",
    path: workspaceDir,
    workspaceType: "local",
  };
  return {
    host: "127.0.0.1",
    port: 0,
    token: "",
    hostToken: "test-host-token",
    configPath: join(configDir, "server.json"),
    approval: { mode: "auto", timeoutMs: 5000 },
    corsOrigins: ["*"],
    workspaces: [workspace],
    authorizedRoots: [workspaceDir],
    readOnly: false,
    startedAt: Date.now(),
    tokenSource: "generated",
    hostTokenSource: "generated",
    logFormat: "pretty",
    logRequests: false,
  };
}

async function apiRequest(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {},
) {
  const response = await (originalFetch ?? globalThis.fetch)(`${serverBaseUrl}${path}`, {
    method: options.method ?? "GET",
    headers: {
      Authorization: options.token ? `Bearer ${options.token}` : "",
      "Content-Type": "application/json",
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const text = await response.text();
  let json: unknown = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: response.status, json };
}

// ============================================================
// Setup / teardown
// ============================================================

beforeAll(async () => {
  originalFetch = globalThis.fetch;

  tmpDir = await mkdtemp(join(tmpdir(), "mcp-discovery-test-"));
  workspacePath = join(tmpDir, "workspace");
  const configDir = join(tmpDir, "config");
  await mkdir(workspacePath, { recursive: true });
  await mkdir(configDir, { recursive: true });

  // Minimal opencode.json with one installed MCP
  await writeFile(
    join(workspacePath, "opencode.json"),
    JSON.stringify({
      mcp: {
        "notion-work": {
          type: "remote",
          url: "https://mcp.notion.com/mcp",
        },
      },
    }),
  );

  // Mock global fetch so RegistrySource doesn't hit real network in tests
  globalThis.fetch = mock((url: string | URL | Request) => {
    const urlStr = String(url);
    if (urlStr.includes("registry.modelcontextprotocol.io")) {
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            servers: [
              {
                id: "test-registry-tool",
                name: "test-registry-tool",
                description: "A test registry tool",
                packages: [{ registry: "npm", name: "test-mcp", command: "npx test-mcp" }],
                repository: { url: "https://github.com/example/test-mcp" },
                version_detail: { version: "1.0.0" },
              },
            ],
            total: 1,
          }),
      } as Response);
    }
    return Promise.reject(new Error(`Unexpected fetch: ${urlStr}`));
  }) as typeof globalThis.fetch;

  const config = buildConfig(workspacePath, configDir);
  tokens = new TokenService(config);

  const ownerResult = await tokens.create("owner");
  ownerToken = ownerResult.token;

  const collaboratorResult = await tokens.create("collaborator");
  collaboratorToken = collaboratorResult.token;

  const viewerResult = await tokens.create("viewer");
  viewerToken = viewerResult.token;

  server = startServer(config);
  serverBaseUrl = `http://127.0.0.1:${(server as unknown as { port: number }).port}`;
});

afterAll(async () => {
  globalThis.fetch = originalFetch;
  try {
    server.stop();
  } catch {
    // ignore
  }
  await rm(tmpDir, { recursive: true, force: true });
});

// ============================================================
// Tests
// ============================================================

describe("GET /workspace/:id/mcp/discover", () => {
  it("returns 200 with { items: McpDiscoveryEntry[] } for collaborator", async () => {
    const { status, json } = await apiRequest(
      `/workspace/${workspaceId}/mcp/discover`,
      { token: collaboratorToken },
    );
    expect(status).toBe(200);
    const body = json as { items: unknown[] };
    expect(Array.isArray(body.items)).toBe(true);
    expect(body.items.length).toBeGreaterThan(0);
  });

  it("returns 200 with items for owner token", async () => {
    const { status, json } = await apiRequest(
      `/workspace/${workspaceId}/mcp/discover`,
      { token: ownerToken },
    );
    expect(status).toBe(200);
    const body = json as { items: unknown[] };
    expect(Array.isArray(body.items)).toBe(true);
  });

  it("returns 401 without auth token", async () => {
    const { status } = await apiRequest(`/workspace/${workspaceId}/mcp/discover`);
    expect(status).toBe(401);
  });

  it("default call includes curated and registry entries", async () => {
    const { status, json } = await apiRequest(
      `/workspace/${workspaceId}/mcp/discover`,
      { token: collaboratorToken },
    );
    expect(status).toBe(200);
    const body = json as { items: Array<{ source: string; trustTier: string }> };
    expect(body.items.some((e) => e.source === "curated")).toBe(true);
    expect(body.items.some((e) => e.source === "registry")).toBe(true);
  });

  it("?source=official returns only curated entries", async () => {
    const { status, json } = await apiRequest(
      `/workspace/${workspaceId}/mcp/discover?source=official`,
      { token: collaboratorToken },
    );
    expect(status).toBe(200);
    const body = json as { items: Array<{ source: string; trustTier: string }> };
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.items.every((e) => e.source === "curated")).toBe(true);
    expect(body.items.every((e) => e.trustTier === "official")).toBe(true);
  });

  it("?source=registry returns only registry entries", async () => {
    const { status, json } = await apiRequest(
      `/workspace/${workspaceId}/mcp/discover?source=registry`,
      { token: collaboratorToken },
    );
    expect(status).toBe(200);
    const body = json as { items: Array<{ source: string }> };
    expect(body.items.every((e) => e.source === "registry")).toBe(true);
  });

  it("?search=notion filters to matching entries", async () => {
    const { status, json } = await apiRequest(
      `/workspace/${workspaceId}/mcp/discover?search=notion`,
      { token: collaboratorToken },
    );
    expect(status).toBe(200);
    const body = json as { items: Array<{ name: string; description: string }> };
    expect(body.items.length).toBeGreaterThan(0);
    for (const item of body.items) {
      const matchesQuery =
        item.name.toLowerCase().includes("notion") ||
        item.description.toLowerCase().includes("notion");
      expect(matchesQuery).toBe(true);
    }
  });

  it("installedAs is populated for already-installed servers", async () => {
    const { status, json } = await apiRequest(
      `/workspace/${workspaceId}/mcp/discover?search=notion`,
      { token: collaboratorToken },
    );
    expect(status).toBe(200);
    const body = json as { items: Array<{ name: string; installedAs?: string }> };
    const notion = body.items.find((e) => e.name === "Notion");
    expect(notion).toBeDefined();
    expect(notion?.installedAs).toBe("notion-work");
  });

  it("response entries have required McpDiscoveryEntry fields", async () => {
    const { status, json } = await apiRequest(
      `/workspace/${workspaceId}/mcp/discover?source=official`,
      { token: collaboratorToken },
    );
    expect(status).toBe(200);
    const body = json as { items: Array<Record<string, unknown>> };
    const entry = body.items[0];
    expect(typeof entry.id).toBe("string");
    expect(typeof entry.name).toBe("string");
    expect(typeof entry.description).toBe("string");
    expect(typeof entry.trustTier).toBe("string");
    expect(typeof entry.source).toBe("string");
    expect(typeof entry.transportType).toBe("string");
    expect(typeof entry.requiresAuth).toBe("boolean");
  });
});
