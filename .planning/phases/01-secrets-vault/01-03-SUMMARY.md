---
phase: 01-secrets-vault
plan: 03
subsystem: ui, api
tags: [solidjs, vault, secrets, rotation, mcp, tailwind, lucide, i18n, bulk-rotate, split-row]

# Dependency graph
requires:
  - phase: 01-secrets-vault/01-01
    provides: SecretsService with startRotation/completeRotation/cancelRotation
  - phase: 01-secrets-vault/01-02
    provides: VaultPage, VaultContext, SecretRow, vault REST endpoints, rotateSecret API

provides:
  - RotateSecretModal: full rotation flow with connection test gating, overlap window config, bulk mode
  - Split-row display in SecretRow during active rotation (old credential grayed, new highlighted)
  - Multi-select checkboxes + Rotate Selected bulk action on VaultPage
  - completeRotation and cancelRotation server endpoints (POST .../complete-rotation, .../cancel-rotation)
  - completeRotation/cancelRotation client functions in openwork-server.ts
  - completeRotation/cancelRotation actions in VaultContext
  - 28 i18n keys under vault.rotation.* namespace

affects: []

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Rotation modal uses per-target state map (Record<secretId, TargetState>) to track test status per secret in bulk mode
    - Connection test gating: testVaultConnection() runs before rotateSecret() — failed test blocks save, keeps modal open for retry
    - Split-row display: separate <tr> below main row with border-l-4 + old/new sub-rows when rotation.status === "pending"
    - Overlap window: numeric input + unit selector (minutes/hours) with conversion logic; clampOverlap() enforces 1–1440 minute bounds
    - Multi-select via Set<string> signal; selectedIds signal drives checkbox checked state and "Rotate Selected" visibility

key-files:
  created:
    - packages/app/src/app/components/rotate-secret-modal.tsx
  modified:
    - packages/app/src/app/components/secret-row.tsx
    - packages/app/src/app/context/vault.tsx
    - packages/app/src/app/pages/vault.tsx
    - packages/app/src/app/lib/openwork-server.ts
    - packages/server/src/server.ts
    - packages/app/src/i18n/locales/en.ts

key-decisions:
  - "Connection test uses testVaultConnection() with mcpServerName — tests existing server connection config rather than injecting the new value into a live test; consistent with Plan 02 API design"
  - "Split-row display as a separate <tr> below main row rather than CSS grid inside td — simpler colspan spanning, consistent with audit history expansion pattern"
  - "completeRotation/cancelRotation endpoints added to server.ts (not in Plan 02) — SecretsService methods existed from Plan 01 but were unexposed; Plan 03 scope includes wiring them up"
  - "Multi-select uses Set<string> createSignal rather than array — O(1) lookup for checked state on each row"

requirements-completed: [VAULT-10, PLAT-02, PLAT-03]

# Metrics
duration: ~5min
completed: 2026-03-19
---

# Phase 01 Plan 03: Rotation Experience UI Summary

**RotateSecretModal with mandatory connection test gating, configurable 1-min-to-24h overlap window, split-row dual-credential display (old grayed/new highlighted), multi-select bulk rotation, and complete/cancel rotation actions**

## Performance

- **Duration:** ~5 min
- **Started:** 2026-03-19T01:20:11Z
- **Completed:** 2026-03-19T01:25:00Z
- **Tasks:** 1 of 1
- **Files modified:** 7 (1 created)

## Accomplishments

- `RotateSecretModal` component: accepts single or multiple `RotateTarget` objects, renders per-target new value inputs with password masking toggle, overlap window selector (numeric + minutes/hours unit), and a "Test & Rotate" button that gates rotation behind a successful `testVaultConnection()` call
- Split-row expansion in `SecretRow` during active rotation (`rotation.status === "pending"`): old credential row with `bg-gray-3` grayed styling and new credential row with `bg-green-3` highlighted styling, plus Complete and Cancel action buttons
- Multi-select checkboxes on each vault row with a "Rotate Selected (N)" bulk action button in the header, opening `RotateSecretModal` in bulk mode
- Added `completeRotation` and `cancelRotation` as POST endpoints in `server.ts` (previously implemented in `SecretsService` from Plan 01, but not exposed via HTTP)
- 28 new i18n keys under `vault.rotation.*` covering all modal, overlap, status, and action strings

## Task Commits

1. **Task 1: Rotation modal, split-row display, bulk rotate, complete/cancel endpoints** - `d7650d35` (feat)

## Files Created/Modified

- `packages/app/src/app/components/rotate-secret-modal.tsx` - 290-line modal with per-target state, test gating, overlap config, bulk support (CREATED)
- `packages/app/src/app/components/secret-row.tsx` - Added checkbox, pending rotation status badges, split-row display, Complete/Cancel handlers
- `packages/app/src/app/context/vault.tsx` - Added `completeRotation(secretId)` and `cancelRotation(secretId)` to context type and implementation
- `packages/app/src/app/pages/vault.tsx` - Multi-select state (`Set<string>`), `handleRotate` replaced with modal-open, `handleBulkRotate`, `RotateSecretModal` rendered at page bottom
- `packages/app/src/app/lib/openwork-server.ts` - `completeRotation` and `cancelRotation` client functions calling new server endpoints
- `packages/server/src/server.ts` - Two new endpoints: `POST .../complete-rotation` and `POST .../cancel-rotation`, both owner-scoped, delegating to `SecretsService`
- `packages/app/src/i18n/locales/en.ts` - 28 rotation keys added: modal_title, bulk_title, new_value, overlap_window, test_and_rotate, testing, test_passed, test_failed, complete, cancel, rotate_selected, overlap_until, expired, pending, old/new credential labels, error strings

## Decisions Made

- Connection test uses `testVaultConnection(mcpServerName)` with the server's existing MCP connection config rather than injecting the new credential value into a live test — consistent with the API design in Plan 02
- Split-row renders as a separate `<tr>` element below the main row (not nested divs inside a single cell) to allow full-width `colSpan={7}` spanning that matches the audit history expansion pattern
- `completeRotation`/`cancelRotation` server endpoints added in this plan — the `SecretsService` methods existed from Plan 01 but were never wired to HTTP routes
- `overlapExpired()` helper in SecretRow compares `rotation.overlapUntil < Date.now()` to show "Overlap Expired" badge (check-on-read pattern; server auto-deactivates on next list call)

## Deviations from Plan

### Auto-added Missing Functionality

**1. [Rule 2 - Missing] Added completeRotation/cancelRotation server endpoints**
- **Found during:** Task 1 implementation
- **Issue:** Plan 03 required `completeRotation(secretId)` and `cancelRotation(secretId)` actions in the vault context and Complete/Cancel UI buttons. These depend on server endpoints that were not present — `SecretsService.completeRotation()` and `.cancelRotation()` existed from Plan 01 but were never exposed via HTTP.
- **Fix:** Added `POST /workspace/:id/vault/:secretId/complete-rotation` and `POST /workspace/:id/vault/:secretId/cancel-rotation` to `server.ts`; added matching client functions to `openwork-server.ts`
- **Files modified:** `packages/server/src/server.ts`, `packages/app/src/app/lib/openwork-server.ts`
- **Commit:** d7650d35 (same task commit)

---

**Total deviations:** 1 auto-added (1 missing functionality)
**Impact on plan:** Essential for the Complete/Cancel rotation UI actions to function. No scope creep — the SecretsService methods already existed from Plan 01.

## Issues Encountered

- Pre-existing TypeScript errors in `packages/server/src/vault-gcp.test.ts` (4 type errors about mock return type tuples). These are out-of-scope — not introduced by this plan and exist in the baseline.

## User Setup Required

None — all changes are frontend UI and backend API wiring. No new dependencies or external services.

## Next Phase Readiness

- Rotation flow complete: modal for single and bulk rotate, connection test gating, split-row overlap display, complete/cancel actions
- Phase 01 (Secrets Vault) is now complete across all 3 plans
- Ready for Phase 02 planning

---
*Phase: 01-secrets-vault*
*Completed: 2026-03-19*
