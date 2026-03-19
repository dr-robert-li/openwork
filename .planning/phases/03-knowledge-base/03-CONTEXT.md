# Phase 3: Knowledge Base - Context

**Gathered:** 2026-03-19
**Status:** Ready for planning

<domain>
## Phase Boundary

Vector knowledge base with PII-sanitized ingestion pipeline (full-doc sanitization before chunking), document upload (PDF/Markdown/text), semantic search with ranked results, agent content push, semantic deduplication, session-start auto-retrieval via context injection, and per-tenant namespace isolation. Agent routing logic (KB → MCP → API fallback) belongs to Phase 4.

</domain>

<decisions>
## Implementation Decisions

### KB Page Layout
- Split panel layout: left panel = document management (table), right panel = search interface
- Resizable panels — user can drag the divider to adjust proportion, preference saved
- Document table (left panel): sortable columns — name, type, size, chunks, PII redactions, upload date, status
- Consistent with Phase 1 vault table style for data management views
- Per-document actions: View chunks (expand to see chunking with redaction highlights), Re-index, Delete, Download original (pre-sanitization file)

### Upload & Ingestion UX
- Four upload methods:
  - Drag and drop zone at top of docs panel
  - File picker button (standard OS file dialog)
  - Paste text directly (text area for raw content without creating a file)
  - URL fetch (enter URL, system fetches content)
- Batch upload supported: drop or select multiple files, each gets its own progress row, all process in parallel
- Inline progress row per document: step indicators showing "Sanitizing… → Chunking… → Embedding…" with progress bar
- PII redaction feedback:
  - Badge on document row for quick glance: "3 PII redacted"
  - Expandable redaction report: breakdown by type (2 emails, 1 API key) with line/position info — never shows actual redacted values
- File types: PDF, Markdown, plain text minimum

### Search Experience
- Flat ranked list: relevance score (cosine similarity percentage, e.g., "94% match"), snippet preview, source document link — most relevant first
- Similarity scores visible to users next to each result
- Three filter options:
  - Filter by document (dropdown to narrow to specific uploaded documents)
  - Filter by date (date range picker for recently ingested content)
  - Filter by source type (toggle: user-uploaded docs vs agent-pushed content)
- Configurable result count: default 10, dropdown to change (10/20/50), with "Load more" button

### Agent Interaction
- Agent push: agents can push all content types — structured API responses (JSON), generated summaries, raw text, file attachments
- When agent pushes content: inline session note — agent mentions it in chat ("I've indexed this data into your knowledge base"). New entry appears in KB docs table with "Agent" source badge
- Session-start auto-retrieval: invisible context injection — at session start, system auto-queries KB with session topic/first message, injects top-K relevant chunks as system context. User does not see this explicitly.
- PII sanitization enforced automatically on all agent-pushed content (same pipeline as user uploads)

### Claude's Discretion
- Exact chunk size and overlap strategy
- Top-K value for session-start auto-retrieval
- Resizable panel implementation details (min/max widths)
- Deduplication similarity threshold
- URL fetch timeout and error handling
- Embedding model warm-up and loading strategy
- How "View chunks" expansion renders redaction highlights

</decisions>

<specifics>
## Specific Ideas

- Split panel layout gives equal importance to document management and search — both are primary activities
- Resizable panels are important because some users will primarily search while others primarily manage documents
- Inline progress row (not modal, not background) keeps users informed without blocking them — they can continue using search while files process
- PII badge + expandable report gives both the quick glance (non-technical users) and the detailed view (technical users)
- Agent inline session note is preferred over silent updates — users should know when their KB is being modified
- Context injection at session start is invisible by design — reduces friction, agents just "know" relevant context

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `packages/server/src/vault.ts`: File-based JSON storage with schema versioning — pattern for KB document metadata store
- `packages/server/src/vault-audit.ts`: Append-only audit logging — reuse for KB ingestion events
- `packages/server/src/registry-source.ts`: Server-side service with caching — pattern for EmbedService
- `packages/app/src/app/pages/vault.tsx`: Flat searchable table with sortable columns — reuse pattern for docs table
- `packages/app/src/app/components/secret-row.tsx`: Expandable row with inline details — pattern for "View chunks" expansion
- `packages/app/src/app/lib/openwork-server.ts`: API client functions — extend with KB endpoints
- Phase 1 vault: workspace-scoped isolation pattern — reuse for KB namespace isolation

### Established Patterns
- SolidJS signals + stores for state management
- Tailwind CSS with Radix colors
- Lucide-solid icons
- i18n via t(key, language)
- Server endpoints: handler function in server.ts, resolveApiPolicy() for auth
- Toast notifications for transient feedback
- Inline progress patterns (used in MCP connect flow)

### Integration Points
- `packages/server/src/server.ts`: Add KB endpoints (upload, search, list, delete, agent-push)
- `packages/app/src/app/pages/dashboard.tsx`: Add "Knowledge Base" tab
- `packages/app/src/app/types.ts`: Add KBDocument, KBSearchResult, KBChunk types
- `packages/app/src/i18n/locales/en.ts`: Add KB translation keys
- Session context: Wire auto-retrieval into session start flow

</code_context>

<deferred>
## Deferred Ideas

- Agent routing logic (KB → MCP → API fallback chain) — Phase 4: API Explorer & Agent Autonomy
- YAML import in upload wizard — acknowledged simplification from Phase 2, same approach here

</deferred>

---

*Phase: 03-knowledge-base*
*Context gathered: 2026-03-19*
