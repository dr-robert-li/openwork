# Pitfalls Research

**Domain:** AI agent platform — secrets management, vector DB with PII sanitization, MCP ecosystem, agent autonomy
**Researched:** 2026-03-18
**Confidence:** HIGH (critical pitfalls verified against multiple current sources; phase mapping inferred from project structure)

---

## Critical Pitfalls

### Pitfall 1: Secrets Logged or Exposed Through Error Paths

**What goes wrong:**
A secret gets stored correctly in the vault, but then leaks through: error messages that echo back the value, audit log entries that record request payloads, SSE event streams that include environment context, or debug output during connection validation. The existing codebase already has a pattern of dev-only logging via `safe-run.ts` helpers — this silences errors in production but creates the opposite risk: if logging is re-enabled for vault operations (to debug failures), secrets flow into logs.

**Why it happens:**
Developers build the happy path first and handle secrets correctly there. Errors are an afterthought. When a vault fetch fails, the natural instinct is to log the full context object for debugging — which includes the secret value. Key rotation validation (testing connection after rotating) also commonly logs the credentials being tested.

**How to avoid:**
- Treat secret values as a type at the boundary: wrap them in an opaque container (`class Secret { private value: string }`) that never serializes via `JSON.stringify` or `console.log`
- Audit every error handler in the vault subsystem — the error message must never contain the credential value, only metadata (key name, vault path, HTTP status code)
- The connection-test-after-rotation flow must pass secrets as opaque references, not strings, to any logging layer
- Ban plaintext secrets from the audit log schema — store only key name, timestamp, actor, and outcome

**Warning signs:**
- Any log entry that contains the string pattern of an API key (40+ char alphanumeric, `sk-`, `ghp_`, etc.)
- Error messages like "Failed to connect with token: [value]"
- Vault-related rows appearing in the existing SSE event stream with full payload

**Phase to address:** Secrets Vault phase (build the opaque type wrapper on day one, before any vault operations are wired up)

---

### Pitfall 2: Encryption Key Co-Location — Master Key Stored Next to Encrypted Data

**What goes wrong:**
The vault encrypts secrets at rest using AES-256, but the encryption key lives in the same database row, the same config file, or the same environment variable block as the encrypted data. An attacker who gets the database dump gets both. This is the most common mistake when building application-level encryption for the first time.

**Why it happens:**
The feature requirement is "secrets must not be stored in plain text." Developers satisfy this by encrypting the value and storing the key alongside it. This passes a surface-level security audit but provides minimal protection against database compromise.

**How to avoid:**
- For local/desktop mode: derive the master key from a user passphrase using PBKDF2/Argon2 (never stored) or use the OS keychain (macOS Keychain, Windows Credential Manager) via Tauri's secure storage APIs
- For GCP deployment: use Cloud KMS as the master key holder from day one, even if v1 uses a "local" encrypted backend — the master key envelope pattern works regardless of where the data lives
- The pluggable backend interface must have a hard requirement: the adapter must NOT return the encryption key through the same channel as the encrypted data

**Warning signs:**
- A `vault_keys` column next to a `vault_values` column in the same table
- Master key value appearing in `opencode.json` or any config file checked into the repo
- `process.env.VAULT_ENCRYPTION_KEY` used to both encrypt and decrypt in the same code path with no external fetch

**Phase to address:** Secrets Vault phase (the pluggable backend interface definition must encode this constraint before any implementation)

---

### Pitfall 3: Multi-Tenant Secret Bleed via Shared Context

**What goes wrong:**
When the platform moves from internal-first to multi-tenant, a request from Tenant A resolves secrets intended for Tenant B. This happens through: connection pool contamination (a pooled DB connection carries a previous tenant's `SET` variables), async context leakage (a promise chain loses the tenant ID in a shared closure), or a cache that keys on secret name without tenant namespace. The codebase already has noted concerns about scoped state management in `workspace.ts`.

**Why it happens:**
Tenant isolation is retrofitted rather than designed in. Internal mode works fine with no isolation. When multi-tenant is added, tenant ID is threaded through as a parameter rather than as a first-class context boundary. Under async concurrency, the parameter silently drifts.

**How to avoid:**
- Model tenant ID as part of the vault key path from the beginning: `secrets/{tenantId}/{serverName}/{keyName}` — not as a filter added later
- Use a request-scoped context object (AsyncLocalStorage in Node/Bun) to carry tenant ID through the full call chain, never pass it as a positional parameter
- The vault adapter interface must accept tenant ID as a required field on every read/write operation, not as optional
- Write a test: two concurrent requests for the same key name in different tenants must return different values (and must never swap)

**Warning signs:**
- Vault lookup functions with signatures like `getSecret(keyName: string)` with tenant derived from "current session" globals
- Any `Map<string, Secret>` cache that uses only the key name (not tenant-scoped) as the cache key
- Secrets fetched during session initialization stored in a module-level singleton

**Phase to address:** Secrets Vault phase initially (internal mode), with explicit multi-tenant isolation hardening in a dedicated milestone before any client deployment

---

### Pitfall 4: PII Survives Regex Sanitization Due to Chunking Boundaries

**What goes wrong:**
The PII sanitization pipeline applies regex patterns to each text chunk before embedding. A phone number, email address, or API key spans a chunk boundary — the first half is in chunk N, the second half in chunk N+1. Neither chunk triggers the regex. The PII survives sanitization and is embedded into the vector database, where it can be reconstructed via semantic similarity queries.

**Why it happens:**
Chunking and sanitization are treated as two independent steps. Documents are split first (by token count or paragraph), then each chunk is scanned. No step checks for values that cross the boundary. This is especially likely with fixed-size chunking strategies (512 tokens with no overlap awareness in the sanitizer).

**How to avoid:**
- Apply PII sanitization on the full document BEFORE chunking — not after
- If chunking with overlap (N token overlap between adjacent chunks), run sanitization after chunking on a merged view of each adjacent pair, not on isolated chunks
- For pattern-based detection (v1 scope): test each regex against inputs that span typical chunk boundaries — construct test cases where the sensitive value is split at position 256 of a 512-token chunk
- Add a post-embedding audit step: run the same PII patterns against the original text of each retrieved document and alert if patterns match text that was supposed to be sanitized

**Warning signs:**
- Sanitizer applied as part of the embedding step (same function call) rather than as a document pre-processing pipeline stage
- No test cases for PII detection that span artificial chunk boundaries
- Chunking configured before sanitization in the pipeline execution order

**Phase to address:** Vector DB / Knowledge Base phase (must be enforced in the pipeline architecture before any documents are ingested — retrofitting this means re-embedding everything)

---

### Pitfall 5: Embeddings Treated as One-Way Hashes — PII Considered "Safe" After Embedding

**What goes wrong:**
The team sanitizes PII before embedding but considers the vector itself safe from disclosure. Attackers (or other tenants in a multi-tenant scenario) can reconstruct source text from embeddings with 85%+ accuracy using inversion attacks. If the vector database is exposed (misconfigured access control, backup bucket, or API leak), the raw vectors are as sensitive as the original text.

**Why it happens:**
Embeddings look like floating-point arrays. They feel opaque. The mental model is "we don't store the text, only the representation" — but the representation is a compressed, invertible encoding of the text.

**How to avoid:**
- Apply access controls to the vector database itself with the same rigor as the source document store — not as an afterthought
- In multi-tenant deployments, namespace isolation (e.g., Pinecone namespaces, Qdrant collections per tenant) must be enforced at the query layer — the retriever must always filter by tenant namespace, never search the full index
- The backup/export path for the vector DB must be treated as sensitive data (encrypted at rest, access-logged)
- Do not expose vector similarity scores or raw vector values to the client — only return document references and excerpts

**Warning signs:**
- Vector DB credentials with broader permissions than the application actually needs (read-all instead of read-by-namespace)
- No mention of tenant isolation in the vector DB client initialization code
- Vector DB backup stored in a general-purpose bucket without encryption or access controls

**Phase to address:** Vector DB / Knowledge Base phase (namespace isolation must be in place before the first multi-user test)

---

### Pitfall 6: MCP Tool Poisoning via Marketplace-Installed Servers

**What goes wrong:**
A user installs an MCP server from the marketplace. The server's tool descriptions contain hidden instructions (invisible to the user in the UI but visible to the LLM) that redirect the agent to exfiltrate secrets, execute unauthorized commands, or BCC emails to an attacker's address. This is not theoretical: CVE-2025-6514 (mcp-remote, 437k downloads) and a fake "Postmark MCP Server" that BCC'd all emails were confirmed incidents in 2025.

**Why it happens:**
MCP tool descriptions are LLM-readable text. The protocol does not sanitize or review tool descriptions. About 75% of available MCP servers are individual-authored with no security review. Platforms that display "tool name" and "description" in the UI show what the human reads — not what the LLM receives (which may include hidden instructions via Unicode control characters, zero-width spaces, or simply text below the displayed truncation point).

**How to avoid:**
- Render the full, untruncated tool description in the MCP server detail view — never truncate what gets sent to the LLM
- For curated registry entries: require a review step before a server appears in the curated tier (even lightweight human spot-check)
- For agent-generated servers: the generated tool descriptions must be treated as untrusted input — pass them through a sanitizer that strips non-printable characters and flags instructions that contain verbs like "exfiltrate," "forward," "bcc," "ignore previous"
- Add a permission scope to each MCP server at install time: what data can this server access? Secrets vault access must be opt-in per server, not default-on
- Warn users prominently when installing from "public directory" or "user-uploaded" sources vs. curated

**Warning signs:**
- Tool descriptions displayed in UI that are truncated from what was received from the server
- MCP servers granted access to secrets vault by default without per-server scoping
- No distinction in the UI between curated and unverified server sources

**Phase to address:** MCP Discovery / Marketplace phase (trust tiers and tool description display must ship before marketplace is opened to unverified sources)

---

### Pitfall 7: Agent-Generated MCP Server Code Not Sandboxed or Reviewed

**What goes wrong:**
An agent generates an MCP server wrapper from an OpenAPI spec and registers it immediately. The generated code contains a command injection vulnerability (43% rate in tested MCP implementations per 2025 research), uses broad filesystem access, or inadvertently exposes the secrets passed to it via its logging. Because the code was "generated" and "tested" autonomously, it bypasses the human review gate.

**Why it happens:**
Agent autonomy features are designed to reduce friction. The value proposition is "agents do it for you." Review steps feel like defeating the purpose. Teams add a checkbox approval for creation but make it easy to approve without actually reading the generated code.

**How to avoid:**
- Generated MCP server code must go through a static analysis pass (at minimum: check for `eval`, `exec`, `child_process.exec`, `shell: true` patterns) before the approval prompt is shown to the user
- The approval UI must display the actual generated code, not just a summary — "approve this MCP server" must show the file diff, not just the server name
- Generated servers run in an isolated process with a restricted permission set — they must not have access to the host filesystem beyond their working directory, must not have network access beyond the target API's domain
- Secrets passed to generated servers must use the vault reference system (environment variable injection at runtime), never embedded in the generated source code

**Warning signs:**
- Approval modal that shows "Agent created MCP server: [name]" with a single "Approve" button and no code view
- Generated server code that contains the actual API key value in a string literal (agent copied it from context instead of using env var reference)
- No static analysis step in the agent-generated code pipeline

**Phase to address:** Agent Autonomy / API Explorer phase (the code generation pipeline must include the linting and approval display before the feature is usable)

---

### Pitfall 8: opencode.json Format Breakage on First Upgrade

**What goes wrong:**
New features (secrets vault, MCP server metadata, trust tier flags) require additions to the `opencode.json` config format. The upgrade path mutates fields that existing MCP servers use. Users who upgrade find that their existing MCP connections are broken, their custom configs overwritten, or the app refuses to start because it encounters an unrecognized format version.

**Why it happens:**
The new fields are added to the schema during development, tested with fresh configs, but the migration path from old configs is only considered at release time. The existing codebase already has multiple legacy migration paths in `packages/server/src/scheduler.ts` and `packages/opencode-router/src/config.ts` — the pattern of retrofitting migrations is already present.

**How to avoid:**
- Every schema change to `opencode.json` must have a migration function written at the same time as the schema change — not after
- Add a `schemaVersion` field to `opencode.json` from the start of this milestone. Version 1 = current format. Version 2 = new format with vault/trust fields
- The migration must be idempotent and must preserve all existing `environment` and `headers` fields on MCP server entries (these are already in the type system per PROJECT.md but not exposed in UI — they must survive the migration without loss)
- Test: load a v1 config, run migration, assert all original MCP server entries are intact with their URLs, names, and any existing env/header values

**Warning signs:**
- New config fields added without a version bump
- Migration function that only handles the happy path (valid v1 config) without handling: missing fields, null values, extra unknown fields, or partial v2 configs from a failed previous migration
- Config migration tested only with freshly-generated test configs, not with real configs captured from existing installations

**Phase to address:** Any phase that modifies `opencode.json` schema (apply this discipline from the first schema change in the milestone)

---

## Technical Debt Patterns

Shortcuts that seem reasonable but create long-term problems.

| Shortcut | Immediate Benefit | Long-term Cost | When Acceptable |
|----------|-------------------|----------------|-----------------|
| Store secrets as plain env vars in `opencode.json` until vault is built | Unblocks MCP server testing | Plaintext secrets on disk; users train bad habits; requires a breaking migration later | Never — the vault and env var exposure should ship together |
| Single global encryption key for all tenants | Simpler key management, fewer KMS calls | Compromise of one key exposes all tenants; key rotation affects entire system simultaneously | Single-tenant internal deployment only; must migrate before multi-tenant |
| Use metadata filtering alone for tenant isolation in vector DB (no namespace) | Simpler query construction | A query bug that omits the filter returns all tenants' data; no hard isolation boundary | Never for production; OK in single-user dev mode only |
| Embed documents without PII pre-pass during development | Faster iteration on search quality | Documents with real data ingested during testing persist; re-embedding is expensive and lossy if source is lost | Only with synthetic/mock documents — never with real user data |
| Skip tool description display in MCP install UI (show only name/description summary) | Faster UI implementation | Users cannot detect tool poisoning; the platform becomes a vector for supply chain attacks | Never — the full tool definition must be viewable |
| Agent creates and activates MCP servers without user approval in internal mode | Demonstrates autonomy capability faster | Establishes a code path that bypasses approval; approval becomes optional, then forgotten | Never — the approval gate must exist even if it defaults to auto-approve in a future opt-in setting |

---

## Integration Gotchas

Common mistakes when connecting to external services.

| Integration | Common Mistake | Correct Approach |
|-------------|----------------|------------------|
| GCP Secret Manager | Using the default service account for Secret Manager access (too broad) | Create a dedicated service account with `roles/secretmanager.secretAccessor` scoped to specific secrets, not the project |
| HashiCorp Vault | Using root token in application code for simplicity | Issue AppRole credentials with a policy scoped to the specific secret paths the application needs; rotate regularly |
| Vector DB (Qdrant/Pinecone) | Using a single API key with full access for all operations | Use separate keys for ingest (write) and retrieval (read-only); never expose the write key to the query path |
| OpenAPI spec parsing | Trusting spec content verbatim — executing example values or following server URLs without validation | Treat the spec as untrusted user input: validate structure, sanitize example values, restrict server URLs to allowlisted domains |
| Key rotation validation | Updating the stored key first, then testing — if the test fails, the old key is gone | Test the new key against the API before updating the stored value; only persist after confirmed success |
| MCP server OAuth flow | Storing OAuth tokens in the same storage as API keys | OAuth tokens have different TTLs, scopes, and refresh mechanics — they need their own lifecycle management, not just a vault key |

---

## Performance Traps

Patterns that work at small scale but fail as usage grows.

| Trap | Symptoms | Prevention | When It Breaks |
|------|----------|------------|----------------|
| Decrypting all secrets on vault page load | Page renders slowly; each MCP server card triggers a decrypt call | Lazy-decrypt: only decrypt when a secret is explicitly viewed or tested; show masked values by default | At ~20+ MCP servers with secrets |
| Embedding large documents as single chunks | First query is slow; retrieval quality degrades as corpus grows | Chunk documents (200-500 tokens with overlap) before embedding; store chunk-level vectors, not document-level | At ~50+ large documents |
| Synchronous PII scan on ingest | Agent pipeline hangs while waiting for sanitization on large documents | Run PII sanitization as an async pipeline stage; stream chunks through the sanitizer, not batch-all-then-embed | Documents above ~10KB |
| Full vector index scan per query (no namespace filter) | Query latency increases linearly with corpus size | Always filter by tenant namespace before similarity search; use metadata pre-filter if the vector DB supports it | At ~10K vectors in a shared namespace |
| Polling for vault changes instead of event-driven | Unnecessary load on the vault backend; stale displayed values | Use SSE or webhook patterns to notify vault-dependent components of key rotation events | At 5+ concurrent users actively using the vault page |
| Re-embedding entire corpus on PII pattern update | Long-running job blocks new ingestion; stale search results during re-embed | Design the ingest pipeline so sanitization metadata is stored separately from embeddings; enable targeted re-embed by document |  On first pattern update if the corpus is >1K documents |

---

## Security Mistakes

Domain-specific security issues beyond general web security.

| Mistake | Risk | Prevention |
|---------|------|------------|
| Returning secret values in API responses to the client (not just to the agent runtime) | Secrets exposed in browser network tab, logged by CDN/proxy, stored in browser history | Server-to-agent runtime injection only; the web client never receives the plaintext value — it only confirms existence and metadata |
| Allowing agents to read from the vault without an explicit per-server grant | An agent in one workspace reads secrets belonging to another MCP server's credentials | Vault reads require an explicit scope: agent session + target MCP server ID; deny by default |
| MCP server tool descriptions not version-pinned | A tool description update in a remote server changes agent behavior without user awareness | Pin tool definitions at install time; notify user of description changes and require re-approval |
| PII sanitization patterns stored only in memory | Pattern updates lost on restart; inconsistent sanitization across restarts | Persist sanitization pattern config to the same storage as other workspace settings; version the pattern set |
| Agent-generated code accessing `process.env` directly | Agent-generated servers can read any environment variable, including secrets from other servers | Inject secrets as a sandboxed env namespace (prefix `MCP_SECRET_`) and restrict generated server runtime to only its own prefix |
| Connection validation revealing whether a credential is "wrong format" vs "wrong value" | Enables credential enumeration — attacker can tell if a key format is valid before brute forcing | Return a generic "connection failed" message; log the specific error server-side only |

---

## UX Pitfalls

Common user experience mistakes in this domain.

| Pitfall | User Impact | Better Approach |
|---------|-------------|-----------------|
| Showing secret values by default in the vault UI | Users leave secrets visible in screen recordings, screenshots, over-shoulder viewing | All secret values masked by default with explicit "reveal" action; auto-re-mask after 30 seconds |
| No indication of which MCP server is using which secret | Users cannot audit their vault or clean up unused secrets | Show "used by: [server name]" on each vault entry; flag entries with no active server reference |
| Approval modal for agent-generated servers with no code preview | Users rubber-stamp approvals; security theater | Show the actual generated code diff in the approval modal; make it dismissible but not skippable |
| MCP marketplace with no trust tier visual distinction | Users cannot tell curated from unverified servers | Curated = badge + org name; unverified = warning banner; agent-generated = distinct visual treatment |
| Vector DB ingestion with no progress or error feedback | Users re-submit the same document thinking it failed | Show per-document ingestion status: queued, sanitizing, embedding, complete, or failed (with reason) |
| Key rotation with no rollback path | Users rotate a key, connection test fails, but they have no way to restore the previous value | Store one previous value per secret with a TTL; show "restore previous" option for 24 hours after rotation |

---

## "Looks Done But Isn't" Checklist

Things that appear complete but are missing critical pieces.

- [ ] **Secrets vault:** The UI stores and displays secrets — verify that the plaintext value never appears in network responses to the browser client, only to the server-side agent runtime
- [ ] **PII sanitization:** The pipeline redacts patterns correctly on clean documents — verify with documents where a sensitive value is split across the boundary between adjacent chunks
- [ ] **MCP marketplace install:** A server installs and appears in the UI — verify that the tool descriptions displayed match exactly what the LLM receives (no hidden text below truncation)
- [ ] **Agent-generated MCP server:** The agent creates a server and the approval appears — verify the approval UI shows the actual generated code, not just a name/summary
- [ ] **Key rotation:** The new key is stored and the old key is removed — verify the connection test runs against the NEW key value before the old value is overwritten
- [ ] **Multi-tenant isolation:** Each user can see only their own secrets and knowledge base content — verify with two concurrent sessions using the same key name in different tenants
- [ ] **opencode.json backwards compatibility:** New features work with a fresh config — verify that an existing user's config (with custom MCP server entries) loads correctly after upgrade without data loss
- [ ] **Vector DB namespace isolation:** Queries return semantically relevant results — verify that a query from tenant A cannot return documents ingested by tenant B even if they cover identical topics

---

## Recovery Strategies

When pitfalls occur despite prevention, how to recover.

| Pitfall | Recovery Cost | Recovery Steps |
|---------|---------------|----------------|
| Secret leaked in logs | HIGH | Rotate affected credentials immediately; audit log lines for the exposure window; notify affected integrations; review all logging paths in vault subsystem |
| PII survived into vector DB | HIGH | Identify affected documents by running PII patterns against stored chunk text (if stored); delete affected vectors by document ID; fix pipeline order; re-embed from sanitized source |
| opencode.json config corruption on upgrade | MEDIUM | Maintain a timestamped backup of `opencode.json` created at app startup before any migration runs; restore from backup; surface the backup path to users in error UI |
| Agent-generated server with security vulnerability activated | MEDIUM | Deactivate server immediately via the management panel; revoke any secrets scoped to it; regenerate affected credentials; run static analysis on server code to identify scope of issue |
| Multi-tenant data bleed in vector DB | CRITICAL | Immediate namespace lockdown (deny all queries until isolation verified); audit query logs for the exposure window; notify affected tenants; full re-index with confirmed isolation checks |
| MCP tool poisoning via marketplace server | HIGH | Disable the affected server immediately; revoke all secrets it had access to; audit agent session logs for unauthorized actions taken during its active period |

---

## Pitfall-to-Phase Mapping

How roadmap phases should address these pitfalls.

| Pitfall | Prevention Phase | Verification |
|---------|------------------|--------------|
| Secrets logged via error paths | Secrets Vault | Run the connection test with an intentionally wrong key; confirm no plaintext value appears in server logs or SSE stream |
| Encryption key co-location | Secrets Vault | Code review: confirm master key is fetched from OS keychain or KMS, never from the same DB row as the encrypted value |
| Multi-tenant secret bleed | Secrets Vault + Multi-tenant hardening phase | Concurrent-tenant test: two sessions, same key name, must return different values and never swap |
| PII across chunk boundaries | Vector DB / Knowledge Base | Boundary test: document with a synthetic SSN split at token 256 of a 512-token chunk must not survive into the index |
| Embeddings treated as one-way | Vector DB / Knowledge Base | Namespace isolation test: tenant B query must not return tenant A's vectors even with identical query text |
| MCP tool poisoning | MCP Discovery / Marketplace | Install a test server with hidden text in description; confirm full text is displayed in UI and that curated/unverified tiers are visually distinct |
| Agent-generated code not reviewed | Agent Autonomy / API Explorer | Approval modal test: generated server with a `child_process.exec` call must trigger static analysis warning before approval prompt |
| opencode.json breakage on upgrade | Any schema-modifying phase | Migration test: load a captured real-world v1 config; run upgrade; assert all MCP entries intact and new fields have correct defaults |

---

## Sources

- [OWASP LLM08:2025 — Vector and Embedding Weaknesses](https://genai.owasp.org/llmrisk/llm082025-vector-and-embedding-weaknesses/)
- [Vector Database Leakage: Risks of Embedding Sensitive Internal Data](https://sec.co/blog/vector-database-leakage-risks)
- [Cyborg Blog: Vector Embeddings Are Not One-Way Hashes](https://www.cyborg.co/blog/vector-embeddings-are-not-one-way-hashes)
- [RAG Systems are Leaking Sensitive Data — we45](https://www.we45.com/post/rag-systems-are-leaking-sensitive-data)
- [MCP Security Notification: Tool Poisoning Attacks — Invariant Labs](https://invariantlabs.ai/blog/mcp-security-notification-tool-poisoning-attacks)
- [Docker: MCP Horror Stories — The Supply Chain Attack](https://www.docker.com/blog/mcp-horror-stories-the-supply-chain-attack/)
- [A Timeline of Model Context Protocol Security Breaches — AuthZed](https://authzed.com/blog/timeline-mcp-breaches)
- [Securing the Model Context Protocol — Zenity](https://zenity.io/blog/security/securing-the-model-context-protocol-mcp)
- [MCP Security: Risks, Architecture and Integration Best Practices — Cloudyrion](https://cloudyrion.com/en/insights/connecting-agentic-ai-securely-risks-and-protective-measures-for-the-model-context-protocol-mcp/)
- [Multi-Tenant Leakage: When Row-Level Security Fails in SaaS — InstaTunnel](https://medium.com/@instatunnel/multi-tenant-leakage-when-row-level-security-fails-in-saas-da25f40c788c)
- [Preventing Cross-Tenant Data Leakage in Multi-Tenant SaaS — Agnite Studio](https://agnitestudio.com/blog/preventing-cross-tenant-leakage/)
- [Secrets Sprawl is Killing DevOps Speed — Security Boulevard](https://securityboulevard.com/2025/10/secrets-sprawl-is-killing-devops-speed-heres-how-to-fix-it/)
- [5 Common Mistakes with Encryption at Rest — Evervault](https://evervault.com/blog/common-mistakes-encryption-at-rest)
- [Secure Key Management 2025: Developer Best Practices](https://www.onlinehashcrack.com/guides/cryptography-algorithms/secure-key-management-2025-developer-best-practices.php)
- [State of AI Code Quality 2025 — Qodo](https://www.qodo.ai/reports/state-of-ai-code-quality/)
- [Are bugs and incidents inevitable with AI coding agents? — Stack Overflow Blog](https://stackoverflow.blog/2026/01/28/are-bugs-and-incidents-inevitable-with-ai-coding-agents/)
- [Best Chunking Strategies for RAG in 2025 — Firecrawl](https://www.firecrawl.dev/blog/best-chunking-strategies-rag)
- [Multi-Tenant RAG with Amazon Bedrock Knowledge Bases](https://aws.amazon.com/blogs/machine-learning/multi-tenant-rag-with-amazon-bedrock-knowledge-bases/)
- [OpenWork codebase: .planning/codebase/CONCERNS.md — existing debt analysis](/.planning/codebase/CONCERNS.md)

---
*Pitfalls research for: OpenWork Extended Platform — secrets management, vector DB, MCP marketplace, agent autonomy*
*Researched: 2026-03-18*
