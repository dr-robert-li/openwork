---
phase: 02-mcp-discovery
plan: "01"
subsystem: mcp-discovery
tags: [mcp, discovery, registry, caching, tdd]
dependency_graph:
  requires:
    - packages/server/src/mcp.ts (listMcp for installedAs annotation)
    - packages/app/src/app/constants.ts (MCP_QUICK_CONNECT curated list)
  provides:
    - packages/server/src/registry-source.ts (DiscoverySource abstraction, all four sources, discoverAll aggregator)
    - packages/server/src/server.ts (GET /workspace/:id/mcp/discover route)
    - packages/app/src/app/lib/openwork-server.ts (discoverMcp client method)
  affects:
    - packages/app/src/app/types.ts (adds McpDiscoveryEntry, TrustTier, DiscoveryTransport)
    - packages/app/src/app/constants.ts (extends McpDirectoryInfo, expands curated list to 13 entries)
tech_stack:
  added: []
  patterns:
    - DiscoverySource interface with discover(query?) contract
    - In-memory TTL cache with stale-on-error degraded mode
    - Promise.allSettled for parallel multi-source aggregation
    - Curated-wins dedup by case-insensitive name matching
key_files:
  created:
    - packages/server/src/registry-source.ts
    - packages/server/src/registry-source.test.ts
    - packages/server/src/mcp-discovery.test.ts
  modified:
    - packages/server/src/server.ts
    - packages/app/src/app/lib/openwork-server.ts
    - packages/app/src/app/types.ts
    - packages/app/src/app/constants.ts
decisions:
  - "Server-side curated list mirrors constants.ts — both maintained independently to avoid cross-package import"
  - "RegistrySource fetches all results without server-side search to maximize cache hit rate; query filtering applied locally"
  - "discoverMcp() added as flat method on client object (not grouped into namespace) to match existing API surface pattern"
  - "dataDir derived from OPENWORK_DATA_DIR env or ~/.openwork default, not from workspace object (WorkspaceInfo has no dataDir field)"
metrics:
  duration: "5min"
  completed: "2026-03-19"
  tasks_completed: 2
  files_changed: 7
---

# Phase 2 Plan 01: MCP Discovery Backend Summary

**One-liner:** Four-source MCP discovery with RegistrySource TTL-cached proxy, CuratedSource (13 official servers), UserUploadedSource, AgentGeneratedSource, and unified /mcp/discover endpoint with dedup and install annotation.

## What Was Built

### Task 1: RegistrySource module with types, four-source abstraction, caching, and tests

Created `packages/server/src/registry-source.ts` with:

- **`DiscoverySource` interface**: `discover(query?: string): Promise<McpDiscoveryEntry[]>`
- **`RegistrySource`**: Proxies `registry.modelcontextprotocol.io/v0.1/servers` with 15-min in-memory TTL cache. Serves stale data on network failure (degraded mode). 429 responses trigger 60-second empty-cache backoff. 10-second fetch timeout.
- **`CuratedSource`**: Maps the 13-entry curated list to `McpDiscoveryEntry` with `trustTier: "official"`.
- **`UserUploadedSource`**: Reads `{dataDir}/user-mcp-catalog.json`, returns `[]` if absent.
- **`AgentGeneratedSource`**: Reads `{dataDir}/agent-mcp-servers.json`, returns `[]` if absent (stub for Phase 4).
- **`discoverAll()`**: Runs all four sources with `Promise.allSettled`, deduplicates (curated name wins over registry), annotates `installedAs` via `listMcp()`, applies source filter.

Shared types added to `packages/app/src/app/types.ts`:
- `TrustTier = "official" | "registry" | "user" | "agent"`
- `DiscoveryTransport = "remote" | "local" | "both"`
- `McpDiscoveryEntry` with 17 fields

Expanded `MCP_QUICK_CONNECT` in `constants.ts` from 6 to 13 entries (added GitHub, Slack, Figma, Brave Search, PostgreSQL, Filesystem, Fetch) — all with `trustTier: "official"`, `iconUrl`, and `tags`.

**Tests:** 21 unit tests, all passing.

### Task 2: GET /mcp/discover endpoint and integration tests

Added to `packages/server/src/server.ts`:

```
GET /workspace/:id/mcp/discover
  ?search=   — filter query (applied across all sources)
  ?source=   — filter: all | official | registry | user | agent
  ?noCache=1 — bypass TTL cache (for dev)
```

Route uses dynamic import of `registry-source.js`, derives `dataDir` from `OPENWORK_DATA_DIR` env or `~/.openwork`.

Added `discoverMcp()` to `createOpenworkServerClient` in `openwork-server.ts` — returns `{ items: McpDiscoveryEntry[] }`.

**Tests:** 9 integration tests, all passing. Full server suite: 134/134 pass.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 2 - Architecture] Server package cannot import app package**

- **Found during:** Task 1
- **Issue:** The plan suggested `CuratedSource` import from `packages/app/src/app/constants.ts`. The server package has no dependency on the app package (server `package.json` has only `jsonc-parser`, `minimatch`, `yaml`).
- **Fix:** Duplicated the curated server list as `CURATED_SERVERS` constant in `registry-source.ts`. Both `constants.ts` and `registry-source.ts` are maintained in sync independently. Added a code comment noting the duplication.
- **Files modified:** `packages/server/src/registry-source.ts`

**2. [Rule 2 - Missing field] WorkspaceInfo has no dataDir field**

- **Found during:** Task 2
- **Issue:** The plan referenced `workspace.dataDir` but `WorkspaceInfo` interface has no such field.
- **Fix:** Derived `dataDir` from `process.env.OPENWORK_DATA_DIR || join(homedir(), ".openwork")` — consistent with how other server modules (e.g., opencode-router config) handle data dirs.
- **Files modified:** `packages/server/src/server.ts`

**3. [Rule 2 - API naming] `discovery.list()` vs `discoverMcp()`**

- **Found during:** Task 2 implementation
- **Issue:** The plan specified a `discovery` namespace with `discovery.list()`. The existing client uses a flat method surface (no namespaces — all methods at top level like `listSecrets`, `createSecret`, `testVaultConnection`).
- **Fix:** Used `discoverMcp()` as a flat method, consistent with the existing pattern.
- **Files modified:** `packages/app/src/app/lib/openwork-server.ts`

## Self-Check: PASSED

All created files verified present on disk. All 4 task commits verified in git log.
