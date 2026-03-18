# Architecture Research

**Domain:** AI agent platform — secrets vault, vector DB, MCP registry, API exploration
**Researched:** 2026-03-18
**Confidence:** MEDIUM (stack integration patterns are HIGH; specific library choices are MEDIUM)

## Standard Architecture

### System Overview

The four new capability pillars sit entirely within the existing OpenWork Server layer.
The SolidJS frontend adds four new pages. No new runtime process is needed for v1.

```
┌────────────────────────────────────────────────────────────────────────┐
│  SolidJS Frontend  (packages/app)                                       │
│                                                                         │
│  Existing pages       New pages (v1 additions)                          │
│  ┌──────────┐         ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────┐ │
│  │ Session  │         │  Secrets │ │Knowledge │ │   MCP    │ │ API  │ │
│  │Dashboard │         │  Vault   │ │   Base   │ │Discovery │ │Explr │ │
│  │ Settings │         │  Page    │ │  Page    │ │  Page    │ │Page  │ │
│  └────┬─────┘         └────┬─────┘ └────┬─────┘ └────┬─────┘ └──┬───┘ │
│       │                    │            │            │           │     │
│       └────────────────────┴────────────┴────────────┴───────────┘     │
│                                 REST / SSE                              │
├────────────────────────────────────────────────────────────────────────┤
│  OpenWork Server  (packages/server)                                     │
│                                                                         │
│  Existing services    New service modules (v1 additions)                │
│  ┌──────────────┐    ┌──────────────┐  ┌──────────────┐                │
│  │ Approvals    │    │ SecretsService│  │EmbedService  │                │
│  │ Audit Log    │    │ (pluggable)  │  │(ingest+query)│                │
│  │ Tokens/Auth  │    └──────┬───────┘  └──────┬───────┘                │
│  │ MCP Config   │           │                 │                        │
│  │ Skills/Skills│    ┌──────┴───────┐  ┌──────┴───────┐                │
│  │ Workspace Mgr│    │ RegistrySvc  │  │  APIExplorer │                │
│  └──────────────┘    │ (multi-src)  │  │  Service     │                │
│                       └──────────────┘  └──────────────┘                │
│                                                                         │
│  Service Backends (pluggable / swappable)                               │
│  ┌───────────────┐  ┌───────────────┐  ┌───────────────┐               │
│  │ SecretsBackend│  │  VectorBackend │  │ RegistryCache │               │
│  │ encrypted-fs  │  │  LanceDB/local │  │  sqlite/JSON  │               │
│  │ gcp-sm        │  │  (expandable) │  │               │               │
│  │ hashicorp-v   │  └───────────────┘  └───────────────┘               │
│  └───────────────┘                                                      │
├────────────────────────────────────────────────────────────────────────┤
│  External / Runtime                                                     │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐                  │
│  │ OpenCode SDK │  │ MCP Registry │  │  3rd-party   │                  │
│  │ (unchanged)  │  │  REST API    │  │  APIs (specs)│                  │
│  └──────────────┘  └──────────────┘  └──────────────┘                  │
└────────────────────────────────────────────────────────────────────────┘
```

### Component Responsibilities

| Component | Responsibility | Communicates With |
|-----------|----------------|-------------------|
| Secrets Vault Page | Key/value UI per MCP server, rotation UI | OpenWork Server `/secrets/*` endpoints |
| Knowledge Base Page | Browse/search embedded content, trigger ingestion | OpenWork Server `/knowledge/*` endpoints |
| MCP Discovery Page | Browse registry sources, install to workspace | OpenWork Server `/registry/*` + existing MCP config endpoints |
| API Explorer Page | Upload/fetch specs, view endpoints, trigger agent MCP gen | OpenWork Server `/api-explorer/*` endpoints |
| SecretsService | CRUD for named secret entries; delegates to backend | SecretsBackend interface, existing MCP config layer |
| SecretsBackend (interface) | Read/write/delete/rotate secrets; backend-agnostic | Concrete: EncryptedFileBackend, GcpSecretManagerBackend, HashiCorpVaultBackend |
| EmbedService | Accept content, sanitize PII, chunk, embed, store | VectorBackend, PII sanitizer, Transformers.js or external embed API |
| VectorBackend | Upsert vectors, similarity search, namespace by tenant | LanceDB (v1), extensible to Qdrant/Pinecone |
| RegistryService | Aggregate MCP server metadata from multiple sources | registry.modelcontextprotocol.io REST API, local cache (SQLite), user-uploaded entries, agent-generated entries |
| APIExplorerService | Parse OpenAPI/Swagger specs, extract endpoints, trigger agent to generate MCP wrapper | @scalar/openapi-parser, OpenCode agent via existing SDK |
| PII Sanitizer | Regex pattern matching + redaction before embed | Called by EmbedService only |

---

## Recommended Project Structure

New files follow the existing `packages/server/src/` flat module convention.

```
packages/server/src/
├── secrets.ts                   # SecretsService — CRUD, rotation, key listing
├── secrets-backends/
│   ├── interface.ts             # SecretsBackend interface definition
│   ├── encrypted-file.ts        # AES-256 encrypted JSON file (v1 default)
│   ├── gcp-secret-manager.ts    # GCP Secret Manager adapter
│   └── hashicorp-vault.ts       # HashiCorp Vault adapter
├── knowledge.ts                 # EmbedService — ingest, sanitize, embed, search
├── pii-sanitizer.ts             # Pattern-based regex redaction (standalone module)
├── vector-backend.ts            # VectorBackend interface + LanceDB implementation
├── registry.ts                  # RegistryService — aggregate from all sources
├── registry-cache.ts            # SQLite-based local cache for remote registry data
├── api-explorer.ts              # APIExplorerService — spec parsing, endpoint extraction
└── api-explorer-agent.ts        # Agent trigger logic for MCP wrapper code generation

packages/app/src/app/pages/
├── secrets.tsx                  # Secrets Vault page
├── knowledge.tsx                # Knowledge Base page
├── mcp-discovery.tsx            # MCP Discovery page
└── api-explorer.tsx             # API Explorer page

packages/app/src/app/lib/
└── openwork-server.ts           # Add client methods for new endpoints (existing file)
```

### Structure Rationale

- **secrets-backends/ subdirectory:** Secrets has three concrete backend implementations. A subdirectory keeps `server/src/` flat for the two-file modules (interface + implementation variants). Everything else remains a single flat file matching the existing convention (`mcp.ts`, `skills.ts`, `audit.ts`).
- **pii-sanitizer.ts as standalone module:** PII logic is testable in isolation and reusable if the embed pipeline grows (e.g., redacting before sending to LLM). No circular dependencies.
- **registry-cache.ts separate from registry.ts:** Registry sources and cache management have different lifecycles. Cache can be invalidated independently without touching aggregation logic.

---

## Architectural Patterns

### Pattern 1: Pluggable Backend via Interface

**What:** Define a TypeScript interface for each infrastructure concern (secrets, vector storage). Concrete implementations satisfy the interface. The service class receives the backend via constructor injection. The server bootstrap selects which concrete backend to instantiate based on configuration.

**When to use:** Any subsystem that must swap storage/provider without touching business logic. Applies here to: secrets backend, vector backend.

**Trade-offs:** Adds one indirection layer. Worth it given the explicit requirement to support GCP Secret Manager and HashiCorp Vault as drop-in replacements for encrypted-file.

**Example:**
```typescript
// packages/server/src/secrets-backends/interface.ts
export interface SecretsBackend {
  get(namespace: string, key: string): Promise<string | null>;
  set(namespace: string, key: string, value: string): Promise<void>;
  delete(namespace: string, key: string): Promise<void>;
  list(namespace: string): Promise<string[]>;
  rotate(namespace: string, key: string, newValue: string): Promise<void>;
}

// packages/server/src/secrets.ts
export class SecretsService {
  constructor(private backend: SecretsBackend) {}

  async getForMcp(mcpName: string, key: string): Promise<string | null> {
    return this.backend.get(`mcp:${mcpName}`, key);
  }
}
```

### Pattern 2: Pre-Ingestion Sanitization Pipeline

**What:** Content passes through an ordered series of transform steps before being embedded and stored. Steps: normalize text → detect/redact PII → chunk → embed → upsert. Each step is a pure function. The pipeline is a composition of these functions.

**When to use:** Any data entering the vector database. Mandatory for the security requirement that PII never reaches embeddings.

**Trade-offs:** Pattern-based regex misses context-dependent PII (e.g., names without surrounding context). This is acceptable for v1 per the project decision to avoid LLM-based PII detection. Flag this in PITFALLS.

**Example:**
```typescript
// packages/server/src/knowledge.ts
async function ingest(content: string, metadata: Record<string, unknown>, tenantId: string) {
  const sanitized = sanitizePii(content);          // redact patterns
  const chunks = chunkText(sanitized, 512);        // overlap-aware splitting
  const vectors = await embed(chunks);             // call embed model
  await vectorBackend.upsert(tenantId, chunks, vectors, metadata);
}
```

### Pattern 3: Registry Source Aggregation

**What:** A single `RegistryService` aggregates MCP server metadata from multiple sources (official registry REST API, local SQLite cache, user-uploaded entries stored in workspace config, agent-generated entries). Each source is queried and merged into a unified list. Sources have priority order: agent-generated > user-uploaded > cached-official > live-official.

**When to use:** Any feature that must present a unified list from heterogeneous upstream sources with different freshness requirements.

**Trade-offs:** Cache invalidation must be explicit (TTL or manual refresh). The official registry launched in preview September 2025 and its API is frozen at v0.1, giving a stable integration target. Risk: registry is community-run and could change policy.

**Example:**
```typescript
// packages/server/src/registry.ts
export class RegistryService {
  async list(query?: string): Promise<McpRegistryEntry[]> {
    const [official, local, user, agentGenerated] = await Promise.all([
      this.cache.getOrFetch(() => fetchOfficialRegistry(query)),
      this.localCache.list(),
      this.userUploads.list(),
      this.agentGenerated.list(),
    ]);
    return deduplicate([...agentGenerated, ...user, ...local, ...official]);
  }
}
```

### Pattern 4: Spec-Driven Agent MCP Generation

**What:** The APIExplorerService parses an OpenAPI spec into a structured representation (endpoint list, auth schemes, request/response shapes). This structured representation becomes the context for an agent prompt that generates an MCP server wrapper in TypeScript. The generated code is written to the workspace and registered via the existing `addMcp()` function.

**When to use:** When an agent needs to autonomously create an MCP server from an API spec.

**Trade-offs:** Generated code quality depends on spec quality. Malformed or sparse specs produce incomplete wrappers. The existing approval workflow should gate the "register this generated MCP" action since it modifies workspace config (treat as a sensitive tool use requiring user confirmation).

**Example data flow:**
```
User uploads spec URL or file
  → APIExplorerService.parseSpec() via @scalar/openapi-parser
  → Structured endpoint list returned to UI (API Explorer page)
  → User (or agent) triggers "Generate MCP"
  → Agent receives endpoint list + auth scheme as context
  → Agent writes mcp-wrapper-{name}.ts to workspace
  → Agent calls addMcp() via OpenWork Server API
  → Existing approval workflow fires if approval mode = manual
  → MCP config written to opencode.json
```

---

## Data Flow

### Secrets Read Flow (MCP startup inject)

```
MCP server config loaded by OpenCode
  → OpenWork Server intercepts at proxy layer
  → SecretsService.getForMcp(mcpName, key)
  → SecretsBackend.get(namespace, key)
  → Decrypted value injected into MCP environment map
  → Enriched config forwarded to OpenCode
```

The key design constraint: secrets must be resolved server-side at the OpenWork Server proxy layer. They must never travel to the SolidJS frontend. The frontend only sees key names (not values) for display and management.

### Ingestion Flow (agent or user pushes content)

```
Agent or user triggers ingest
  → POST /knowledge/ingest {content, metadata, tenantId}
  → EmbedService.ingest()
  → sanitizePii() — regex redaction, log redaction counts
  → chunkText() — 512 token chunks, 50 token overlap
  → embed() — Transformers.js all-MiniLM-L6-v2 (local, v1)
  → VectorBackend.upsert(tenantId, chunks, vectors)
  → Return chunk count, redaction count to caller
```

### Semantic Search Flow

```
User or agent sends query
  → GET /knowledge/search?q=...&tenantId=...
  → EmbedService.search(query, tenantId)
  → embed(query) — same model as ingestion
  → VectorBackend.search(tenantId, queryVector, topK=10)
  → Return ranked chunks with metadata
  → Frontend renders results or agent uses for RAG context
```

### MCP Registry Discovery Flow

```
User opens MCP Discovery page
  → GET /registry/list?q=search-term
  → RegistryService.list()
  → Parallel fetch: official registry API + local cache + user-uploaded + agent-generated
  → Deduplicate by server name/namespace
  → Return unified list with source tags
User selects "Install"
  → POST /registry/install {serverId, workspaceId}
  → RegistryService.resolve(serverId) → McpRegistryEntry
  → Calls existing addMcp(workspaceId, name, config)
  → Reload triggered via existing ReloadWatcher
```

### State Management (new pages)

New pages follow the existing pattern exactly: SolidJS signals/stores in a context provider, REST calls via `openwork-server.ts` client lib, SSE events for async completion (e.g., embedding job done, MCP generation done).

```
SecretsVaultContext (new)
  → createSignal for secret list (key names only, no values)
  → createSignal for pending rotation state
  → Calls openworkServer.secrets.*

KnowledgeBaseContext (new)
  → createSignal for ingestion jobs (progress via SSE)
  → createSignal for search results
  → Calls openworkServer.knowledge.*
```

---

## Build Order (Phase Dependencies)

The four pillars have minimal cross-dependencies. The ordering below reflects: (1) foundation first, (2) agent-autonomous features depend on simpler CRUD features, (3) features that modify workspace config (MCP gen) must come after secrets vault (so generated MCPs can reference stored secrets).

```
Phase 1: Secrets Vault
  → No dependencies on other new pillars
  → Adds SecretsService, EncryptedFileBackend
  → Adds Secrets Vault page + UI
  → Server endpoints: GET/POST/DELETE /secrets/*
  → Dependency for: API Explorer phase (generated MCPs need somewhere to store API keys)

Phase 2: MCP Discovery + Registry
  → No hard dependency on Phase 1 (can install public MCPs without secrets)
  → But secrets vault in place makes the phase more useful (install + configure)
  → Adds RegistryService, RegistryCache
  → Adds MCP Discovery page
  → Server endpoints: GET /registry/list, POST /registry/install

Phase 3: Knowledge Base + Vector DB
  → No dependency on Phase 1 or 2
  → Adds EmbedService, PiiSanitizer, VectorBackend (LanceDB)
  → Adds Knowledge Base page
  → Server endpoints: POST /knowledge/ingest, GET /knowledge/search

Phase 4: API Explorer + Agent MCP Generation
  → Depends on Phase 1 (secrets) — generated MCP may need API key storage
  → Depends on Phase 2 (registry) — generated MCPs should be installable via registry flow
  → Adds APIExplorerService, APIExplorerAgent
  → Adds API Explorer page
  → Server endpoints: POST /api-explorer/parse, POST /api-explorer/generate-mcp

Phase 5: Multi-Tenant Isolation + External Vault Backends
  → Depends on Phase 1 (secrets) and Phase 3 (vector DB)
  → Adds per-user namespacing to SecretsService and VectorBackend
  → Adds GcpSecretManagerBackend, HashiCorpVaultBackend
  → No new pages; extends existing Secrets Vault settings
```

---

## Integration Points

### Secrets Injection into MCP Config

The most sensitive integration point. When OpenCode loads an MCP server config, the OpenWork Server proxy layer must intercept and enrich the `environment` map with secrets fetched from the vault. This means the proxy request handler in `server.ts` must call `SecretsService` before forwarding to OpenCode.

The existing `McpItem.config` type already has `environment` and `headers` fields (confirmed in codebase) — the UI simply needs to expose them and the vault needs to populate them at proxy time.

| Boundary | Communication | Notes |
|----------|---------------|-------|
| Frontend ↔ SecretsService | REST: key names only, never values | Frontend never receives secret values |
| SecretsService ↔ MCP proxy | In-process function call | Server-side only, before forwarding to OpenCode |
| RegistryService ↔ official registry | HTTPS REST GET /v0/servers | Rate limit unknown; cache aggressively (TTL 1hr+) |
| EmbedService ↔ VectorBackend | In-process function call (LanceDB embedded) | No separate process for v1 |
| APIExplorerService ↔ OpenCode agent | Existing session prompt API | Agent is a normal OpenCode session with structured prompt |
| Agent MCP generation ↔ addMcp() | Existing server.ts endpoint | Goes through approval workflow if mode = manual |

### External Services

| Service | Integration Pattern | Notes |
|---------|---------------------|-------|
| registry.modelcontextprotocol.io | REST GET /v0/servers (API frozen at v0.1 since Oct 2025) | Cache responses; registry is metadata-only, not execution proxy |
| GCP Secret Manager | `@google-cloud/secret-manager` npm package (v6+) | Only needed in GcpSecretManagerBackend adapter; not loaded by default |
| HashiCorp Vault | `node-vault` or `hashi-vault-js` npm packages | Only in HashiCorpVaultBackend adapter |
| Transformers.js (embedding) | `@xenova/transformers` — runs in-process, WASM | No external API call, no API key needed for v1 |
| OpenAPI parser | `@scalar/openapi-parser` — TypeScript, browser+server | Supports OpenAPI 3.x + Swagger 2.0; plugin architecture for refs |

---

## Anti-Patterns

### Anti-Pattern 1: Secrets Leaking to Frontend

**What people do:** Return full secret values from the list/get API for display convenience.

**Why it's wrong:** Any XSS, CSRF, or token leak exposes all stored credentials. The "Secrets Vault" becomes an attack surface amplifier.

**Do this instead:** Return only key names and metadata (created date, last rotated). Provide a separate "test connection" action that validates the secret server-side without returning the value. If a "reveal" UX is required, use a time-limited single-use endpoint that logs the reveal to the audit log.

### Anti-Pattern 2: Embedding Raw Content Without Sanitization

**What people do:** Pass content directly to the embedding model to ship faster.

**Why it's wrong:** API keys, tokens, PII, and internal paths embedded as vectors can be extracted via adversarial queries (OWASP LLM08:2025 — Vector and Embedding Weaknesses). Embedded secrets are especially dangerous because they persist indefinitely and there is no "rotate" operation for a vector.

**Do this instead:** Always run `sanitizePii()` as the first step before chunking. Log redaction counts (not the redacted content) for audit. Reject ingestion if sanitizer throws an error.

### Anti-Pattern 3: Storing Secrets in opencode.json

**What people do:** Put API keys directly in the `environment` field of the MCP config in `opencode.json` since the field already exists.

**Why it's wrong:** `opencode.json` is typically committed to version control or readable by the local file system without encryption. This is the exact problem the secrets vault is solving.

**Do this instead:** Store a reference token (e.g., `$SECRET:mcp-name/api-key`) in the `environment` field. The OpenWork Server proxy resolves these references at runtime. The actual value never touches the config file.

### Anti-Pattern 4: Synchronous Registry Fetch on Page Load

**What people do:** Block the MCP Discovery page render on a live fetch to the official registry API.

**Why it's wrong:** The official registry is an external HTTP dependency. Network latency or downtime breaks the page entirely.

**Do this instead:** Serve the cached registry data immediately (from SQLite), then do a background refresh. Show a "last updated" timestamp. Allow manual refresh via a button.

### Anti-Pattern 5: One God Service for All Four Pillars

**What people do:** Build a single `AgentPlatformService` that handles secrets + vector DB + registry + API exploration.

**Why it's wrong:** The four pillars have different storage backends, different security requirements, and different failure modes. A single service creates blast radius problems (a vector DB error should not affect secrets reads).

**Do this instead:** Keep four separate service classes with narrow responsibilities. Wire them together in `server.ts` bootstrap only. The shared concern (audit logging) is already an existing cross-cutting service.

---

## Scaling Considerations

| Scale | Architecture Adjustments |
|-------|--------------------------|
| Internal team (1-20 users) | LanceDB embedded, encrypted-file backend, in-process embedding — no infra overhead |
| Multi-tenant SaaS (100-1000 users) | Add per-tenant namespace isolation to VectorBackend; migrate SecretsBackend to GCP Secret Manager for managed rotation and audit |
| Large deployment (1000+ users) | Separate embedding worker process (heavy WASM); consider Qdrant dedicated server; secrets backend stays GCP/Vault |

### Scaling Priorities

1. **First bottleneck:** Embedding pipeline. Transformers.js with WASM is CPU-intensive. At scale, move `EmbedService` calls to a separate worker thread (Node.js `worker_threads`), or replace with an external embedding API (OpenAI `text-embedding-3-small`). The VectorBackend interface absorbs this without changing callers.
2. **Second bottleneck:** Registry cache staleness at high concurrency. Add a background refresh job (existing `scheduler.ts` can host this) rather than request-triggered refresh.

---

## Sources

- MCP Registry architecture: [MCP Registry Architecture — WorkOS](https://workos.com/blog/mcp-registry-architecture-technical-overview) — MEDIUM confidence
- Official MCP Registry API: [registry.modelcontextprotocol.io/docs](https://registry.modelcontextprotocol.io/docs) — HIGH confidence (official, API frozen v0.1 Oct 2025)
- MCP Registry launch announcement: [Introducing the MCP Registry](http://blog.modelcontextprotocol.io/posts/2025-09-08-mcp-registry-preview/) — HIGH confidence
- Vector DB PII risks: [OWASP LLM08:2025 Vector and Embedding Weaknesses](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/) — HIGH confidence
- PII sanitization before embedding: [RAG security with Elasticsearch and LlamaIndex](https://www.elastic.co/search-labs/blog/rag-security-masking-pii) — MEDIUM confidence
- Vector DB comparison 2025/2026: [Best Vector Databases 2026 — Encore](https://encore.dev/articles/best-vector-databases) — MEDIUM confidence
- OpenAPI parser: [scalar/openapi-parser GitHub](https://github.com/scalar/openapi-parser) — HIGH confidence (official repo, TypeScript, v3.x + Swagger 2.0)
- GCP Secret Manager Node.js SDK: [@google-cloud/secret-manager npm](https://www.npmjs.com/package/@google-cloud/secret-manager) — HIGH confidence (official Google package, v6.1.1)
- HashiCorp Vault Node.js: [node-vault npm](https://www.npmjs.com/package/node-vault) — MEDIUM confidence
- Adapter pattern for pluggable providers: [Adapter Pattern in TypeScript — LogRocket](https://blog.logrocket.com/understanding-design-patterns-typescript-node-js/) — HIGH confidence (standard pattern)
- Transformers.js embeddings in Node.js: [How to Create Vector Embeddings in Node.js](https://philna.sh/blog/2024/09/25/how-to-create-vector-embeddings-in-node-js/) — MEDIUM confidence

---

*Architecture research for: OpenWork Extended Platform — AI agent capabilities*
*Researched: 2026-03-18*
