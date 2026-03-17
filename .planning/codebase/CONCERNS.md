# Codebase Concerns

**Analysis Date:** 2026-03-17

## Active Feature Experiments (Blocking Cleanup)

**Billing System Disabled (One-Worker Experiment):**
- Issue: Billing/paywall system has been disabled via `BILLING_DISABLED_FOR_EXPERIMENT = true` constant in `packages/web/components/cloud-control.tsx:162`
- Files: `packages/web/components/cloud-control.tsx` (multiple TODO comments at lines 1752, 2174, 2741, 2778, 3002)
  - Backend enforcement at `services/den/src/http/workers.ts:416`, `439`, `523`, `567`
- Impact: 5+ code paths are commented out or disabled, creating technical debt. UI shows only "workers" view. Paywall handling is completely bypassed. Worker limits hard-coded to 1.
- Fix approach: Track experiment end date, create removal task with gating logic:
  1. Define feature flag (not hardcoded constant)
  2. Enable progressive restoration (checkout flow → 402 handling → billing UI)
  3. Remove dead code in dependency order (bottom-up from UI)
  4. Add integration tests for payment flow

## Type Safety Debt

**Non-Null Assertion Spam:**
- Issue: Code relies on non-null assertions (`!`) instead of proper type guards or optional handling
- Files: `packages/app/src/app/context/workspace.ts:2903` (`existing!.authorizedRoots`), `packages/app/src/app/pages/skills.tsx:899-900` (5+ occurrences), `packages/app/src/app/components/question-modal.tsx:141, 149, 155`, `packages/app/src/app/components/part-view.tsx`, `packages/app/src/app/components/session/composer.tsx:936` (editorRef!)
- Impact: Runtime crashes if assumptions are wrong. Silent failures in edge cases. Refactoring becomes risky.
- Fix approach:
  1. Replace with optional chaining where safe
  2. Add explicit guards before assertions (`if (x === undefined) throw new Error(...)`)
  3. Enable stricter tsconfig setting `exactOptionalPropertyTypes` if possible

**Type Escapes (`as any`):**
- Issue: 53+ instances of `as any` or `as unknown` patterns across codebase
- Files: `packages/opencode-router/src/config.ts:168, 190, 199, 220-221` (multiple casting patterns), `packages/opencode-router/src/health.ts`, `packages/opencode-router/src/telegram.ts`, `packages/opencode-router/src/bridge.ts`, `packages/app/src/app/pages/session.tsx:1721, 1748, 1786`
- Impact: Masks type errors. Makes refactoring dangerous. Hides API contract violations.
- Fix approach:
  1. Create typed helper functions for validation (e.g., `assertTelegramConfig()`, `normalizeErrorStatus()`)
  2. Define explicit interface for Telegram/Slack config objects
  3. Use type guards instead of casts

## Memory/Resource Management

**Unbounded Event Collections:**
- Issue: Multiple debug/event collections lack memory bounds or overflow protection
- Files:
  - `packages/app/src/app/context/workspace.ts:155-167` - `WORKSPACE_DEBUG_EVENT_LIMIT = 200` capped but uses array slice/push pattern that could leak memory
  - `packages/app/src/app/context/session.ts:163` - `MAX_RELOAD_DETECTION_KEYS = 5000` no visible cleanup
  - `packages/app/src/app/app.tsx:2865` - `SIDEBAR_SESSION_LIMIT = 200` soft limit on sessions
- Impact: Long-running desktop app could accumulate 5000+ tracking keys. No lifecycle management visible.
- Fix approach:
  1. Add explicit cleanup in `onCleanup()` callbacks (Solid.js)
  2. Implement LRU eviction for reload detection keys
  3. Add metrics for collection sizes

**Timer Leaks (Possible):**
- Issue: 98+ occurrences of `setTimeout`/`setInterval`/`requestAnimationFrame` across app, but only 15 visible `clearTimeout`/`cleanup` patterns
- Files: Heavy in `packages/app/src/app/pages/session.tsx` (16 occurrences), `packages/app/src/app/context/openwork-server.ts` (6 occurrences), `packages/app/src/app/components/` (multiple modal components)
- Impact: If modals unmount before callbacks fire, timers continue running. Page transitions could accumulate pending timers.
- Fix approach:
  1. Audit all setTimeout/setInterval calls
  2. Ensure `onCleanup()` always calls `clearTimeout` for pending timers
  3. Add test: "components should clear timers on unmount"

## Hardcoded Magic Numbers & Timing Values

**Scattered Timing Constants:**
- Issue: Performance/UX timing values hardcoded inline throughout codebase
- Files:
  - `packages/app/src/app/pages/session.tsx:280-284` - `STREAM_SCROLL_MIN_INTERVAL_MS = 90`, `STREAM_RENDER_BATCH_MS = 220`, `MAIN_THREAD_LAG_INTERVAL_MS = 200`, `MAIN_THREAD_LAG_WARN_MS = 180`
  - `packages/app/src/app/context/session.ts:1442` - exponential backoff: `Math.min(1000 * Math.pow(2, reconnectAttempt - 1), 30000)`
  - `packages/app/src/app/app.tsx:2239` - `{ timeoutMs: 8_000, pollMs: 250 }`
  - Various modal timeouts: 2000ms for copy feedback, 2500ms for other operations
- Impact: Hard to tune performance. Different values in different places (200ms vs 250ms polling). No central config.
- Fix approach:
  1. Create `packages/app/src/app/constants/timings.ts` with documented values
  2. Document rationale for each value (e.g., why 220ms for batching)
  3. Mark as tunable in future (observability hook)

## Experimental Code Patterns

**Unfinished Legacy Migration Code:**
- Issue: Multiple `legacy*` patterns suggest incomplete migration
- Files:
  - `packages/server/src/scheduler.ts:68-293` - `legacyJobsDir()`, `legacyJobFilePath()`, `loadLegacyJobEntries()`, cleanup code at line 290-293
  - `packages/opencode-router/src/config.ts:190-223` - Legacy Telegram token and Slack token migration paths
  - `packages/app/src/app/utils/persist.ts:13-165` - `legacy` array param for data migration with custom storage fallback
- Impact: Code is correct but increases cognitive load. Migration deadline not tracked.
- Fix approach:
  1. Set hard deprecation deadline for legacy paths (e.g., v0.12.x)
  2. Document migration path for users
  3. Remove dead paths in major version bump

## Safe Error Handling (Partial Coverage)

**Structured Error Swallowing:**
- Issue: Many endpoints intentionally swallow errors with dev-only logging
- Files: `packages/app/src/app/lib/safe-run.ts:1-72` provides `safeAsync()`, `safeSync()`, `fireAndForget()` helpers
  - These log in `DEV` mode only (lines 9, 26-27, 48-49, 67-68)
  - Pattern used throughout: `packages/app/src/app/pages/session.tsx`, `packages/app/src/app/context/session.ts`, `packages/app/src/app/components/provider-auth-modal.tsx`
- Impact: Production logs may be silent on failures. Hard to debug user issues.
- Fix approach:
  1. Add `isDev` check is good, but add silent error tracking (Sentry/similar)
  2. Log category/type (not full stack) to production observability
  3. Example: `fireAndForget(() => saveSession(), "save-session:workspace-abc")`

## Main Thread Jank Monitoring

**Lag Detection with No Action:**
- Issue: Code detects main thread lag but takes no remediation
- Files: `packages/app/src/app/pages/session.tsx:283-284`
  - Defines `MAIN_THREAD_LAG_INTERVAL_MS = 200` and `MAIN_THREAD_LAG_WARN_MS = 180`
  - No visible use of these constants in the visible files
- Impact: Lag is detected but not reported or mitigated. Could hide performance regressions.
- Fix approach:
  1. Wire up lag detection to observability (log when detected)
  2. Implement adaptive rendering: reduce update frequency when lagging
  3. Add performance budget test (fail CI if sustained lag > 200ms)

## Search Implementation

**Large Search Index Bound:**
- Issue: Search can return up to 2000 hits
- Files: `packages/app/src/app/pages/session.tsx:280` - `const MAX_SEARCH_HITS = 2_000`
- Impact: 2000 items in UI could cause render lag. No pagination visible.
- Fix approach:
  1. Implement virtual scrolling if not already present
  2. Reduce to 500 with pagination UI
  3. Add search result count display

## Stream Rendering Batching

**Complex Batch Scheduling:**
- Issue: `STREAM_RENDER_BATCH_MS` and related constants suggest complex streaming update batching
- Files: `packages/app/src/app/pages/session.tsx:282-310`
  - Variables like `streamRenderBatchTimer`, `streamRenderBatchQueuedAt`, `streamRenderBatchReschedules` suggest retry logic
- Impact: Streaming updates may have visible lag or stutter. Hard to debug without understanding state machine.
- Fix approach:
  1. Document state machine (queued → rescheduled → rendered)
  2. Add metrics: "rescheduled batch count per second"
  3. Consider simpler approach (e.g., requestAnimationFrame loop)

## Type Annotation Gaps

**Implicit Any in Configuration:**
- Issue: Some configuration parsing uses implicit `any` via casting patterns
- Files: `packages/opencode-router/src/config.ts:168, 190, 199, 220` - repeated pattern of `(config as any).field` without type definition
- Impact: Config validation relies on runtime checks only. No compile-time safety.
- Fix approach:
  1. Define `Config` type with all fields (including optional legacy fields)
  2. Use Zod or similar for runtime validation
  3. Remove all `as any` casts

## Testing Gaps

**No Visible Compiler Tests:**
- Issue: 274 uses of `createEffect`/`onCleanup` in component tree, but cleanup patterns are implicit
- Files: Across entire `packages/app/src/app/` (37 files with effects)
- Impact: Effect cleanup bugs are runtime-only. No way to catch missing cleanup at compile time.
- Fix approach:
  1. Add eslint rule: "onCleanup must be called in every createEffect"
  2. Add runtime check: log warning if effect re-runs without cleanup
  3. Test: all modals should not leak listeners on unmount

**Integration Test Coverage:**
- Issue: No visible E2E tests for billing flow (disabled), worker provisioning, or session sync
- Files: E2E tests exist in `services/openwork-share/e2e/` but app-level integration tests not found
- Impact: Billing restoration could break unexpectedly. Worker launch errors hard to catch.
- Fix approach:
  1. Add test: "billing flow: user sees checkout URL and can return from it"
  2. Add test: "worker launch: handles 409 conflict gracefully"
  3. Add test: "session reconnect: no message loss on disconnect"

## Dependency Management

**Repetitive Type Casting in Router:**
- Issue: opencode-router has many similar casts for Telegram and Slack configs
- Files: `packages/opencode-router/src/config.ts`, `packages/opencode-router/src/bridge.ts`, `packages/opencode-router/src/slack.ts`
  - Lines like `(telegram as any)?.bots`, `(slack as any)?.apps` appear 20+ times
- Impact: Config changes require touching multiple files. Bug in one cast gets copied.
- Fix approach:
  1. Extract config normalization functions
  2. Define `NormalizedTelegramConfig`, `NormalizedSlackConfig` types
  3. Unit test config parsing in isolation

## Observable Performance Issues

**Real-Time Lag Visibility Needed:**
- Issue: Main thread lag is detected but not visible to developers
- Files: Code in `packages/app/src/app/pages/session.tsx` monitors lag but doesn't report it
- Impact: Performance regressions are silent. Users just see "feels slower."
- Fix approach:
  1. Add DevTools dashboard showing: "main thread lag: 150ms (avg last 10s)"
  2. Export lag metrics to observability on production
  3. Fail CI if sustained lag > configured threshold

---

**Concerns Summary by Priority:**

| Issue | Severity | Blast Radius | Fix Effort |
|-------|----------|--------------|-----------|
| Billing experiment cleanup | High | 5+ files, checkout flow | High |
| Non-null assertions | Medium | 15+ locations | Medium |
| Type escapes (as any) | Medium | 53+ instances | High |
| Timer leak risk | Medium | 31+ files | High |
| Magic numbers | Low | 15+ files | Low |
| Test coverage gaps | High | shipping | High |

*Concerns audit: 2026-03-17*
