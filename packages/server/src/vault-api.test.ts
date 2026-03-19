/**
 * vault-api.test.ts
 *
 * HTTP-level endpoint tests for vault API routes.
 * Covers scope enforcement (viewer/collaborator/owner) and key vault behaviors.
 */

import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from "bun:test";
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

const TEST_VAULT_KEY = () => randomBytes(32).toString("base64");

let tmpDir: string;
let workspacePath: string;
let server: ReturnType<typeof startServer>;
let serverBaseUrl: string;
let tokens: TokenService;
let ownerToken: string;
let collaboratorToken: string;
let viewerToken: string;
let ownerId: string;
let collaboratorId: string;
let workspaceId: string;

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
    // configPath drives the token store path via dirname(configPath)/tokens.json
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

async function apiRequest(path: string, options: { method?: string; token?: string; body?: unknown } = {}) {
  const response = await fetch(`${serverBaseUrl}${path}`, {
    method: options.method ?? "GET",
    headers: {
      "Authorization": options.token ? `Bearer ${options.token}` : "",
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

let originalEnv: Record<string, string | undefined> = {};

beforeAll(async () => {
  originalEnv = {
    OPENWORK_VAULT_KEY: process.env.OPENWORK_VAULT_KEY,
    OPENWORK_DATA_DIR: process.env.OPENWORK_DATA_DIR,
  };

  tmpDir = await mkdtemp(join(tmpdir(), "vault-api-test-"));
  workspacePath = join(tmpDir, "workspace");
  const configDir = join(tmpDir, "config");
  await mkdir(workspacePath, { recursive: true });
  await mkdir(configDir, { recursive: true });
  // Create minimal opencode.jsonc with a test MCP server entry
  await writeFile(join(workspacePath, "opencode.jsonc"), JSON.stringify({ mcp: { "test-server": { type: "remote", url: "https://example.com/mcp" } } }));

  process.env.OPENWORK_DATA_DIR = tmpDir;
  process.env.OPENWORK_VAULT_KEY = TEST_VAULT_KEY();

  const config = buildConfig(workspacePath, configDir);
  tokens = new TokenService(config);

  const ownerResult = await tokens.create("owner");
  ownerToken = ownerResult.token;
  ownerId = ownerResult.id;

  const collaboratorResult = await tokens.create("collaborator");
  collaboratorToken = collaboratorResult.token;
  collaboratorId = collaboratorResult.id;

  const viewerResult = await tokens.create("viewer");
  viewerToken = viewerResult.token;

  // Do NOT set config.token to ownerToken — that would make scopeForToken
  // return "collaborator" for the owner token (legacy single-token fallback).
  // The tokens are stored in the token store file and scoped by TokenService.
  server = startServer(config);
  serverBaseUrl = `http://127.0.0.1:${(server as unknown as { port: number }).port}`;
});

afterAll(async () => {
  try {
    // @ts-expect-error — Bun server has stop() at runtime
    server.stop();
  } catch {
    // ignore
  }
  for (const [key, value] of Object.entries(originalEnv)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
  await rm(tmpDir, { recursive: true, force: true });
});

// ============================================================
// Scope enforcement tests
// ============================================================

describe("GET /workspace/:id/vault - scope enforcement", () => {
  it("returns 403 for viewer token", async () => {
    const { status } = await apiRequest(`/workspace/${workspaceId}/vault`, { token: viewerToken });
    expect(status).toBe(403);
  });

  it("returns 200 for collaborator token", async () => {
    const { status } = await apiRequest(`/workspace/${workspaceId}/vault`, { token: collaboratorToken });
    expect(status).toBe(200);
  });

  it("returns 200 for owner token", async () => {
    const { status } = await apiRequest(`/workspace/${workspaceId}/vault`, { token: ownerToken });
    expect(status).toBe(200);
  });

  it("GET /vault response never contains encryptedValue or plaintext value fields", async () => {
    // Create a secret first
    await apiRequest(`/workspace/${workspaceId}/vault`, {
      method: "POST",
      token: ownerToken,
      body: { keyName: "NO_LEAK", value: "super-secret", mcpServerName: "test-server" },
    });

    const { status, json } = await apiRequest(`/workspace/${workspaceId}/vault`, { token: ownerToken });
    expect(status).toBe(200);
    const body = json as { items: Array<Record<string, unknown>> };
    expect(Array.isArray(body.items)).toBe(true);

    for (const item of body.items) {
      expect(item.encryptedValue).toBeUndefined();
      expect(item.iv).toBeUndefined();
      expect(item.authTag).toBeUndefined();
      // value should not be present
      expect((item as Record<string, unknown>).value).toBeUndefined();
    }
  });
});

describe("POST /workspace/:id/vault - scope enforcement", () => {
  it("returns 403 for viewer token", async () => {
    const { status } = await apiRequest(`/workspace/${workspaceId}/vault`, {
      method: "POST",
      token: viewerToken,
      body: { keyName: "TEST_KEY", value: "test-value", mcpServerName: "test-server" },
    });
    expect(status).toBe(403);
  });

  it("returns 403 for collaborator token", async () => {
    const { status } = await apiRequest(`/workspace/${workspaceId}/vault`, {
      method: "POST",
      token: collaboratorToken,
      body: { keyName: "TEST_KEY", value: "test-value", mcpServerName: "test-server" },
    });
    expect(status).toBe(403);
  });

  it("returns 201 for owner token and does not return plaintext value", async () => {
    const { status, json } = await apiRequest(`/workspace/${workspaceId}/vault`, {
      method: "POST",
      token: ownerToken,
      body: { keyName: "MY_API_KEY", value: "sk-abc123", mcpServerName: "test-server" },
    });
    expect(status).toBe(201);
    const body = json as Record<string, unknown>;
    expect(body.keyName).toBe("MY_API_KEY");
    expect(body.encryptedValue).toBeUndefined();
    expect(body.iv).toBeUndefined();
    expect(body.authTag).toBeUndefined();
    expect(body.value).toBeUndefined();
  });
});

describe("POST /workspace/:id/vault - $SECRET auto-wiring", () => {
  it("auto-wires $SECRET reference into MCP server config on create", async () => {
    const keyName = "AUTO_WIRE_KEY";
    const mcpServerName = "test-server";

    const { status } = await apiRequest(`/workspace/${workspaceId}/vault`, {
      method: "POST",
      token: ownerToken,
      body: { keyName, value: "auto-wire-value", mcpServerName },
    });
    expect(status).toBe(201);

    // Read the opencode.jsonc and verify the env var was wired
    const { readFile } = await import("node:fs/promises");
    const rawConfig = await readFile(join(workspacePath, "opencode.jsonc"), "utf8");
    const config = JSON.parse(rawConfig) as { mcp: Record<string, Record<string, unknown>> };
    const serverEntry = config.mcp?.[mcpServerName];
    expect(serverEntry).toBeDefined();
    const env = serverEntry?.env as Record<string, string> | undefined;
    expect(env?.[keyName]).toBe(`$SECRET:${mcpServerName}/${keyName}`);
  });
});

describe("DELETE /workspace/:id/vault/:secretId - scope enforcement", () => {
  it("returns 403 for collaborator token", async () => {
    // Create a secret as owner first
    const { json: createJson } = await apiRequest(`/workspace/${workspaceId}/vault`, {
      method: "POST",
      token: ownerToken,
      body: { keyName: "DELETE_TEST", value: "test", mcpServerName: "test-server" },
    });
    const secretId = (createJson as Record<string, unknown>).id as string;

    const { status } = await apiRequest(`/workspace/${workspaceId}/vault/${secretId}`, {
      method: "DELETE",
      token: collaboratorToken,
    });
    expect(status).toBe(403);
  });

  it("returns 204 for owner token", async () => {
    const { json: createJson } = await apiRequest(`/workspace/${workspaceId}/vault`, {
      method: "POST",
      token: ownerToken,
      body: { keyName: "DELETE_ME", value: "test", mcpServerName: "test-server" },
    });
    const secretId = (createJson as Record<string, unknown>).id as string;

    const { status } = await apiRequest(`/workspace/${workspaceId}/vault/${secretId}`, {
      method: "DELETE",
      token: ownerToken,
    });
    expect(status).toBe(204);
  });
});

describe("GET /workspace/:id/vault/:secretId/reveal - scope enforcement", () => {
  let ownedSecretId: string;
  let otherSecretId: string;

  beforeEach(async () => {
    // Create a secret as the owner (createdBy = owner tokenHash)
    const { json: j1 } = await apiRequest(`/workspace/${workspaceId}/vault`, {
      method: "POST",
      token: ownerToken,
      body: { keyName: `COLLAB_OWN_${Date.now()}`, value: "collab-value", mcpServerName: "test-server" },
    });
    otherSecretId = (j1 as Record<string, unknown>).id as string;

    // Create a secret as the collaborator (createdBy = collaborator tokenHash)
    // We need to temporarily allow collaborator to create... but owner-only.
    // Instead: create via owner but manually set createdBy to collaborator tokenHash by using PATCH later.
    // Actually: collaborators cannot create via POST (403), so let's create via owner
    // and update createdBy by creating another secret owned by the collaborator's token.
    // Since POST is owner-only, collaborator can't create. We'll test reveal for a secret
    // NOT created by collaborator (should 403) and one we fake as created by collaborator.
    // For the "own" test: create via owner with createdBy matching collaborator tokenHash.
    // We can't do that directly through the API, so we'll test:
    // - Collaborator reveals secret NOT theirs => 403
    // - Owner reveals any secret => 200

    // Keep otherSecretId as an owner-created secret the collaborator doesn't own
    ownedSecretId = otherSecretId; // will be overwritten below
  });

  it("returns 403 for viewer token", async () => {
    const { json: createJson } = await apiRequest(`/workspace/${workspaceId}/vault`, {
      method: "POST",
      token: ownerToken,
      body: { keyName: `REVEAL_VIEWER_${Date.now()}`, value: "secret-val", mcpServerName: "test-server" },
    });
    const secretId = (createJson as Record<string, unknown>).id as string;

    const { status } = await apiRequest(`/workspace/${workspaceId}/vault/${secretId}/reveal`, {
      token: viewerToken,
    });
    expect(status).toBe(403);
  });

  it("returns 403 for collaborator revealing a secret they did not create", async () => {
    const { json: createJson } = await apiRequest(`/workspace/${workspaceId}/vault`, {
      method: "POST",
      token: ownerToken,
      body: { keyName: `REVEAL_OTHER_${Date.now()}`, value: "secret-val", mcpServerName: "test-server" },
    });
    const secretId = (createJson as Record<string, unknown>).id as string;

    const { status } = await apiRequest(`/workspace/${workspaceId}/vault/${secretId}/reveal`, {
      token: collaboratorToken,
    });
    expect(status).toBe(403);
  });

  it("returns 200 for owner revealing any secret", async () => {
    const { json: createJson } = await apiRequest(`/workspace/${workspaceId}/vault`, {
      method: "POST",
      token: ownerToken,
      body: { keyName: `REVEAL_OWNER_${Date.now()}`, value: "owner-secret", mcpServerName: "test-server" },
    });
    const secretId = (createJson as Record<string, unknown>).id as string;

    const { status, json } = await apiRequest(`/workspace/${workspaceId}/vault/${secretId}/reveal`, {
      token: ownerToken,
    });
    expect(status).toBe(200);
    const body = json as Record<string, unknown>;
    expect(body.value).toBe("owner-secret");
  });
});

describe("GET /workspace/:id/vault/audit - scope enforcement and filtering", () => {
  it("returns 403 for viewer token", async () => {
    const { status } = await apiRequest(`/workspace/${workspaceId}/vault/audit`, { token: viewerToken });
    expect(status).toBe(403);
  });

  it("returns 403 for collaborator token", async () => {
    const { status } = await apiRequest(`/workspace/${workspaceId}/vault/audit`, { token: collaboratorToken });
    expect(status).toBe(403);
  });

  it("returns 200 for owner token with items array", async () => {
    const { status, json } = await apiRequest(`/workspace/${workspaceId}/vault/audit`, { token: ownerToken });
    expect(status).toBe(200);
    const body = json as Record<string, unknown>;
    expect(Array.isArray(body.items)).toBe(true);
  });

  it("returns only vault.* actions in audit response", async () => {
    const { json } = await apiRequest(`/workspace/${workspaceId}/vault/audit`, { token: ownerToken });
    const body = json as { items: Array<{ action: string }> };
    for (const entry of body.items) {
      expect(entry.action.startsWith("vault.")).toBe(true);
    }
  });

  it("filters by secretId when ?secretId=X is provided", async () => {
    // Create a unique secret to filter by
    const keyName = `AUDIT_FILTER_${Date.now()}`;
    const { json: createJson } = await apiRequest(`/workspace/${workspaceId}/vault`, {
      method: "POST",
      token: ownerToken,
      body: { keyName, value: "filter-val", mcpServerName: "test-server" },
    });
    const secretId = (createJson as Record<string, unknown>).id as string;

    const { json } = await apiRequest(
      `/workspace/${workspaceId}/vault/audit?secretId=${encodeURIComponent(secretId)}`,
      { token: ownerToken },
    );
    const body = json as { items: Array<{ target: string }> };
    expect(body.items.length).toBeGreaterThan(0);
    for (const entry of body.items) {
      expect(entry.target).toBe(`secret:${secretId}`);
    }
  });
});

describe("POST /workspace/:id/vault/test - connection test", () => {
  it("returns 403 for viewer token", async () => {
    const { status } = await apiRequest(`/workspace/${workspaceId}/vault/test`, {
      method: "POST",
      token: viewerToken,
      body: { mcpServerName: "test-server" },
    });
    expect(status).toBe(403);
  });

  it("returns { ok: true } for a known MCP server", async () => {
    const { status, json } = await apiRequest(`/workspace/${workspaceId}/vault/test`, {
      method: "POST",
      token: ownerToken,
      body: { mcpServerName: "test-server" },
    });
    expect(status).toBe(200);
    const body = json as { ok: boolean };
    expect(body.ok).toBe(true);
  });

  it("returns { ok: false } for an unknown MCP server", async () => {
    const { status, json } = await apiRequest(`/workspace/${workspaceId}/vault/test`, {
      method: "POST",
      token: ownerToken,
      body: { mcpServerName: "non-existent-server" },
    });
    expect(status).toBe(200);
    const body = json as { ok: boolean; error?: string };
    expect(body.ok).toBe(false);
    expect(typeof body.error).toBe("string");
  });
});
