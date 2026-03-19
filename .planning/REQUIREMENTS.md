# Requirements: OpenWork Extended Platform

**Defined:** 2026-03-18
**Core Value:** Agents can autonomously discover, connect to, and orchestrate any API or data source — while non-technical users maintain full visibility and control through a GUI that requires zero config file editing.

## v1 Requirements

Requirements for initial release. Each maps to roadmap phases.

### Secrets Vault

- [x] **VAULT-01**: User can add a secret (key/value pair) scoped to a specific MCP server via GUI
- [x] **VAULT-02**: User can edit and delete existing secrets via GUI
- [x] **VAULT-03**: All secrets are encrypted at rest using AES-256-GCM with master key separation (OS keychain or Cloud KMS)
- [x] **VAULT-04**: Secret values are masked by default in all UI surfaces (show-on-click reveal)
- [x] **VAULT-05**: User can test connection to an MCP server after entering or rotating credentials
- [x] **VAULT-06**: All vault operations (create, read, update, delete, rotate) are recorded in an append-only audit log
- [x] **VAULT-07**: Secrets respect existing role-based scopes (owner can CRUD, collaborator can read/use, viewer cannot access)
- [x] **VAULT-08**: Pluggable secrets backend interface with encrypted local storage as default adapter
- [x] **VAULT-09**: GCP Secret Manager adapter for production/cloud deployments
- [x] **VAULT-10**: Key rotation with dual-credential window (old credential remains valid during configurable overlap period)
- [x] **VAULT-11**: Secrets are injected as environment variables at MCP server spawn time — agents never see raw credential values
- [x] **VAULT-12**: Per-tenant secret namespace isolation enforced at storage and query layer

### MCP Discovery & Registry

- [x] **MCP-01**: User can browse and search MCP servers from the official MCP Registry (registry.modelcontextprotocol.io)
- [x] **MCP-02**: User can one-click install an MCP server (auto-wires opencode.json config without manual editing)
- [x] **MCP-03**: Each connected MCP server displays a health/status indicator (connected, offline, needs auth, failed)
- [x] **MCP-04**: Unified discovery UI shows all four sources: curated list, public registry, user-uploaded, and agent-generated
- [x] **MCP-05**: User can upload or point to their own custom MCP server packages
- [x] **MCP-06**: Trust tier visual badges distinguish verified/curated servers from unverified/community/agent-generated sources
- [x] **MCP-07**: Full tool descriptions are displayed (not truncated) to prevent MCP tool poisoning
- [x] **MCP-08**: Pre-installed MCP servers expanded beyond existing 6 quick-connect options

### API Explorer & Agent Autonomy

- [x] **API-01**: User or agent can provide an OpenAPI/Swagger spec URL and the system parses and maps all endpoints
- [x] **API-02**: API Explorer page displays discovered endpoints with methods, parameters, and response schemas
- [x] **API-03**: Agent can autonomously fetch an OpenAPI spec, generate an MCP server wrapper, and register it (with user approval)
- [x] **API-04**: Agent can create and update tools and skills from discovered API endpoints
- [x] **API-05**: Agent-initiated deletes of any artifact (MCP server, tool, skill) require explicit user approval
- [x] **API-06**: Right-side management panel shows apps, tools, and MCP servers in-session without navigating away
- [x] **API-07**: Agent-generated MCP server code is sandboxed and reviewed before registration

### Knowledge Base & Vector DB

- [x] **KB-01**: User can upload documents (PDF, Markdown, plain text) to the knowledge base via GUI
- [x] **KB-02**: Uploaded documents pass through PII sanitization (regex pattern detection for emails, SSNs, API keys, credit cards, phone numbers) before processing
- [x] **KB-03**: Sanitized documents are chunked and embedded using local inference (HuggingFace Transformers, all-MiniLM-L6-v2)
- [x] **KB-04**: User can perform semantic search over the knowledge base and receive ranked results
- [x] **KB-05**: Agents can instruct the system to push content and data into the knowledge base (with PII sanitization enforced)
- [x] **KB-06**: Semantic deduplication prevents near-duplicate content from degrading the knowledge base
- [x] **KB-07**: Agent sessions can automatically retrieve relevant knowledge base content at session start
- [x] **KB-08**: Per-tenant knowledge base namespace isolation enforced at storage and query layer
- [x] **KB-09**: PII sanitization runs on full documents before chunking (not per-chunk) to prevent boundary bypass

### Platform & UI

- [x] **PLAT-01**: New dedicated pages for Secrets Vault, MCP Discovery, API Explorer, and Knowledge Base with their own nav entries
- [x] **PLAT-02**: All new pages follow existing SolidJS/Tailwind/Lucide design patterns
- [x] **PLAT-03**: New features work in both Desktop (Tauri) and Web deployment modes
- [x] **PLAT-04**: opencode.json schema versioned with migration functions for backwards compatibility
- [x] **PLAT-05**: Per-tenant isolation namespacing baked into data models from day one

## v2 Requirements

Deferred to future release. Tracked but not in current roadmap.

### Enterprise Vault

- **VAULT-V2-01**: HashiCorp Vault adapter for enterprise deployments
- **VAULT-V2-02**: SOC 2 Type II audit trail certification

### Knowledge Base Enhancements

- **KB-V2-01**: AI-powered PII detection (LLM pass) for content regex misses
- **KB-V2-02**: Cross-tenant knowledge sharing (public knowledge objects)
- **KB-V2-03**: MCP server versioning and rollback for agent-generated servers

### MCP Ecosystem

- **MCP-V2-01**: MCP server auto-update notifications with changelog display
- **MCP-V2-02**: Community contribution and rating system for MCP servers

## Out of Scope

| Feature | Reason |
|---------|--------|
| AI-powered PII detection | Regex covers 95% of structured PII; adds LLM cost per ingestion; defer until gaps appear |
| Custom embedding model training | Off-the-shelf models sufficient; GPU infra cost disproportionate |
| Real-time collaborative secret editing | Race conditions on credential changes; single-writer with lock indicator instead |
| Exposing raw secrets in agent context | Credentials would leak into LLM logs/training data; inject as env vars at spawn |
| Flat global knowledge base | Retrofitting tenant isolation is a rewrite; namespace from day one |
| Agent unrestricted delete | Destroys trust; all deletes require user approval |
| Mobile native app | Web + desktop cover use cases |
| Silent MCP auto-update | Can break running sessions; require user-initiated upgrade |

## Traceability

Which phases cover which requirements. Updated during roadmap creation.

| Requirement | Phase | Status |
|-------------|-------|--------|
| VAULT-01 | Phase 1 | Complete |
| VAULT-02 | Phase 1 | Complete |
| VAULT-03 | Phase 1 | Complete |
| VAULT-04 | Phase 1 | Complete |
| VAULT-05 | Phase 1 | Complete |
| VAULT-06 | Phase 1 | Complete |
| VAULT-07 | Phase 1 | Complete |
| VAULT-08 | Phase 1 | Complete |
| VAULT-09 | Phase 1 | Complete |
| VAULT-10 | Phase 1 | Complete |
| VAULT-11 | Phase 1 | Complete |
| VAULT-12 | Phase 1 | Complete |
| MCP-01 | Phase 2 | Complete |
| MCP-02 | Phase 2 | Complete |
| MCP-03 | Phase 2 | Complete |
| MCP-04 | Phase 2 | Complete |
| MCP-05 | Phase 2 | Complete |
| MCP-06 | Phase 2 | Complete |
| MCP-07 | Phase 2 | Complete |
| MCP-08 | Phase 2 | Complete |
| API-01 | Phase 4 | Complete |
| API-02 | Phase 4 | Complete |
| API-03 | Phase 4 | Complete |
| API-04 | Phase 4 | Complete |
| API-05 | Phase 4 | Complete |
| API-06 | Phase 4 | Complete |
| API-07 | Phase 4 | Complete |
| KB-01 | Phase 3 | Complete |
| KB-02 | Phase 3 | Complete |
| KB-03 | Phase 3 | Complete |
| KB-04 | Phase 3 | Complete |
| KB-05 | Phase 3 | Complete |
| KB-06 | Phase 3 | Complete |
| KB-07 | Phase 3 | Complete |
| KB-08 | Phase 3 | Complete |
| KB-09 | Phase 3 | Complete |
| PLAT-01 | Phase 4 | Complete |
| PLAT-02 | Phase 1 | Complete |
| PLAT-03 | Phase 1 | Complete |
| PLAT-04 | Phase 1 | Complete |
| PLAT-05 | Phase 1 | Complete |

**Coverage:**
- v1 requirements: 41 total
- Mapped to phases: 41
- Unmapped: 0

---
*Requirements defined: 2026-03-18*
*Last updated: 2026-03-18 after roadmap creation — all 41 requirements mapped*
