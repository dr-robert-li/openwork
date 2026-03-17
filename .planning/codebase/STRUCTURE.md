# Codebase Structure

**Analysis Date:** 2026-03-17

## Directory Layout

```
openwork/
├── packages/
│   ├── app/                      # Desktop/web SolidJS UI application
│   │   ├── src/
│   │   │   ├── app/
│   │   │   │   ├── components/   # UI components (pages, modals, widgets)
│   │   │   │   ├── context/      # Solid.js context providers and stores
│   │   │   │   ├── lib/          # Utilities: SDK, Tauri, OpenWork server, etc.
│   │   │   │   ├── pages/        # Route page components
│   │   │   │   ├── state/        # State export re-exports
│   │   │   │   ├── utils/        # App utilities (providers, persist, etc.)
│   │   │   │   ├── app.tsx       # Main app routing and modal management
│   │   │   │   ├── constants.ts  # App-level constants
│   │   │   │   ├── entry.tsx     # Provider initialization
│   │   │   │   ├── theme.ts      # Theme configuration
│   │   │   │   ├── types.ts      # TypeScript app types
│   │   │   │   └── index.css     # Global styles
│   │   │   ├── i18n/             # Internationalization (en, zh, vi)
│   │   │   ├── index.tsx         # Vite entry point
│   │   │   └── styles/           # Global style utilities
│   │   ├── index.html            # HTML template
│   │   ├── package.json          # Dependencies
│   │   ├── vite.config.ts        # Build config
│   │   ├── tailwind.config.ts    # Tailwind CSS config
│   │   └── tsconfig.json         # TypeScript config
│   │
│   ├── server/                   # OpenWork server (Node/Bun)
│   │   ├── src/
│   │   │   ├── server.ts         # Main HTTP request handler
│   │   │   ├── cli.ts            # CLI argument parsing and startup
│   │   │   ├── types.ts          # TypeScript types (WorkspaceInfo, ApprovalConfig, etc.)
│   │   │   ├── approvals.ts      # Permission/approval workflow
│   │   │   ├── audit.ts          # Audit logging
│   │   │   ├── commands.ts       # OpenCode command management
│   │   │   ├── config.ts         # Server configuration loading
│   │   │   ├── errors.ts         # Error classes and formatting
│   │   │   ├── events.ts         # Event store (reload triggers)
│   │   │   ├── file-sessions.ts  # Temporary file transfer sessions
│   │   │   ├── frontmatter.ts    # Skill/command frontmatter parsing
│   │   │   ├── jsonc.ts          # JSONC file reading/writing
│   │   │   ├── mcp.ts            # MCP (Model Context Protocol) management
│   │   │   ├── plugins.ts        # OpenCode plugin management
│   │   │   ├── scheduler.ts      # Scheduled job management
│   │   │   ├── skills.ts         # Skill (OpenPackage) management
│   │   │   ├── skill-hub.ts      # Skill registry integration
│   │   │   ├── tokens.ts         # Auth token generation and validation
│   │   │   ├── workspace-files.ts# Workspace path constants
│   │   │   ├── workspaces.ts     # Workspace discovery and management
│   │   │   ├── validators.ts     # Input validation helpers
│   │   │   ├── utils.ts          # General utilities
│   │   │   ├── *.test.ts         # Unit tests (co-located)
│   │   │   └── *.e2e.test.ts     # E2E tests
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── bunfig.toml           # Bun runtime config
│   │
│   ├── desktop/                  # Tauri desktop application
│   │   ├── src-tauri/
│   │   │   ├── src/
│   │   │   │   └── main.rs       # Rust entry point, window management
│   │   │   ├── tauri.conf.json   # Tauri configuration
│   │   │   └── Cargo.toml        # Rust dependencies
│   │   └── package.json
│   │
│   ├── web/                      # Next.js web application (landing/marketing)
│   │   ├── app/                  # Next.js app directory
│   │   ├── components/           # Shared React components
│   │   ├── middleware.ts         # Next.js middleware
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── orchestrator/             # CLI orchestrator (limited)
│   │   ├── src/
│   │   │   ├── cli.ts            # CLI entry
│   │   │   └── tui/              # TUI components
│   │   ├── package.json
│   │   └── tsconfig.json
│   │
│   ├── opencode-router/          # OpenCode router service (infrastructure)
│   ├── openwork/                 # Workspace type definitions
│   ├── docs/                     # Documentation site
│   └── landing/                  # Landing page
│
├── services/
│   ├── den/                      # Distributed Engine (infrastructure)
│   ├── den-worker-runtime/       # Worker runtime for cloud deployment
│   └── openwork-share/           # Sharing service (bundles/skills)
│
├── scripts/                      # Build and release scripts
│   ├── build.mjs                 # Main build orchestrator
│   ├── dev-*.sh                  # Development startup scripts
│   └── release/                  # Release workflow scripts
│
├── packaging/                    # Packaging and distribution
│   ├── docker/                   # Docker compose for development
│   └── aur/                      # Arch Linux packaging
│
├── .opencode/                    # OpenCode workspace config (in-repo)
├── .planning/                    # Planning documents (GSD)
│   └── codebase/                 # Codebase analysis documents
├── docs/                         # User documentation
├── patches/                      # pnpm patches for dependencies
│
├── ARCHITECTURE.md               # High-level architecture overview
├── README.md                     # Project overview
├── package.json                  # Root workspace config
├── pnpm-workspace.yaml           # Workspace definition
└── tsconfig.json                 # Root TypeScript config
```

## Directory Purposes

**packages/app:**
- Purpose: OpenWork client UI (desktop + web)
- Primary tech: SolidJS, Vite, TypeScript, Tauri (desktop only)
- Contains: Pages, components, contexts, utilities, i18n
- Key files: `packages/app/src/app/app.tsx` (main routing), `packages/app/src/index.tsx` (entry)

**packages/server:**
- Purpose: OpenWork control plane (workspace management, approvals, filesystem ops)
- Primary tech: Node.js/Bun, TypeScript, Express-like HTTP handling
- Contains: HTTP handlers, workspace config, approval workflows, audit logs
- Key files: `packages/server/src/server.ts` (HTTP handler), `packages/server/src/cli.ts` (CLI)

**packages/desktop:**
- Purpose: Desktop app packaging via Tauri
- Primary tech: Rust (Tauri framework), system integration
- Contains: Window management, file dialogs, system tray, IPC bridges
- Key files: `packages/desktop/src-tauri/src/main.rs`

**packages/web:**
- Purpose: Web-hosted OpenWork (landing, authentication, workspace browser)
- Primary tech: Next.js, React, TypeScript
- Contains: Routes, pages, middleware
- Note: Separate from `packages/app` which is the shared UI

**packages/orchestrator:**
- Purpose: CLI-based task runner (minimal, mostly scaffolding)
- Primary tech: Node.js/Bun, TypeScript
- Contains: CLI argument parsing, TUI components

**services/den:**
- Purpose: Distributed Engine infrastructure (cloud deployments)
- Contains: Worker orchestration, deployment config
- Used by: Hosted OpenWork Cloud

**services/openwork-share:**
- Purpose: Sharing service for published skills and bundles
- Contains: Bundle publishing, public listing, import endpoints

**scripts/:**
- Purpose: Build, development, and release automation
- Key scripts:
  - `build.mjs`: Orchestrates package builds
  - `dev-*.sh`: Development environment setup
  - `release/prepare.mjs`: Version bumping and changelog
  - `release/ship.mjs`: Publishing to registries

**packaging/:**
- Purpose: Distribution formats (Docker, AUR, installers)
- Contains: Docker Compose for local dev stack, Linux package definitions

## Key File Locations

**Entry Points:**

| Purpose | File | Description |
|---------|------|-------------|
| Web/Desktop UI | `packages/app/src/index.tsx` | Vite entry, router setup, platform detection |
| App initialization | `packages/app/src/app/entry.tsx` | Provider nesting, server URL resolution |
| Main app logic | `packages/app/src/app/app.tsx` | Route matching, modal management, major view logic |
| Server startup | `packages/server/src/cli.ts` | CLI arg parsing, server creation |
| Server HTTP | `packages/server/src/server.ts` | Main request handler and routing |
| Desktop app | `packages/desktop/src-tauri/src/main.rs` | Tauri window and system integration |

**Configuration:**

| Purpose | File | Description |
|---------|------|-------------|
| App constants | `packages/app/src/app/constants.ts` | Preference keys, defaults, quick-connect URLs |
| Theme | `packages/app/src/app/theme.ts` | Color scheme, CSS variables setup |
| Build (web) | `packages/app/vite.config.ts` | Vite build config, environment vars |
| Build (desktop) | `packages/desktop/src-tauri/tauri.conf.json` | Tauri window config, permissions |
| Build (server) | `packages/server/bunfig.toml` | Bun-specific config |

**Core Logic:**

| Purpose | Files | Description |
|---------|-------|-------------|
| SDK integration | `packages/app/src/app/lib/opencode.ts` | Client factory, convenience methods |
| Tauri bindings | `packages/app/src/app/lib/tauri.ts` | File dialogs, workspace discovery, IPC |
| OpenWork server client | `packages/app/src/app/lib/openwork-server.ts` | API calls to OpenWork server |
| Session state | `packages/app/src/app/context/session.ts` | Session store creation and management |
| Global SDK | `packages/app/src/app/context/global-sdk.tsx` | SDK client provider |
| Global sync | `packages/app/src/app/context/global-sync.tsx` | Event subscription and sync |
| Server context | `packages/app/src/app/context/server.tsx` | Server URL and connection state |

**Testing:**

| Purpose | File | Description |
|---------|------|-------------|
| Server tests | `packages/server/src/*.test.ts` | Unit tests (co-located) |
| Server E2E | `packages/server/src/*.e2e.test.ts` | Integration tests |
| App E2E | `packages/app/pr/` | Playwright test directory (parallel-reads) |

## Naming Conventions

**Files:**

- Components: `kebab-case.tsx` (e.g., `share-workspace-modal.tsx`)
- Utilities/libs: `kebab-case.ts` (e.g., `opencode-session.ts`)
- Pages: `kebab-case.tsx` (e.g., `scheduled.tsx`)
- Config: `camelCase.ts` or `camelCase.json` (e.g., `vite.config.ts`, `package.json`)
- Tests: `*.test.ts` or `*.spec.ts` for unit, `*.e2e.test.ts` for integration

**Directories:**

- Feature/module: `kebab-case/` (e.g., `src-tauri/`, `opencode-router/`)
- Namespaced groups: `plural-noun/` (e.g., `components/`, `contexts/`, `pages/`, `services/`)
- Utilities: `lib/`, `utils/`, `helpers/`

**Exports:**

- Default export: Main component/function (pages, entry points)
- Named exports: Utilities, types, helpers
- Type imports: `import type { TypeName } from "..."` (separate from value imports)

## Where to Add New Code

**New Page/Route:**
1. Create file: `packages/app/src/app/pages/my-feature.tsx`
2. Default export the component
3. Add route in `packages/app/src/app/app.tsx` (Route matching)
4. If complex, create accompanying context in `packages/app/src/app/context/`

**New Component:**
1. Create file: `packages/app/src/app/components/my-component.tsx`
2. Default export component (or named if re-exported from index)
3. Keep component single-purpose
4. If it's a modal, follow modal naming pattern (`*-modal.tsx`)

**New Server API Endpoint:**
1. Add handler function in `packages/server/src/server.ts`
2. Add route pattern matching for method/path
3. Add auth/approval policy to `resolveApiPolicy()`
4. Document endpoint in comments with auth requirement
5. Write tests in `packages/server/src/server.test.ts` or new `*-handler.test.ts`

**New Utility/Library:**
1. Desktop/Tauri bindings: `packages/app/src/app/lib/tauri.ts` (extend)
2. App utilities: `packages/app/src/app/utils/` (new file)
3. Server utilities: `packages/server/src/utils.ts` (extend)

**New Skill/Command:**
1. Skill: `.opencode/skills/my-skill/SKILL.md` (repository includes in-repo skills)
2. Command: `.opencode/commands/my-command.md` (markdown file with frontmatter)
3. Format: YAML frontmatter + Markdown body (parsed by `frontmatter.ts`)

**New State/Context:**
1. Create file: `packages/app/src/app/context/my-context.tsx` or `.ts`
2. Use Solid.js `createContext()` for type-safe context
3. Create provider component (for `.tsx`) or export factory (for `.ts`)
4. Re-export from `packages/app/src/app/state/` if it's a major store
5. Nest in `packages/app/src/app/entry.tsx` if it's foundational

**New Internationalization:**
1. Add translation keys to `packages/app/src/i18n/locales/en.ts`
2. Add translations for each locale: `zh.ts`, `vi.ts`
3. Import locale object in `packages/app/src/i18n/index.ts`
4. Use `useI18n()` in components (from i18n context)

## Special Directories

**packages/app/pr/:**
- Purpose: Parallel-reads test directory (Playwright E2E)
- Generated: Yes (by Playwright)
- Committed: No (git-ignored)
- Contains: Test artifacts, traces, screenshots

**packages/app/public/:**
- Purpose: Static assets served by Vite
- Generated: No
- Committed: Yes
- Contains: Favicon, app icons, splash screens

**packages/server/script/:**
- Purpose: Development and utility scripts
- Generated: No
- Committed: Yes
- Examples: workspace setup, database migrations (if applicable)

**services/den/:**
- Purpose: Cloud infrastructure (not primary codebase)
- Generated: No
- Committed: Yes
- Contains: Deployment manifests, worker configs

**.opencode/:**
- Purpose: OpenCode workspace configuration (skills, commands, config)
- Generated: Partially (when skills are installed)
- Committed: Yes (initial config)
- Contains:
  - `commands/`: Markdown files with OpenCode commands
  - `skills/`: Installed OpenPackages and custom skills
  - `config.json`: OpenCode engine configuration (optional)

**.planning/codebase/:**
- Purpose: GSD codebase analysis documents
- Generated: Yes (by map-codebase command)
- Committed: Yes
- Contains: ARCHITECTURE.md, STRUCTURE.md, CONVENTIONS.md, TESTING.md, CONCERNS.md, INTEGRATIONS.md, STACK.md

**scripts/:**
- Purpose: Build and release automation
- Generated: No
- Committed: Yes
- Key scripts are npm run targets in root `package.json`

## Build Artifacts & Ignored Paths

**gitignore patterns (relevant):**
- `node_modules/`, `dist/`, `build/`, `.turbo/` (build outputs)
- `*.test.ts`, `.env`, `.env.local` (sensitive, test artifacts)
- `pnpm-debug.log`, `*.log` (runtime logs)
- Desktop: `target/` (Rust build), `src-tauri/target/`

**Generated (not committed):**
- `packages/app/dist/` (Vite build output)
- `packages/server/dist/` (TypeScript output)
- `packages/desktop/src-tauri/target/` (Rust build)
- Any `node_modules/` directory
- `.turbo/` cache directory

---

*Structure analysis: 2026-03-17*
