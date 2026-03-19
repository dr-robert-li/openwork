# Roadmap: OpenWork Extended Platform

## Overview

Four capability pillars transform OpenWork from a coding assistant with manual tool configuration into a self-extending agent platform. Pillars are built in dependency order: Secrets Vault first (no upstream dependencies, blocks all credentialed MCP connections), MCP Discovery second (enhanced by secrets for install-and-configure flow), Knowledge Base third (independent of secrets and MCP, can ship in parallel), and API Explorer last (depends on both vault storage and the registry install pathway). Each phase delivers a complete, independently verifiable capability.

## Phases

**Phase Numbering:**
- Integer phases (1, 2, 3): Planned milestone work
- Decimal phases (2.1, 2.2): Urgent insertions (marked with INSERTED)

Decimal phases appear between their surrounding integers in numeric order.

- [x] **Phase 1: Secrets Vault** - Encrypted secret storage per MCP server with CRUD GUI, masking, audit log, pluggable backend interface, and multi-tenant namespace isolation baked in from day one (completed 2026-03-19)
- [x] **Phase 2: MCP Discovery** ✓ (2026-03-19) - Unified MCP server discovery page aggregating curated, public registry, user-uploaded, and agent-generated sources with one-click install, health indicators, and trust tier badges
- [ ] **Phase 3: Knowledge Base** - Vector knowledge base with PII-sanitized ingestion pipeline, semantic search, agent push access, and per-tenant namespace isolation
- [x] **Phase 4: API Explorer & Agent Autonomy** - Agent-driven OpenAPI exploration, autonomous MCP server generation with approval gate, in-session management panel, and all four dedicated nav pages complete (completed 2026-03-19)

## Phase Details

### Phase 1: Secrets Vault
**Goal**: Users can securely store, manage, and rotate API keys scoped to MCP servers — and agents never see raw credential values
**Depends on**: Nothing (first phase)
**Requirements**: VAULT-01, VAULT-02, VAULT-03, VAULT-04, VAULT-05, VAULT-06, VAULT-07, VAULT-08, VAULT-09, VAULT-10, VAULT-11, VAULT-12, PLAT-02, PLAT-03, PLAT-04, PLAT-05
**Success Criteria** (what must be TRUE):
  1. User can add, edit, and delete secrets scoped to a specific MCP server through the Secrets Vault page — no config file editing required
  2. Secret values are masked by default in all UI surfaces and reveal on click; they never appear in logs, API responses, or error messages
  3. Rotating a secret triggers a connection test that confirms the new credential works before the old one is invalidated
  4. All vault operations (create, read, update, delete, rotate) appear in an append-only audit log showing actor, timestamp, and outcome — never the plaintext value
  5. A collaborator can read and use secrets while a viewer sees no secrets at all — owner/collaborator/viewer scopes are enforced
**Plans**: 4 plans

Plans:
- [x] 01-01-PLAN.md — SecretsService backend: AES-256-GCM encrypted storage, VaultAdapter interface, LocalVaultAdapter, GcpSecretManagerAdapter, CRUD + rotation + $SECRET resolution, vault audit logging, per-tenant isolation
- [x] 01-02-PLAN.md — Vault GUI and API: eight REST endpoints in server.ts, Vault page (SolidJS flat searchable table), masking UI, inline editing, bulk paste, connection test, role enforcement, MCP $SECRET injection wiring, i18n
- [x] 01-03-PLAN.md — Rotation experience UI: rotate-secret-modal with mandatory connection test, split-row dual-credential display, configurable overlap window, multi-select bulk rotate
- [x] 01-04-PLAN.md — Gap closure: Wire listMcpResolved() into GET /workspace/:id/mcp endpoint so agents receive resolved credentials (VAULT-11)

### Phase 2: MCP Discovery
**Goal**: Users can discover, evaluate trust, and install MCP servers from any source in a single unified UI — without editing configuration files
**Depends on**: Phase 1
**Requirements**: MCP-01, MCP-02, MCP-03, MCP-04, MCP-05, MCP-06, MCP-07, MCP-08
**Success Criteria** (what must be TRUE):
  1. User can search and browse MCP servers from the official registry (registry.modelcontextprotocol.io) and install one with a single click that auto-wires opencode.json
  2. Every connected MCP server shows a real-time health/status indicator (connected, offline, needs auth, failed)
  3. Visual trust tier badges distinguish curated/verified servers from community/unverified/agent-generated sources — full untruncated tool descriptions are visible before install
  4. The discovery page shows all four source types in one unified view: curated list, public registry, user-uploaded packages, and agent-generated servers
**Plans**: 2 plans

Plans:
- [ ] 02-01-PLAN.md — RegistrySource backend: DiscoverySource abstraction with four source types (curated, registry, user-uploaded, agent-generated), registry API proxy with TTL caching, GET /mcp/discover endpoint, expanded curated list, shared McpDiscoveryEntry types
- [ ] 02-02-PLAN.md — MCP Discovery page: card grid layout with search and source filter, trust tier shield badges, preview/install modal with full tool descriptions and CVE-2025-6514 warning banner, one-click install with vault secret auto-wiring, user upload wizard, health status indicators, uninstall flow

### Phase 3: Knowledge Base
**Goal**: Users can upload documents and agents can push content into a searchable knowledge base — with PII sanitized before any data is embedded
**Depends on**: Nothing (independent pillar; can execute after Phase 1 or in parallel)
**Requirements**: KB-01, KB-02, KB-03, KB-04, KB-05, KB-06, KB-07, KB-08, KB-09
**Success Criteria** (what must be TRUE):
  1. User can upload a PDF, Markdown, or plain text document and see it indexed and searchable within the knowledge base — with a count of redacted PII patterns reported
  2. PII patterns (emails, SSNs, API keys, credit cards, phone numbers) are detected and redacted on the full document before any chunking or embedding occurs
  3. User can run a semantic search query and receive ranked results drawn from the knowledge base
  4. Agents can push content into the knowledge base through the session interface, with PII sanitization enforced automatically
  5. At session start, an agent can automatically retrieve relevant knowledge base content — and a second tenant's documents are never retrievable by the first tenant's queries
**Plans**: 3 plans

Plans:
- [x] 03-01-PLAN.md — KB backend pipeline: KbService metadata store, PII sanitization (full-doc before chunk), EmbedService (all-MiniLM-L6-v2), KbVectorStore (LanceDB table-per-workspace), KbIngestService orchestrator, semantic deduplication, nine KB endpoints in server.ts, agent-push endpoint, session-start retrieval endpoint
- [x] 03-02-PLAN.md — Knowledge Base page: split-panel layout (docs table + search), four upload methods (drag-drop, file picker, paste, URL), inline ingestion progress, PII redaction badge + expandable report, semantic search with filters, chunk viewer with redaction highlights, dashboard tab, session-start auto-retrieval client wiring
- [ ] 03-03-PLAN.md — Gap closure: Fix server-client interface mismatches in upload (response shape + JSON body parsing) and reindex (response type + raw content persistence for re-ingestion)

### Phase 4: API Explorer & Agent Autonomy
**Goal**: Agents can autonomously explore any API via OpenAPI spec, generate an MCP server wrapper, and register it through an approval gate — and all four platform pillars are accessible from dedicated nav pages
**Depends on**: Phase 2 (generated MCPs install via registry flow), Phase 1 (generated MCPs store credentials in vault)
**Requirements**: API-01, API-02, API-03, API-04, API-05, API-06, API-07, PLAT-01
**Success Criteria** (what must be TRUE):
  1. User or agent can provide an OpenAPI/Swagger spec URL and see all discovered endpoints, methods, parameters, and response schemas displayed in the API Explorer page
  2. An agent can autonomously generate a typed TypeScript MCP server wrapper from a parsed spec, and the user sees the generated code in a diff-style approval modal before it is registered
  3. Agent-initiated creation or update of tools and skills appears in the approval workflow; any agent-initiated delete requires explicit user approval before executing
  4. Static analysis runs on all agent-generated MCP server code before the approval prompt is shown, blocking registration of code containing eval, exec, or shell: true patterns
  5. All four dedicated pages (Secrets Vault, MCP Discovery, API Explorer, Knowledge Base) are accessible from the main navigation in both Desktop and Web deployment modes
**Plans**: 3 plans

Plans:
- [x] 04-01-PLAN.md — APIExplorerService backend: OpenAPI spec parsing (yaml + JSON), endpoint extraction with $ref resolution, MCP server code generation (McpServer pattern), static analysis safety gate, four explorer HTTP routes, agent-generated MCP registration with vault $SECRET wiring
- [x] 04-02-PLAN.md — API Explorer page and approval UI: spec input (URL/paste/agent), endpoint tree/accordion display, side-by-side MCP approval modal, static analysis warnings, typed-name delete confirmation, right-side session management panel, PLAT-01 nav completion (all four pillar pages in dashboard sidebar)
- [ ] 04-03-PLAN.md — Gap closure: Mount AgentSessionProvider in app component tree, render AgentSessionPanel, extend approve-delete route for tool/skill types

## Progress

**Execution Order:**
Phases execute in numeric order: 1 -> 2 -> 3 -> 4
(Phase 3 has no dependency on Phase 2 and may execute in parallel with Phase 2 if capacity allows)

| Phase | Plans Complete | Status | Completed |
|-------|----------------|--------|-----------|
| 1. Secrets Vault | 4/4 | Complete   | 2026-03-19 |
| 2. MCP Discovery | 2/2 | Complete | 2026-03-19 |
| 3. Knowledge Base | 2/3 | In Progress|  |
| 4. API Explorer & Agent Autonomy | 3/3 | Complete   | 2026-03-19 |
