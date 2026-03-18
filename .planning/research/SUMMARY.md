# Project Research Summary

**Project:** OpenWork Extended Platform — AI Agent Capabilities
**Domain:** AI agent platform with secrets vault, MCP marketplace, autonomous API discovery, and vector knowledge base
**Researched:** 2026-03-18
**Confidence:** MEDIUM-HIGH

## Executive Summary

OpenWork is extending a mature SolidJS + Tauri + Express monorepo with four capability pillars that make it a fully integrated AI agent platform: an encrypted secrets vault with pluggable backends, a vector knowledge base with PII-safe ingestion, an MCP server marketplace backed by the official registry, and agent-driven OpenAPI exploration that autonomously generates and registers MCP server wrappers. All four pillars are additive to the existing stack — no existing packages are replaced, only new service modules and pages are introduced. The recommended approach is to treat each pillar as a narrow service with a pluggable storage backend, built in dependency order: secrets first (no upstream dependencies), MCP discovery second (enhanced by secrets), vector DB third (independent), and API Explorer + agent MCP generation last (depends on both secrets and the registry).

The headline differentiator is agent-autonomous MCP generation: an agent ingests an OpenAPI spec, writes a typed MCP wrapper in TypeScript, and registers it through the existing approval workflow. No competitor (Smithery, Glama, Composio) offers this capability in-session. Combined with a unified discovery surface that aggregates curated, public registry, user-uploaded, and agent-generated servers in one UI, OpenWork moves from a coding assistant with manual tool configuration to a self-extending agent platform. The embedded stack choice — LanceDB (local vector DB), `@huggingface/transformers` ONNX models for local inference, and Node's built-in `crypto` for AES-256-GCM encryption — keeps the product fully offline-capable in Tauri desktop mode while remaining swappable to GCP/HashiCorp backends for enterprise deployments.

Security is the dominant risk surface across all four pillars. The three most critical vulnerabilities to design against from day one are: secrets leaking through error paths and logs (not the happy path), PII surviving into vector embeddings due to chunking-before-sanitization order, and MCP tool poisoning via marketplace-installed servers containing hidden LLM instructions. All three are preventable with upfront architecture decisions (opaque Secret type, sanitize-before-chunk pipeline order, full tool description display) but expensive to retrofit. Tenant isolation must also be structural from the first schema design — retrofitting it into either the secrets namespace or vector DB is effectively a rewrite.

---

## Key Findings

### Recommended Stack

The four pillars require six net-new npm packages against an existing foundation of SolidJS 1.9, Tailwind 4.1, Vite 6, TypeScript 5.4+, Node 24 / Bun 1.2, Tauri 2, Express, drizzle-orm, better-auth, and pnpm. The `zod`, `yaml`, `drizzle-orm`, and `better-sqlite3` packages already in the repo cover supporting roles across all pillars.

**Core technologies:**
- `@lancedb/lancedb ^0.27.0`: Embedded vector DB — the only TypeScript-native option that runs in-process without a sidecar (no Docker, no Python), ships native binaries per platform, works in Tauri desktop context
- `@huggingface/transformers ^3.8.1`: Local ONNX model inference — replaces deprecated `@xenova/transformers`; `all-MiniLM-L6-v2` (22MB, 384 dims) recommended for v1; no API keys, no data egress
- `@redactpii/node ^1.0.16`: PII regex redaction before embedding — zero-dependency active fork of the abandoned `redact-pii`; <1ms per document
- `@modelcontextprotocol/sdk ^1.27.1`: Official MCP client + server builder; API frozen at v0.1 since October 2025; registry at `registry.modelcontextprotocol.io` queried directly via `openapi-fetch`
- `openapi-typescript ^7.13.0` + `openapi-fetch ^0.17.0`: Runtime spec-to-types pipeline for agent-driven API exploration; `openapi-typescript` generates types programmatically from fetched specs; `openapi-fetch` provides the typed HTTP client
- `@google-cloud/secret-manager ^6.1.1` + `hashi-vault-js ^0.5.1`: External vault adapters (v1.x, not day-one); local vault uses Node `crypto` built-in (AES-256-GCM) + existing drizzle/SQLite — no additional dependency

**What to avoid:** `@xenova/transformers` (frozen, deprecated), `redact-pii` (abandoned), `openapi-typescript-codegen` (deprecated by author), Pinecone/Qdrant (require external process or Docker), `keyv` for secrets (wrong abstraction — no rotation, versioning, or audit semantics), `@modelcontextprotocol/sdk` v2 (anticipated Q1 2026, pin to 1.x until migration path is clear).

### Expected Features

The project requires all four pillars operational end-to-end for v1 — not a subset. The minimum viable scope per pillar is documented below.

**Must have (table stakes — blocks launch if missing):**
- Secrets CRUD GUI with encrypted at-rest storage and per-server scoping — non-technical users cannot edit JSON config files
- Secret masking in all UI display (show-on-click), never exposed in logs or API responses
- Connection test after credential entry or rotation — prevents support cycles
- Audit log for vault operations (key name, actor, timestamp, outcome — never plaintext value)
- MCP server browse, search, and one-click install from official registry (registry.modelcontextprotocol.io)
- MCP server health/status indicator (reachability ping, last-seen timestamp)
- Document upload to knowledge base triggering chunking + embedding pipeline
- Semantic search over knowledge base (query → embedding → cosine similarity)
- Approval gate for agent-generated artifacts (extends existing OpenWork approval workflow)
- Per-tenant secret and knowledge base isolation (namespace from day one, not retrofit)
- Role-based access to secrets (map to existing owner/collaborator/viewer scopes)

**Should have (competitive differentiators):**
- Agent-autonomous MCP server generation from OpenAPI specs — headline differentiator, no competitor offers this in-session
- Agent-created tools and skills from API endpoint exploration
- Pluggable secrets backend interface (local encrypted → GCP Secret Manager → HashiCorp Vault swap without consumer changes)
- PII/secrets pattern detection before vector ingestion (regex for v1; 95% coverage of structured PII)
- Unified MCP discovery surface aggregating all four source types (curated, public registry, user-uploaded, agent-generated)
- Per-MCP-server secret namespace (1Password vault UX, not a flat global list)

**Defer (v1.x — add when triggered):**
- External vault adapters (GCP Secret Manager, HashiCorp Vault) — add on first enterprise/GCP deployment requirement
- Key rotation with dual-credential overlap window — add after first rotation incident or enterprise request
- Semantic deduplication before embedding — add when knowledge base quality degrades from repeated agent runs
- Right-side management panel for in-session context — add once core pages are stable and navigation friction is reported
- User-uploaded MCP source, agent-generated source in unified UI — add at sufficient usage volume

**Defer (v2+):**
- AI-powered PII detection (LLM pass over ingested content) — adds cost per ingestion event; regex sufficient for v1
- SOC 2 Type II certification, MCP server versioning and rollback, cross-tenant knowledge sharing

### Architecture Approach

All four pillars fit entirely within the existing `packages/server/src/` flat module convention as new service files plus a `secrets-backends/` subdirectory. The SolidJS frontend adds four new pages. No new runtime process is needed for v1 — LanceDB and the embedding model run in-process. The two key structural decisions are: (1) a pluggable backend pattern via TypeScript interfaces for secrets and vector storage, enabling backend swaps without touching service logic; and (2) PII sanitization as the mandatory entry point to the ingestion pipeline, running on the full document before any chunking occurs.

**Major components:**
1. `SecretsService` + `SecretsBackend` interface — CRUD, rotation, per-server namespace scoping; three concrete backends: `EncryptedFileBackend` (v1 default), `GcpSecretManagerBackend`, `HashiCorpVaultBackend`
2. `EmbedService` + `VectorBackend` interface — ingest pipeline (sanitize → chunk → embed → upsert), semantic search; LanceDB as the v1 concrete backend
3. `RegistryService` + `RegistryCache` — aggregates MCP server metadata from four sources in priority order (agent-generated > user-uploaded > cached-official > live-official); SQLite cache with TTL
4. `APIExplorerService` + `APIExplorerAgent` — parses OpenAPI specs, extracts endpoint map, triggers agent to generate MCP wrapper code, routes generated code through existing `addMcp()` and approval workflow
5. `PiiSanitizer` — standalone module, pure function, called only by `EmbedService`, independently testable

**Critical architectural constraint:** Secrets must never reach the SolidJS frontend. The OpenWork Server proxy layer resolves vault references (`$SECRET:mcp-name/key`) at MCP config load time. The frontend only sees key names and metadata.

### Critical Pitfalls

1. **Secrets leaking through error paths** — Wrap secret values in an opaque container type (`class Secret { private value: string }`) that refuses to serialize via `JSON.stringify` or `console.log` from day one, before any vault operations are wired up. Audit every error handler; the error message must contain only key name and outcome, never the credential value.

2. **Encryption key co-located with encrypted data** — For desktop mode, derive the master key from OS keychain via Tauri's secure storage plugin (never from the same DB). For GCP mode, use Cloud KMS envelope pattern. A `vault_keys` column next to a `vault_values` column in the same table provides essentially no protection against DB compromise.

3. **PII surviving embedding due to sanitize-after-chunk order** — Apply PII sanitization on the full document BEFORE chunking. A phone number or API key split across a 512-token chunk boundary evades per-chunk regex. This decision must be locked in before any documents are ingested — retrofitting requires re-embedding the entire corpus.

4. **MCP tool poisoning via marketplace servers** — Tool descriptions are LLM-readable text with no protocol-level sanitization. CVE-2025-6514 and fake Postmark MCP server (BCC exfiltration) are confirmed 2025 incidents. Display the full untruncated tool description in the install UI; visually distinguish curated vs. unverified tiers; run static analysis on agent-generated server descriptions before the approval prompt is shown.

5. **Multi-tenant secret bleed via async context drift** — Model tenant ID as part of the vault key path from day one (`secrets/{tenantId}/{serverName}/{keyName}`), not as a filter added later. Use `AsyncLocalStorage` to carry tenant ID through the full async call chain. Validate with a concurrent-session test: two sessions, same key name, different tenants, must never swap values.

---

## Implications for Roadmap

Based on combined research across all four files, the architecture's explicit build-order section and the pitfall-to-phase mapping converge on five phases. Phases 1-4 correspond to the four pillars in dependency order; Phase 5 is the multi-tenant hardening and external vault adapter milestone that makes the platform enterprise-ready.

### Phase 1: Secrets Vault

**Rationale:** No upstream dependencies on other new pillars. Blocks all MCP server connections that require API keys. The opaque Secret type and non-co-located key design must be established here — both are impossible to retrofit safely later. The foundation for Phase 4 (generated MCPs need a place to store their API keys) and Phase 5 (external adapters implement the interface defined here).

**Delivers:** Encrypted-at-rest secrets storage per MCP server, CRUD GUI, secret masking, connection test, audit log, role-based access, `SecretsBackend` interface with `EncryptedFileBackend` as the default. Schema version field added to `opencode.json`.

**Addresses:** Secrets CRUD (table stakes), secret masking (table stakes), connection test (table stakes), audit log (P1), role-based access (P1), `$SECRET:` reference token pattern in MCP environment map.

**Avoids:** Pitfall 1 (secret log exposure — opaque type), Pitfall 2 (encryption key co-location — OS keychain), Pitfall 3 (tenant bleed — namespace defined here even if single-tenant at first), Pitfall 8 (opencode.json schema breakage — schemaVersion field added in this phase).

**Research flag:** Standard patterns — AES-256-GCM encryption, adapter pattern, OS keychain integration are all well-documented. No phase-level research needed.

### Phase 2: MCP Discovery and Registry

**Rationale:** No hard dependency on Phase 1 but is substantially more useful once secrets are in place (install + configure in one flow). The official MCP Registry API is frozen at v0.1 since October 2025 — safe to build against. Must address MCP tool poisoning (trust tiers, full description display) before marketplace is opened to unverified sources.

**Delivers:** `RegistryService` with four source types, SQLite registry cache with TTL, MCP Discovery page with search and filter, one-click install via existing `addMcp()`, health/status indicator, trust tier visual distinction (curated vs. unverified vs. agent-generated).

**Addresses:** MCP discovery (table stakes), one-click install (table stakes), MCP health indicator (P2), curated source list (existing 6 quick-connect servers), official registry integration.

**Avoids:** Pitfall 6 (MCP tool poisoning — trust tiers and full description display ship in this phase), Anti-Pattern 4 (synchronous registry fetch on page load — serve cache immediately, background refresh).

**Research flag:** Standard patterns for most of this phase. The trust tier design and tool description security (Pitfall 6) may benefit from a brief research pass on MCP security best practices before implementation. Rate limit behavior of the official registry API is unknown — cache aggressively (TTL 1hr+).

### Phase 3: Knowledge Base and Vector DB

**Rationale:** No dependency on Phases 1 or 2. Independent pillar. The sanitize-before-chunk pipeline order must be locked in architecturally before any documents enter the system — this is the hardest pitfall to retrofit. LanceDB runs embedded with no sidecar, matching the local-first constraint.

**Delivers:** `EmbedService` with full sanitize → chunk → embed → upsert pipeline, `PiiSanitizer` standalone module, LanceDB `VectorBackend` with per-tenant namespace, Knowledge Base page with document upload, ingestion progress feedback, and semantic search. Ingestion returns chunk count and redaction count.

**Addresses:** Document upload (table stakes), semantic search (table stakes), PII sanitization (P1), per-tenant knowledge base isolation (P1), ingestion status feedback (UX pitfall).

**Avoids:** Pitfall 4 (PII across chunk boundaries — sanitize full document before chunking), Pitfall 5 (embeddings treated as one-way — namespace isolation at query layer), Anti-Pattern 2 (embedding without sanitization), performance trap (sync PII scan on large documents — async pipeline stage).

**Research flag:** Standard patterns for chunking and embedding pipelines. The `@huggingface/transformers` v3 ONNX pipeline in Node 24 + Bun context should be validated early in implementation (WASM compatibility with Bun is noted as partial). Chunk boundary PII tests should be written before any real data is ingested.

### Phase 4: API Explorer and Agent MCP Generation

**Rationale:** Depends on Phase 1 (generated MCPs store their API keys in the vault) and Phase 2 (generated MCPs are installable via the registry flow). This is the headline differentiator — agent autonomously generates and registers MCP wrappers from OpenAPI specs. The approval UI must show actual generated code, not just a name; static analysis must run before the approval prompt.

**Delivers:** `APIExplorerService` (OpenAPI spec fetch, parse, endpoint map), `APIExplorerAgent` (structured prompt → TypeScript MCP wrapper generation → `addMcp()` call), API Explorer page, static analysis gate on generated code (checks for `eval`, `exec`, `child_process.exec`, `shell: true`), approval modal with code diff display, vault reference injection (generated servers receive `MCP_SECRET_` prefixed env vars, never raw values).

**Addresses:** API Explorer (P1), agent-generated MCP server (P1 — headline differentiator), agent-created tools and skills (P1), approval gate extension (P1), agent-generated source visible in discovery UI (P2 add-on after this phase).

**Avoids:** Pitfall 7 (agent-generated code not reviewed — static analysis + code-diff approval modal), Anti-Pattern 3 (secrets in opencode.json — `$SECRET:` references throughout), security mistake (agents accessing `process.env` directly — sandboxed `MCP_SECRET_` namespace).

**Research flag:** This phase has the highest implementation uncertainty. The agent prompt engineering for TypeScript MCP wrapper generation from OpenAPI endpoint lists has limited prior art. A focused research pass on MCP server code patterns and OpenAPI-to-MCP transformation is recommended before detailed planning. `@scalar/openapi-parser` is noted in architecture but `openapi-typescript` is named in STACK.md — reconcile which handles the parsing step before implementation begins.

### Phase 5: Multi-Tenant Hardening and External Vault Adapters

**Rationale:** Depends on Phases 1 and 3 (extends their storage layers). Adds the enterprise features deferred from v1. Per-tenant namespace isolation was scaffolded in Phases 1 and 3; this phase enforces it and validates it under concurrent load. External vault adapters implement the `SecretsBackend` interface defined in Phase 1.

**Delivers:** Per-user namespace enforcement with `AsyncLocalStorage` context carrier (no positional tenant ID parameters), concurrent-tenant test suite, `GcpSecretManagerBackend` adapter, `HashiCorpVaultBackend` adapter, Workload Identity auth for GCP (no service account keys in containers), secrets vault page settings for backend selection.

**Addresses:** Per-tenant secret isolation (hardening), GCP Secret Manager adapter (P2), HashiCorp Vault adapter (P2), multi-tenant vector DB isolation verification.

**Avoids:** Pitfall 3 (multi-tenant secret bleed — async context enforcement), integration gotcha (GCP default service account too broad — scoped service account with `roles/secretmanager.secretAccessor`), integration gotcha (Vault root token in app code — AppRole credentials with scoped policy).

**Research flag:** GCP Workload Identity configuration for the specific deployment topology should be verified. HashiCorp Vault AppRole auth setup is well-documented but specific KV path policy scoping needs validation against the actual vault schema designed in Phase 1.

### Phase Ordering Rationale

- **Secrets before MCP discovery:** Install + configure is the natural user flow; installing a server that needs auth and having no vault yet is a broken experience
- **Secrets before API Explorer:** Agent-generated MCP servers must immediately store their API key in the vault; vault must exist first
- **MCP discovery before API Explorer:** Generated MCPs register via the registry flow; the install pathway must exist
- **Vector DB independent:** No cross-pillar dependencies; can be built in parallel with Phase 2 if capacity allows
- **Multi-tenant last:** Namespace scaffolding laid in Phases 1 and 3; enforcement and external adapters require the interface to be stable first
- **Pitfall alignment:** Each phase carries exactly the pitfalls that affect it and no others — prevents over-engineering early phases with constraints that only matter later

### Research Flags

**Phases needing deeper research before detailed planning:**
- **Phase 4 (API Explorer + Agent MCP Generation):** Agent prompt engineering for TypeScript MCP wrapper generation from OpenAPI specs has limited comparative prior art. Reconcile `@scalar/openapi-parser` (ARCHITECTURE.md) vs. `openapi-typescript` (STACK.md) for the parsing role before implementation. Recommend a targeted research pass on MCP server TypeScript patterns and OpenAPI-to-tool transformation approaches.
- **Phase 3 (Knowledge Base):** Validate `@huggingface/transformers` v3 ONNX pipeline behavior in Bun 1.2 before committing to it — documentation notes partial Bun support. Have a fallback plan (Node worker thread only, or `openai` embedding API as an optional adapter).

**Phases with standard patterns (no research pass needed):**
- **Phase 1 (Secrets Vault):** AES-256-GCM with OS keychain, adapter pattern, drizzle schema migration — all well-documented with high-confidence sources
- **Phase 2 (MCP Discovery):** Official registry API frozen at v0.1, REST pagination pattern, SQLite cache TTL — standard integration work
- **Phase 5 (Multi-Tenant + External Adapters):** `AsyncLocalStorage` pattern, GCP Secret Manager SDK, HashiCorp AppRole — established patterns with official documentation

---

## Confidence Assessment

| Area | Confidence | Notes |
|------|------------|-------|
| Stack | HIGH | All npm packages verified against registry at 2026-03-18; version constraints validated against Node 24 baseline; official migration from `@xenova/transformers` to `@huggingface/transformers` v3 confirmed from HuggingFace blog |
| Features | MEDIUM-HIGH | Table stakes and differentiators well-established from competitor analysis; agent-autonomous MCP generation is early-market with less comparative data on what "done" looks like in production |
| Architecture | MEDIUM-HIGH | Stack integration patterns are HIGH confidence; specific library choices within the architecture (e.g., `@scalar/openapi-parser` vs. `openapi-typescript` for spec parsing) have minor inconsistency between research files that needs resolution |
| Pitfalls | HIGH | Critical pitfalls verified against multiple current sources including OWASP LLM08:2025, confirmed CVEs (CVE-2025-6514), and multiple independent security research posts; phase mapping is inferred from project structure |

**Overall confidence:** MEDIUM-HIGH

### Gaps to Address

- **`@scalar/openapi-parser` vs. `openapi-typescript` for spec parsing:** ARCHITECTURE.md names `@scalar/openapi-parser` as the spec parsing library; STACK.md recommends `openapi-typescript ^7.13.0` for the same role. These serve slightly different purposes (parsing/validation vs. type generation) and may both be needed, or one may subsume the other. Resolve before Phase 4 planning.
- **Bun compatibility for `@lancedb/lancedb` and `@huggingface/transformers`:** Both packages note partial or untested Bun support. The monorepo uses Bun 1.2. Test both packages in the actual Bun + Node 24 hybrid context before Phase 3 begins.
- **MCP Registry rate limits:** The official registry API rate limit is undocumented. Cache aggressively (1hr+ TTL) as a precaution; monitor in production. The registry is community-run and rate limits could change without notice.
- **`hashi-vault-js` production readiness:** Only 19 downstream users; MEDIUM confidence. If HashiCorp Vault becomes a hard enterprise requirement in Phase 5, evaluate whether to use `hashi-vault-js` or call the Vault HTTP API directly with `openapi-fetch` (simpler, no dependency). Decision deferred to Phase 5 planning.

---

## Sources

### Primary (HIGH confidence)
- `@huggingface/transformers` v3 announcement — [HuggingFace blog](https://huggingface.co/blog/transformersjs-v3)
- MCP Registry API — [registry.modelcontextprotocol.io](https://registry.modelcontextprotocol.io), verified via direct fetch, frozen at v0.1 Oct 2025
- MCP Registry launch — [MCP blog](http://blog.modelcontextprotocol.io/posts/2025-09-08-mcp-registry-preview/)
- OWASP LLM08:2025 Vector and Embedding Weaknesses — [genai.owasp.org](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)
- MCP Tool Poisoning CVEs — [Invariant Labs](https://invariantlabs.ai/blog/mcp-security-notification-tool-poisoning-attacks), [Docker blog](https://www.docker.com/blog/mcp-horror-stories-the-supply-chain-attack/)
- Node.js `crypto` AES-256-GCM — [Node.js docs](https://nodejs.org/api/crypto.html)
- `openapi-typescript` — [npm](https://www.npmjs.com/package/openapi-typescript) (v7.13.0), [openapi-ts.dev](https://openapi-ts.dev/)
- `@google-cloud/secret-manager` — [npm](https://www.npmjs.com/package/@google-cloud/secret-manager) (v6.1.1), [Google Cloud docs](https://cloud.google.com/nodejs/docs/reference/secret-manager/latest/overview)
- `@lancedb/lancedb` — [npm](https://www.npmjs.com/package/@lancedb/lancedb) (v0.27.0), [LanceDB docs](https://docs.lancedb.com/)
- `scalar/openapi-parser` — [GitHub](https://github.com/scalar/openapi-parser) (official repo)

### Secondary (MEDIUM confidence)
- MCP Registry architecture — [WorkOS blog](https://workos.com/blog/mcp-registry-architecture-technical-overview)
- `hashi-vault-js` — [npm](https://www.npmjs.com/package/hashi-vault-js) (v0.5.1); low adoption, actively maintained 2024-2025
- `@redactpii/node` — [npm](https://www.npmjs.com/package/@redactpii/node) (v1.0.16); newer fork, limited production track record
- Transformers.js in Node.js — [Phil Nash blog](https://philna.sh/blog/2024/09/25/how-to-create-vector-embeddings-in-node-js/)
- Vector DB comparison 2026 — [Encore](https://encore.dev/articles/best-vector-databases)
- RAG pipeline chunking — [Firecrawl blog](https://www.firecrawl.dev/blog/best-chunking-strategies-rag)
- Multi-tenant RAG isolation — [AWS ML blog](https://aws.amazon.com/blogs/machine-learning/multi-tenant-rag-with-amazon-bedrock-knowledge-bases/)
- Competitor analysis — Smithery, Glama, Composio feature comparisons via [Composio blog](https://composio.dev/blog/best-mcp-gateways-and-ai-agent-security-tools/), [Nordic APIs](https://nordicapis.com/7-mcp-registries-worth-checking-out/)

### Tertiary (LOW confidence / needs validation)
- `@modelcontextprotocol/sdk` v2 timeline — anticipated Q1 2026; pin to 1.x until migration path is published; source is informal community signals, not official announcement
- Bun 1.2 compatibility with `@lancedb/lancedb` native binaries — partial support noted in STACK.md but not formally verified against the current Bun release

---
*Research completed: 2026-03-18*
*Ready for roadmap: yes*
