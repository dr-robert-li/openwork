# Feature Research

**Domain:** AI agent platform with secrets vault, MCP server marketplace, autonomous API discovery, and vector knowledge base
**Researched:** 2026-03-18
**Confidence:** MEDIUM-HIGH (ecosystem patterns well-established; some agent-autonomous generation features are early-market with less comparative data)

---

## Feature Landscape

### Table Stakes (Users Expect These)

Features the platform must have to feel complete. Missing any of these signals the product isn't production-ready.

| Feature | Why Expected | Complexity | Notes |
|---------|--------------|------------|-------|
| Secrets stored encrypted at rest | Any platform handling API keys that stores them in plaintext is a security disqualifier | LOW | AES-256 or ChaCha20; key derived from master secret or HSM-backed key |
| Per-MCP-server secret scoping | Users expect keys to be scoped to the integration that needs them, not globally visible | LOW | Already partially modeled in opencode.json `environment` field; needs UI |
| Add / edit / delete secret via GUI | Non-technical users cannot edit JSON config files | LOW | Simple CRUD form; the entire point of the vault page |
| Secret masking in all UI display | Users expect values to be hidden by default (show-on-click) | LOW | Standard asterisk masking; never expose raw value in logs or audit trail |
| MCP server browse and install | Users expect an app-store-like flow, not manual JSON editing | MEDIUM | Pull from official MCP registry (registry.modelcontextprotocol.io) at minimum |
| Search and filter in MCP discovery | Hundreds of servers exist; discoverability without search is unusable | LOW | Search by name, category tag, capability keyword |
| One-click MCP install | Users expect install to wire up config automatically, not return a JSON snippet | MEDIUM | Must update opencode.json without exposing raw file editing |
| MCP server status / health indicator | Users need to know whether a connected server is reachable | LOW | Ping-based; show last-seen timestamp |
| Knowledge base document upload | Users expect to upload files and have them become searchable | MEDIUM | PDF, Markdown, plain text minimum; triggers chunking + embedding pipeline |
| Semantic search over knowledge base | The reason to have a vector DB at all; keyword search is insufficient | MEDIUM | Query → embedding → cosine similarity retrieval |
| Connection test after credential change | Standard UX expectation after any credential rotation | LOW | Call a lightweight probe endpoint; show pass/fail with error message |
| Approval gate for destructive agent actions | Non-technical users and security-conscious teams will not trust agents that delete without asking | MEDIUM | Existing approval workflow in OpenWork must extend to cover agent-generated changes |
| Audit log for all vault operations | Compliance and incident response require knowing who accessed or changed secrets, and when | LOW | Append-only log; already partially present in OpenWork audit system |
| Role-based access to secrets | Users expect that viewers cannot see owner-level secrets | LOW | Map to existing owner/collaborator/viewer scopes |
| Per-tenant secret isolation | Multi-tenant deployments must guarantee tenant A cannot read tenant B's secrets | MEDIUM | Namespace secrets by user/tenant ID; enforce at storage and query layer |

### Differentiators (Competitive Advantage)

Features that create meaningful advantage over manually managing JSON configs, running Smithery/Composio separately, or hand-rolling a vector store.

| Feature | Value Proposition | Complexity | Notes |
|---------|-------------------|------------|-------|
| Agent-autonomous MCP server generation | Agents can ingest an OpenAPI spec, write an MCP wrapper, and register it — no developer needed | HIGH | Speakeasy has a commercial analog; OpenWork's version runs inside the agent session with user approval gate |
| Agent-created tools and skills from API exploration | Agents discover endpoint shapes, generate typed tool definitions, and publish them as reusable skills | HIGH | Requires API Explorer → spec parsing → tool scaffold → skill registration pipeline |
| Pluggable secrets backend | Start with encrypted local storage; swap to GCP Secret Manager or HashiCorp Vault without rewriting consumers | MEDIUM | Backend interface abstraction; adapters for GCP and Vault are immediate differentiators for enterprise |
| Per-MCP-server secret namespace | Secrets are associated with the MCP server that needs them, shown in context, not in a flat global list | LOW | UX pattern borrowed from 1Password vaults; dramatically reduces key confusion in large teams |
| PII / secrets pattern detection before vector ingestion | Prevents accidental embedding of API keys, SSNs, emails, and passwords into the knowledge base | MEDIUM | Regex-based detection for v1 (phone, email, SSN, API key patterns, credit card); flag + redact or reject |
| All four MCP server sources in unified discovery UI | Curated, public registry, user-uploaded, and agent-generated servers in one browse surface | MEDIUM | Competitors (Smithery, Glama) only cover public discovery; the agent-generated category is unique |
| Right-side management panel for in-session context | Apps, tools, MCP servers, and secrets visible in-session without navigating away | MEDIUM | Reduces context switching; users see what the agent has access to during a session |
| Knowledge base scoped to agent sessions | Content pushed by agents is retrievable in subsequent sessions, building institutional memory | MEDIUM | Requires session-to-KB linkage and retrieval at session start |
| Semantic deduplication before embedding | Prevents the knowledge base from degrading with near-duplicate content over repeated agent runs | HIGH | Embedding similarity threshold; can reduce stored chunks by 50-90% on repeated ingestion |
| External vault passthrough with local fallback | Teams already using HashiCorp Vault or GCP Secret Manager can use those directly; others use built-in vault | HIGH | Rare in coding assistant products; table stakes for enterprise security teams |
| Key rotation with zero-downtime dual-credential window | Rotate a credential while the old one remains valid for a configurable overlap period | HIGH | Infisical uses this pattern for service accounts; prevents broken connections during rotation |

### Anti-Features (Commonly Requested, Often Problematic)

| Feature | Why Requested | Why Problematic | Alternative |
|---------|---------------|-----------------|-------------|
| AI-powered PII detection (LLM pass over ingested content) | Sounds more accurate than regex | Adds LLM cost to every ingestion event; introduces latency; false negatives still exist; creates a dependency on an external service for a privacy feature | Pattern-based regex for v1 covers 95% of structured PII; flag for human review on high-sensitivity documents; add LLM-based detection as an optional enhancement in v2 |
| Shared secrets pool across all MCP servers | Simpler to implement initially | Breaks least-privilege; one compromised integration exposes all credentials; impossible to rotate one key without reviewing all consumers | Per-server secret namespacing from day one |
| Real-time collaborative secret editing | Seems useful for team environments | Concurrent edits to credentials cause race conditions, double-rotation, and broken connections; audit trail becomes ambiguous | Single-writer-at-a-time with optimistic lock; show "being edited by [user]" indicator |
| Flat global knowledge base (no tenant isolation) | Simpler to build initially | Multi-tenant deployment (the stated next phase) requires a full retrofit; retrofitting tenant isolation into a flat store is a rewrite | Namespace by user/tenant ID from day one even if single-tenant at first |
| Agent unrestricted delete (no approval gate) | Faster agent iteration | Irreversible data loss with no recourse; destroys trust in the agent system | Agents can create and update; delete requires explicit user confirmation in all cases |
| Embedding custom models | More control over semantic relevance | Requires GPU infrastructure, fine-tuning pipeline, versioning, and rollback; cost is disproportionate to benefit for internal tools | Use off-the-shelf models (OpenAI text-embedding-3-small or Voyage AI); swap is one config line if custom becomes necessary |
| MCP server auto-update (silent background upgrade) | Reduces maintenance burden | An upgrade can break a running agent session; agent behavior changes without user awareness | Notify of available updates; require explicit user-initiated upgrade with changelog shown |
| Exposing raw secrets in agent context window | Allows agents to authenticate on behalf of users | If the agent session is logged or the LLM provider caches prompts, credentials leak into training data or logs | Inject secrets as environment variables at MCP server spawn time; agents never see the raw credential value |

---

## Feature Dependencies

```
[Secrets Vault — Encrypted Storage]
    └──required-by──> [Per-MCP-Server Secret Scoping UI]
    └──required-by──> [Key Rotation with Connection Validation]
    └──required-by──> [Per-User Secrets in Multi-Tenant]
    └──required-by──> [External Vault Integration (GCP, HashiCorp)]

[MCP Registry Integration (public discovery)]
    └──required-by──> [One-Click MCP Install]
    └──required-by──> [Unified MCP Discovery UI (all 4 sources)]

[OpenAPI / Swagger Spec Parsing]
    └──required-by──> [API Explorer — Endpoint Mapping]
                          └──required-by──> [Agent-Generated MCP Server Code]
                          └──required-by──> [Agent-Created Tools and Skills]

[Embedding Pipeline (chunking + embedding)]
    └──required-by──> [Document Upload to Knowledge Base]
    └──required-by──> [Semantic Search]
    └──required-by──> [Semantic Deduplication]

[PII Sanitization — Pattern Detection]
    └──must-precede──> [Embedding Pipeline] (sanitize before embed)

[Approval Workflow (existing in OpenWork)]
    └──extends-to──> [Agent-Generated MCP Server registration]
    └──extends-to──> [Agent-Created Tool / Skill publishing]
    └──extends-to──> [Any agent-initiated delete]

[Per-User / Per-Tenant Isolation]
    └──required-by──> [Secrets Vault (multi-tenant)]
    └──required-by──> [Knowledge Base (multi-tenant)]
```

### Dependency Notes

- **Secrets vault required before external vault integration:** The pluggable backend interface must exist before GCP Secret Manager or HashiCorp Vault adapters can be built against it. Internal encrypted storage defines the interface contract.
- **API Explorer required before agent MCP generation:** Agents need parsed endpoint metadata before they can generate wrapper code. These are sequential, not parallel work.
- **PII sanitization must gate the embedding pipeline:** If sanitization is added after the pipeline is built, every document already in the store may be tainted. Build the sanitization step as the entry point to ingestion, not as a post-processing step.
- **Approval workflow extension is additive:** The existing permission-request system in OpenWork already handles the pattern. Extending it to cover agent-generated artifacts avoids a parallel implementation.
- **Tenant isolation is architectural, not a feature addition:** Retrofitting it is expensive. Per-tenant namespacing must be established in the data layer from the first phase that touches secrets or knowledge base storage.

---

## MVP Definition

The project's stated goal is "full feature set for v1 — all four pillars operational end-to-end." Given that constraint, the MVP is all four pillars at minimum viable depth per pillar, not a subset of pillars.

### Launch With (v1)

- [ ] **Secrets Vault — encrypted storage with per-server scoping** — Users cannot use the platform with API keys if there is no secure place to store them; this blocks all MCP server connections that require auth
- [ ] **Secrets CRUD GUI** — Non-technical users cannot edit opencode.json; without this, the vault is inaccessible
- [ ] **Connection test after credential entry** — Prevents "why is my MCP server broken" support cycles
- [ ] **MCP Discovery — public registry + curated list** — At minimum the official MCP registry (registry.modelcontextprotocol.io) plus the existing 6 quick-connect servers; one-click install
- [ ] **API Explorer — OpenAPI spec ingestion and endpoint map** — Required foundation for agent MCP generation
- [ ] **Agent-Generated MCP Server — code write + register** — The headline differentiator; must ship in v1 per project requirements
- [ ] **Agent-Created Tools and Skills** — Second headline differentiator; tied to API Explorer
- [ ] **Vector DB + Embedding Pipeline** — Knowledge base must accept documents and produce retrievable chunks
- [ ] **PII Sanitization — regex pattern detection** — Must gate the ingestion pipeline before any content enters the vector store
- [ ] **Semantic Search** — Without retrieval, the knowledge base has no value; ingestion alone is insufficient
- [ ] **Approval Gate for agent-generated artifacts** — Agents writing and registering code without user confirmation is a trust and safety blocker
- [ ] **Per-tenant secret and knowledge base isolation** — Internal-first deployment still needs this foundation before multi-tenant phase

### Add After Validation (v1.x)

- [ ] **External Vault Integration — GCP Secret Manager adapter** — Add when first enterprise customer or internal GCP deployment requires it; the pluggable backend makes this a drop-in
- [ ] **External Vault Integration — HashiCorp Vault adapter** — Same trigger as GCP; secondary enterprise target
- [ ] **Key rotation with dual-credential window** — Add when a credential rotation incident occurs or when enterprise customers request it; operationally important but not day-one
- [ ] **Semantic deduplication** — Add when knowledge base shows quality degradation from repeated agent ingestion; measurable trigger
- [ ] **Right-side management panel** — Add once the four core pages are stable and users express navigation friction; UX enhancement not a capability gap
- [ ] **User-uploaded MCP server source** — Add when community contribution requests appear; the registry integration covers most use cases initially
- [ ] **Agent-generated MCP server source in unified discovery UI** — Surfaces the library of what agents have already built; depends on agent MCP generation being used at sufficient volume

### Future Consideration (v2+)

- [ ] **AI-powered PII detection** — Defer until regex-based detection shows specific gaps on production data; adds LLM cost per ingestion event
- [ ] **SOC 2 Type II audit trail certification** — Relevant for enterprise sales; defer until the multi-tenant customer phase
- [ ] **Knowledge base cross-tenant sharing (public knowledge objects)** — Useful for team knowledge sharing but requires careful access control design; premature for internal-first phase
- [ ] **MCP server versioning and rollback** — Useful when agent-generated MCP servers accumulate breaking changes; not needed until MCP generation is in heavy production use

---

## Feature Prioritization Matrix

| Feature | User Value | Implementation Cost | Priority |
|---------|------------|---------------------|----------|
| Secrets CRUD GUI (encrypted, per-server) | HIGH | LOW | P1 |
| Connection test after credential change | HIGH | LOW | P1 |
| MCP Discovery (registry + one-click install) | HIGH | MEDIUM | P1 |
| PII sanitization before embedding | HIGH | MEDIUM | P1 |
| Vector DB + embedding pipeline | HIGH | MEDIUM | P1 |
| Semantic search over knowledge base | HIGH | MEDIUM | P1 |
| Agent approval gate extension | HIGH | LOW | P1 |
| Per-tenant isolation (secrets + KB) | HIGH | MEDIUM | P1 |
| API Explorer (OpenAPI spec parsing) | HIGH | MEDIUM | P1 |
| Agent-generated MCP server code | HIGH | HIGH | P1 |
| Agent-created tools and skills | HIGH | HIGH | P1 |
| Audit log for vault operations | MEDIUM | LOW | P1 |
| Secret masking in UI | HIGH | LOW | P1 |
| Role-based secret access | MEDIUM | LOW | P1 |
| Pluggable secrets backend interface | MEDIUM | MEDIUM | P1 (architectural — enables P2 adapters) |
| MCP server status / health indicator | MEDIUM | LOW | P2 |
| Right-side management panel | MEDIUM | MEDIUM | P2 |
| User-uploaded MCP server source | MEDIUM | MEDIUM | P2 |
| Agent-generated source in discovery UI | MEDIUM | LOW | P2 |
| Key rotation with dual-credential window | MEDIUM | HIGH | P2 |
| GCP Secret Manager adapter | HIGH (for enterprise) | MEDIUM | P2 |
| HashiCorp Vault adapter | HIGH (for enterprise) | MEDIUM | P2 |
| Semantic deduplication | MEDIUM | HIGH | P3 |
| AI-powered PII detection | LOW (regex sufficient) | HIGH | P3 |

**Priority key:**
- P1: Must have for launch
- P2: Should have, add when possible
- P3: Nice to have, future consideration

---

## Competitor Feature Analysis

| Feature | Smithery / Glama | Composio | HashiCorp Vault / Infisical | Our Approach |
|---------|-----------------|----------|-----------------------------|--------------|
| MCP server discovery | Browse public registry, search, install guides | 500+ managed integrations, SOC 2 | Not applicable | All sources unified (curated + public + user + agent-generated) in one surface |
| Secrets storage | None — user manages their own | Managed credential store per integration, short-lived tokens | Full secrets engine with dynamic secrets, rotation, RBAC | Encrypted local vault with pluggable backend; plugs into Vault/GCP for teams already using them |
| Key rotation | None | Automatic credential refresh | Automated rotation with configurable schedule | Manual-triggered rotation with connection validation; dual-credential window in v1.x |
| Agent-generated MCP servers | None (Speakeasy commercial tool exists separately) | None | None | Core differentiator; agents write and register MCP wrappers from OpenAPI specs inside the session |
| Knowledge base / vector DB | None | None | None | Built-in embedding pipeline with PII sanitization; semantic search; scoped to user/tenant |
| API explorer | None | Discovery via integration catalog | None | OpenAPI spec ingestion → endpoint map → agent tool scaffold |
| Approval workflow for agent actions | None | None | Policy-based (Sentinel) | Extends existing OpenWork permission-request system to cover agent-generated artifacts |
| Multi-tenant isolation | Not applicable | Per-account isolation | Policy-based namespace isolation | Per-user namespace from day one; required before public multi-tenant launch |
| Hosting model | Smithery: self-hosted. Glama: hosted. | Hosted, managed | Self-hosted or HCP | Desktop (Tauri) and web (Next.js); Docker for self-hosted teams |

---

## Sources

- [Introducing the MCP Registry — Model Context Protocol Blog](http://blog.modelcontextprotocol.io/posts/2025-09-08-mcp-registry-preview/)
- [MCP Gateways in 2026 — ByteBridge / Medium](https://bytebridge.medium.com/mcp-gateways-in-2026-top-10-tools-for-ai-agents-and-workflows-d98f54c3577a)
- [Best MCP Gateways and AI Agent Security Tools — Integrate.io](https://www.integrate.io/blog/best-mcp-gateways-and-ai-agent-security-tools/)
- [4 best hosted MCP platforms to consider in 2026 — Composio](https://composio.dev/blog/hosted-mcp-platforms)
- [Best Smithery alternatives in 2026 — Composio](https://composio.dev/blog/smithery-alternative)
- [The Best Secrets Management Tools in 2026 — Infisical](https://infisical.com/blog/best-secret-management-tools)
- [Infisical vs. Doppler: Secrets management comparison for 2025](https://www.doppler.com/blog/infisical-doppler-secrets-management-comparison-2025)
- [Secrets Management Tools: The Complete 2025 Guide — Pulumi Blog](https://www.pulumi.com/blog/secrets-management-tools-guide/)
- [Protect sensitive data in RAG applications — AWS Machine Learning Blog](https://aws.amazon.com/blogs/machine-learning/protect-sensitive-data-in-rag-applications-with-amazon-bedrock/)
- [PII Sanitization Needed for LLMs and Agentic AI — Kong Blog](https://konghq.com/blog/enterprise/building-pii-sanitization-for-llms-and-agentic-ai)
- [RAG Pipeline Deep Dive: Ingestion, Chunking, Embedding — Medium, Jan 2026](https://medium.com/@derrickryangiggs/rag-pipeline-deep-dive-ingestion-chunking-embedding-and-vector-search-abd3c8bfc177)
- [Human-in-the-Loop for AI Agents: Best Practices — Permit.io](https://www.permit.io/blog/human-in-the-loop-for-ai-agents-best-practices-frameworks-use-cases-and-demo)
- [Beyond API Wrappers: Architecting MCP Servers for Production — Medium, Dec 2025](https://medium.com/@aditya_mehra/beyond-api-wrappers-architecting-mcp-servers-for-production-agentic-ai-systems-cf93804be22a)
- [OpenAPI Schema Explorer: The Token-Saving Sidekick for AI Agents — Skywork.ai](https://skywork.ai/skypage/en/openapi-schema-explorer-ai-agent/1979076211768598528)
- [7 MCP Registries Worth Checking Out — Nordic APIs](https://nordicapis.com/7-mcp-registries-worth-checking-out/)

---
*Feature research for: OpenWork Extended Platform — AI agent platform with secrets vault, MCP marketplace, autonomous API explorer, and vector knowledge base*
*Researched: 2026-03-18*
