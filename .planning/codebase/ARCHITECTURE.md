# Architecture

**Analysis Date:** 2026-03-17

## Pattern Overview

**Overall:** Multi-tier client-server architecture with layered separation of concerns. OpenWork is a unified client experience that connects to OpenCode engine instances (local or remote) through a client SDK, with an optional OpenWork server providing workspace management, approvals, and filesystem operations.

**Key Characteristics:**
- Multi-runtime support: Desktop (Tauri), Web (SolidJS + Vite), and potential mobile clients
- Real-time event-driven streaming via SSE (Server-Sent Events)
- Context-based state management using Solid.js primitives (signals, stores)
- Separation between SDK client layer (OpenCode operations) and application layer (workspace/UI concerns)
- Optional OpenWork server as a centralized control plane for filesystem operations, approvals, and workspace lifecycle

## Layers

**Presentation Layer:**
- Purpose: Render UI and handle user interactions
- Location: `packages/app/src/app/pages/`, `packages/app/src/app/components/`
- Contains: Page components (session, dashboard, settings, onboarding), modals, UI widgets
- Depends on: Context layer, state management, OpenCode SDK client
- Used by: User interaction entry points

**State & Context Layer:**
- Purpose: Centralized state management and cross-cutting concerns (server connection, sync, session lifecycle)
- Location: `packages/app/src/app/context/`, `packages/app/src/app/state/`
- Contains: Solid.js context providers, reactive stores, event handling
- Examples:
  - `packages/app/src/app/context/server.tsx`: Server connection state and health checks
  - `packages/app/src/app/context/session.ts`: Session store (messages, parts, permissions, todos)
  - `packages/app/src/app/context/global-sdk.tsx`: OpenCode SDK client instance
  - `packages/app/src/app/context/global-sync.tsx`: Real-time event subscription and sync
- Depends on: SDK client, lib utilities
- Used by: All page and component layers

**SDK Client Layer:**
- Purpose: Type-safe OpenCode API interaction
- Location: `packages/app/src/app/lib/opencode.ts`
- Contains: Client factory, type-safe session/message/file operations, health checks
- Pattern: Wraps `@opencode-ai/sdk/v2/client` with convenience methods
- Depends on: OpenCode server (via HTTP)
- Used by: Context layer, specific operations

**OpenWork Server Layer (Optional):**
- Purpose: Centralized workspace management, approvals, file operations, audit logging
- Location: `packages/server/src/`
- Contains: Express-based API server, workspace config management, permission handlers
- Examples:
  - `packages/server/src/server.ts`: Main HTTP request handler and routing
  - `packages/server/src/approvals.ts`: Approval workflow and persistence
  - `packages/server/src/audit.ts`: Audit logging
  - `packages/server/src/file-sessions.ts`: Temporary file transfer sessions
- Depends on: OpenCode proxying, filesystem (optional), database (for workspace state)
- Used by: OpenWork client, CLI, remote connections

**Utilities & Libraries:**
- Purpose: Reusable logic across layers
- Location: `packages/app/src/app/lib/`, `packages/app/src/app/utils/`
- Examples:
  - `packages/app/src/app/lib/tauri.ts`: Tauri-specific bindings (desktop only)
  - `packages/app/src/app/lib/openwork-server.ts`: OpenWork server client operations
  - `packages/app/src/app/lib/workspace-shell-layout.ts`: Layout state management
  - `packages/app/src/app/lib/publisher.ts`: Skill/bundle publishing
- Depends on: SDK, Tauri (desktop), platform APIs
- Used by: Context, pages, components

**Platform Abstraction Layer:**
- Purpose: Runtime-agnostic platform operations (storage, notifications, links, restart)
- Location: `packages/app/src/app/context/platform.tsx`
- Implements: Storage (localStorage), notifications, link opening, process control
- Pattern: Context provides platform implementation, components use context without platform knowledge
- Supports: Desktop (Tauri), Web, future mobile

**Routing & Entry:**
- Purpose: Application bootstrap and route management
- Location: `packages/app/src/index.tsx` (root), `packages/app/src/app/entry.tsx` (app setup)
- Entry Points:
  - `packages/app/src/index.tsx`: Vite entry, router setup, platform detection
  - `packages/app/src/app/entry.tsx`: Provider nesting, server URL resolution
  - `packages/app/src/app/app.tsx`: Main app with route matching and major view logic

## Data Flow

**Session Message Flow (Real-time):**

1. User submits prompt via Composer → `client.session.prompt()`
2. OpenCode server streams response via SSE
3. Global sync context receives `OpencodeEvent` via `client.event.subscribe()`
4. Event normalizer transforms event to app types (`normalizeEvent()`)
5. Session store updates reactively (messages, parts, status)
6. UI renders new messages and parts (Solid.js reactivity)
7. Permissions/questions trigger modal overlays
8. User responds → `client.permission.reply()` or `client.question.reply()`

**Permission Request Flow:**

1. OpenCode emits permission request event
2. Global sync captures event, stores in `pendingPermissions` (session context)
3. `PermissionRequestModal` renders with scope/reason
4. User selects "allow once" / "allow session" / "deny"
5. App calls `client.permission.reply()`
6. Request removed from pending queue
7. OpenCode continues or fails based on response

**File Operation Flow (Tauri Desktop):**

1. User action triggers file operation (open, rename, delete)
2. Operation calls Tauri command via `packages/app/src/app/lib/tauri.ts`
3. Tauri backend executes privileged operation
4. Response returned to UI with new state
5. Store updates trigger UI re-render

**File Operation Flow (Web + OpenWork Server):**

1. User action triggers file operation
2. Operation calls OpenWork server API (e.g., `POST /workspace/:id/skills`)
3. Server handles filesystem operation in workspace context
4. Server response includes updated state
5. Client updates local store

**State Management Pattern:**

```
Component → useContext(SessionContext) → sessionStore signal
         ↓
         createMemo/createEffect watches store
         ↓
         Solid.js diff/render batches updates
         ↓
         UI re-renders only affected nodes
```

**State Persistence:**

- Local: `window.localStorage` for server list, UI preferences, session cache
- Remote: OpenWork server (`packages/server/src/file-sessions.ts`) for temporary shared files
- Audit: OpenWork server audit log for approvals and operations

## Key Abstractions

**OpencodeEvent:**
- Purpose: Unified event type from OpenCode server
- Examples: `MessageAdded`, `PermissionRequested`, `StepStarted`, `StepFinished`
- Pattern: Normalized to app types in `normalizeEvent()` utility
- File: `packages/app/src/app/utils/` (utility functions)

**SessionStore:**
- Purpose: Central session state including messages, parts, todos, permissions
- Type: `ReturnType<typeof createSessionStore>` (Solid.js store)
- Structure:
  ```
  {
    sessions: Session[],           // Active sessions
    sessionStatus: Record<string, string>,  // Status per session
    messages: Record<string, MessageInfo[]>,  // Messages by session
    parts: Record<string, Part[]>,  // Parts by session
    todos: Record<string, TodoItem[]>,  // Todos by session
    pendingPermissions: [],  // Awaiting user response
    pendingQuestions: []     // Awaiting user response
  }
  ```
- File: `packages/app/src/app/context/session.ts`

**WorkspaceInfo:**
- Purpose: Metadata about a workspace (local or remote)
- Contains: id, name, path, type, opencode baseUrl/directory
- Sources: Local Tauri readdir, OpenWork server API, URL parameters
- File: `packages/app/src/app/lib/tauri.ts` (type definition)

**ComposerDraft:**
- Purpose: Unsaved message composition state
- Contains: parts (text, file, agent, paste), attachments
- Persisted: localStorage via `persist()` utility
- File: `packages/app/src/app/types.ts`

**SkillCard:**
- Purpose: Installable/installed skill metadata
- Contains: name, description, author, version, logo, installed status
- Sources: OpenWork server skill hub, local `.opencode/skills/`
- File: `packages/app/src/app/types.ts`

## Entry Points

**Web UI (Browser/SolidJS):**
- Location: `packages/app/src/index.tsx`
- Triggers: Vite dev server or production build
- Responsibilities:
  - Root React.createRoot() rendering
  - Router setup (HashRouter for desktop, Router for web)
  - Platform provider initialization
  - Theme bootstrap
  - Locale initialization

**Desktop UI (Tauri):**
- Location: `packages/desktop/src-tauri/src/main.rs`
- Triggers: `tauri dev` or packaged binary
- Responsibilities:
  - Tauri window creation
  - System tray integration
  - File dialogs via Tauri plugins
  - Process management (spawn OpenCode server)
  - IPC bridge to WebView

**App Bootstrap (SolidJS):**
- Location: `packages/app/src/app/entry.tsx`
- Called by: Root router
- Responsibilities:
  - Determine OpenCode server URL (Tauri loopback vs web proxy vs env override)
  - Initialize provider stack (Server, GlobalSDK, GlobalSync, Local)
  - Hand off to main `<App />`

**OpenWork Server (Node/Bun):**
- Location: `packages/server/src/cli.ts` and `packages/server/src/server.ts`
- Triggers: CLI invocation or programmatic `createServer()`
- Responsibilities:
  - Parse CLI args and config
  - Load workspace list
  - Create HTTP server (listen on configured port)
  - Initialize approval service, token service, audit log
  - Handle workspace creation/deletion
  - Proxy OpenCode requests with auth/approval interception

**Orchestrator (CLI Runner):**
- Location: `packages/orchestrator/src/cli.ts`
- Triggers: `openwork-orchestrator` command-line invocation
- Responsibilities:
  - TUI control surface for running tasks
  - Session management via OpenCode SDK
  - Event streaming and display
  - (Currently minimal - main focus is server/UI)

## Error Handling

**Strategy:** Layered with clear user-facing messages and technical details for developers.

**Patterns:**

- **SDK Errors**: `@opencode-ai/sdk/v2` throws typed errors, caught at context layer
- **Server Errors**: OpenWork server returns structured JSON with error code, message, details
- **UI Errors**: Caught in components via error boundaries or try-catch, displayed in modals/toasts
- **Permission Denial**: Treated as recoverable - shows "denied by user" in session timeline
- **Network Errors**: Server context tracks connection health, UI shows reconnect prompt

**Files:**
- `packages/server/src/errors.ts`: ApiError class with code/message/details
- `packages/app/src/app/components/confirm-modal.tsx`: Error modal display
- `packages/app/src/app/utils/`: Error normalization and handling

## Cross-Cutting Concerns

**Logging:**
- Client: `console.log/warn/error` or `perf-log.ts` for performance
- Server: OpenTelemetry-style JSON or pretty text to stdout (configured via `--log-format`)
- File: `packages/server/src/server.ts` (createServerLogger)

**Validation:**
- Server: `packages/server/src/validators.ts` (sanitize command names, MCP names, paths)
- Client: Implicit via TypeScript and SDK types

**Authentication:**
- Desktop (Tauri): No auth required; OpenCode runs on loopback
- Web/Remote: OpenWork server auth via bearer token (CLI `--token` or env `OPENWORK_TOKEN`)
- Scope-based: `owner` / `collaborator` / `viewer` (defined in server config)

**Authorization:**
- Workspace access: OpenWork server checks token scope
- Folder access: Two-tier (UI picker + OpenCode permission requests)
- Operations: Approval workflow (auto vs manual) before sensitive actions

**Caching:**
- Message caching: SSE event store in session context (last 140 messages by default)
- File caching: OpenCode SDK internal caching of file read results
- Config caching: Workspace info cached in session context

**Rate Limiting:**
- Server-side: Configurable per operation (currently permissive, no built-in limits)
- Client-side: Composer debounces file search

---

*Architecture analysis: 2026-03-17*
