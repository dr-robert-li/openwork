# Stack Research

**Domain:** AI agent platform — secrets vault, vector DB + embedding pipeline, MCP discovery, OpenAPI agent exploration
**Researched:** 2026-03-18
**Confidence:** MEDIUM-HIGH (all versions verified against npm; architecture patterns from official docs and community evidence)

---

## Context: Additive to Existing Monorepo

This research covers only the net-new library additions needed for the four capability pillars. The existing stack (SolidJS 1.9, Tailwind 4.1, Vite 6, TypeScript 5.4-5.6, Node 24 / Bun 1.2, Tauri 2, Express, drizzle-orm, better-auth, pnpm) is the foundation — nothing here replaces it.

---

## Recommended Stack

### Pillar 1: Secrets Vault with Pluggable Backends

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| Node.js `crypto` (built-in) | Node 24 built-in | AES-256-GCM encryption/decryption for local vault | Zero dependency, native GCM gives authenticated encryption (tamper detection). The encryption key itself is held separately from ciphertext — no third-party trust surface. |
| `@google-cloud/secret-manager` | ^6.1.1 | GCP Secret Manager adapter | Official Google client, full TypeScript types, matches the GCP deployment target stated in PROJECT.md. Stable v6 release. |
| `hashi-vault-js` | ^0.5.1 | HashiCorp Vault adapter | TypeScript types bundled, supports KV v1/v2 and multiple auth methods. Actively maintained (2024-2025). Only 19 downstream users — low risk of supply chain compromise. |
| `zod` | ^4.3.6 (already in repo) | Secret schema validation and vault adapter interface contracts | Already in repo; use it to define `VaultAdapter` interface and validate secret payloads at adapter boundaries. |

**Architecture note:** The right pattern here is a `VaultAdapter` interface implemented by three concrete classes: `LocalVaultAdapter` (AES-256-GCM, stores to SQLite via existing drizzle-orm), `GcpSecretManagerAdapter`, and `HashiCorpVaultAdapter`. The adapter is selected at runtime via config. No additional key-value abstraction library (like Keyv) is needed — Keyv adds storage generality that isn't required here, and secrets handling needs authentication-aware semantics (rotation, versioning, audit logging) that Keyv doesn't provide.

---

### Pillar 2: Vector Database + Embedding Pipeline + PII Sanitization

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| `@lancedb/lancedb` | ^0.27.0 | Embedded vector database | The only embedded TypeScript-native vector DB that runs in-process without a sidecar. Ships native binaries per platform via npm optionalDependencies. Works in Node 24 and in Tauri sidecar context. Stores data as local Lance files (columnar, efficient). Used by Continue.dev for local code indexing. |
| `@huggingface/transformers` | ^3.8.1 | Local embedding model inference (ONNX/WASM) | Official HuggingFace v3 package (replaces deprecated `@xenova/transformers`). Runs ONNX models locally — no API keys, no latency, no data leaving the machine. Supports Node.js 20+, Bun, and Deno. `feature-extraction` pipeline with `Xenova/all-MiniLM-L6-v2` produces 384-dim embeddings, fast and compact. |
| `@redactpii/node` | ^1.0.16 | PII/secrets regex redaction before embedding | Zero dependencies, <1ms per document, works offline. Regex-based patterns matching the PROJECT.md constraint ("pattern-based regex sufficient for v1"). Active fork of the widely-used (786k downloads) abandoned `redact-pii` package. |

**Architecture note:** Pipeline flow: raw text → `@redactpii/node` redaction → `@huggingface/transformers` embedding → `@lancedb/lancedb` upsert. Keep the pipeline as a standalone `packages/embedding-pipeline` package to avoid pulling native binaries into the desktop bundle unless explicitly included. The `@lancedb/lancedb` native binary is ~30MB; acceptable for a server-side or Tauri sidecar context but should not ship in the web build.

**Model selection:** `Xenova/all-MiniLM-L6-v2` (384 dimensions, ~22MB ONNX). For higher quality at the cost of size, `Xenova/all-mpnet-base-v2` (768 dimensions, ~86MB). Start with all-MiniLM-L6-v2 — it is the standard RAG embedding benchmark model and the size is suitable for desktop.

---

### Pillar 3: MCP Server Discovery / Registry

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| `@modelcontextprotocol/sdk` | ^1.27.1 | MCP client + server creation, transport layer | Official Anthropic SDK. Ships MCP client (for connecting to servers), MCP server builder (for agent-generated servers), and transport helpers (stdio, Streamable HTTP, SSE). API freeze at v0.1 of registry protocol (stable since Oct 2025). 34,000+ downstream packages. |
| `openapi-fetch` | ^0.17.0 | Typed HTTP client for the MCP registry REST API | The official MCP Registry at `registry.modelcontextprotocol.io` is a paginated JSON REST API. Use `openapi-fetch` + generated types from the registry's OpenAPI spec to get type-safe discovery calls. 6 kb, zero runtime overhead. |

**Registry API note:** The official registry (`registry.modelcontextprotocol.io/v0/servers`) returns `{ servers: [...], metadata: { nextCursor, count } }`. Each server entry includes name, description, repository, remote connection details, and package transport type. The registry API entered API freeze (v0.1) in October 2025 — safe to build against. No npm client package exists yet; query it directly via `openapi-fetch`.

**Architecture note:** Build a `RegistrySource` abstraction with implementations: `OfficialRegistrySource` (MCP registry API), `CuratedSource` (static JSON bundled in app), `UserUploadedSource` (local filesystem), `AgentGeneratedSource` (runtime-created). All implement a common `discoverServers(): Promise<McpServerEntry[]>` interface. The SDK's `McpServer` class handles agent-generated server registration.

---

### Pillar 4: Agent-Driven OpenAPI Exploration

| Technology | Version | Purpose | Why Recommended |
|------------|---------|---------|-----------------|
| `openapi-typescript` | ^7.13.0 | Generate TypeScript types from OpenAPI 3.0/3.1 specs at runtime | Turns a fetched OpenAPI JSON/YAML spec into TypeScript types. Node 20+ required (satisfied). Used by OpenCode itself (noted in hey-api README). Runs programmatically — agents can call it on a just-fetched spec. |
| `openapi-fetch` | ^0.17.0 | Runtime type-safe API calls from generated types | Pairs with openapi-typescript. 6 kb, wraps native fetch. Agent explores an API by generating types then constructing typed requests. |
| `yaml` | ^2.8.1 (already in repo) | Parse OpenAPI YAML specs | Already in the repo. OpenAPI specs come as JSON or YAML; `yaml` handles the YAML case before passing to openapi-typescript. |
| `zod` | ^4.3.6 (already in repo) | Validate fetched OpenAPI spec structure before processing | Already in repo. Use it to assert the fetched document is a valid OpenAPI 3.x object before passing to the type generator pipeline. |

**Architecture note:** The agent workflow is: (1) user provides URL or uploads spec file, (2) server fetches/parses the spec, (3) `openapi-typescript` generates types programmatically and writes them to a temp file, (4) `openapi-fetch` client is instantiated with those types, (5) agent uses the client to explore endpoints and generate an MCP wrapper. The `@hey-api/openapi-ts` alternative is heavier (SDK generation focus) and less suited for dynamic runtime use — `openapi-typescript` alone is the right tool for type generation in this pipeline.

---

## Supporting Libraries (All Pillars)

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `jose` | ^5.x | JWE encryption for secrets at rest when exporting vault entries | Use instead of raw `crypto` when vault entries need to be serialized in interoperable encrypted format (e.g., export/import across vault backends). |
| `drizzle-orm` | ^0.45.1 (already in repo) | Store local vault entries, embedding metadata, registry cache | Already in repo. Add new tables: `vault_secrets`, `knowledge_base_entries`, `registry_cache`. No new ORM needed. |
| `better-sqlite3` | already in repo | Local vault and LanceDB metadata persistence | Already in repo. Use for the `LocalVaultAdapter` backing store. |

---

## Installation

```bash
# Pillar 1: Secrets Vault
pnpm add @google-cloud/secret-manager hashi-vault-js
# (Node crypto is built-in — no install)

# Pillar 2: Vector DB + Embeddings + PII
pnpm add @lancedb/lancedb @huggingface/transformers @redactpii/node

# Pillar 3: MCP Discovery
pnpm add @modelcontextprotocol/sdk openapi-fetch

# Pillar 4: OpenAPI Agent
pnpm add openapi-typescript openapi-fetch
# (yaml and zod already in repo)
```

---

## Alternatives Considered

| Recommended | Alternative | Why Not |
|-------------|-------------|---------|
| `@lancedb/lancedb` (embedded) | Weaviate embedded, Chroma | Weaviate embedded requires Python sidecar on Linux, not supported on macOS in all configurations. Chroma requires a Python server process — incompatible with the Tauri desktop constraint and Docker-less local development. LanceDB is the only TypeScript-native embedded option. |
| `@huggingface/transformers` v3 | OpenAI `text-embedding-ada-002`, Cohere | External API calls mean API keys required, data leaves the machine (violates the secrets/PII constraint), and latency is introduced per document. The project explicitly ruled out custom model training but not local inference. |
| `@redactpii/node` | `redact-pii` (original) | The original `redact-pii` is abandoned (last published 3 years ago). `@redactpii/node` is the active community fork with zero dependencies. |
| `@redactpii/node` | LLM-based PII detection | Explicitly out of scope per PROJECT.md ("AI-powered PII detection — pattern-based regex sufficient for v1"). |
| `@modelcontextprotocol/sdk` for registry | Building custom registry crawler | The official MCP Registry at `registry.modelcontextprotocol.io` already aggregates community servers. Crawling it via the SDK client avoids reinventing the index. |
| `openapi-typescript` (runtime) | `@hey-api/openapi-ts` | Hey API is optimized for build-time SDK generation with plugins (TanStack Query, Zod schemas). For agent-driven runtime spec exploration, it's overkill — `openapi-typescript` is the composable primitive. |
| `hashi-vault-js` | `node-vault` (original) | `node-vault` (nodevault org) was last meaningfully updated in 2021. `hashi-vault-js` has active 2024-2025 releases and bundled TypeScript types. |
| Node.js `crypto` (built-in) for local vault | `keyv` with encrypted adapter | Keyv provides key-value abstraction but has no concept of secret versioning, rotation, or audit trail. Building on raw `crypto` + drizzle gives full control over the vault schema. |

---

## What NOT to Use

| Avoid | Why | Use Instead |
|-------|-----|-------------|
| `pinecone` (cloud) | Requires external API key, data leaves machine, monthly cost, not embeddable in Tauri | `@lancedb/lancedb` (embedded, local files) |
| `qdrant` (Docker server) | Requires running a separate Docker container, breaks the "runs locally without config" UX goal | `@lancedb/lancedb` |
| `@xenova/transformers` | Deprecated — Hugging Face migrated the package to `@huggingface/transformers` v3; `@xenova/transformers` is frozen at 2.x | `@huggingface/transformers` ^3.8.1 |
| `redact-pii` (original solvvy) | Abandoned 3 years ago, no security updates | `@redactpii/node` ^1.0.16 |
| `openapi-typescript-codegen` (ferdikoomen) | Also abandoned — author explicitly deprecated it in favor of `@hey-api/openapi-ts`. Security patches stopped. | `openapi-typescript` (openapi-ts org) |
| Storing encryption key in the same database as ciphertext | Defeats authenticated encryption — compromise of DB file reveals all secrets | Keep master key in env var, Tauri secure storage, or external vault; only store encrypted blobs + IV + auth tag in DB |
| `@google-cloud/secret-manager` as the default/only vault | GCP dependency in a local-first desktop app breaks offline use and adds auth complexity for non-GCP deployments | Use as one pluggable adapter, default to `LocalVaultAdapter` |

---

## Stack Patterns by Variant

**If deploying to GCP Docker (production server mode):**
- Default to `GcpSecretManagerAdapter` via environment variable `VAULT_BACKEND=gcp`
- Use Workload Identity for GCP auth — no service account keys in containers
- `@lancedb/lancedb` data dir mounted to GCP Persistent Disk

**If running as Tauri desktop app (local mode):**
- Default to `LocalVaultAdapter` (AES-256-GCM, drizzle/SQLite)
- Master encryption key stored in OS keychain via Tauri's secure storage plugin (not an env var)
- `@lancedb/lancedb` data dir inside `OPENWORK_DATA_DIR`

**If multi-tenant (future):**
- Vault: GCP Secret Manager with per-tenant secret name prefix (`projects/{proj}/secrets/{tenant_id}-{key_name}`)
- Vector DB: LanceDB table-per-tenant (`knowledge_base_{tenant_id}`) or separate DB files under `OPENWORK_DATA_DIR/{tenant_id}/`
- Do not use a single shared LanceDB table with a `tenant_id` filter column — vector ANN search doesn't isolate by metadata filter efficiently at scale

---

## Version Compatibility

| Package | Compatible With | Notes |
|---------|-----------------|-------|
| `@lancedb/lancedb` ^0.27.0 | Node 18+, macOS/Linux/Windows x64+arm64 | Downloads platform-native binary at install time via optionalDependencies. Must be in a Node (not browser) package. Bun compatibility: partial — test before relying on it in Bun context. |
| `@huggingface/transformers` ^3.8.1 | Node 18+, Bun, Deno | ESM-first. ONNX models download to cache on first use (~22MB for all-MiniLM-L6-v2). Set `TRANSFORMERS_CACHE` env var to control location in Docker. |
| `@modelcontextprotocol/sdk` ^1.27.1 | Node 18+, TypeScript 5.x | ESM. v2 anticipated Q1 2026 — pin to 1.x until v2 is released and migration path is clear. |
| `openapi-typescript` ^7.13.0 | Node 20+ | CLI + programmatic API. Node 20 is satisfied by the repo's Node 24 baseline. |
| `openapi-fetch` ^0.17.0 | Any runtime with `fetch` | Uses native `fetch` (Node 18+ built-in). No polyfill needed on Node 24. |
| `@google-cloud/secret-manager` ^6.1.1 | Node 18+ | v6 dropped Node 14/16 support. Node 24 is fine. |
| `@redactpii/node` ^1.0.16 | Node 14+ | Zero dependencies, CJS + ESM. |

---

## Sources

- `@lancedb/lancedb` — [npm](https://www.npmjs.com/package/@lancedb/lancedb) (v0.27.0, verified 2026-03-18), [docs](https://docs.lancedb.com/) — HIGH confidence
- `@huggingface/transformers` v3 — [HuggingFace blog v3 announcement](https://huggingface.co/blog/transformersjs-v3), [npm](https://www.npmjs.com/package/@huggingface/transformers) (v3.8.1) — HIGH confidence
- `@modelcontextprotocol/sdk` — [npm](https://www.npmjs.com/package/@modelcontextprotocol/sdk) (v1.27.1), [MCP Registry launch blog](http://blog.modelcontextprotocol.io/posts/2025-09-08-mcp-registry-preview/), [registry API](https://registry.modelcontextprotocol.io/) — HIGH confidence
- MCP Registry API structure — verified via direct fetch of `registry.modelcontextprotocol.io/v0/servers` — HIGH confidence
- `openapi-typescript` — [npm](https://www.npmjs.com/package/openapi-typescript) (v7.13.0), [openapi-ts.dev](https://openapi-ts.dev/) — HIGH confidence
- `openapi-fetch` — [npm](https://www.npmjs.com/package/openapi-fetch) (v0.17.0) — HIGH confidence
- `@google-cloud/secret-manager` — [npm](https://www.npmjs.com/package/@google-cloud/secret-manager) (v6.1.1), [Google Cloud docs](https://cloud.google.com/nodejs/docs/reference/secret-manager/latest/overview) — HIGH confidence
- `hashi-vault-js` — [npm](https://www.npmjs.com/package/hashi-vault-js) (v0.5.1) — MEDIUM confidence (low adoption, but only maintained option)
- `@redactpii/node` — [npm](https://www.npmjs.com/package/@redactpii/node) (v1.0.16), [GitHub](https://github.com/wrannaman/redactpii-node) — MEDIUM confidence (newer fork, limited track record vs original)
- Node.js `crypto` AES-256-GCM pattern — [Node.js crypto docs](https://nodejs.org/api/crypto.html), [community examples verified](https://github.com/AndiDittrich/4629e7db04819244e843) — HIGH confidence

---

*Stack research for: OpenWork Extended Platform — AI agent capabilities*
*Researched: 2026-03-18*
