---
phase: 01-secrets-vault
plan: 02
subsystem: ui, api
tags: [solidjs, vault, secrets, mcp, tailwind, lucide, i18n, role-based-access]

# Dependency graph
requires:
  - phase: 01-secrets-vault/01-01
    provides: SecretsService (AES-256-GCM), resolveSecretRefs, createVaultAdapter, vault.ts types

provides:
  - Eight vault REST endpoints in server.ts (list, create, update, delete, reveal, rotate, test, audit)
  - Role-based scope enforcement: viewer=403, collaborator=restricted reveal/update, owner=full access
  - $SECRET:server/key auto-wiring into MCP config env vars on secret creation via GUI
  - resolveSecretRefs() wired into mcp.ts MCP spawn path
  - VaultProvider + useVault() SolidJS context with reactive store
  - VaultPage: flat searchable table with sortable columns, inline add row, eye icon masking
  - SecretRow component with ephemeral reveal, per-secret inline audit history via expand chevron
  - BulkPasteModal parsing .env/CSV/TSV/JSON with preview table
  - Vault nav entry with expiring-secrets badge count (hidden for viewers)
  - vault-api.test.ts: 21 HTTP-level scope enforcement tests
  - 36 i18n keys under vault.* namespace in en.ts

affects: [02-mcp-discovery, 03-knowledge-graph, 04-openapi-generation]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - SecretsService instance cached per workspace ID (Map<string, SecretsService>) to avoid repeated file reads
    - Vault endpoints follow requireClientScope() + resolveWorkspace() guard pattern from server.ts
    - Ephemeral reveal: plaintext returned from API but never stored in SolidJS state; reset on component cleanup
    - $SECRET auto-wiring: POST /vault endpoint reads MCP server config, adds env var reference immediately after create
    - Per-secret audit via GET /vault/audit?secretId=X — server-side filtered, never includes plaintext
    - scopeForToken() legacy fallback: if config.token matches the token, returns "collaborator" — tests must NOT set config.token to owner token

key-files:
  created:
    - packages/server/src/vault-api.test.ts
    - packages/app/src/app/context/vault.tsx
    - packages/app/src/app/components/secret-row.tsx
    - packages/app/src/app/components/bulk-paste-modal.tsx
    - packages/app/src/app/pages/vault.tsx
  modified:
    - packages/server/src/server.ts
    - packages/server/src/mcp.ts
    - packages/app/src/app/lib/openwork-server.ts
    - packages/app/src/app/types.ts
    - packages/app/src/i18n/locales/en.ts
    - packages/app/src/app/pages/dashboard.tsx

key-decisions:
  - "Flat searchable table (spreadsheet-style) for vault UI, not grouped by server or card layout — user decision from CONTEXT.md"
  - "Inline add row via '+' button, tab through fields, Enter to save — no modal for single-secret creation"
  - "Ephemeral reveal: eye icon calls /reveal endpoint, value held in createSignal(), cleared on onCleanup — never persisted in store"
  - "Per-secret audit history: expand chevron per row calls GET /vault/audit?secretId=X, cached in local Map signal"
  - "$SECRET auto-wiring: server-side on POST /vault, reads MCP config and injects env ref — GUI user never edits config files"
  - "SecretsService instance cache per workspace ID in server.ts to avoid rebuilding on every request"
  - "vault-api.test.ts: must NOT set config.token to owner token — scopeForToken() legacy fallback would downgrade owner to collaborator"

patterns-established:
  - "Ephemeral-reveal pattern: sensitive data returned from endpoint, held in local signal, never in reactive store, cleared on cleanup"
  - "Vault scope guard: requireClientScope(ctx, 'collaborator') for read ops; requireClientScope(ctx, 'owner') for mutating ops"
  - "Per-resource audit trail: GET /vault/audit?secretId=X server-side filter pattern"
  - "Test isolation: configPath: join(configDir, 'server.json') ensures test TokenService and server TokenService share same tokens.json path"

requirements-completed: [VAULT-04, VAULT-05, VAULT-07, PLAT-02, PLAT-03]

# Metrics
duration: ~90min
completed: 2026-03-18
---

# Phase 01 Plan 02: Vault REST API and SolidJS GUI Summary

**Eight vault REST endpoints with AES-256-GCM secrets, role-scoped access (viewer/collaborator/owner), SolidJS flat-table UI with ephemeral reveal, $SECRET auto-wiring into MCP configs, and per-secret inline audit history**

## Performance

- **Duration:** ~90 min
- **Started:** 2026-03-18T12:00:00Z
- **Completed:** 2026-03-18T13:30:00Z
- **Tasks:** 3 of 3 (Task 3 checkpoint:human-verify approved — 5/5 Playwright E2E tests, 50/50 server unit tests)
- **Files modified:** 11

## Accomplishments

- Eight vault REST endpoints added to server.ts with role-based scope enforcement (viewer=403 on all, collaborator=restricted reveal/update, owner=full access including delete/rotate/audit)
- SolidJS vault page with flat searchable table, sortable columns, inline add row, eye-icon masking with ephemeral reveal, per-secret audit history via expand chevron, and bulk paste modal (.env/CSV/TSV/JSON)
- $SECRET:serverName/keyName references auto-wired into MCP server config env vars when a secret is created via the GUI — no manual config file editing required

## Task Commits

Each task was committed atomically:

1. **Task 1: Vault REST API endpoints, MCP $SECRET wiring, and scope enforcement** - `daaf31fd` (feat)
2. **Task 2: Vault SolidJS page, context, components, and navigation** - `27e33988` (feat)

## Files Created/Modified

- `packages/server/src/server.ts` - Eight vault endpoints added: GET /vault (list), POST /vault (create + $SECRET autowire), PATCH /vault/:id (update), DELETE /vault/:id, GET /vault/:id/reveal, POST /vault/:id/rotate, POST /vault/test, GET /vault/audit
- `packages/server/src/mcp.ts` - listMcpResolved() exported function calling resolveSecretRefs() before MCP config forwarding; plaintext never logged
- `packages/server/src/vault-api.test.ts` - 21 HTTP-level tests covering scope enforcement: viewer 403, collaborator restricted reveal, owner full access, $SECRET auto-wiring, audit ?secretId filtering
- `packages/app/src/app/lib/openwork-server.ts` - SecretMeta/SecretType types + 8 vault API client functions: listSecrets, createSecret, updateSecret, deleteSecret, revealSecret, rotateSecret, testVaultConnection, listVaultAudit
- `packages/app/src/app/context/vault.tsx` - VaultProvider + useVault() hook; VaultState with expiringCount; fetchSecrets, CRUD actions, revealSecret (ephemeral), fetchSecretAudit
- `packages/app/src/app/components/secret-row.tsx` - Table row with eye icon (ephemeral reveal), expand chevron (per-secret audit history), expiry row highlighting, role-aware action buttons
- `packages/app/src/app/components/bulk-paste-modal.tsx` - parseBulkPaste() (.env/CSV/TSV/JSON), preview table with masked values, MCP server dropdown
- `packages/app/src/app/pages/vault.tsx` - VaultPage wrapping VaultPageInner with VaultProvider; flat searchable/sortable table, inline add row, bulk paste integration
- `packages/app/src/app/types.ts` - Added "vault" to DashboardTab union type
- `packages/app/src/i18n/locales/en.ts` - 36 vault.* i18n keys (title, columns, secret types, rotation, audit, errors, history, bulk paste)
- `packages/app/src/app/pages/dashboard.tsx` - VaultPage import, vault nav entry with expiring badge, viewer scope guard, tab routing

## Decisions Made

- Flat spreadsheet-style table chosen over grouped/card layout (user decision from CONTEXT.md planning)
- Inline add row (not a modal) for single-secret creation — tab through fields, Enter to save
- Ephemeral reveal: plaintext held in createSignal(), never in VaultState store, cleared by onCleanup on navigation
- Per-secret audit history via expand chevron per row (not a separate audit page)
- $SECRET auto-wiring happens server-side on POST /vault — reads workspace MCP config, injects env var reference; if MCP server entry not found, silently skipped
- SecretsService instances cached per workspace ID in server.ts Map to avoid repeated file-system reads

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 1 - Bug] scopeForToken() legacy fallback caused owner token downgrade in tests**
- **Found during:** Task 1 (vault-api.test.ts debugging)
- **Issue:** Test `beforeAll` set `config.token = ownerToken`. The `scopeForToken()` method checks `if (trimmed === this.config.token) return "collaborator"` first as a legacy fallback. This caused all owner requests to be seen as collaborator scope, causing POST/DELETE/audit routes to return 403.
- **Fix:** Removed `config.token = ownerToken` from test setup. Tokens are stored/looked up via the token store file only (`configDir/tokens.json`). Both the test TokenService and the server's internal TokenService resolve to the same path via `dirname(config.configPath)/tokens.json` when `configPath: join(configDir, "server.json")` is set.
- **Files modified:** packages/server/src/vault-api.test.ts
- **Verification:** All 21 vault-api tests pass after fix
- **Committed in:** daaf31fd (Task 1 commit)

---

**Total deviations:** 1 auto-fixed (1 bug)
**Impact on plan:** The fix was essential for correct test behavior. No scope creep.

## Issues Encountered

- `minimatch` package not found on initial test run — resolved by running `pnpm install` at workspace root (pre-existing dependency gap, not introduced by this plan)
- Collaborator reveal test returned 404 instead of 403 initially — cascading failure from the owner-token bug above; fixed by fixing root cause

## User Setup Required

None - no external service configuration required. Vault uses AES-256-GCM encrypted file storage from Plan 01-01.

## Next Phase Readiness

- Vault API and GUI complete — secrets can be created, revealed, rotated, and audited through the GUI
- $SECRET references resolve at MCP spawn time via resolveSecretRefs() in mcp.ts
- Task 3 checkpoint:human-verify approved on 2026-03-19 (5/5 Playwright E2E, 50/50 server unit tests)
- Verification approved (2026-03-19): 5/5 Playwright E2E tests passed, 50/50 server unit tests passed
- Plan 01-03 can proceed

---
*Phase: 01-secrets-vault*
*Completed: 2026-03-18*
