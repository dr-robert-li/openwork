/**
 * registry-source.test.ts
 *
 * Unit tests for RegistrySource, CuratedSource, UserUploadedSource, AgentGeneratedSource,
 * and discoverAll aggregator.
 */

import { describe, it, expect, beforeEach, afterEach, mock, spyOn } from "bun:test";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

// ============================================================
// Helpers
// ============================================================

let tmpDir: string;

beforeEach(async () => {
  tmpDir = await mkdtemp(join(tmpdir(), "registry-source-test-"));
});

afterEach(async () => {
  await rm(tmpDir, { recursive: true, force: true });
});

// ============================================================
// Registry API mock helpers
// ============================================================

function makeRegistryServer(overrides: Partial<{
  id: string;
  name: string;
  description: string;
  vendor_name: string;
}> = {}) {
  return {
    id: overrides.id ?? "test-server-id",
    name: overrides.name ?? "test-server",
    description: overrides.description ?? "A test MCP server",
    vendor_name: overrides.vendor_name ?? "Test Vendor",
    packages: [{ registry: "npm", name: "test-mcp", command: "test-mcp" }],
    remotes: undefined as unknown,
    repository: { url: "https://github.com/example/test-mcp" },
    version_detail: { version: "1.0.0" },
  };
}

function makeRemoteRegistryServer(overrides: Partial<{
  name: string;
  description: string;
  remoteUrl: string;
  headers: Array<{ name: string; description: string; isSecret: boolean }>;
}> = {}) {
  return {
    id: "remote-server-id",
    name: overrides.name ?? "remote-server",
    description: overrides.description ?? "A remote MCP server",
    vendor_name: "Remote Vendor",
    packages: undefined as unknown,
    remotes: [{
      url: overrides.remoteUrl ?? "https://mcp.example.com/mcp",
      headers: overrides.headers ?? [{ name: "Authorization", description: "API key", isSecret: true }],
    }],
    repository: { url: "https://github.com/example/remote-mcp" },
    version_detail: { version: "2.0.0" },
  };
}

function mockFetchSuccess(servers: unknown[]) {
  const response = {
    servers,
    total: servers.length,
    next: null,
  };
  globalThis.fetch = mock(() =>
    Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve(response),
    } as Response)
  );
}

function mockFetchError() {
  globalThis.fetch = mock(() => Promise.reject(new Error("Network error")));
}

function mockFetch429() {
  globalThis.fetch = mock(() =>
    Promise.resolve({
      ok: false,
      status: 429,
      json: () => Promise.resolve({ error: "rate limited" }),
    } as Response)
  );
}

// ============================================================
// Tests
// ============================================================

describe("RegistrySource", () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("maps local server entry to McpDiscoveryEntry with trustTier 'registry'", async () => {
    const { RegistrySource } = await import("./registry-source.js");
    const server = makeRegistryServer({ description: "A server for testing purposes" });
    mockFetchSuccess([server]);

    const src = new RegistrySource();
    const entries = await src.discover();

    expect(entries.length).toBe(1);
    const entry = entries[0];
    expect(entry.trustTier).toBe("registry");
    expect(entry.source).toBe("registry");
    expect(entry.name).toBe("test-server");
    expect(entry.description).toBe("A server for testing purposes");
    expect(entry.transportType).toBe("local");
    expect(entry.requiresAuth).toBe(false);
  });

  it("maps remote server entry with headers to McpDiscoveryEntry with requiresAuth true", async () => {
    const { RegistrySource } = await import("./registry-source.js");
    const server = makeRemoteRegistryServer({
      headers: [{ name: "Authorization", description: "Bearer token", isSecret: true }],
    });
    mockFetchSuccess([server]);

    const src = new RegistrySource();
    const entries = await src.discover();

    expect(entries.length).toBe(1);
    const entry = entries[0];
    expect(entry.transportType).toBe("remote");
    expect(entry.requiresAuth).toBe(true);
    expect(entry.requiredHeaders).toBeDefined();
    expect(entry.requiredHeaders?.[0].name).toBe("Authorization");
    expect(entry.requiredHeaders?.[0].isSecret).toBe(true);
    expect(entry.remoteUrl).toBe("https://mcp.example.com/mcp");
  });

  it("does NOT truncate long descriptions", async () => {
    const { RegistrySource } = await import("./registry-source.js");
    const longDescription = "A".repeat(500);
    const server = makeRegistryServer({ description: longDescription });
    mockFetchSuccess([server]);

    const src = new RegistrySource();
    const entries = await src.discover();

    expect(entries[0].description).toBe(longDescription);
    expect(entries[0].description.length).toBe(500);
  });

  it("caches results: second call within TTL does NOT make outbound fetch", async () => {
    const { RegistrySource } = await import("./registry-source.js");
    mockFetchSuccess([makeRegistryServer()]);

    const src = new RegistrySource();
    await src.discover("test");
    await src.discover("test");

    // fetch was called exactly once
    expect((globalThis.fetch as ReturnType<typeof mock>).mock.calls.length).toBe(1);
  });

  it("serves stale cache on network error (degraded mode)", async () => {
    const { RegistrySource } = await import("./registry-source.js");
    const server = makeRegistryServer();
    mockFetchSuccess([server]);

    const src = new RegistrySource();
    // First call succeeds and caches
    const first = await src.discover();
    expect(first.length).toBe(1);

    // Force cache expiry
    src["_forceExpireCache"]("__all__");

    // Network fails on second call
    mockFetchError();
    const second = await src.discover();

    // Should serve stale data
    expect(second.length).toBe(1);
    expect(second[0].name).toBe("test-server");
  });

  it("caches empty result for 60 seconds on 429 response", async () => {
    const { RegistrySource } = await import("./registry-source.js");
    mockFetch429();

    const src = new RegistrySource();
    const entries = await src.discover();
    expect(entries).toEqual([]);

    // Second call should use cache (fetch still returns 429 but shouldn't be called again)
    const fetchCallsBefore = (globalThis.fetch as ReturnType<typeof mock>).mock.calls.length;
    const second = await src.discover();
    expect(second).toEqual([]);
    // fetch was NOT called again (served from backoff cache)
    expect((globalThis.fetch as ReturnType<typeof mock>).mock.calls.length).toBe(fetchCallsBefore);
  });

  it("filters by query string (case-insensitive)", async () => {
    const { RegistrySource } = await import("./registry-source.js");
    mockFetchSuccess([
      makeRegistryServer({ name: "notion-mcp" }),
      makeRegistryServer({ id: "other", name: "github-mcp" }),
    ]);

    const src = new RegistrySource();
    // First populate cache with all results
    await src.discover("");
    // Then filter — should still use cache but filter locally
    mockFetchSuccess([]); // If it makes a new fetch, it'd return empty
    const entries = await src.discover("notion");
    // Should return only notion (from cache, not making a new fetch)
    expect(entries.some((e) => e.name.toLowerCase().includes("notion"))).toBe(true);
  });
});

describe("CuratedSource", () => {
  it("returns all MCP_QUICK_CONNECT entries with trustTier 'official'", async () => {
    const { CuratedSource } = await import("./registry-source.js");
    const src = new CuratedSource();
    const entries = await src.discover();

    expect(entries.length).toBeGreaterThan(6);
    for (const entry of entries) {
      expect(entry.trustTier).toBe("official");
      expect(entry.source).toBe("curated");
    }
  });

  it("filters by query (case-insensitive name/description match)", async () => {
    const { CuratedSource } = await import("./registry-source.js");
    const src = new CuratedSource();
    const entries = await src.discover("notion");

    expect(entries.length).toBeGreaterThan(0);
    expect(entries.every((e) => e.name.toLowerCase().includes("notion") || e.description.toLowerCase().includes("notion"))).toBe(true);
  });

  it("returns empty array when query matches nothing", async () => {
    const { CuratedSource } = await import("./registry-source.js");
    const src = new CuratedSource();
    const entries = await src.discover("zzznomatchxxx");
    expect(entries).toEqual([]);
  });

  it("returns all entries when query is empty string", async () => {
    const { CuratedSource } = await import("./registry-source.js");
    const src = new CuratedSource();
    const all = await src.discover("");
    const empty = await src.discover();
    expect(all.length).toBe(empty.length);
  });
});

describe("UserUploadedSource", () => {
  it("returns entries from user-mcp-catalog.json with trustTier 'user'", async () => {
    const { UserUploadedSource } = await import("./registry-source.js");
    const catalog = [
      {
        id: "my-server",
        name: "My Custom Server",
        description: "A custom server I uploaded",
        transportType: "remote",
        remoteUrl: "https://my.server.com/mcp",
        requiresAuth: false,
      },
    ];
    await writeFile(join(tmpDir, "user-mcp-catalog.json"), JSON.stringify(catalog));

    const src = new UserUploadedSource(tmpDir);
    const entries = await src.discover();

    expect(entries.length).toBe(1);
    expect(entries[0].trustTier).toBe("user");
    expect(entries[0].source).toBe("user");
    expect(entries[0].name).toBe("My Custom Server");
  });

  it("returns [] when user-mcp-catalog.json is missing", async () => {
    const { UserUploadedSource } = await import("./registry-source.js");
    const src = new UserUploadedSource(tmpDir);
    const entries = await src.discover();
    expect(entries).toEqual([]);
  });
});

describe("AgentGeneratedSource", () => {
  it("returns entries from agent-mcp-servers.json with trustTier 'agent'", async () => {
    const { AgentGeneratedSource } = await import("./registry-source.js");
    const servers = [
      {
        id: "agent-gen-1",
        name: "Agent Generated Server",
        description: "Discovered by the agent",
        transportType: "local",
        localCommand: ["node", "server.js"],
        requiresAuth: false,
      },
    ];
    await writeFile(join(tmpDir, "agent-mcp-servers.json"), JSON.stringify(servers));

    const src = new AgentGeneratedSource(tmpDir);
    const entries = await src.discover();

    expect(entries.length).toBe(1);
    expect(entries[0].trustTier).toBe("agent");
    expect(entries[0].source).toBe("agent");
  });

  it("returns [] when agent-mcp-servers.json is missing", async () => {
    const { AgentGeneratedSource } = await import("./registry-source.js");
    const src = new AgentGeneratedSource(tmpDir);
    const entries = await src.discover();
    expect(entries).toEqual([]);
  });
});

describe("discoverAll", () => {
  let originalFetch: typeof globalThis.fetch;

  beforeEach(() => {
    originalFetch = globalThis.fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("merges curated and registry sources", async () => {
    const { discoverAll } = await import("./registry-source.js");
    mockFetchSuccess([makeRegistryServer({ name: "some-registry-tool" })]);

    const entries = await discoverAll("", "all", tmpDir, tmpDir);
    expect(entries.some((e) => e.source === "curated")).toBe(true);
    expect(entries.some((e) => e.source === "registry")).toBe(true);
  });

  it("deduplicates: curated 'Notion' suppresses registry 'notion'", async () => {
    const { discoverAll } = await import("./registry-source.js");
    // Registry returns a "notion" server
    mockFetchSuccess([makeRegistryServer({ name: "notion", description: "Registry notion" })]);

    const entries = await discoverAll("", "all", tmpDir, tmpDir);
    const notionEntries = entries.filter((e) => e.name.toLowerCase() === "notion");

    // Should only have one — the curated one (official wins)
    expect(notionEntries.length).toBe(1);
    expect(notionEntries[0].trustTier).toBe("official");
    expect(notionEntries[0].source).toBe("curated");
  });

  it("annotates installedAs from listMcp", async () => {
    const { discoverAll } = await import("./registry-source.js");
    mockFetchSuccess([]);

    // Create an opencode.json with a Notion MCP installed
    await mkdir(join(tmpDir, ".opencode"), { recursive: true });
    const opencodeConfig = {
      mcp: {
        "notion-work": {
          type: "remote",
          url: "https://mcp.notion.com/mcp",
        },
      },
    };
    await writeFile(join(tmpDir, "opencode.json"), JSON.stringify(opencodeConfig));

    const entries = await discoverAll("", "all", tmpDir, tmpDir);
    const notion = entries.find((e) => e.name === "Notion");
    expect(notion).toBeDefined();
    expect(notion?.installedAs).toBe("notion-work");
  });

  it("source filter 'official' returns only curated entries", async () => {
    const { discoverAll } = await import("./registry-source.js");
    mockFetchSuccess([makeRegistryServer({ name: "some-tool" })]);

    const entries = await discoverAll("", "official", tmpDir, tmpDir);
    expect(entries.every((e) => e.source === "curated")).toBe(true);
    expect(entries.every((e) => e.trustTier === "official")).toBe(true);
  });

  it("source filter 'registry' returns only registry entries", async () => {
    const { discoverAll } = await import("./registry-source.js");
    mockFetchSuccess([makeRegistryServer({ name: "some-tool" })]);

    const entries = await discoverAll("", "registry", tmpDir, tmpDir);
    expect(entries.every((e) => e.source === "registry")).toBe(true);
  });

  it("McpDiscoveryEntry has all required fields", async () => {
    const { discoverAll } = await import("./registry-source.js");
    mockFetchSuccess([]);

    const entries = await discoverAll("", "official", tmpDir, tmpDir);
    expect(entries.length).toBeGreaterThan(0);

    const entry = entries[0];
    expect(typeof entry.id).toBe("string");
    expect(typeof entry.name).toBe("string");
    expect(typeof entry.description).toBe("string");
    expect(typeof entry.trustTier).toBe("string");
    expect(typeof entry.source).toBe("string");
    expect(typeof entry.transportType).toBe("string");
    expect(typeof entry.requiresAuth).toBe("boolean");
  });
});
