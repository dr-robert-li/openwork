# Phase 4: API Explorer & Agent Autonomy - Research

**Researched:** 2026-03-19
**Domain:** OpenAPI spec parsing, MCP server code generation, agent approval gates, in-session management panel, nav completeness
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

#### API Explorer Page
- Three spec input methods: URL input field, paste raw spec text area, agent auto-discover via "explore API" tool
- Endpoint display: grouped by path as tree/accordion, left side collapsible path nodes, expand to see HTTP methods with summary/parameters/request body/response schemas
- "Generate MCP Server" button per-spec (not per-endpoint) — wraps ALL endpoints

#### Agent MCP Generation
- Two trigger paths use the same approval flow: user clicks "Generate MCP Server" OR agent autonomously recognizes API need
- Approval modal: side-by-side — left: API endpoints (path/method/summary), right: generated MCP tools (name/description/mapped endpoint)
- Generates MCP server wrapping entire spec
- After approval: auto-register in AgentGeneratedSource (agent tier), auto-install to opencode.json, auto-create vault secrets with $SECRET wiring only if API requires auth

#### Approval & Safety Gates
- Static analysis shows dangerous patterns highlighted in red + explanation; user can regenerate OR force-approve with "I understand the risks" extra confirmation
- Agent creates (new tools/skills): auto-approved — toast notification + undo option, no modal
- Agent updates: diff-style approval modal showing what changed
- Agent deletes: modal with impact assessment, requires typed item name to confirm
- Extends existing OpenWork permission request/reply pattern

#### Right-Side Management Panel
- Four sections: Connected MCP servers, Agent-created tools, Available APIs, KB context
- Collapsible toggle (icon button), closed by default, auto-opens when agent creates/installs something
- ~25% width when open
- Actions: disconnect MCP server, view tool details, delete agent artifact (triggers delete approval), open in full page

#### Navigation Completeness (PLAT-01)
- All four pages accessible from main dashboard nav: Secrets Vault (Key icon), MCP Discovery (Box icon), Knowledge Base (BookOpen icon), API Explorer (Code icon)
- Works in Desktop (Tauri) and Web modes

### Claude's Discretion
- OpenAPI parser library choice (openapi-typescript vs @scalar/openapi-parser)
- Agent prompt structure for MCP wrapper generation
- Exact static analysis patterns beyond eval/exec/shell:true
- Panel section collapse/expand defaults
- Keyboard shortcuts for panel toggle
- How agent-created tool notifications appear (toast style/duration)
- Error handling for spec parsing failures

### Deferred Ideas (OUT OF SCOPE)
- KB → MCP → API fallback routing chain (agent autonomously routes between KB, MCP servers, and raw APIs — the routing intelligence is a v1.x enhancement after all 4 phases are in place)

</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| API-01 | User or agent can provide an OpenAPI/Swagger spec URL and the system parses and maps all endpoints | openapi-typescript v7 `openapiTS()` programmatic API confirms URL, string, and object inputs supported; YAML handled via existing `yaml` package |
| API-02 | API Explorer page displays discovered endpoints with methods, parameters, and response schemas | OpenAPI 3.x spec structure maps cleanly to path/method/parameters/requestBody/responses — standard traversal of parsed spec object |
| API-03 | Agent can autonomously fetch an OpenAPI spec, generate an MCP server wrapper, and register it (with user approval) | `@modelcontextprotocol/sdk` McpServer class for server creation; existing `ApprovalService` + `AgentGeneratedSource` for registration pipeline |
| API-04 | Agent can create and update tools and skills from discovered API endpoints | Existing `upsertSkill()` / `upsertCommand()` server-side functions; agent-creates are auto-approved (toast + undo) |
| API-05 | Agent-initiated deletes of any artifact require explicit user approval | `ApprovalService.requestApproval()` + new agent-delete approval type with typed-name confirmation; extends existing approval infrastructure |
| API-06 | Right-side management panel shows apps, tools, and MCP servers in-session without navigating away | New collapsible SolidJS component in session.tsx layout; reads from existing MCP status state, KB session context, agent artifact tracking signal |
| API-07 | Agent-generated MCP server code is sandboxed and reviewed before registration | Static analysis via AST/regex scanning before approval modal; `vm.createContext()` or isolated Worker for sandboxed execution; approval gate is the safety checkpoint |
| PLAT-01 | New dedicated pages for Secrets Vault, MCP Discovery, API Explorer, and Knowledge Base with their own nav entries | `DashboardTab` type already has "vault" and "kb"; add "discovery" and "explorer" tabs; add nav items in dashboard sidebar using existing `navItem()` pattern |

</phase_requirements>

---

## Summary

Phase 4 is the capstone phase — it adds the API Explorer pillar and closes out the four-tab nav (PLAT-01) while implementing the agent autonomy loop (API-03 through API-07). Three prior phases have established all the infrastructure this phase needs: the vault handles $SECRET wiring, the registry handles agent-generated server registration, and the KB panel pattern demonstrates how to embed a sub-page inside the session layout.

The technical surface breaks into five concrete work areas: (1) OpenAPI spec parsing pipeline on the server (POST /workspace/:id/explorer/parse-spec), (2) MCP code generation and static analysis (POST /workspace/:id/explorer/generate-mcp), (3) new agent-artifact approval types extending the existing `ApprovalService`, (4) the in-session right-side management panel (a new SolidJS component toggled from session.tsx), and (5) the PLAT-01 nav additions that add MCP Discovery and API Explorer tabs to the dashboard sidebar. Vault and KB pages are already present in the nav but gated; removing the gate and adding two new tabs completes PLAT-01.

The critical design constraint is that the "Generate MCP Server" path — whether triggered by user click or autonomous agent action — MUST go through the same approval modal and static analysis gate. The approval infrastructure is already in place in `packages/server/src/approvals.ts`; this phase extends it with three new approval types: `mcp.agent.generate`, `artifact.update`, and `artifact.delete`.

**Primary recommendation:** Build the spec parsing + MCP generation pipeline on the server, extend ApprovalService for the three new artifact approval types, implement the management panel as a session-scoped SolidJS store + component, and add two nav tabs (discovery + explorer) to complete PLAT-01.

---

## Standard Stack

### Core (Phase 4 Net-New)

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `openapi-typescript` | ^7.13.0 | Parse OpenAPI 3.0/3.1 spec from URL, string, or object into TypeScript AST | Programmatic `openapiTS()` API confirmed; URL input supported natively; `yaml` package (already installed) handles YAML-before-parse; output is traversable AST |
| `@modelcontextprotocol/sdk` | ^1.27.1 | `McpServer` class for creating agent-generated MCP server instances | Already in STACK.md; `McpServer` + `StdioServerTransport` is the standard pattern for creating local MCP servers programmatically |

### Already Installed (No New Install)

| Library | Version | Purpose | Notes |
|---------|---------|---------|-------|
| `yaml` | ^2.x (in repo) | Parse OpenAPI YAML specs before passing to `openapiTS()` | Already in `packages/server/package.json` |
| `zod` | ^4.x (in repo) | Validate fetched spec is OpenAPI 3.x before processing | Already in monorepo |
| `node:vm` | Node 24 built-in | Sandboxed execution context for static analysis of generated code | No install; `vm.createContext()` provides isolation |

### Not Needed

| Rejected | Why |
|----------|-----|
| `@scalar/openapi-parser` | Named as alternative in ARCHITECTURE.md but `openapi-typescript` is the STACK.md recommendation, already has programmatic URL-fetch capability, and is used by OpenCode itself. No reason to add a second parser. |
| `@hey-api/openapi-ts` | Build-time SDK generation focus with plugins; overkill for runtime spec traversal |

### Installation

```bash
# From packages/server root
pnpm add openapi-typescript @modelcontextprotocol/sdk
```

---

## Architecture Patterns

### Recommended File Structure (New Files Only)

```
packages/server/src/
├── explorer.ts              # OpenAPI spec parsing, endpoint extraction
├── mcp-generator.ts         # MCP server code generation from spec
├── static-analysis.ts       # AST/regex safety gate for generated code
├── explorer.test.ts         # Unit tests for spec parsing + generation
│
packages/app/src/app/
├── pages/
│   └── api-explorer.tsx     # API Explorer page (spec input + endpoint tree)
├── components/
│   ├── api-approval-modal.tsx      # Side-by-side spec→MCP approval modal
│   ├── agent-delete-modal.tsx      # Typed-name delete confirmation modal
│   ├── agent-session-panel.tsx     # Right-side in-session management panel
│   └── agent-artifact-diff.tsx    # Diff view for agent update approvals
├── context/
│   └── agent-session.ts    # Signals for panel state + agent artifact tracking
```

### Pattern 1: OpenAPI Spec Parsing Pipeline (server-side)

**What:** Server endpoint accepts URL or raw spec content, validates structure, extracts endpoint metadata, and returns structured endpoint tree.

**When to use:** Called by UI "Load Spec" action and by agent "explore API" tool.

```typescript
// Source: openapi-typescript v7 Node.js API (verified at https://openapi-ts.dev/node)
import openapiTS, { astToString } from "openapi-typescript";
import yaml from "yaml";

// From URL
const ast = await openapiTS(new URL("https://api.example.com/openapi.json"));

// From raw string (JSON or YAML)
const spec = typeof raw === "string" && raw.trim().startsWith("{")
  ? JSON.parse(raw)          // JSON object path
  : yaml.parse(raw);         // YAML string path
const ast = await openapiTS(spec);  // object input

// Extract endpoint tree from spec (before openapiTS — use raw parsed object)
function extractEndpoints(spec: OpenAPISpec): EndpointEntry[] {
  return Object.entries(spec.paths ?? {}).flatMap(([path, pathItem]) =>
    HTTP_METHODS.filter(m => pathItem[m]).map(method => ({
      path,
      method,
      summary: pathItem[method]?.summary ?? "",
      parameters: pathItem[method]?.parameters ?? [],
      requestBody: pathItem[method]?.requestBody,
      responses: pathItem[method]?.responses ?? {},
    }))
  );
}
```

**Key insight:** `openapi-typescript` is for type generation (used during generation step). For the display step (API-02), traverse the raw parsed JSON/YAML object directly — it's a standard OpenAPI 3.x document tree. Don't run `openapiTS()` just for display.

### Pattern 2: MCP Server Code Generation

**What:** Agent generates TypeScript source for a new MCP server that wraps all spec endpoints. Server is written to a temp file, static analysis runs, then approval modal is shown.

**When to use:** Triggered by "Generate MCP Server" button click or agent autonomously during session.

```typescript
// Source: @modelcontextprotocol/sdk v1.27.1 McpServer class
// The generated code template follows this McpServer pattern:
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

const server = new McpServer({
  name: "generated-{api-name}-mcp",
  version: "1.0.0",
});

// One tool registered per spec endpoint
server.tool(
  "{operationId-or-path-method}",
  "{endpoint summary}",
  { /* Zod schema for parameters */ },
  async (params) => {
    const resp = await fetch("{endpoint-url}", { method: "{HTTP_METHOD}", ... });
    return { content: [{ type: "text", text: await resp.text() }] };
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
```

**Generation flow:**
1. `POST /workspace/:id/explorer/parse-spec` → returns `{ endpoints, specSummary }`
2. `POST /workspace/:id/explorer/generate-mcp` → agent prompt generates code → static analysis → returns `{ code, toolMappings, warnings }`
3. Client shows approval modal with side-by-side view
4. User approves → `POST /workspace/:id/explorer/register-agent-mcp` → writes to `agent-mcp-servers.json` + `addMcp()` + vault $SECRET wiring

### Pattern 3: Extended Approval Types

**What:** Extend `ApprovalService.requestApproval()` with new action types for agent artifact operations.

**When to use:** Any agent-initiated MCP generation, artifact update, or artifact delete.

```typescript
// Source: packages/server/src/approvals.ts (existing pattern, extended)
// New action types to add to ApprovalRequest:
type AgentApprovalAction =
  | "mcp.agent.generate"    // new MCP server from spec (side-by-side modal)
  | "artifact.update"       // diff-style update approval
  | "artifact.delete";      // typed-name delete confirmation

// Extended ApprovalRequest adds agent-specific payload:
interface AgentApprovalRequest extends ApprovalRequest {
  action: AgentApprovalAction;
  payload?: {
    specEndpoints?: EndpointEntry[];     // for mcp.agent.generate
    generatedTools?: GeneratedTool[];    // for mcp.agent.generate
    staticAnalysisWarnings?: string[];   // for mcp.agent.generate
    diff?: string;                       // for artifact.update
    itemName?: string;                   // for artifact.delete (typed confirmation)
    affectedItems?: string[];            // for artifact.delete (impact list)
  };
}

// respond() is unchanged — "allow" | "deny" works for all types
// Force-approve for static analysis warnings: add "force" option to allow
approvalService.respond(id, "allow", { force: true });
```

### Pattern 4: Agent Session Panel (SolidJS)

**What:** Collapsible right-side panel inside the session layout. Reads from a session-scoped signal tracking: connected MCPs, agent-created tools, explored APIs, KB context items.

**When to use:** Open inside the session view, auto-opens when agent creates/installs something.

```typescript
// Source: SolidJS signals pattern (matches existing session.ts store pattern)
// packages/app/src/app/context/agent-session.ts

import { createSignal, createStore } from "solid-js";

export type AgentArtifact = {
  type: "mcp" | "tool" | "skill" | "api";
  name: string;
  timestamp: number;
  sessionId: string;
};

export type AgentSessionPanelState = {
  open: boolean;
  artifacts: AgentArtifact[];
  exploredApis: ExploredApi[];
  kbContextItems: string[];
};

// Panel auto-opens when a new artifact is registered:
function registerArtifact(artifact: AgentArtifact) {
  setPanel("artifacts", prev => [artifact, ...prev]);
  setPanel("open", true);   // auto-open on agent activity
}
```

### Pattern 5: PLAT-01 Nav Additions

**What:** Add `"discovery"` and `"explorer"` to `DashboardTab` type. Add nav items in dashboard sidebar. Add `<Match>` blocks in dashboard Switch. Wire vault/kb tabs so they always appear (currently gated on `vaultUserScope !== "viewer"`, which is correct).

**Current state (from reading dashboard.tsx lines 1639-1657):**
- "vault" and "kb" tabs are already in `DashboardTab` type and rendered inside the sidebar
- They are gated behind `vaultUserScope !== "viewer"` (correct — keep this gate)
- "mcp" tab maps to Extensions label with Box icon — rename label to "MCP Discovery", keep icon
- Missing: no "discovery" tab (the page exists at `mcp-discovery.tsx`, it's rendered inside the `"mcp"` case) — need dedicated tab
- Missing: no "explorer" tab at all

**The minimal change:**
1. Add `"explorer"` to `DashboardTab` union in `types.ts`
2. Add nav item for `"explorer"` with `Code` icon from `lucide-solid` in sidebar
3. Add `<Match when={props.tab === "explorer"}>` in the Switch rendering `<ApiExplorerPage />`
4. The MCP Discovery page is already accessible via the "mcp" tab — CONTEXT.md says rename it to "MCP Discovery" with Box icon, which is already the case

### Anti-Patterns to Avoid

- **Calling `openapiTS()` for display rendering**: `openapiTS()` generates TypeScript types — it's needed for the code-generation step, not for traversing the spec to display endpoints. Traverse the raw parsed object for UI display.
- **Running generated MCP code without static analysis first**: The approval modal must always be preceded by static analysis, never skipped even in "agent mode."
- **Storing generated MCP source code in opencode.json**: Write generated server source to `OPENWORK_DATA_DIR/agent-generated/{server-name}/index.ts`, register the `localCommand: ["bun", "run", path]` in `agent-mcp-servers.json`.
- **Approval modal blocking the agent response stream**: The `requestApproval()` call resolves the promise when user responds — this is a server-side await. The agent sees the result after modal close. This is correct; do not add timeouts that auto-approve.
- **Toast-only notification for deletes**: Creates follow the auto-approve + toast + undo pattern. Deletes ALWAYS require explicit modal with typed name confirmation.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| OpenAPI spec parsing | Custom JSON/YAML spec traversal | `openapi-typescript` `openapiTS()` for types + raw `yaml.parse()` for spec display | Handles $ref resolution, allOf/oneOf/anyOf flattening, circular refs, both 2.x/3.x |
| MCP server creation | Custom stdio server protocol implementation | `@modelcontextprotocol/sdk` `McpServer` class | Transport, capability negotiation, tool registration — all handled by SDK |
| Static analysis AST parsing | Custom regex-only code scanner | Node.js `vm.Script` for sandboxing + regex for pattern detection | `vm.createContext()` is available without install; catches eval/exec/shell attacks |
| Approval queue management | Custom promise-queue or SSE events | Existing `ApprovalService` (extend, don't replace) | Already handles timeout, pending map, and resolve/reject correctly |
| Registry write for agent-generated MCPs | Direct file write in route handler | `AgentGeneratedSource` reads `agent-mcp-servers.json` — write to this file and call `addMcp()` | The source abstraction is already designed for this; agent registration is just writing to that catalog file |

**Key insight:** All the plumbing exists. Phase 4 is about wiring a new data path (spec → code → approval → registration) through infrastructure that Phases 1-3 already built.

---

## Common Pitfalls

### Pitfall 1: $ref Resolution in OpenAPI Specs

**What goes wrong:** Calling `spec.paths["/users"].get.parameters` returns `[{ "$ref": "#/components/parameters/UserId" }]` instead of the resolved parameter definition. The endpoint tree renders `[object Object]` or empty.

**Why it happens:** OpenAPI specs use JSON $ref pointers extensively. The raw parsed object doesn't auto-resolve them.

**How to avoid:** Use `openapi-typescript`'s internal resolver for the type-generation step. For display, implement a simple `resolveRef(spec, ref)` utility: `ref.split("/").slice(1).reduce((acc, key) => acc[key], spec)`. This covers the 99% case (`#/components/...` local refs).

**Warning signs:** Parameters or schema fields showing `{ $ref: "..." }` in the endpoint display instead of resolved property details.

### Pitfall 2: Generated MCP Code Path Escaping Sandbox

**What goes wrong:** Static analysis passes but generated code uses `require("child_process")` or `process.env` manipulation at module load time, escaping the approval safety net.

**Why it happens:** Regex-only scanning misses dynamic require patterns, template literal injection, and prototype chain manipulation.

**How to avoid:** Use two layers: (1) AST-based pattern detection for `eval`, `exec`, `spawn`, `require("child_process")`, `process.env`, `__proto__`, `process.exit` as literal strings, AND (2) flag any dynamic string construction feeding into function calls. Show both layers' results in the approval modal's static analysis section.

**Warning signs:** Generated code contains `process[key]` where key is computed, or `require(variable)` instead of `require("literal")`.

### Pitfall 3: Agent Generate Approval Race Condition

**What goes wrong:** Agent sends two "generate MCP" requests in quick succession. Second approval modal appears before user responds to first. User approves the wrong one.

**Why it happens:** `ApprovalService.pending` map allows multiple concurrent approvals — nothing prevents two `mcp.agent.generate` approvals at the same time.

**How to avoid:** Add a check in the MCP generation route: if there's already a pending `mcp.agent.generate` approval, return 409. The agent must wait for the pending approval to resolve before generating another server.

**Warning signs:** Multiple approval modals on screen for the same workspace.

### Pitfall 4: PLAT-01 Nav Visibility Not Gated Correctly

**What goes wrong:** API Explorer tab appears for viewer-scope users who cannot create secrets or install MCPs. They can navigate to the page but the Generate MCP action fails with 403.

**Why it happens:** Adding the nav tab without the scope gate that vault/kb use.

**How to avoid:** Gate the "explorer" and "discovery" nav items behind `vaultUserScope !== "viewer"` — same condition as vault/kb. Viewer scope users have no use for the API Explorer (they can't install anything).

**Warning signs:** Viewer tokens seeing the Explorer tab in the sidebar.

### Pitfall 5: Panel Auto-Open Causing UX Disruption

**What goes wrong:** Right-side panel auto-opens mid-session, pushing the conversation layout and interrupting the user while reading a long response.

**Why it happens:** Auto-open is triggered by any artifact registration, including background agent actions during an active streaming response.

**How to avoid:** Only auto-open the panel if the panel was already opened at least once this session (i.e., user has seen it before) OR if the session is idle (no active streaming). Store `hasBeenOpened` boolean in the panel signal. First-time open: show a toast instead of auto-opening.

**Warning signs:** Panel flashes open repeatedly during active agent work.

---

## Code Examples

Verified patterns from official sources and existing codebase:

### OpenAPI Spec Parse Endpoint (server route)

```typescript
// packages/server/src/server.ts — new route (follows existing pattern)
addRoute(routes, "POST", "/workspace/:id/explorer/parse-spec", "client", async (ctx) => {
  requireClientScope(ctx, "collaborator");
  const workspace = await resolveWorkspace(config, ctx.params.id);
  const body = await readJsonBody(ctx.request);

  const specUrl = typeof body.url === "string" ? body.url : null;
  const specRaw = typeof body.raw === "string" ? body.raw : null;

  if (!specUrl && !specRaw) {
    throw new ApiError(400, "invalid_input", "Provide url or raw spec content");
  }

  const { parseOpenApiSpec } = await import("./explorer.js");
  const result = await parseOpenApiSpec({ url: specUrl ?? undefined, raw: specRaw ?? undefined });
  return jsonResponse(result);
});
```

### Static Analysis Gate

```typescript
// packages/server/src/static-analysis.ts
const DANGEROUS_PATTERNS = [
  /\beval\s*\(/,
  /\bexec\s*\(/,
  /shell\s*:\s*true/,
  /require\s*\(\s*["'`]child_process["'`]\s*\)/,
  /process\s*\.\s*exit\s*\(/,
  /\bspawn\s*\(/,
  /\bexecSync\s*\(/,
  /__proto__/,
  /process\.env\s*\[/,          // dynamic env key access
];

export type StaticAnalysisResult = {
  safe: boolean;
  warnings: Array<{ line: number; pattern: string; snippet: string }>;
};

export function analyzeGeneratedCode(source: string): StaticAnalysisResult {
  const lines = source.split("\n");
  const warnings: StaticAnalysisResult["warnings"] = [];
  for (const [i, line] of lines.entries()) {
    for (const pattern of DANGEROUS_PATTERNS) {
      if (pattern.test(line)) {
        warnings.push({ line: i + 1, pattern: pattern.source, snippet: line.trim() });
      }
    }
  }
  return { safe: warnings.length === 0, warnings };
}
```

### AgentGeneratedSource Registration Write

```typescript
// Pattern: write to agent-mcp-servers.json (mirrors UserUploadedSource catalog pattern)
// Source: packages/server/src/registry-source.ts AgentGeneratedSource
async function registerAgentMcpServer(
  dataDir: string,
  workspaceRoot: string,
  entry: McpDiscoveryEntry,
  mcpConfig: Record<string, unknown>,
): Promise<void> {
  const filePath = join(dataDir, "agent-mcp-servers.json");
  let catalog: McpDiscoveryEntry[] = [];
  try {
    catalog = JSON.parse(await readFile(filePath, "utf-8"));
  } catch { /* empty catalog is fine */ }

  catalog = [...catalog.filter(e => e.name !== entry.name), entry];
  await writeFile(filePath, JSON.stringify(catalog, null, 2));

  // Also install into opencode.json for active use
  await addMcp(workspaceRoot, entry.name, mcpConfig);
}
```

### PLAT-01 Tab Addition (types.ts)

```typescript
// Source: packages/app/src/app/types.ts (current state, extend with "explorer")
// Current: "scheduled" | "plugins" | "mcp" | "identities" | "config" | "settings" | "vault" | "kb"
export type DashboardTab =
  | "scheduled"
  | "skills"
  | "plugins"
  | "mcp"          // = MCP Discovery page (McpDiscoveryPage)
  | "identities"
  | "config"
  | "settings"
  | "vault"
  | "kb"
  | "explorer";    // NEW: API Explorer page
```

### Dashboard Nav Item Addition

```typescript
// Source: packages/app/src/app/pages/dashboard.tsx sidebar pattern (line 1639-1657)
// Add after the "kb" nav item, using same vaultUserScope gate:
<Show when={props.vaultUserScope && props.vaultUserScope !== "viewer"}>
  {navItem("explorer", "API Explorer", <Code size={18} />)}
</Show>
// Import Code from "lucide-solid" — already available in lucide-solid package
```

### Approval Modal Side-by-Side Pattern

```typescript
// Source: packages/app/src/app/components/mcp-install-modal.tsx (reference pattern)
// The api-approval-modal.tsx follows the same structure but with two-column layout:
<div class="relative w-full max-w-4xl bg-gray-2 border border-gray-6 rounded-2xl ...">
  {/* Header */}
  <div class="flex items-start justify-between px-6 py-4 border-b border-gray-6">
    <h2>Review Generated MCP Server</h2>
    <McpTrustBadge tier="agent" />
  </div>

  {/* Two-column body */}
  <div class="grid grid-cols-2 divide-x divide-gray-6 overflow-y-auto max-h-[60vh]">
    {/* Left: spec endpoints */}
    <div class="px-5 py-4">
      <div class="text-xs font-medium text-gray-10 uppercase mb-2">API Endpoints</div>
      <For each={props.specEndpoints}>
        {(ep) => <div class="text-xs">{ep.method.toUpperCase()} {ep.path}</div>}
      </For>
    </div>
    {/* Right: generated tools */}
    <div class="px-5 py-4">
      <div class="text-xs font-medium text-gray-10 uppercase mb-2">Generated Tools</div>
      <For each={props.generatedTools}>
        {(tool) => <div class="text-xs font-medium">{tool.name}</div>}
      </For>
    </div>
  </div>

  {/* Static analysis warnings (if any) */}
  <Show when={props.warnings.length > 0}>
    <div class="px-6 py-3 bg-red-2 border-t border-red-6">
      <For each={props.warnings}>
        {(w) => <div class="text-xs text-red-11">Line {w.line}: {w.snippet}</div>}
      </For>
      <button onClick={props.onForceApprove}>I understand the risks — approve anyway</button>
    </div>
  </Show>
</div>
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `openapi-typescript-codegen` (ferdikoomen) | `openapi-typescript` (openapi-ts org) | 2023 — ferdikoomen deprecated, directed users to hey-api | Old package abandoned; do not use |
| `@xenova/transformers` | `@huggingface/transformers` v3 | 2024 — HuggingFace took over official package | Phase 3 already uses the v3 package; no impact on Phase 4 |
| MCP SDK v0.x | `@modelcontextprotocol/sdk` v1.x (API freeze Oct 2025) | API freeze announced Oct 2025 | Safe to build against; v2 not yet released |
| Custom approval UI for each agent action | Unified `ApprovalService` + typed approval modals | Phases 1-3 established the pattern | Phase 4 extends rather than creates |

**Deprecated/outdated:**
- `@scalar/openapi-parser`: Not deprecated, but STACK.md correctly prefers `openapi-typescript` for this use case. The scalar parser is optimized for documentation rendering, not type generation. Using it would add a dependency for a narrower use case.
- Manual `opencode.json` editing as the install mechanism: All MCP installs now go through `addMcp()` server-side. Phase 4 agent-generated MCPs follow the same path.

---

## Open Questions

1. **openapi-typescript URL fetch in Bun 1.2 context**
   - What we know: `openapi-typescript` uses Node 20+ `fetch` for URL inputs; the server runs under Bun 1.2 which has mostly-compatible fetch
   - What's unclear: Whether `openapiTS(new URL("..."))` works correctly under Bun — Bun has occasional fetch-compatibility edge cases
   - Recommendation: Wave 0 test: call `openapiTS(new URL("https://petstore3.swagger.io/api/v3/openapi.json"))` in a Bun test. If it fails, fall back to: `fetch(url).then(r => r.text()).then(text => openapiTS(JSON.parse(text) or yaml.parse(text)))` with explicit text→object input, which bypasses the library's internal fetch.

2. **Agent prompt structure for MCP code generation**
   - What we know: The agent receives the spec's endpoint list and generates TypeScript wrapping each endpoint; Claude's Discretion area
   - What's unclear: Whether to pass the full spec JSON or a summarized endpoint list to the generation prompt; large specs (500+ endpoints) may exceed context
   - Recommendation: Pass summarized endpoint list (path, method, operationId, parameters summary) not full spec JSON. Full spec can be referenced if agent needs schema details for a specific tool.

3. **Static file persistence for generated MCP server source**
   - What we know: Generated code must be written somewhere before `localCommand` can reference it; `OPENWORK_DATA_DIR` is the data directory
   - What's unclear: Whether the generated `.ts` file should be pre-compiled to `.js` or run directly with `bun run`
   - Recommendation: Write as `.ts` and reference as `localCommand: ["bun", "run", path]` — consistent with how the existing development pattern works and avoids a compile step.

---

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Bun test (`bun:test`) v1.2 |
| Config file | `packages/server/bunfig.toml` |
| Quick run command | `cd packages/server && bun test --testPathPattern explorer` |
| Full suite command | `cd packages/server && bun test` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| API-01 | `parseOpenApiSpec()` parses spec from URL, JSON string, YAML string | unit | `cd packages/server && bun test explorer.test.ts -t "parseOpenApiSpec"` | Wave 0 |
| API-01 | Route `POST /workspace/:id/explorer/parse-spec` returns 200 with endpoint tree | integration | `cd packages/server && bun test explorer.test.ts -t "POST /explorer/parse-spec"` | Wave 0 |
| API-02 | Endpoint extraction returns path, method, parameters, responses | unit | `cd packages/server && bun test explorer.test.ts -t "extractEndpoints"` | Wave 0 |
| API-03 | `generateMcpCode()` produces valid TypeScript for a 3-endpoint spec | unit | `cd packages/server && bun test mcp-generator.test.ts -t "generateMcpCode"` | Wave 0 |
| API-03 | Agent-generated MCP is written to `agent-mcp-servers.json` after approval | integration | `cd packages/server && bun test explorer.test.ts -t "register agent mcp"` | Wave 0 |
| API-05 | Agent delete approval requires typed name match | unit | `cd packages/server && bun test explorer.test.ts -t "delete approval"` | Wave 0 |
| API-07 | `analyzeGeneratedCode()` flags eval, exec, spawn, child_process patterns | unit | `cd packages/server && bun test static-analysis.test.ts -t "analyzeGeneratedCode"` | Wave 0 |
| API-07 | Clean code passes static analysis with zero warnings | unit | `cd packages/server && bun test static-analysis.test.ts -t "clean code"` | Wave 0 |
| PLAT-01 | Dashboard renders Explorer tab when scope is owner/collaborator | manual | UI smoke test | n/a |

### Sampling Rate

- **Per task commit:** `cd packages/server && bun test --testPathPattern "explorer|static-analysis|mcp-generator"`
- **Per wave merge:** `cd packages/server && bun test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps

- [ ] `packages/server/src/explorer.ts` — `parseOpenApiSpec()`, `extractEndpoints()` implementation
- [ ] `packages/server/src/explorer.test.ts` — covers API-01, API-02, API-03, API-05
- [ ] `packages/server/src/mcp-generator.ts` — `generateMcpCode()` implementation
- [ ] `packages/server/src/mcp-generator.test.ts` — covers API-03 generation
- [ ] `packages/server/src/static-analysis.ts` — `analyzeGeneratedCode()` implementation
- [ ] `packages/server/src/static-analysis.test.ts` — covers API-07 (dangerous patterns + clean code)
- [ ] Install: `cd packages/server && pnpm add openapi-typescript @modelcontextprotocol/sdk`

---

## Sources

### Primary (HIGH confidence)

- `openapi-typescript` v7 Node.js API — verified at https://openapi-ts.dev/node — `openapiTS()` function signature, URL/string/object inputs, `astToString()` converter
- `packages/server/src/registry-source.ts` — `AgentGeneratedSource` reads `agent-mcp-servers.json`; `discoverAll()` aggregates all four sources
- `packages/server/src/approvals.ts` — `ApprovalService` API: `requestApproval()`, `respond()`, `list()`; pending Map with timeout
- `packages/server/src/mcp.ts` — `addMcp()` / `removeMcp()` signatures; `listMcpResolved()` with $SECRET resolution
- `packages/app/src/app/pages/dashboard.tsx` lines 1619-1664 — nav sidebar with `navItem()` helper, current tab set, vault/kb gate condition
- `packages/app/src/app/types.ts` lines 147-156 — `DashboardTab` union type showing "vault" and "kb" already present
- `packages/app/src/app/components/mcp-install-modal.tsx` — full modal component pattern (backdrop, header, scrollable content, footer buttons, error state)

### Secondary (MEDIUM confidence)

- STACK.md (2026-03-18) — `openapi-typescript` ^7.13.0 + `@modelcontextprotocol/sdk` ^1.27.1 version choices verified against npm
- `packages/server/src/mcp-discovery.test.ts` — Bun test framework pattern confirmed: `import { describe, it, expect, beforeAll, afterAll, mock } from "bun:test"`

### Tertiary (LOW confidence)

- Static analysis pattern list (eval/exec/shell/child_process) — standard security guidance from multiple sources; not officially benchmarked against generated MCP code patterns specifically

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — `openapi-typescript` programmatic API verified against official docs; MCP SDK already in STACK.md; existing packages verified by reading package.json files
- Architecture: HIGH — built on directly verified codebase: approvals.ts, registry-source.ts, mcp.ts, dashboard.tsx all read; all integration points confirmed
- Pitfalls: MEDIUM — race condition and panel UX pitfalls are reasoned from known patterns; static analysis completeness is LOW (hard to enumerate all code injection vectors without running against real generated samples)

**Research date:** 2026-03-19
**Valid until:** 2026-04-19 (stable libraries; openapi-typescript patch releases not breaking)
