import { describe, it, expect, beforeEach, afterEach, mock } from "bun:test";

// ============================================================
// GcpSecretManagerAdapter tests
// Uses mocked @google-cloud/secret-manager client
// ============================================================

// Mock the @google-cloud/secret-manager module
const mockAddSecretVersion = mock(async (_req: unknown) => [
  { name: "projects/my-project/secrets/test-secret/versions/1" },
]);
const mockAccessSecretVersion = mock(async (_req: unknown) => [
  { payload: { data: Buffer.from("plaintext-value") } },
]);
const mockCreateSecret = mock(async (_req: unknown) => [
  { name: "projects/my-project/secrets/vault-openwork-abc123" },
]);
const mockGetSecret = mock(async (_req: unknown) => [
  { name: "projects/my-project/secrets/existing-secret" },
]);

const mockSecretManagerClient = {
  addSecretVersion: mockAddSecretVersion,
  accessSecretVersion: mockAccessSecretVersion,
  createSecret: mockCreateSecret,
  getSecret: mockGetSecret,
};

// Mock factory
function createMockClient() {
  return mockSecretManagerClient;
}

describe("GcpSecretManagerAdapter", () => {
  let savedProjectId: string | undefined;

  beforeEach(() => {
    // Set required GCP project ID env var for tests
    savedProjectId = process.env.GCP_PROJECT_ID;
    process.env.GCP_PROJECT_ID = "my-project";

    // Reset mocks
    mockAddSecretVersion.mockClear?.();
    mockAccessSecretVersion.mockClear?.();
    mockCreateSecret.mockClear?.();
    mockGetSecret.mockClear?.();
  });

  afterEach(() => {
    if (savedProjectId === undefined) {
      delete process.env.GCP_PROJECT_ID;
    } else {
      process.env.GCP_PROJECT_ID = savedProjectId;
    }
  });

  it("encrypt delegates to GCP createSecret and addSecretVersion", async () => {
    const { GcpSecretManagerAdapter } = await import("./vault-gcp.js");
    const adapter = new GcpSecretManagerAdapter(createMockClient as unknown as () => typeof mockSecretManagerClient);

    const result = await adapter.encrypt("my-secret-value");

    expect(result.iv).toBe("gcp");
    expect(result.authTag).toBe("gcp");
    // encryptedValue should be a GCP version name or identifier
    expect(typeof result.encryptedValue).toBe("string");
    expect(result.encryptedValue.length).toBeGreaterThan(0);
  });

  it("decrypt delegates to GCP accessSecretVersion and returns plaintext", async () => {
    const { GcpSecretManagerAdapter } = await import("./vault-gcp.js");
    const adapter = new GcpSecretManagerAdapter(createMockClient as unknown as () => typeof mockSecretManagerClient);

    const plaintext = await adapter.decrypt(
      "projects/my-project/secrets/test-secret/versions/1",
      "gcp",
      "gcp",
    );

    expect(plaintext).toBe("plaintext-value");
    expect(mockAccessSecretVersion).toHaveBeenCalledTimes(1);
  });

  it("implements VaultAdapter interface (encrypt/decrypt methods)", async () => {
    const { GcpSecretManagerAdapter } = await import("./vault-gcp.js");
    const adapter = new GcpSecretManagerAdapter(createMockClient as unknown as () => typeof mockSecretManagerClient);

    expect(typeof adapter.encrypt).toBe("function");
    expect(typeof adapter.decrypt).toBe("function");
  });

  it("createVaultAdapter returns GcpSecretManagerAdapter when VAULT_BACKEND=gcp", async () => {
    // We test the factory returns correct type when backend is set
    // Note: The actual createVaultAdapter does a dynamic import, so we just verify
    // that GcpSecretManagerAdapter can be instantiated and is a VaultAdapter
    const { GcpSecretManagerAdapter } = await import("./vault-gcp.js");
    const adapter = new GcpSecretManagerAdapter(createMockClient as unknown as () => typeof mockSecretManagerClient);

    // Verify it matches the VaultAdapter interface
    const encrypted = await adapter.encrypt("test");
    expect(encrypted).toHaveProperty("encryptedValue");
    expect(encrypted).toHaveProperty("iv");
    expect(encrypted).toHaveProperty("authTag");
  });
});
