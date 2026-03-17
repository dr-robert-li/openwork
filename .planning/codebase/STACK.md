# Technology Stack

**Analysis Date:** 2026-03-17

## Languages

**Primary:**
- TypeScript 5.4-5.6 - Entire monorepo codebase (packages and services)
- JavaScript - Build scripts and configuration files

**Secondary:**
- Node.js - Backend runtime and CLI tools
- Bun - Runtime for server-side TypeScript execution (alternative to Node.js)

## Runtime

**Environment:**
- Node.js v24.10.0+ (primary)
- Bun v1.2.21+ (used for build scripts and CLI execution)

**Package Manager:**
- pnpm v10.27.0
- Lockfile: `pnpm-lock.yaml` (present)

## Frameworks

**Frontend UI (SolidJS):**
- solid-js 1.9.0-1.9.9 - Reactive UI framework for desktop/web applications
- @solidjs/router 0.15.4 - Client-side routing
- vite 6.0.1 - Build tool for SolidJS applications

**Frontend Web (React):**
- next 14.2.5 - React framework for web and landing page applications
- react 18.2.0 - React library
- react-dom 18.2.0 - DOM rendering
- next 16.1.6 - Used in openwork-share service (newer version)

**Backend/Server:**
- express 4.19.2 - Web server for den service (`services/den`)
- bun - Runtime/CLI execution (replaces Node.js for performance)

**CLI/Desktop:**
- @tauri-apps/api 2.0.0 - Tauri desktop integration
- @tauri-apps/cli 2.0.0 - Tauri CLI for building desktop apps
- commander 12.1.0 - CLI argument parsing (opencode-router)
- pino 9.6.0 - Logging framework

**Terminal UI:**
- @opentui/core 0.1.77 - Terminal UI components
- @opentui/solid 0.1.77 - SolidJS bindings for terminal UI

## Testing & Development

**Build/Compile:**
- tsc (TypeScript compiler) - Type checking and compilation
- vite-plugin-solid 2.11.0 - SolidJS support for Vite

**Testing:**
- bun test - Built-in test runner (packages/server)
- @playwright/test 1.51.1 - E2E testing (openwork-share service)
- node --test - Native Node.js test runner (openwork-share service)

**Linting/Formatting:**
- Not explicitly configured in main package.json files (detect via eslint/prettier configs if present)

## Key Dependencies

**Critical Infrastructure:**
- @opencode-ai/sdk 1.1.31 - Core SDK for OpenCode client functionality (used across app, orchestrator, router)
- opencode-router 0.11.147 - Slack/Telegram bridge router (dependency of orchestrator)
- openwork-server 0.11.147 - Filesystem-backed API server (dependency of orchestrator)

**Database/ORM:**
- drizzle-orm 0.45.1 - Type-safe ORM for database queries (`services/den`)
- drizzle-kit 0.31.9 - Schema generation and migrations (`services/den`)
- mysql2 3.11.3 - MySQL database driver (`services/den`)
- better-sqlite3 - Built-in dependency (pnpm onlyBuiltDependencies) for local development

**Authentication:**
- better-auth 1.4.18 - Authentication framework (`services/den`)

**Messaging & Communication:**
- @slack/web-api 7.13.0 - Slack API client (opencode-router)
- @slack/socket-mode 2.0.5 - Slack Socket Mode connection (opencode-router)
- grammy 1.39.3 - Telegram bot framework (opencode-router)

**UI Components & Styling:**
- @radix-ui/colors 3.0.0 - Color palette
- tailwindcss 4.1.18 - Utility-first CSS framework
- @tailwindcss/vite 4.1.18 - Vite integration for Tailwind
- lucide-solid 0.562.0 - Icon library for SolidJS
- lucide-react 0.577.0 - Icon library for React
- @paper-design/shaders-react 0.0.71 - Visual effects (landing, openwork-share)
- framer-motion 12.35.1 - Animation library (landing page)

**Code Editors & Markdown:**
- @codemirror/commands 6.8.0 - Text editor commands
- @codemirror/lang-markdown 6.3.3 - Markdown language support
- @codemirror/language 6.11.0 - Language definition framework
- @codemirror/state 6.5.2 - Editor state management
- @codemirror/view 6.38.0 - Editor DOM rendering
- marked 17.0.1 - Markdown parser

**Data Processing:**
- jsonc-parser 3.2.1-3.3.1 - Parse JSON with comments
- yaml 2.6.1-2.8.1 - YAML parser
- minimatch 10.0.1 - Glob pattern matching

**Utilities:**
- dotenv 16.4.5-16.4.7 - Environment variable loading
- zod 4.3.6 - Schema validation
- fuzzysort 3.1.0 - Fuzzy search (app)
- @tanstack/solid-virtual 3.13.19 - Virtualization for SolidJS lists
- @solid-primitives/storage 4.3.3 - Browser storage primitives
- @solid-primitives/event-bus 1.1.2 - Event bus for SolidJS
- cors 2.8.5 - CORS middleware (den service)
- ulid 2.3.0 - ULID generation (openwork-share)
- @vercel/blob 0.27.0 - Vercel Blob storage client (openwork-share)

**Plugins:**
- @tauri-apps/plugin-deep-link 2.4.7 - Deep linking support
- @tauri-apps/plugin-dialog 2.6.0 - Native dialogs
- @tauri-apps/plugin-http 2.5.6 - HTTP requests
- @tauri-apps/plugin-opener 2.5.3 - Open files/URLs
- @tauri-apps/plugin-process 2.3.1 - Process management
- @tauri-apps/plugin-updater 2.9.0 - Auto-update capability

## Configuration

**Environment Variables:**
- `OPENWORK_DEV_MODE=1` - Development mode flag (used across all dev scripts)
- `VITE_OPENWORK_URL` - OpenWork server URL
- `VITE_OPENCODE_URL` - OpenCode server URL
- `VITE_OPENWORK_WORKSPACE_ID` - Workspace identifier
- `VITE_OPENWORK_PUBLISHER_BASE_URL` - Default: `https://share.openwork.software`
- `OPENWORK_DATA_DIR` - Data directory for OpenWork (default: `$HOME/.openwork/openwork-orchestrator-dev`)
- Database and service configs in `services/den/.env`

**Build Configuration:**
- `pnpm-workspace.yaml` - Monorepo workspace definition
- Individual `tsconfig.json` per package (all using TypeScript strict mode)
- `vite.config.ts` - Vite build configuration for UI applications
- `next.config.js` (if present) - Next.js configuration for web/landing

**Monorepo Structure:**
- Workspace packages in `packages/`: app, desktop, landing, opencode-router, orchestrator, server, web
- Services in `services/`: den (provisioning backend), openwork-share (sharing service)

## Platform Requirements

**Development:**
- pnpm v10.27.0 (for workspace management)
- Node.js v24.10.0 or Bun v1.2.21+
- TypeScript 5.4+ (compiler available via pnpm)
- macOS/Linux/Windows (cross-platform support via Tauri, Bun, Node.js)

**Production/Deployment:**
- Render.com - Worker provisioning and deployment (configured via env vars)
- Vercel - Frontend deployment support (openwork-share service)
- Docker - Containerization for deployed services
- Tauri - Desktop application distribution

---

*Stack analysis: 2026-03-17*
