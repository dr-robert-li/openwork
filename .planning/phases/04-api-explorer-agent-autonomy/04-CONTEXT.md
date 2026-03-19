# Phase 4: API Explorer & Agent Autonomy - Context

**Gathered:** 2026-03-19
**Status:** Ready for planning

<domain>
## Phase Boundary

Agent-driven OpenAPI exploration, autonomous MCP server generation with approval gate, tools/skills creation, static analysis safety gate, right-side in-session management panel, and all four dedicated nav pages (Secrets Vault, MCP Discovery, API Explorer, Knowledge Base) accessible in both Desktop and Web modes. This is the capstone phase — it orchestrates all three prior pillars.

</domain>

<decisions>
## Implementation Decisions

### API Explorer Page
- Three spec input methods:
  - URL input field at top of page — paste a spec URL, system fetches and parses
  - Paste raw spec — text area for JSON/YAML OpenAPI content directly
  - Agent auto-discovers — agent can call an "explore API" tool that fetches spec from base URL + common paths (/openapi.json, /swagger.json, /docs)
- Endpoint display: grouped by path as tree/accordion
  - Left side: paths as collapsible nodes
  - Expand a path to see HTTP methods (GET/POST/PUT/DELETE)
  - Each method shows: summary, parameters table (name, type, required, description), request body schema, response schemas (200/400/500 with examples)
- "Generate MCP Server" button available per-spec (not per-endpoint) — generates a server wrapping ALL endpoints from the spec

### Agent MCP Generation
- Two trigger paths (same approval flow for both):
  - User clicks "Generate MCP Server" on the Explorer page → agent generates in background → approval modal
  - Agent autonomously recognizes API need during conversation → fetches spec → generates → presents for approval
- Approval modal: side-by-side view
  - Left: API spec endpoints (path, method, summary)
  - Right: Generated MCP tools (tool name, description, mapped endpoint)
  - Visual mapping of what was generated from what
- Generates MCP server wrapping entire spec (not selected endpoints)
- After approval: auto-register in MCP Discovery (Agent-generated tier), auto-install to opencode.json, auto-create vault secrets with $SECRET wiring only if API requires auth

### Approval & Safety Gates
- Static analysis: shows dangerous patterns highlighted in red + explanation. User can either ask agent to regenerate OR force-approve (with extra "I understand the risks" confirmation)
- Agent creates (new tools/skills): auto-approved — user sees notification + undo option. No modal.
- Agent updates: diff-style approval showing what changed
- Agent deletes: modal with impact assessment — shows what's being deleted, which sessions/MCP servers reference it, requires typed item name to confirm
- Extends existing OpenWork permission request/reply pattern

### Right-Side Management Panel
- Content shows four sections:
  - Connected MCP servers (list with status dots and tool counts)
  - Agent-created tools (tools/skills created or registered during this session)
  - Available APIs (APIs explored via OpenAPI spec with endpoint counts)
  - KB context (knowledge base items injected into this session's context)
- Behavior: collapsible toggle — icon button toggles open/closed. Closed by default, opens when agent creates/installs something.
- Takes ~25% width when open
- Actions available from panel:
  - Disconnect MCP server (stop using in session, not uninstall)
  - View tool details (description, parameters, providing MCP server)
  - Delete agent artifact (triggers delete approval flow)
  - Open in full page (link to Vault, Discovery, Explorer, or KB page)

### Navigation Completeness (PLAT-01)
- All four dedicated pages accessible from main dashboard navigation:
  - Secrets Vault (Key icon) — Phase 1
  - MCP Discovery (Box icon, replaces old Extensions) — Phase 2
  - Knowledge Base (BookOpen icon) — Phase 3
  - API Explorer (Code icon) — Phase 4
- Works in both Desktop (Tauri) and Web deployment modes

### Claude's Discretion
- OpenAPI parser library choice (openapi-typescript vs @scalar/openapi-parser)
- Agent prompt structure for MCP wrapper generation
- Exact static analysis patterns beyond eval/exec/shell:true
- Panel section collapse/expand defaults
- Keyboard shortcuts for panel toggle
- How agent-created tool notifications appear (toast style/duration)
- Error handling for spec parsing failures

</decisions>

<specifics>
## Specific Ideas

- Side-by-side approval view is critical — users need to see the mapping between API endpoints and generated MCP tools to make informed approval decisions
- Static analysis "show both + force-approve" gives power users escape hatch while keeping the safety gate visible
- Auto-approve creates with undo option keeps agent flow fast without blocking on every new tool — but deletes are always explicit
- Delete modal requiring typed item name is the strongest confirmation pattern (prevents accidental approval)
- Collapsible panel opens on agent activity so users are aware of changes without being interrupted
- "Open in full page" links from the panel provide escape hatches to deeper management — the panel is a summary view, not a replacement

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `packages/server/src/approvals.ts`: Existing approval workflow with permission request/reply pattern — extend for agent artifact approvals
- `packages/server/src/mcp.ts` + `registry-source.ts`: MCP config management and discovery registration — use for agent-generated server registration
- `packages/server/src/vault.ts`: SecretsService for $SECRET auto-wiring on generated server credentials
- `packages/app/src/app/components/mcp-install-modal.tsx`: Preview modal pattern with full details before action — reference for approval modal
- `packages/app/src/app/components/mcp-trust-badge.tsx`: Trust tier badges — reuse "Agent" purple badge for agent-generated content
- `packages/app/src/app/pages/mcp-discovery.tsx`: Card grid + search + filter pattern
- `packages/app/src/app/lib/openwork-server.ts`: API client with all vault/KB/discovery functions — extend with explorer endpoints
- `packages/app/src/app/pages/dashboard.tsx`: Tab navigation — add Explorer tab and panel toggle

### Established Patterns
- SolidJS signals + stores, Tailwind/Radix colors, Lucide icons, i18n
- Modal: centered dialog, backdrop blur, header/content/footer
- Three-dot action menu pattern (from MCP Discovery cards)
- Toast notifications for transient feedback
- Permission request/reply flow for user approval

### Integration Points
- `packages/server/src/server.ts`: Add explorer endpoints (parse-spec, generate-mcp, approve, static-analysis)
- `packages/app/src/app/pages/dashboard.tsx`: Add "API Explorer" tab + right-side panel toggle
- `packages/app/src/app/app.tsx`: Wire Explorer page route
- Phase 2 registry: register agent-generated servers as "Agent" trust tier
- Phase 1 vault: auto-create secrets when generated MCP needs auth
- Phase 3 KB: panel shows KB context items from session auto-retrieval
- Existing approval system: extend for agent artifact create/update/delete

</code_context>

<deferred>
## Deferred Ideas

- KB → MCP → API fallback routing chain (noted from Phase 3 discussion — agent autonomously routes between knowledge base, MCP servers, and raw APIs based on what's available. The infrastructure is in place after all 4 phases; the routing intelligence would be a v1.x enhancement.)

</deferred>

---

*Phase: 04-api-explorer-agent-autonomy*
*Context gathered: 2026-03-19*
