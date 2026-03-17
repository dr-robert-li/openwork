# Testing Patterns

**Analysis Date:** 2026-03-17

## Test Framework

**Runner:**
- Bun's built-in test runner (for server/backend)
  - Import: `import { describe, expect, test } from "bun:test"`
  - Config: No dedicated config file; uses Bun defaults

- Node.js assertion module (for utilities)
  - Import: `import assert from "node:assert/strict"`
  - Used in test utilities: `assert.ok()`, `assert.equal()`

**Assertion Library:**
- Bun's native `expect()` — Jest-like API
  - Example: `expect(created.id).toBeDefined()`, `expect(value).toBe(expected)`
  - Also supports: `.toEqual()`, `.toBeGreaterThan()`, `.toThrow()`, `.toMatch()`

- Node.js strict assertion: `import assert from "node:assert/strict"`
  - Example: `assert.ok(condition)`, `assert.equal(actual, expected)`

**Run Commands:**
```bash
bun test                    # Run all test files in packages/server
bun test -- --watch         # Watch mode (not verified, check Bun docs)
npm run test               # Workspace-level (varies by package)
npm run test:health        # App package health check script
npm run test:sessions      # App package session tests
npm run test:refactor      # App package: typecheck + health + sessions
npm run test:e2e           # App package: full e2e suite
npm run test:orchestrator  # Orchestrator router tests
```

## Test File Organization

**Location:**
- Co-located with source files in same directory
- Pattern: `module.test.ts` or `module.e2e.test.ts` in same folder as `module.ts`
- Examples:
  - `packages/server/src/file-sessions.test.ts` alongside `file-sessions.ts`
  - `packages/server/src/utils.test.ts` alongside `utils.ts`
  - `packages/server/src/validators.test.ts` alongside `validators.ts`
  - `packages/server/src/server.normalizeWorkspaceRelativePath.test.ts` for specific method tests

**Naming:**
- Unit tests: `*.test.ts`
- E2E/integration tests: `*.e2e.test.ts`
- Test utilities: `_util.mjs` (shared test helpers, prefixed with underscore)

**Structure:**
```
packages/server/src/
├── utils.ts
├── utils.test.ts          # Unit tests for utils
├── server.ts
├── server.normalizeWorkspaceRelativePath.test.ts  # Specific method tests
└── mcp.remote-connect.e2e.test.ts                 # E2E tests
```

## Test Structure

**Suite Organization:**
```typescript
import { describe, expect, test } from "bun:test";
import { FileSessionStore } from "./file-sessions.js";

describe("FileSessionStore", () => {
  test("creates, renews, and closes sessions", () => {
    // Arrange
    const store = new FileSessionStore({ maxSessions: 10 });

    // Act
    const created = store.create({
      workspaceId: "ws_1",
      workspaceRoot: "/tmp/ws",
      actorTokenHash: "tok_1",
      actorScope: "collaborator",
      canWrite: true,
      ttlMs: 60_000,
    });

    // Assert
    const fetched = store.get(created.id);
    expect(fetched?.workspaceId).toBe("ws_1");
    expect(fetched?.canWrite).toBe(true);
  });

  test("records and paginates workspace events", () => {
    const store = new FileSessionStore({ maxEventsPerWorkspace: 5 });

    store.recordWorkspaceEvent({ workspaceId: "ws_1", type: "write", path: "notes/a.md", revision: "1" });
    store.recordWorkspaceEvent({ workspaceId: "ws_1", type: "mkdir", path: "notes" });

    const fromStart = store.listWorkspaceEvents("ws_1", 0);
    expect(fromStart.items.length).toBe(3);
  });
});
```

**Patterns:**
- Arrange-Act-Assert structure (implicit, not labeled)
- One logical assertion per test (may have multiple `expect()` calls for related assertions)
- Descriptive test names: "should X when Y" or "creates and manages X correctly"
- No setup/teardown hooks visible (no `beforeEach`, `afterEach`) — tests are isolated

## Mocking

**Framework:** No external mocking library detected
- Uses simple object factories for test data
- Spies/mocks created manually using `.mock()` from Bun if needed
- Not extensively used in visible test files

**Patterns:**
```typescript
// Test data factory pattern
const testConfig = {
  maxSessions: 10,
  maxEventsPerWorkspace: 5,
};

// Direct instantiation with test values
const store = new FileSessionStore(testConfig);

// Manual "mock" by creating test doubles
const createMockWorkspace = () => ({
  workspaceId: "ws_1",
  workspaceRoot: "/tmp/ws",
  actorTokenHash: "tok_1",
});
```

**What to Mock:**
- External APIs: Mock responses before passing to functions under test
- File system: Use temporary directories or in-memory mocks if available
- Network calls: Spy on fetch or http calls if testing retry logic

**What NOT to Mock:**
- Core business logic classes (instantiate real objects)
- Data transformations (test with real data structures)
- Validation functions (test with actual inputs)

## Fixtures and Factories

**Test Data:**
```typescript
// From utils.test.ts — direct inline test data
test("returns a non-empty string", () => {
  const id = shortId();
  expect(id.length).toBeGreaterThan(0);
});

// Parameterized test data
test("splits comma-separated values", () => {
  expect(parseList("a,b,c")).toEqual(["a", "b", "c"]);
  expect(parseList(" a , b , c ")).toEqual(["a", "b", "c"]);
  expect(parseList("a,,b,")).toEqual(["a", "b"]);
});

// Factory pattern for complex objects
const createMockFileSession = (overrides = {}) => ({
  workspaceId: "ws_1",
  workspaceRoot: "/tmp/ws",
  ttlMs: 60_000,
  ...overrides,
});
```

**Location:**
- Inline within test files (no shared fixtures directory found)
- Reusable factories at top of file or in `_util.mjs` helpers
- Test data often passed as constructor args directly

**From App Package (`packages/app/scripts/_util.mjs`):**
```javascript
export function makeClient({ baseUrl, directory }) {
  return createOpencodeClient({
    baseUrl,
    directory,
    responseStyle: "data",
    throwOnError: true,
  });
}

export async function spawnOpencodeServe({
  directory,
  hostname = "127.0.0.1",
  port,
  corsOrigins = [],
}) {
  const cwd = realpathSync(directory);
  const args = ["serve", "--hostname", hostname, "--port", String(port)];
  // ... setup and return server object
}
```

## Coverage

**Requirements:** No explicit coverage target or enforcement configured

**View Coverage:**
```bash
# Bun's test runner supports coverage reporting via flag
bun test --coverage          # Generate coverage report (if supported)
# Or check Bun documentation for coverage output
```

## Test Types

**Unit Tests:**
- Scope: Single module/function in isolation
- Approach: Test function behavior with various inputs
- Examples:
  - `utils.test.ts`: Tests `hashToken()`, `shortId()`, `parseList()`, `ensureDir()`, `exists()`
  - `validators.test.ts`: Tests individual validation functions

- Pattern:
  ```typescript
  describe("hashToken", () => {
    test("returns consistent hash for same input", () => {
      const a = hashToken("my-secret-token");
      const b = hashToken("my-secret-token");
      expect(a).toBe(b);
    });

    test("returns different hashes for different inputs", () => {
      const a = hashToken("token-a");
      const b = hashToken("token-b");
      expect(a).not.toBe(b);
    });
  });
  ```

**Integration Tests:**
- Scope: Multiple modules working together
- Approach: Test real objects interacting
- Examples:
  - `file-sessions.test.ts`: Tests `FileSessionStore` creating, renewing, and closing sessions
  - Server database operations with actual file system

- Pattern:
  ```typescript
  describe("FileSessionStore", () => {
    test("creates, renews, and closes sessions", () => {
      const store = new FileSessionStore({ maxSessions: 10 });
      const created = store.create({ ... });
      const fetched = store.get(created.id);
      expect(fetched).toBeDefined();

      const renewed = store.renew(created.id, 120_000);
      expect(renewed?.expiresAt).toBeGreaterThan(created.expiresAt);
    });
  });
  ```

**E2E Tests:**
- Framework: Custom test scripts in `packages/app/scripts/` using Node.js + Bun
- Approach: Spawn actual OpenCode server, run client against it, verify behavior
- Examples:
  - `health.mjs`: Starts OpenCode server, waits for health endpoint, verifies response
  - `sessions.mjs`: Creates sessions, verifies session state changes
  - `fs-engine.mjs`: Tests file system operations through OpenCode API

- Pattern (from `health.mjs`):
  ```javascript
  const port = await findFreePort();
  const server = await spawnOpencodeServe({ directory, port });

  try {
    const client = makeClient({ baseUrl: server.baseUrl, directory: server.cwd });
    const health = await waitForHealthy(client);
    console.log(JSON.stringify({ ok: true, baseUrl: server.baseUrl, health }));
  } catch (e) {
    console.error(JSON.stringify({ ok: false, error: e.message, stderr: server.getStderr() }));
    process.exitCode = 1;
  } finally {
    await server.close();
  }
  ```

## Common Patterns

**Async Testing:**
```typescript
// Using async/await in test
test("handles async operations", async () => {
  const result = await someAsyncFunction();
  expect(result).toBeDefined();
});

// Using Promise in test
test("handles promises", () => {
  return somePromise().then(result => {
    expect(result).toBe(expected);
  });
});
```

**Error Testing:**
```typescript
// Testing that function throws
test("throws on invalid input", () => {
  expect(() => validateName("")).toThrow();
  expect(() => validateName("foo/bar")).toThrow("invalid character");
});

// Testing error recovery (with safe utilities)
test("returns fallback on error", async () => {
  const result = await safeAsync(() => failingFunction(), defaultValue);
  expect(result).toBe(defaultValue);
});

// Testing error properties
test("error includes context", () => {
  try {
    riskyOperation();
  } catch (e) {
    expect(e.message).toContain("expected substring");
    expect(e.code).toBe("ENOENT");
  }
});
```

**Testing with Real File System:**
```typescript
import { tmpdir } from "node:os";
import { join } from "node:path";

test("creates nested directory and reports it exists", async () => {
  const dir = join(tmpdir(), `openwork-test-${Date.now()}`);
  const nested = join(dir, "a", "b", "c");

  expect(await exists(nested)).toBe(false);
  await ensureDir(nested);
  expect(await exists(nested)).toBe(true);
  // Cleanup not shown, but should be in afterEach if repeated
});
```

**Uniqueness Testing:**
```typescript
// Testing randomness/uniqueness
test("returns unique values", () => {
  const ids = new Set(Array.from({ length: 100 }, () => shortId()));
  expect(ids.size).toBe(100);  // All unique
});
```

**Parameterized Testing:**
```typescript
// Multiple assertions in one test (simple parameterization)
test("validates various formats correctly", () => {
  expect(parseList("a,b,c")).toEqual(["a", "b", "c"]);
  expect(parseList(" a , b , c ")).toEqual(["a", "b", "c"]);
  expect(parseList("a,,b,")).toEqual(["a", "b"]);
  expect(parseList(undefined)).toEqual([]);
});
```

## Health Check & E2E Test Scripts

**Purpose:**
- `health.mjs`: Verifies OpenCode server is running and healthy
- `sessions.mjs`: Tests session management through API
- `e2e.mjs`: Runs full end-to-end workflow
- `mention-send.mjs`: Tests mention/citation features
- `permissions.mjs`: Tests permission system

**Pattern (shared in `_util.mjs`):**
```javascript
// Spawn server
const server = await spawnOpencodeServe({ directory, port });

// Make client
const client = makeClient({ baseUrl: server.baseUrl, directory: server.cwd });

// Run test operations
const result = await client.someOperation();

// Assert
assert.ok(result.success);

// Cleanup
await server.close();
```

**Exit Codes:**
- `0` = success
- `1` = failure (set via `process.exitCode = 1`)

**Output Format:**
- JSON on success: `{ ok: true, baseUrl, directory, result }`
- JSON on error: `{ ok: false, error, stderr }`
- Can be parsed by orchestrator/CI pipeline

---

*Testing analysis: 2026-03-17*
