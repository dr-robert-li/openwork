---
phase: 01-secrets-vault
plan: "04"
subsystem: server/mcp
tags: [vault, mcp, secret-resolution, gap-closure]
dependency_graph:
  requires: [01-01, 01-02, 01-03]
  provides: [VAULT-11-closed]
  affects: [packages/server/src/server.ts, packages/server/src/mcp.ts]
tech_stack:
  added: []
  patterns: [tdd-red-green, secrets-injection-at-spawn-time]
key_files:
  created:
    - packages/server/src/mcp.test.ts
  modified:
    - packages/server/src/server.ts
decisions:
  - "GET /mcp uses listMcpResolved; POST/DELETE /mcp keep listMcp — UI mutation responses return raw config (with $SECRET refs visible) so the UI can display metadata correctly; only the agent spawn path needs resolution"
  - "getSecretsService() helper reused from vault section of server.ts — consistent service caching pattern, avoids duplicate cache"
metrics:
  duration: 2min
  completed: "2026-03-19T02:27:50Z"
  tasks: 1
  files: 2
---

# Phase 1 Plan 4: Wire listMcpResolved into MCP Endpoint Summary

**One-liner:** Wired the orphaned `listMcpResolved()` function into the `GET /workspace/:id/mcp` endpoint so agents receive resolved credential values instead of raw `$SECRET:server/key` strings.

---

## What Was Built

VAULT-11 gap closure: the entire encryption/resolution machinery was already built (in Plans 01–03) but was bypassed at the delivery point. The `GET /workspace/:id/mcp` endpoint was calling plain `listMcp()` directly, causing agents to receive unexpanded `$SECRET:server/key` references.

### Changes Made

**packages/server/src/server.ts** (3 lines changed):
- Added `listMcpResolved` to the import from `./mcp.js` (line 8)
- Replaced `listMcp(workspace.path)` with `listMcpResolved(workspace.path, workspace.id, service)` in the GET handler (lines 3260-3261)
- Added `const service = await getSecretsService(workspace.id)` before the call

**packages/server/src/mcp.test.ts** (new file, 157 lines):
- 3 tests covering `listMcpResolved()` behavior via TDD RED→GREEN cycle
- Test 1: `$SECRET:server/key` references resolve to stored plaintext values
- Test 2: plain env values pass through unchanged
- Test 3: mixed env (some `$SECRET`, some plain) resolves correctly

---

## Key Links

| From | To | Via | Status |
|------|----|-----|--------|
| server.ts GET /mcp | mcp.ts listMcpResolved() | import and call | WIRED |
| mcp.ts listMcpResolved() | vault.ts resolveSecretRefs() | dynamic import inside function | WIRED |

---

## Test Results

```
bun test --testPathPattern mcp.test
3 pass, 0 fail (3 tests)

bun test --testPathPattern vault
50 pass, 0 fail (50 tests across 3 files)
```

---

## Decisions Made

1. **GET only, not POST/DELETE**: The POST `/workspace/:id/mcp` (after addMcp) and DELETE `/workspace/:id/mcp/:name` (after removeMcp) endpoints continue to call plain `listMcp()` — they return config metadata to the human client UI after mutations. The UI needs to see the raw `$SECRET:server/key` references (so users can verify the wiring), not resolved plaintext values. Only the GET endpoint is consumed by the agent spawner and needs resolution.

2. **Reuse existing `getSecretsService` helper**: The helper was already defined in the vault section of server.ts with a per-workspace cache. Using it from the MCP GET handler follows the established pattern and avoids duplicate service instantiation.

---

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] Wrong argument order in test's `service.create()` call**
- **Found during:** Task 1 (TDD RED phase run)
- **Issue:** `SecretsService.create()` takes `actor` as the first argument and `options` as the second. Test initially had them reversed, causing `options.value` to be `undefined` and failing with `ERR_INVALID_ARG_TYPE`.
- **Fix:** Corrected argument order to `service.create(TEST_ACTOR, { mcpServerName, keyName, value })`.
- **Files modified:** `packages/server/src/mcp.test.ts`
- **Commit:** 1e8c6a97 (included in RED commit)

---

## Self-Check: PASSED

- packages/server/src/mcp.test.ts: FOUND
- packages/server/src/server.ts: FOUND
- Commit 1e8c6a97 (test): FOUND
- Commit 854b6ed6 (feat): FOUND
