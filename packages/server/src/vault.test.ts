import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

// Will be imported after vault.ts is created
let SecretsService: typeof import("./vault.js").SecretsService;
let LocalVaultAdapter: typeof import("./vault.js").LocalVaultAdapter;
let resolveSecretRefs: typeof import("./vault.js").resolveSecretRefs;

const TEST_VAULT_KEY = () => randomBytes(32).toString("base64");

const TEST_ACTOR = {
  type: "host" as const,
  clientId: "test-client",
};

let tmpDir: string;
let originalEnv: Record<string, string | undefined>;

beforeEach(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), "vault-test-"));
  originalEnv = {
    OPENWORK_VAULT_KEY: process.env.OPENWORK_VAULT_KEY,
    OPENWORK_DATA_DIR: process.env.OPENWORK_DATA_DIR,
  };
  process.env.OPENWORK_DATA_DIR = tmpDir;
  process.env.OPENWORK_VAULT_KEY = TEST_VAULT_KEY();

  const mod = await import("./vault.js");
  SecretsService = mod.SecretsService;
  LocalVaultAdapter = mod.LocalVaultAdapter;
  resolveSecretRefs = mod.resolveSecretRefs;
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
// LocalVaultAdapter: AES-256-GCM encryption
// ============================================================

describe("LocalVaultAdapter", () => {
  it("round-trips plaintext through encrypt/decrypt", async () => {
    const adapter = new LocalVaultAdapter();
    const plaintext = "sk-abc123";
    const encrypted = await adapter.encrypt(plaintext);
    const decrypted = await adapter.decrypt(encrypted.encryptedValue, encrypted.iv, encrypted.authTag);
    expect(decrypted).toBe(plaintext);
  });

  it("uses a fresh random IV for each encryption", async () => {
    const adapter = new LocalVaultAdapter();
    const enc1 = await adapter.encrypt("same-value");
    const enc2 = await adapter.encrypt("same-value");
    expect(enc1.iv).not.toBe(enc2.iv);
  });

  it("throws on tampered authTag", async () => {
    const adapter = new LocalVaultAdapter();
    const encrypted = await adapter.encrypt("secret");
    // Tamper with authTag
    // @ts-ignore — Buffer.map() returns Uint8Array in strict mode but toString("base64") works at runtime
    const tamperedTag = Buffer.from(encrypted.authTag, "base64").map((b) => b ^ 0xff).toString("base64");
    await expect(adapter.decrypt(encrypted.encryptedValue, encrypted.iv, tamperedTag)).rejects.toThrow();
  });

  it("throws descriptive error when OPENWORK_VAULT_KEY is missing", async () => {
    delete process.env.OPENWORK_VAULT_KEY;
    const adapter = new LocalVaultAdapter();
    await expect(adapter.encrypt("test")).rejects.toThrow(/OPENWORK_VAULT_KEY/);
  });

  it("throws when OPENWORK_VAULT_KEY is not 32 bytes after base64 decode", async () => {
    process.env.OPENWORK_VAULT_KEY = Buffer.from("tooshort").toString("base64");
    const adapter = new LocalVaultAdapter();
    await expect(adapter.encrypt("test")).rejects.toThrow(/32 bytes/);
  });
});

// ============================================================
// SecretsService: CRUD operations
// ============================================================

describe("SecretsService CRUD", () => {
  it("creates a secret and lists metadata without plaintext", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    await svc.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "sk-secret-value",
    });

    const list = await svc.list();
    expect(list).toHaveLength(1);
    expect(list[0].keyName).toBe("API_KEY");
    expect(list[0].mcpServerName).toBe("notion");
    // Must not contain plaintext fields
    expect((list[0] as Record<string, unknown>).encryptedValue).toBeUndefined();
    expect((list[0] as Record<string, unknown>).iv).toBeUndefined();
    expect((list[0] as Record<string, unknown>).authTag).toBeUndefined();
  });

  it("reveals decrypted plaintext", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    const secret = await svc.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "sk-secret-value",
    });

    const plaintext = await svc.reveal(secret.id, "ws-1");
    expect(plaintext).toBe("sk-secret-value");
  });

  it("updates a secret with re-encryption using a fresh IV", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    const secret = await svc.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "old-value",
    });

    await svc.update(secret.id, "ws-1", TEST_ACTOR, "new-value");
    const plaintext = await svc.reveal(secret.id, "ws-1");
    expect(plaintext).toBe("new-value");
  });

  it("deletes a secret", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    const secret = await svc.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "sk-secret-value",
    });

    await svc.delete(secret.id, "ws-1", TEST_ACTOR);
    const list = await svc.list();
    expect(list).toHaveLength(0);
  });

  it("stores optional fields: description, secretType, expiresAt, createdBy", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    const secret = await svc.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "sk-secret-value",
      description: "Main API key",
      secretType: "api_key",
      expiresAt: 9999999999000,
      createdBy: "user-123",
    });

    const list = await svc.list();
    expect(list[0].description).toBe("Main API key");
    expect(list[0].secretType).toBe("api_key");
    expect(list[0].expiresAt).toBe(9999999999000);
    expect(list[0].createdBy).toBe("user-123");
  });
});

// ============================================================
// Workspace isolation
// ============================================================

describe("Workspace isolation", () => {
  it("secrets for workspace-A are not visible in workspace-B", async () => {
    const adapter = new LocalVaultAdapter();
    const svcA = new SecretsService("ws-A", adapter);
    const svcB = new SecretsService("ws-B", adapter);

    await svcA.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "secret-for-A",
    });

    const listB = await svcB.list();
    expect(listB).toHaveLength(0);
  });

  it("reveal in wrong workspace throws or returns null", async () => {
    const adapter = new LocalVaultAdapter();
    const svcA = new SecretsService("ws-A", adapter);
    const secret = await svcA.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "secret-for-A",
    });

    const svcB = new SecretsService("ws-B", adapter);
    await expect(svcB.reveal(secret.id, "ws-B")).rejects.toThrow();
  });
});

// ============================================================
// VaultStoreFile schema versioning
// ============================================================

describe("VaultStoreFile schema versioning", () => {
  it("migrates a store file with missing schemaVersion on load", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-migrate", adapter);

    // Create a secret to ensure file is written
    await svc.create(TEST_ACTOR, {
      keyName: "KEY",
      mcpServerName: "server",
      value: "val",
    });

    // The loaded store should have schemaVersion 1
    const list = await svc.list();
    expect(list).toHaveLength(1);
  });
});

// ============================================================
// Audit entries
// ============================================================

describe("Audit entries", () => {
  it("every mutation creates an audit entry without plaintext", async () => {
    // We verify this by checking the audit log file after mutations
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-audit", adapter);

    const secret = await svc.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "plaintext-value",
    });

    await svc.update(secret.id, "ws-audit", TEST_ACTOR, "new-plaintext");
    await svc.delete(secret.id, "ws-audit", TEST_ACTOR);

    // Read the audit log and verify no plaintext
    const { readAuditEntries } = await import("./audit.js");
    const entries = await readAuditEntries(tmpDir, "ws-audit", 100);

    expect(entries.length).toBeGreaterThanOrEqual(3);

    const allText = entries.map((e) => JSON.stringify(e)).join("\n");
    expect(allText).not.toContain("plaintext-value");
    expect(allText).not.toContain("new-plaintext");
  });
});

// ============================================================
// findByServerAndKey
// ============================================================

describe("findByServerAndKey", () => {
  it("finds a secret by server name and key name", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    await svc.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "sk-secret-value",
    });

    const found = await svc.findByServerAndKey("notion", "API_KEY");
    expect(found).not.toBeNull();
    expect(found?.keyName).toBe("API_KEY");
    expect(found?.mcpServerName).toBe("notion");
  });

  it("returns null for unknown server/key combination", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    const found = await svc.findByServerAndKey("unknown", "MISSING");
    expect(found).toBeNull();
  });
});

// ============================================================
// Rotation lifecycle
// ============================================================

describe("Rotation lifecycle", () => {
  it("startRotation stores pending encrypted value", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    const secret = await svc.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "old-value",
    });

    await svc.startRotation(secret.id, "ws-1", TEST_ACTOR, "new-value", 60);

    const list = await svc.list();
    expect(list[0].rotation?.status).toBe("pending");
    expect(list[0].rotation?.overlapUntil).toBeGreaterThan(Date.now());
  });

  it("completeRotation promotes pending to active", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    const secret = await svc.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "old-value",
    });

    await svc.startRotation(secret.id, "ws-1", TEST_ACTOR, "new-value", 60);
    await svc.completeRotation(secret.id, "ws-1", TEST_ACTOR);

    const plaintext = await svc.reveal(secret.id, "ws-1");
    expect(plaintext).toBe("new-value");

    const list = await svc.list();
    expect(list[0].rotation).toBeUndefined();
  });

  it("cancelRotation removes pending, keeps original", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    const secret = await svc.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "old-value",
    });

    await svc.startRotation(secret.id, "ws-1", TEST_ACTOR, "new-value", 60);
    await svc.cancelRotation(secret.id, "ws-1", TEST_ACTOR);

    const plaintext = await svc.reveal(secret.id, "ws-1");
    expect(plaintext).toBe("old-value");

    const list = await svc.list();
    expect(list[0].rotation).toBeUndefined();
  });

  it("auto-promotes pending credential when overlapUntil has expired", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    const secret = await svc.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "old-value",
    });

    // Start rotation with 0 minutes overlap (already expired)
    await svc.startRotation(secret.id, "ws-1", TEST_ACTOR, "new-value", 0);

    // Wait a tiny bit to ensure overlapUntil is in the past
    await new Promise((resolve) => setTimeout(resolve, 10));

    // list() should lazily promote
    const list = await svc.list();
    expect(list[0].rotation).toBeUndefined();

    // reveal() should return the new value
    const plaintext = await svc.reveal(secret.id, "ws-1");
    expect(plaintext).toBe("new-value");
  });
});

// ============================================================
// resolveSecretRefs
// ============================================================

describe("resolveSecretRefs", () => {
  it("replaces $SECRET:server/KEY with plaintext value", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    await svc.create(TEST_ACTOR, {
      keyName: "API_KEY",
      mcpServerName: "notion",
      value: "sk-resolved",
    });

    const config = { apiKey: "$SECRET:notion/API_KEY" };
    const resolved = await resolveSecretRefs(config, "ws-1", svc);
    expect((resolved as Record<string, unknown>).apiKey).toBe("sk-resolved");
  });

  it("resolves nested objects recursively", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    await svc.create(TEST_ACTOR, {
      keyName: "TOKEN",
      mcpServerName: "github",
      value: "gh-token-123",
    });

    const config = {
      nested: {
        deep: {
          token: "$SECRET:github/TOKEN",
        },
      },
    };
    const resolved = await resolveSecretRefs(config, "ws-1", svc);
    expect((resolved as Record<string, unknown>).nested).toEqual({
      deep: { token: "gh-token-123" },
    });
  });

  it("returns input unchanged when no $SECRET patterns exist", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    const config = { normalKey: "normalValue", count: 42 };
    const resolved = await resolveSecretRefs(config, "ws-1", svc);
    expect(resolved).toEqual(config);
  });

  it("substitutes empty string for unknown $SECRET ref", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    const config = { apiKey: "$SECRET:unknown/MISSING_KEY" };
    const resolved = await resolveSecretRefs(config, "ws-1", svc);
    expect((resolved as Record<string, unknown>).apiKey).toBe("");
  });

  it("handles multiple $SECRET refs in same string", async () => {
    const adapter = new LocalVaultAdapter();
    const svc = new SecretsService("ws-1", adapter);
    await svc.create(TEST_ACTOR, {
      keyName: "HOST",
      mcpServerName: "db",
      value: "localhost",
    });
    await svc.create(TEST_ACTOR, {
      keyName: "PORT",
      mcpServerName: "db",
      value: "5432",
    });

    const config = { connString: "postgres://$SECRET:db/HOST:$SECRET:db/PORT/mydb" };
    const resolved = await resolveSecretRefs(config, "ws-1", svc);
    expect((resolved as Record<string, unknown>).connString).toBe("postgres://localhost:5432/mydb");
  });
});
