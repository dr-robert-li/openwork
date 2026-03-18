---
phase: 01-secrets-vault
plan: 01
subsystem: api
tags: [aes-256-gcm, secrets, vault, encryption, gcp, secret-manager, audit]

# Dependency graph
requires: []
provides:
  - SecretsService with AES-256-GCM CRUD + rotation lifecycle
  - VaultAdapter interface with LocalVaultAdapter and GcpSecretManagerAdapter
  - resolveSecretRefs() for $SECRET:server/key expansion in MCP configs
  - VaultStoreFile with schemaVersion and migration
  - recordVaultAudit helper extending existing audit infrastructure
  - Per-workspace vault file isolation (OPENWORK_DATA_DIR/vault/{workspaceId}.json)
affects:
  - 01-02 (vault API endpoints will build on SecretsService)
  - 01-03 (vault GUI calls vault API endpoints)
  - MCP server spawn (resolveSecretRefs injected before forwarding configs)

# Tech tracking
tech-stack:
  added: []
  patterns:
    - AES-256-GCM encryption with fresh 12-byte IV per operation via node:crypto
    - Load-on-demand in-memory cache with per-secret Promise lock Map
    - VaultAdapter interface for pluggable storage backend (Local + GCP)
    - Dynamic import guard for optional GCP dependency
    - matchAll + sequential await for $SECRET ref resolution (avoids async String.replace pitfall)
    - Check-on-read lazy promotion of expired rotation credentials
    - recordVaultAudit wrapper ensuring plaintext never appears in audit entries

key-files:
  created:
    - packages/server/src/vault.ts
    - packages/server/src/vault-audit.ts
    - packages/server/src/vault-gcp.ts
    - packages/server/src/vault.test.ts
    - packages/server/src/vault-gcp.test.ts
  modified: []

key-decisions:
  - "GcpSecretManagerAdapter accepts injectable client factory for testability — avoids @google-cloud/secret-manager install requirement at test time"
  - "VaultStoreFile uses schemaVersion with migrateStore() for future-proof on-disk format"
  - "resolveSecretRefs uses matchAll + sequential loop instead of async String.replace (documented research pitfall)"
  - "Rotation overlapMinutes clamped to 0-1440 (0 min to 24 hours) matching CONTEXT.md decision"

patterns-established:
  - "VaultAdapter interface: encrypt(plaintext) -> EncryptedPayload, decrypt(value, iv, tag) -> plaintext"
  - "SecretsService constructor takes (workspaceId, adapter) — workspace isolation at instantiation"
  - "recordVaultAudit summary field contains only key/server names, never plaintext values"
  - "Vault files stored at $OPENWORK_DATA_DIR/vault/{workspaceId}.json"

requirements-completed: [VAULT-01, VAULT-02, VAULT-03, VAULT-06, VAULT-08, VAULT-09, VAULT-10, VAULT-11, VAULT-12, PLAT-04, PLAT-05]

# Metrics
duration: 4min
completed: 2026-03-18
---

# Phase 1 Plan 01: SecretsService Backend Summary

**AES-256-GCM encrypted secret storage with pluggable VaultAdapter, rotation lifecycle, $SECRET reference resolution, audit logging, and per-workspace isolation using node:crypto and optional GCP Secret Manager**

## Performance

- **Duration:** 4 min
- **Started:** 2026-03-18T11:52:45Z
- **Completed:** 2026-03-18T11:56:36Z
- **Tasks:** 2
- **Files modified:** 5 created

## Accomplishments

- SecretsService with full CRUD + rotation (start/complete/cancel) using AES-256-GCM via node:crypto, fresh random 12-byte IV per encrypt call
- VaultAdapter interface with LocalVaultAdapter (default) and GcpSecretManagerAdapter (dynamic import on VAULT_BACKEND=gcp)
- resolveSecretRefs() expands $SECRET:server/key patterns in nested config objects using matchAll + sequential await
- Per-workspace file isolation: vault files at OPENWORK_DATA_DIR/vault/{workspaceId}.json, workspace-A secrets never visible to workspace-B
- recordVaultAudit helper extending existing recordAudit — audit entries contain only key names/server names, never plaintext
- VaultStoreFile with schemaVersion 1 and v0→v1 migration on load
- Check-on-read lazy promotion of expired rotation credentials
- 29 tests passing across vault.test.ts (25) and vault-gcp.test.ts (4)

## Task Commits

Each task was committed atomically:

1. **Task 1: SecretsService core, LocalVaultAdapter, CRUD, rotation, resolveSecretRefs, vault-audit** - `06513092` (feat)
2. **Task 2: GcpSecretManagerAdapter with dynamic import guard and mock-based tests** - `01ebcf5b` (feat)

_Note: Both tasks used TDD (RED→GREEN). No separate refactor commits needed._

## Files Created/Modified

- `packages/server/src/vault.ts` - SecretsService, VaultAdapter interface, LocalVaultAdapter, SecretRecord/SecretMeta/VaultStoreFile types, createVaultAdapter factory, resolveSecretRefs
- `packages/server/src/vault-audit.ts` - VaultAuditAction discriminated union, recordVaultAudit helper
- `packages/server/src/vault-gcp.ts` - GcpSecretManagerAdapter with injectable client factory, dynamic @google-cloud/secret-manager import
- `packages/server/src/vault.test.ts` - 25 tests: LocalVaultAdapter encryption, CRUD, workspace isolation, schema migration, audit, rotation lifecycle, resolveSecretRefs
- `packages/server/src/vault-gcp.test.ts` - 4 tests: GCP encrypt/decrypt delegation, VaultAdapter interface shape

## Decisions Made

- **GCP injectable client factory:** GcpSecretManagerAdapter accepts an optional `clientFactory` parameter so tests inject a mock without needing the @google-cloud/secret-manager package installed
- **schemaVersion migration:** migrateStore() validates and filters records on v0→v1 upgrade, ensuring type safety on load
- **resolveSecretRefs uses matchAll not async replace:** Per research notes in PLAN.md, async String.replace is a known pitfall — matchAll + sequential loop is correct
- **Rotation overlap clamped at 0-1440 min:** Matches CONTEXT.md decision (1 min to 24 hours, with 0 allowed for test scenarios)

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

- Pre-existing test failures in the full server suite unrelated to vault changes: `server.normalizeWorkspaceRelativePath.test.ts` (missing `yaml` package) and `mcp.remote-connect.e2e.test.ts` (missing `minimatch` package). These are pre-existing dependency gaps, not caused by this plan. Logged to deferred items.

## User Setup Required

None - no external service configuration required for LocalVaultAdapter (default).

For GCP backend: run `pnpm add @google-cloud/secret-manager` in `packages/server`, set `VAULT_BACKEND=gcp` and `GCP_PROJECT_ID`.

## Next Phase Readiness

- SecretsService is ready for vault API endpoint layer (Plan 01-02)
- VaultAdapter interface stable — Plan 01-02 can import SecretsService directly
- resolveSecretRefs is ready for MCP config injection (Plan 01-03 or later)
- No blockers

---
*Phase: 01-secrets-vault*
*Completed: 2026-03-18*
