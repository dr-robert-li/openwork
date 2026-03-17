# Coding Conventions

**Analysis Date:** 2026-03-17

## Naming Patterns

**Files:**
- Components: kebab-case with `.tsx` extension — `add-mcp-modal.tsx`, `button.tsx`, `session.tsx`
- Utilities: kebab-case with `.ts` extension — `safe-run.ts`, `workspace-shell-layout.ts`
- Tests: kebab-case with `.test.ts` or `.test.tsx` suffix — `file-sessions.test.ts`, `utils.test.ts`
- E2E tests: kebab-case with `.e2e.test.ts` suffix — `mcp.remote-connect.e2e.test.ts`
- Test scripts (npm scripts): kebab-case with `.mjs` extension — `health.mjs`, `session-switch.mjs`

**Functions:**
- Exported functions: camelCase — `formatModelRef()`, `parseModelRef()`, `createSessionStore()`, `useGlobalSync()`
- Internal utilities: camelCase — `humanizeModelLabel()`, `extractFilename()`, `normalizeStepText()`
- React/Solid component functions: PascalCase — `AppEntry()`, `GlobalSyncProvider()`, `Button()`
- Callback handlers: camelCase with "on" prefix — `onClick()`, `onMount()`, `onCleanup()`
- Factory/creator functions: camelCase with "create" prefix — `createSessionStore()`, `createWorkspaceState()`, `createServerLogger()`
- Custom hook functions: camelCase with "use" prefix — `useGlobalSync()`, `useGlobalSDK()`, `useContext()`

**Variables:**
- Constants (module-level): SCREAMING_SNAKE_CASE — `DEFAULT_MODEL`, `SESSION_MODEL_PREF_KEY`, `MCP_QUICK_CONNECT`
- Runtime constants: SCREAMING_SNAKE_CASE — `FILE_SESSION_DEFAULT_TTL_MS`, `LOG_LEVEL_NUMBERS`
- Local variables: camelCase — `sessionId`, `workspaceRoot`, `nextPref`, `explorationSteps`
- Private/internal variables: camelCase with leading underscore is **not used**; privacy controlled via module scope
- Boolean variables: often prefixed with "is" or "has" — `isDev`, `isValid`, `hasError`, `isTauriRuntime()`

**Types:**
- Type definitions: PascalCase — `WorkspaceState`, `GlobalState`, `ServerConfig`, `MessageGroup`
- Interface definitions: PascalCase — `GlobalSyncContextValue`, `ServerLogger`, `WorkspaceStore`
- Enum-like objects: SCREAMING_SNAKE_CASE (keys) — `LOG_LEVEL_NUMBERS`, `FRIENDLY_PROVIDER_LABELS`
- Record type keys: maintain existing key naming (often snake_case from API) — `session_status`, `project_meta`
- Generic type parameters: PascalCase single letters — `<T>`, `<K>`, or descriptive — `<Store>`, `<State>`

**Directories:**
- Feature directories: kebab-case or domain-specific — `components/`, `context/`, `pages/`, `lib/`
- Nested feature groups: kebab-case — `session/` (within components)
- Data/state directories: lowercase — `data/`, `state/`

## Code Style

**Formatting:**
- No explicit linter/formatter configured in workspace — **but pattern matching suggests conventions**
- Indentation: 2 spaces (inferred from source files)
- Line length: no hard limit detected, but aim for readability
- Semicolons: **always present** at end of statements
- Quotes: double quotes for strings `"string"`, single quotes in JSX attributes when needed

**Linting:**
- No ESLint or Prettier config files found in repo
- TypeScript strict mode enabled: `"strict": true` in `tsconfig.json`
- Isolated modules: `"isolatedModules": true` enforces safe TS patterns
- No unused variable warnings configured, but best practice: remove unused imports and variables

**Import/Export Patterns:**
- Named exports preferred: `export function functionName() {}`, `export type TypeName = {}`
- Default exports for components: `export default function ComponentName() {}`
- Barrel exports used for re-exporting context/state: `export { createSessionStore } from "../context/session"`
- Index files may re-export for convenience: see `packages/app/src/app/state/sessions.ts`

## Import Organization

**Order:**
1. Node built-ins: `import { ... } from "node:fs"`
2. Third-party packages: `import { ... } from "solid-js"`, `import { ... } from "@opencode-ai/sdk"`
3. Type imports: `import type { ... } from "@opencode-ai/sdk"`
4. Local utilities: `import { ... } from "../lib/safe-run"`
5. Local components: `import Button from "../components/button"`
6. Local context: `import { useGlobalSync } from "../context/global-sync"`
7. Relative imports deepening: `import type { WorkspaceInfo } from "./types"`

**Path Aliases:**
- Not configured — all imports are relative paths
- Example patterns: `../utils`, `../lib/`, `../context/`, `../components/`

**Type Imports:**
- Separated using `import type` — preserves tree-shaking
- Example: `import type { Session, Part } from "@opencode-ai/sdk/v2/client"`

## Error Handling

**Patterns:**
- **Safe execution wrappers**: Use `safeAsync()`, `safeSync()`, `fireAndForget()` from `lib/safe-run.ts`
  - `safeAsync<T>(fn: () => Promise<T>, fallback: T, label?: string): Promise<T>`
  - `safeSync<T>(fn: () => T, fallback: T, label?: string): T`
  - `fireAndForget(fn: () => Promise<unknown>, label?: string): void`
  - Logs errors in dev mode, silently recovers to fallback in production

- **Try-catch blocks**: Used in critical paths, error logged/handled inline
  - Example from `global-sync.tsx`: `try { refreshProviders() } catch { setGlobalStore("provider", fallback) }`

- **Promise.allSettled()**: Preferred over Promise.all() to avoid early rejection
  - Example: `await Promise.allSettled([refreshConfig(), refreshProviders(), ...])` — collects all results regardless

- **Null checks**: Explicit type guards preferred
  - `if (!url || typeof url !== "string") return null`
  - `if (record && typeof record === "object") { ... }`

- **Error message context**: Errors include contextual labels
  - Example: `safeAsync(() => loadSessions(), [], "load-sessions")`
  - Results in dev logs like `[safeAsync] load-sessions: Error message`

- **Custom error classes**: `ApiError` defined in `packages/server/src/errors.ts`, used with `formatError()`

## Logging

**Framework:** console object (no external logging library)

**Patterns:**
- Development: `console.warn()`, `console.log()` for debugging
  - Guarded by `isDev` flag: `if (isDev) { console.warn(...) }`
  - Labels included for clarity: `console.warn("[safeAsync] label:", error)`

- Structured logging in server: Custom logger in `packages/server/src/server.ts`
  - Uses `createServerLogger()` which emits JSON or plain text based on config
  - Attributes object pattern: `{ method, path, status, durationMs, auth, ... }`

- No explicit log levels in app code, but server uses: info, warn, error

- Sensitive data redaction: `safeStringify()` in `packages/app/src/app/utils/index.ts` filters:
  - Keys containing: `apikey`, `api_key`, `access_token`, `refresh_token`, `token`, `authorization`, `cookie`, `secret`
  - Replaces values with `"[redacted]"`

## Comments

**When to Comment:**
- Complex algorithms: explain the "why", not the "what"
  - Example: Comment on `groupMessageParts()` rationale for exploration step grouping
- Business logic: clarify intent for non-obvious decisions
  - Example: Comments explaining workspace type checks and sandbox detection heuristics
- Workarounds: document temporary fixes or version-specific handling
  - Example: Comments about legacy preference key migration

**JSDoc/TSDoc:**
- Used sparingly, mainly for public APIs
- Example from `safe-run.ts`:
  ```typescript
  /**
   * Safe execution utilities for error handling.
   * Replaces bare `catch {}` blocks with structured handling...
   */

  /**
   * Run an async function, returning the result or a fallback on error.
   * Logs errors in development mode.
   * @example
   * const sessions = await safeAsync(() => loadSessions(), []);
   */
  export async function safeAsync<T>(...) { }
  ```

## Function Design

**Size:**
- Prefer small, focused functions (< 50 lines typically)
- Large functions decomposed into helpers
- Example: `summarizeStep()` and `buildToolTitle()`, `buildToolDetail()` separate concerns

**Parameters:**
- Maximum 3-4 positional parameters preferred; use options object for many params
- Example: `waitForHealthy(client, { timeoutMs = 10_000, pollMs = 250 } = {})`
- Optional params: use `?` in type or provide defaults
- Label parameters: `safeAsync(fn, fallback, label?)`

**Return Values:**
- Explicit return types on all public functions
- Example: `export function formatModelRef(model: ModelRef): string`
- Nullability explicit: return `null` or `T | null`, never implicit undefined
- Tuple returns for multiple values: `return { data, body }` as object preferred over tuple

**Async Functions:**
- Always explicitly return `Promise<T>`
- Prefer `async/await` over `.then()` chains
- Use `Promise.allSettled()` for multiple concurrent operations

## Module Design

**Exports:**
- Default export for main entity (usually a component)
- Named exports for utilities and types
- Example from `button.tsx`: `export default function Button(props: ButtonProps) { }`
- Example from `safe-run.ts`: `export async function safeAsync<T>(...) { }`, `export function safeSync<T>(...) { }`

**Barrel Files:**
- Used for re-exporting from subdirectories
- Example: `packages/app/src/app/state/sessions.ts` re-exports from context
- Pattern: `export { createSessionStore } from "../context/session"`
- Avoid circular dependencies: barrel files should re-export, not combine logic

**Single Responsibility:**
- Each file serves one clear purpose
  - `button.tsx` = Button component + styling
  - `safe-run.ts` = Error handling utilities
  - `global-sync.tsx` = Global state management and sync logic
  - `server.ts` = Main server request handler

**Public API Surface:**
- Document what's exported from each module
- Private helpers stay within file or module scope
- No leading underscores for privacy; rely on export list

---

*Convention analysis: 2026-03-17*
