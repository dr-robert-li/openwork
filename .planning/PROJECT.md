# OpenWork Extended Platform

## What This Is

An extension of the OpenWork AI coding assistant to become a full-stack agent platform. Non-technical users can connect any API, manage secrets securely, discover and install MCP servers from multiple sources, and build a searchable knowledge base — all through dedicated GUI pages. Agents within the system can autonomously explore APIs, generate MCP servers, create tools and skills, and push content into a vector database with PII sanitization. Targeted at internal teams first, then opened to multi-tenant client deployments.

## Core Value

Agents can autonomously discover, connect to, and orchestrate any API or data source — while non-technical users maintain full visibility and control through a GUI that requires zero config file editing.

## Requirements

### Validated

<!-- Inferred from existing codebase -->

- ✓ Desktop app (Tauri) with SolidJS UI — existing
- ✓ Web app (Next.js) with auth proxy — existing
- ✓ OpenWork server with workspace management, approvals, audit logging — existing
- ✓ MCP server management page with quick-connect, add modal, OAuth flow — existing
- ✓ Bearer token auth with owner/collaborator/viewer scopes — existing
- ✓ Better-Auth integration (GitHub, Google, email/password) — existing
- ✓ Docker deployment with configurable server mode — existing
- ✓ Real-time SSE event streaming for session updates — existing
- ✓ Permission request/approval workflow — existing
- ✓ Skill publishing and management — existing
- ✓ OpenCode SDK client with type-safe operations — existing

### Active

<!-- New capabilities to build -->

- [ ] API Explorer — agents discover and map API endpoints from OpenAPI/Swagger specs
- [ ] Agent-generated MCP servers — agents write MCP wrapper code from API specs and register it
- [ ] Agent-created tools and skills — agents can create/update tools (delete requires user approval)
- [ ] Right-side management panel — apps, tools, MCP servers shown in dedicated UI area
- [ ] Secrets vault with pluggable backend — encrypted storage, key/value UI per MCP server
- [ ] Key rotation with connection validation — test connection after rotating credentials
- [ ] Per-user secrets in multi-tenant deployments
- [ ] External vault integration — GCP Secret Manager, HashiCorp Vault adapters
- [ ] MCP server discovery — curated registry, public directory, user-uploaded, agent-generated
- [ ] Pre-installed MCP servers — expanded beyond current 6 quick-connect options
- [ ] Vector database with embedding pipeline — agents push content/data for semantic search
- [ ] PII/secrets sanitization — pattern-based regex detection and redaction before embedding
- [ ] New dedicated pages — API Explorer, Secrets Vault, Knowledge Base, MCP Discovery
- [ ] Full feature set for v1 — all four pillars operational end-to-end

### Out of Scope

- AI-powered PII detection (LLM pass) — pattern-based regex sufficient for v1, revisit if gaps found
- Mobile native app — web and desktop cover the use cases
- Custom embedding model training — use off-the-shelf models
- Real-time collaborative editing of MCP configs — single-user editing sufficient

## Context

**Existing codebase:** OpenWork is a mature multi-tier platform (Tauri desktop + SolidJS web + Node/Bun server) with an established MCP management page, auth system, and Docker deployment. The MCP config type system already supports `environment` and `headers` fields but these are not exposed in the UI. The codebase uses SolidJS with signals/stores for state, Tailwind CSS for styling, and Lucide icons.

**Key gap:** No GUI for secrets/API keys, no agent autonomy for API discovery, no vector DB, no MCP marketplace. The `add-mcp-modal.tsx` only exposes name/URL/command — not env vars or headers.

**Deployment target:** GCP with Docker, pluggable secrets backend starting with encrypted local storage.

**Users:** Internal team first (controlled APIs and secrets), then multi-tenant client self-service.

## Constraints

- **Tech stack**: Must use existing SolidJS/Tailwind/Lucide patterns for UI consistency — no new UI framework
- **Architecture**: Must work across Desktop (Tauri) and Web deployment modes
- **Security**: Secrets must never be stored in plain text; PII must be sanitized before vector DB ingestion
- **Agent autonomy**: Agents can create/update but cannot delete without explicit user approval
- **Backwards compatibility**: Existing MCP config format (`opencode.json`) must remain supported
- **Multi-tenant**: Secrets and vector DB content must be isolated per user/tenant

## Key Decisions

| Decision | Rationale | Outcome |
|----------|-----------|---------|
| Pluggable secrets backend | Start simple (encrypted local), add GCP Secret Manager/Vault later without rewrite | — Pending |
| Pattern-based PII detection for v1 | Simpler, faster, no LLM cost; AI-powered can be added as enhancement | — Pending |
| New dedicated pages over extending existing | Four major feature areas warrant their own navigation entries | — Pending |
| All MCP sources in v1 (curated, public, user, agent) | User wants full feature set, not incremental rollout | — Pending |
| Internal-first then multi-tenant | Validates core features before adding tenant isolation complexity | — Pending |

---
*Last updated: 2026-03-18 after initialization*
