---
phase: 02-mcp-discovery
plan: 02
subsystem: ui
tags: [solidjs, tailwind, mcp, discovery, vault, modal, wizard]

# Dependency graph
requires:
  - phase: 02-mcp-discovery/02-01
    provides: GET /mcp/discover endpoint, McpDiscoveryEntry types, discovery.list() client method
  - phase: 01-secrets-vault
    provides: vault createSecret() API, $SECRET ref auto-wiring on POST /vault
provides:
  - MCP Discovery page replacing old Extensions/MCP tab
  - McpDiscoveryCard component with trust badge, status dot, three-dot menu
  - McpTrustBadge component (four-tier: official/registry/user/agent)
  - McpInstallModal with full tool list (MCP-07 anti-poisoning), warning banner, inline secrets, vault auto-wiring
  - McpUploadWizard with three modes (URL/command, JSON import, step-by-step form)
  - mcp-discovery.ts client library (fetchDiscoveryEntries, listToolsForServer)
  - mcpDiscovery i18n namespace (15 keys)
affects: [03-agent-loop, 04-openapi-actions]

# Tech tracking
tech-stack:
  added: []
  patterns:
    - Toast signal pattern (createSignal + createEffect timeout + onCleanup) for ephemeral notifications
    - Skeleton loader grid (shimmer rectangles) during initial data fetch
    - CVE-2025-6514 anti-poisoning: untruncated tool descriptions in modal, yellow warning banner for non-official servers
    - Vault auto-wiring: POST /vault saves secret and injects $SECRET ref into MCP server config
    - listToolsForServer: lazy-loads tool metadata via MCP SDK StreamableHTTPClientTransport on modal open

key-files:
  created:
    - packages/app/src/app/pages/mcp-discovery.tsx
    - packages/app/src/app/components/mcp-discovery-card.tsx
    - packages/app/src/app/components/mcp-trust-badge.tsx
    - packages/app/src/app/components/mcp-install-modal.tsx
    - packages/app/src/app/components/mcp-upload-wizard.tsx
    - packages/app/src/app/lib/mcp-discovery.ts
  modified:
    - packages/app/src/app/pages/dashboard.tsx
    - packages/app/src/i18n/locales/en.ts

key-decisions:
  - "Card click opens install modal (not direct install) — modal is the trust gate showing full tool descriptions before commit"
  - "listToolsForServer lazy-loads on modal open via MCP SDK optional peer — avoids blocking card grid render"
  - "User upload = immediate install via existing addMcp() — pre-install catalog persistence deferred as noted in plan"
  - "dashboard.tsx wires mcp tab to McpDiscoveryPage, plugins tab retains ExtensionsView — clean separation"

patterns-established:
  - "Trust gate pattern: preview modal with untruncated tool descriptions and warning banner before any install action"
  - "Skeleton grid: 8-card shimmer placeholder during initial discovery fetch"
  - "Three-dot menu on installed cards for contextual actions (remove) without cluttering card layout"

requirements-completed: [MCP-01, MCP-02, MCP-03, MCP-04, MCP-05, MCP-06, MCP-07, MCP-08]

# Metrics
duration: 15min
completed: 2026-03-19
---

# Phase 02 Plan 02: MCP Discovery UI Summary

**App-store-style MCP Discovery page with card grid, trust tier badges, anti-poisoning install modal (CVE-2025-6514), inline vault-wired secret fields, and three-mode upload wizard replacing the old Extensions tab**

## Performance

- **Duration:** ~15 min
- **Started:** 2026-03-19T04:07:56Z
- **Completed:** 2026-03-19T04:08:03Z (tasks), checkpoint approved 2026-03-19
- **Tasks:** 3 (2 auto + 1 checkpoint:human-verify)
- **Files modified:** 8

## Accomplishments

- Card grid discovery page with search, source filter (All/Official/Registry/User/Agent), skeleton loader, and toast notifications replacing the old MCP/Extensions tab
- McpInstallModal with full untruncated tool descriptions (MCP-07 anti-poisoning safeguard), yellow warning banner for non-official servers, inline secret input fields with eye-toggle reveal, and vault auto-wiring of $SECRET refs on install
- McpUploadWizard supporting three input modes: Quick Add (URL/npx command auto-detection), Import Config (JSON/YAML with zod validation), and Step-by-Step wizard with live tool preview
- Trust tier shield badges (green=official, amber=registry, blue=user, purple=agent) on every card
- Health status dots on installed server cards reflecting real-time connection state
- Three-dot menu uninstall flow with ConfirmModal confirmation dialog

## Task Commits

Each task was committed atomically:

1. **Task 1: Discovery page, card component, trust badge, and routing** - `17a62960` (feat)
2. **Task 2: Install preview modal, upload wizard, and vault integration** - `e6849e5d` (feat)
3. **Task 3: Visual and functional verification** - checkpoint:human-verify — user approved

## Files Created/Modified

- `packages/app/src/app/pages/mcp-discovery.tsx` - Main discovery page: card grid, search, source filter, skeleton loader, toast, modal wiring (336 lines)
- `packages/app/src/app/components/mcp-discovery-card.tsx` - Single server card with trust badge, status dot, install/connected button, three-dot menu (172 lines)
- `packages/app/src/app/components/mcp-trust-badge.tsx` - Shield badge component with four tier styles (49 lines)
- `packages/app/src/app/lib/mcp-discovery.ts` - fetchDiscoveryEntries() + listToolsForServer() MCP SDK wrapper (99 lines)
- `packages/app/src/app/components/mcp-install-modal.tsx` - Preview/install modal with full tool list, secret fields, warning banner (369 lines)
- `packages/app/src/app/components/mcp-upload-wizard.tsx` - Three-mode upload wizard: URL/command, JSON import, step-by-step form (707 lines)
- `packages/app/src/app/pages/dashboard.tsx` - Wired mcp tab to McpDiscoveryPage, plugins tab retains ExtensionsView
- `packages/app/src/i18n/locales/en.ts` - Added mcpDiscovery namespace with 15 i18n keys

## Decisions Made

- Card click opens the install modal (not direct install) — the modal acts as a trust gate, requiring the user to see full tool descriptions before committing to install. This is the CVE-2025-6514 anti-poisoning measure.
- `listToolsForServer()` lazy-loads tool metadata on modal open via MCP SDK StreamableHTTPClientTransport with 10-second timeout — avoids blocking the card grid render for all servers simultaneously.
- User upload = immediate install via existing `addMcp()` — pre-install catalog persistence (user-mcp-catalog.json) deferred as the plan permitted ("Claude's discretion").
- `dashboard.tsx` (not `app.tsx`) was the actual routing file — routed mcp tab to McpDiscoveryPage; plugins tab preserved with ExtensionsView.

## Deviations from Plan

None — plan executed as written. The only practical deviation was that the routing hook was in `dashboard.tsx` (not `app.tsx` as listed in the plan), which was handled by finding the actual component structure during Task 1.

## Issues Encountered

None — TypeScript compiled cleanly for all 8 files. 134/134 server tests passed. The optional MCP SDK peer dependency for `listToolsForServer()` was handled gracefully with a try/catch and null-on-failure return.

## User Setup Required

None — no external service configuration required. Vault integration uses existing secrets infrastructure from Phase 01.

## Next Phase Readiness

- MCP Discovery UI complete; agents can now discover, preview, and install MCP servers through a trust-gated GUI
- All MCP-01 through MCP-08 requirements addressed
- Phase 03 (agent loop) can consume the installed MCP server list via existing GET /mcp endpoint
- No blockers from this phase

---
*Phase: 02-mcp-discovery*
*Completed: 2026-03-19*
