import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

// Imported dynamically after env setup (same pattern as vault.test.ts)
let listMcpResolved: typeof import("./mcp.js").listMcpResolved;
let SecretsService: typeof import("./vault.js").SecretsService;
let LocalVaultAdapter: typeof import("./vault.js").LocalVaultAdapter;

const TEST_VAULT_KEY = () => randomBytes(32).toString("base64");

let tmpDir: string;
let workspaceDir: string;
let originalEnv: Record<string, string | undefined>;

beforeEach(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), "mcp-test-"));
  workspaceDir = join(tmpDir, "workspace");
  await mkdir(workspaceDir, { recursive: true });

  originalEnv = {
    OPENWORK_VAULT_KEY: process.env.OPENWORK_VAULT_KEY,
    OPENWORK_DATA_DIR: process.env.OPENWORK_DATA_DIR,
  };
  process.env.OPENWORK_DATA_DIR = tmpDir;
  process.env.OPENWORK_VAULT_KEY = TEST_VAULT_KEY();

  const mcpMod = await import("./mcp.js");
  listMcpResolved = mcpMod.listMcpResolved;

  const vaultMod = await import("./vault.js");
  SecretsService = vaultMod.SecretsService;
  LocalVaultAdapter = vaultMod.LocalVaultAdapter;
});

afterEach(async () => {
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
// Helper: write a minimal opencode.json to the workspace dir
// ============================================================

async function writeOpencodeJson(workspaceRoot: string, mcpConfig: Record<string, unknown>): Promise<void> {
  const config = { mcp: mcpConfig };
  await writeFile(join(workspaceRoot, "opencode.json"), JSON.stringify(config, null, 2));
}

// ============================================================
// listMcpResolved() — $SECRET reference resolution
// ============================================================

describe("listMcpResolved()", () => {
  it("resolves $SECRET references in MCP env vars to plaintext values", async () => {
    const workspaceId = "ws-test-resolve";
    const adapter = new LocalVaultAdapter();
    const service = new SecretsService(workspaceId, adapter);

    const TEST_ACTOR = { type: "host" as const, clientId: "test-client" };

    // Store a secret: server "my-api" / key "API_KEY"
    await service.create(
      TEST_ACTOR,
      { mcpServerName: "my-api", keyName: "API_KEY", value: "sk-plaintext-123" },
    );

    // Write opencode.json with $SECRET reference
    await writeOpencodeJson(workspaceDir, {
      "my-api": {
        type: "stdio",
        command: "npx",
        args: ["my-api-server"],
        env: {
          API_KEY: "$SECRET:my-api/API_KEY",
        },
      },
    });

    const items = await listMcpResolved(workspaceDir, workspaceId, service);

    expect(items).toHaveLength(1);
    const item = items[0];
    expect(item.name).toBe("my-api");
    const env = (item.config as { env?: Record<string, string> }).env;
    expect(env).toBeDefined();
    expect(env!["API_KEY"]).toBe("sk-plaintext-123");
  });

  it("passes through non-$SECRET env values unchanged", async () => {
    const workspaceId = "ws-test-passthrough";
    const adapter = new LocalVaultAdapter();
    const service = new SecretsService(workspaceId, adapter);

    // Write opencode.json with plain env vars (no $SECRET references)
    await writeOpencodeJson(workspaceDir, {
      "plain-server": {
        type: "stdio",
        command: "npx",
        args: ["plain-server"],
        env: {
          NODE_ENV: "production",
          PORT: "3000",
        },
      },
    });

    const items = await listMcpResolved(workspaceDir, workspaceId, service);

    expect(items).toHaveLength(1);
    const item = items[0];
    const env = (item.config as { env?: Record<string, string> }).env;
    expect(env).toBeDefined();
    expect(env!["NODE_ENV"]).toBe("production");
    expect(env!["PORT"]).toBe("3000");
  });

  it("resolves mixed env: some $SECRET refs and some plain values", async () => {
    const workspaceId = "ws-test-mixed";
    const adapter = new LocalVaultAdapter();
    const service = new SecretsService(workspaceId, adapter);

    const TEST_ACTOR = { type: "host" as const, clientId: "test-client" };

    await service.create(
      TEST_ACTOR,
      { mcpServerName: "mixed-server", keyName: "SECRET_TOKEN", value: "tok-xyz-789" },
    );

    await writeOpencodeJson(workspaceDir, {
      "mixed-server": {
        type: "stdio",
        command: "node",
        args: ["server.js"],
        env: {
          SECRET_TOKEN: "$SECRET:mixed-server/SECRET_TOKEN",
          LOG_LEVEL: "debug",
        },
      },
    });

    const items = await listMcpResolved(workspaceDir, workspaceId, service);

    expect(items).toHaveLength(1);
    const env = (items[0].config as { env?: Record<string, string> }).env;
    expect(env!["SECRET_TOKEN"]).toBe("tok-xyz-789");
    expect(env!["LOG_LEVEL"]).toBe("debug");
  });
});
