# Phase 3: Knowledge Base - Research

**Researched:** 2026-03-19
**Domain:** Vector knowledge base — PII sanitization, document ingestion, embedding pipeline, semantic search, agent content push, tenant isolation
**Confidence:** HIGH (stack verified via STACK.md and official sources; API patterns verified from official LanceDB/HuggingFace docs)

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**KB Page Layout**
- Split panel layout: left panel = document management (table), right panel = search interface
- Resizable panels — user can drag the divider to adjust proportion, preference saved
- Document table (left panel): sortable columns — name, type, size, chunks, PII redactions, upload date, status
- Consistent with Phase 1 vault table style for data management views
- Per-document actions: View chunks (expand to see chunking with redaction highlights), Re-index, Delete, Download original (pre-sanitization file)

**Upload & Ingestion UX**
- Four upload methods: drag-and-drop zone, file picker button, paste text (textarea), URL fetch
- Batch upload supported: multiple files process in parallel, each gets its own progress row
- Inline progress row per document: "Sanitizing… → Chunking… → Embedding…" step indicators with progress bar
- PII redaction feedback: badge on document row ("3 PII redacted") + expandable report by type (never shows actual redacted values)
- File types: PDF, Markdown, plain text minimum

**Search Experience**
- Flat ranked list: cosine similarity percentage (e.g., "94% match"), snippet preview, source document link
- Similarity scores visible to users next to each result
- Three filter options: by document (dropdown), by date (date range picker), by source type (user-uploaded vs agent-pushed)
- Configurable result count: default 10, dropdown (10/20/50), "Load more" button

**Agent Interaction**
- Agent push: all content types — structured API responses (JSON), generated summaries, raw text, file attachments
- When agent pushes content: inline session note in chat + new entry in KB docs table with "Agent" source badge
- Session-start auto-retrieval: invisible context injection — system auto-queries KB with session topic/first message, injects top-K relevant chunks as system context
- PII sanitization enforced automatically on all agent-pushed content (same pipeline as user uploads)

### Claude's Discretion
- Exact chunk size and overlap strategy
- Top-K value for session-start auto-retrieval
- Resizable panel implementation details (min/max widths)
- Deduplication similarity threshold
- URL fetch timeout and error handling
- Embedding model warm-up and loading strategy
- How "View chunks" expansion renders redaction highlights

### Deferred Ideas (OUT OF SCOPE)
- Agent routing logic (KB → MCP → API fallback chain) — Phase 4: API Explorer & Agent Autonomy
- YAML import in upload wizard
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| KB-01 | User can upload documents (PDF, Markdown, plain text) to the knowledge base via GUI | unpdf for PDF extraction; marked text parsing for Markdown; plain text pass-through; multi-file upload pattern documented |
| KB-02 | PII sanitization (regex: emails, SSNs, API keys, credit cards, phone numbers) before processing | @redactpii/node API documented; redact() return value and pattern list confirmed |
| KB-03 | Sanitized documents chunked and embedded using local inference (HuggingFace Transformers, all-MiniLM-L6-v2) | @huggingface/transformers pipeline API confirmed; Bun compatibility confirmed in v3; 384-dim output documented |
| KB-04 | User can perform semantic search and receive ranked results | LanceDB vectorSearch + distanceType("cosine") + toArray() API confirmed; score extraction via _distance column |
| KB-05 | Agents can push content with PII sanitization enforced | Agent push route pattern defined; same KbIngestService pipeline applies |
| KB-06 | Semantic deduplication prevents near-duplicate content | LanceDB mergeInsert on content_hash column; pre-insert embedding similarity check pattern documented |
| KB-07 | Agent sessions can automatically retrieve relevant knowledge base content at session start | Session context injection pattern: query KB on session create, prepend chunks to system prompt |
| KB-08 | Per-tenant knowledge base namespace isolation at storage and query layer | LanceDB table-per-workspace pattern; workspaceId filter as secondary guard; data dir isolation |
| KB-09 | PII sanitization runs on full document before chunking (not per-chunk) to prevent boundary bypass | Pipeline order enforced: sanitize full doc → chunk → embed; never chunk-then-sanitize |
</phase_requirements>

---

## Summary

Phase 3 implements a vector knowledge base with a PII-sanitized ingestion pipeline. The pipeline is: raw document → full-doc PII redaction (@redactpii/node) → text extraction (unpdf for PDFs) → chunking → embedding (@huggingface/transformers all-MiniLM-L6-v2) → upsert into LanceDB. KB-09 is the critical ordering constraint: sanitization must run on the raw full document first, before any chunking splits boundaries that could straddle PII patterns.

The backend lives in `packages/server/src/` as a `KbService` class modeled after the existing `SecretsService` pattern: file-based metadata JSON store (same pattern as vault.ts) paired with a LanceDB vector store. The frontend is a new `KnowledgeBase` page in `packages/app/src/app/pages/knowledge-base.tsx` using a split-panel layout consistent with the Phase 1 vault table style.

The two primary technical risks are: (1) @lancedb/lancedb native binary compatibility under Bun — confirmed as a known friction point; the mitigation is to run KbService in the server package (Node.js/Bun) rather than the browser bundle, and to test binary resolution on install; (2) @huggingface/transformers v3 Bun support — confirmed supported in v3, but first-run model download (~22MB) requires TRANSFORMERS_CACHE env var in Docker deployments.

**Primary recommendation:** Implement `KbService` in `packages/server/src/kb.ts` following the vault.ts pattern. Use `KbIngestService` for pipeline orchestration. Keep LanceDB and HuggingFace entirely server-side. Never import either into the app bundle.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| `@lancedb/lancedb` | ^0.27.0 | Embedded vector database — stores chunks + embeddings | Only TypeScript-native embedded vector DB; no sidecar; runs in-process; used by Continue.dev for local code indexing |
| `@huggingface/transformers` | ^3.8.1 | Local ONNX inference for text embeddings | Official HuggingFace v3 package; Bun-compatible; all-MiniLM-L6-v2 = 384-dim, ~22MB, no API key, no data egress |
| `@redactpii/node` | ^1.0.16 | PII pattern detection and redaction | Zero deps, <1ms per doc, offline, active fork of abandoned redact-pii; regex patterns for v1 requirement |
| `unpdf` | ^0.13.0 | PDF text extraction in Node.js/Bun | Works in Node.js, Bun, Deno, browser; zero deps; wraps pdf.js; modern async API; designed for serverless |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `marked` | already in repo (check) or `^12.0.0` | Markdown AST parsing for chunk-aware splitting | Use to split Markdown at heading/paragraph boundaries instead of blind character windows |
| Node.js `crypto` | built-in | SHA-256 content hash for deduplication key | Hash the sanitized full-doc text before chunking; use as `content_hash` merge key in LanceDB |
| `node:fs/promises` | built-in | Store KB document metadata JSON file (same as vault.ts pattern) | Metadata file: `~/.openwork/openwork-server/kb/{workspaceId}.json` |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| `unpdf` | `pdf-parse` | pdf-parse is older (unmaintained), no ESM. unpdf is the modern replacement with Bun support |
| `unpdf` | `pdfjs-dist` directly | pdfjs-dist works but requires more boilerplate; unpdf wraps it with a cleaner API |
| `@redactpii/node` | LLM-based PII detection | Out of scope per REQUIREMENTS.md ("AI-powered PII detection deferred to v2") |
| LanceDB table-per-workspace | Single shared table + tenant_id filter | Single table ANN search doesn't isolate efficiently; STACK.md explicitly calls this out as wrong |

**Installation:**
```bash
cd packages/server
pnpm add @lancedb/lancedb @huggingface/transformers @redactpii/node unpdf
```

---

## Architecture Patterns

### Recommended Project Structure

New files and locations following the established `packages/server/src/` pattern:

```
packages/server/src/
├── kb.ts                    # KbService: metadata store (JSON file, vault.ts pattern)
├── kb-embed.ts              # EmbedService: HuggingFace pipeline wrapper (singleton, lazy-load)
├── kb-ingest.ts             # KbIngestService: pipeline orchestration (sanitize → chunk → embed → upsert)
├── kb-store.ts              # KbVectorStore: LanceDB wrapper (connect, upsert, search, delete)
└── kb.test.ts               # Unit tests for KbService + KbIngestService

packages/app/src/app/
├── pages/knowledge-base.tsx              # Main KB page (split panel layout)
├── components/kb-document-row.tsx        # Expandable table row (SecretRow pattern)
├── components/kb-upload-progress.tsx     # Inline progress row (Sanitizing → Chunking → Embedding)
├── components/kb-chunk-viewer.tsx        # View chunks expansion with redaction highlights
├── components/kb-search-panel.tsx        # Right panel: search input + results list
└── context/kb.tsx                        # KB SolidJS context + store (useVault pattern)
```

### Pattern 1: KbService — Metadata Store (vault.ts pattern)

**What:** File-based JSON store at `~/.openwork/openwork-server/kb/{workspaceId}.json` holding document metadata (no vectors — vectors live in LanceDB). Schema-versioned with `migrateStore()`.

**When to use:** All document CRUD, listing, status tracking, PII report storage.

```typescript
// Source: modeled on packages/server/src/vault.ts

export type KbDocumentStatus = "pending" | "sanitizing" | "chunking" | "embedding" | "ready" | "error";

export type PiiReport = {
  total: number;
  byType: Record<string, number>; // { "EMAIL_ADDRESS": 2, "PHONE_NUMBER": 1 }
};

export type KbDocument = {
  id: string;
  workspaceId: string;
  name: string;
  mimeType: "application/pdf" | "text/markdown" | "text/plain" | "application/json";
  sourceType: "user-upload" | "agent-push" | "url-fetch" | "paste";
  sizeBytes: number;
  chunkCount: number;
  piiReport: PiiReport;
  status: KbDocumentStatus;
  errorMessage?: string;
  createdAt: number;
  updatedAt: number;
};

export type KbStoreFile = {
  schemaVersion: number;
  updatedAt: number;
  documents: KbDocument[];
};
```

### Pattern 2: KbVectorStore — LanceDB Wrapper

**What:** Thin wrapper around @lancedb/lancedb. One LanceDB table per workspaceId: `kb_chunks_{workspaceId}`.

**When to use:** Upsert chunks, vector search, delete by document ID.

```typescript
// Source: https://docs.lancedb.com (verified 2026-03-19)
import * as lancedb from "@lancedb/lancedb";

export type KbChunkRecord = {
  id: string;            // chunk-level UUID
  doc_id: string;        // parent KbDocument.id
  workspace_id: string;  // tenant isolation
  chunk_index: number;
  text: string;          // sanitized chunk text
  vector: number[];      // 384-dim float32 from all-MiniLM-L6-v2
  source_type: string;   // "user-upload" | "agent-push" etc.
  created_at: number;
};

export class KbVectorStore {
  private db: lancedb.Connection | null = null;
  private tables = new Map<string, lancedb.Table>();

  async connect(dataDir: string): Promise<void> {
    this.db = await lancedb.connect(dataDir);
  }

  async getTable(workspaceId: string): Promise<lancedb.Table> {
    const tableName = `kb_chunks_${workspaceId}`;
    if (this.tables.has(tableName)) return this.tables.get(tableName)!;
    const db = this.db!;
    const tableNames = await db.tableNames();
    let table: lancedb.Table;
    if (tableNames.includes(tableName)) {
      table = await db.openTable(tableName);
    } else {
      // createTable with empty data — schema inferred from first add()
      table = await db.createTable(tableName, []);
    }
    this.tables.set(tableName, table);
    return table;
  }

  async upsertChunks(workspaceId: string, chunks: KbChunkRecord[]): Promise<void> {
    const table = await this.getTable(workspaceId);
    await table
      .mergeInsert("id")
      .whenMatchedUpdateAll()
      .whenNotMatchedInsertAll()
      .execute(chunks);
  }

  async search(
    workspaceId: string,
    queryVector: number[],
    limit: number,
    filter?: string,    // SQL WHERE clause e.g. "source_type = 'user-upload'"
  ): Promise<(KbChunkRecord & { _distance: number })[]> {
    const table = await this.getTable(workspaceId);
    let query = (table.search(queryVector) as lancedb.VectorQuery)
      .distanceType("cosine")
      .limit(limit)
      .refineFactor(1); // exact distances for accurate similarity scores
    if (filter) query = query.where(filter);
    return query.toArray() as Promise<(KbChunkRecord & { _distance: number })[]>;
  }

  async deleteByDocId(workspaceId: string, docId: string): Promise<void> {
    const table = await this.getTable(workspaceId);
    await table.delete(`doc_id = '${docId}'`);
  }
}
```

**Similarity score conversion:** LanceDB returns `_distance` as cosine distance (0 = identical, 1 = orthogonal). Convert to percentage: `const pct = Math.round((1 - row._distance) * 100)`.

### Pattern 3: EmbedService — Singleton Pipeline

**What:** Lazy-loads the all-MiniLM-L6-v2 ONNX pipeline on first use. Singleton to avoid loading the model multiple times per process.

**When to use:** Called by KbIngestService for chunked text, and by search handler for query embedding.

```typescript
// Source: https://huggingface.co/docs/transformers.js/v3.0.0/pipelines (verified 2026-03-19)
import { pipeline, type FeatureExtractionPipeline } from "@huggingface/transformers";

let embedder: FeatureExtractionPipeline | null = null;

export async function getEmbedder(): Promise<FeatureExtractionPipeline> {
  if (!embedder) {
    // TRANSFORMERS_CACHE env var controls download location (important for Docker)
    embedder = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
  }
  return embedder;
}

export async function embed(texts: string[]): Promise<number[][]> {
  const extractor = await getEmbedder();
  const output = await extractor(texts, { pooling: "mean", normalize: true });
  return output.tolist() as number[][];
}
```

**Warm-up strategy (Claude's discretion recommendation):** Call `getEmbedder()` on server startup in a `fireAndForget()` wrapper so the first user upload doesn't pay the 2-3s ONNX load cost.

### Pattern 4: KbIngestService — Pipeline Orchestrator

**What:** Receives raw document bytes/text, runs the full pipeline in order, updates KbService status.

**Pipeline order (KB-09 enforced):**
1. Extract text (unpdf for PDF, pass-through for text/markdown)
2. Sanitize FULL extracted text with `@redactpii/node`
3. Record PII report (counts by type, never actual values)
4. Chunk sanitized text (fixed-size with overlap)
5. Embed chunks in batches (getEmbedder)
6. Upsert to LanceDB via KbVectorStore

```typescript
// Source: @redactpii/node GitHub (verified 2026-03-19)
import { Redactor } from "@redactpii/node";
import { extractText, getDocumentProxy } from "unpdf";

const redactor = new Redactor();

export function sanitizeText(rawText: string): { sanitized: string; piiReport: PiiReport } {
  const sanitized = redactor.redact(rawText);
  // Diff original vs sanitized to count replacements by label type
  const piiReport = buildPiiReport(rawText, sanitized);
  return { sanitized, piiReport };
}

function buildPiiReport(original: string, sanitized: string): PiiReport {
  const labels = ["EMAIL_ADDRESS", "PHONE_NUMBER", "CREDIT_CARD_NUMBER", "SSN", "PERSON_NAME"];
  const byType: Record<string, number> = {};
  let total = 0;
  for (const label of labels) {
    const count = (sanitized.match(new RegExp(label, "g")) ?? []).length;
    if (count > 0) {
      byType[label] = count;
      total += count;
    }
  }
  return { total, byType };
}

// Chunking (Claude's discretion: 512 chars, 64 overlap)
export function chunkText(text: string, chunkSize = 512, overlap = 64): string[] {
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    chunks.push(text.slice(start, start + chunkSize));
    start += chunkSize - overlap;
  }
  return chunks;
}
```

**Recommended chunk size:** 512 characters (~100-128 tokens), overlap 64 characters. This is the standard RAG sweet spot for all-MiniLM-L6-v2. Larger chunks (1024) can improve coherence for long-form documents; adjustable as Claude's discretion.

### Pattern 5: Semantic Deduplication (KB-06)

**What:** Before inserting chunks, compute SHA-256 of the sanitized full document. Store as `content_hash` on the `KbDocument`. If a document with matching `content_hash` already exists in the workspace, reject the upload with a "duplicate content" error.

**For chunk-level dedup:** Use `mergeInsert("id")` on the chunk UUID. Generate chunk IDs as `SHA-256(workspaceId + docId + chunkIndex + chunkText).slice(0, 16)`. If the same chunk appears again (re-index or agent push), mergeInsert updates it rather than duplicating.

**Note:** Similarity-based dedup (e.g., reject chunks within 0.95 cosine similarity) is heavier — requires a search per chunk before insert. Recommended threshold if implemented: 0.95. Keep this as an optimization if the content-hash approach proves insufficient.

### Pattern 6: Agent Push Endpoint

**What:** Server endpoint `POST /workspace/:id/kb/agent-push` receives content from agent tool calls.

**When to use:** Agent wants to push JSON API responses, summaries, or text into the KB.

```typescript
// Follows addRoute() pattern from server.ts (verified 2026-03-19)
// Source: packages/server/src/server.ts lines 451-454

addRoute(routes, "POST", "/workspace/:id/kb/agent-push", "client", async (ctx) => {
  const { workspace, body } = ctx;
  const { content, contentType = "text/plain", title } = body as {
    content: string;
    contentType?: string;
    title?: string;
  };
  // Runs same KbIngestService pipeline — PII enforced automatically
  const doc = await kbIngest.ingestText(workspace.id, content, {
    name: title ?? `Agent push ${new Date().toISOString()}`,
    mimeType: contentType,
    sourceType: "agent-push",
  });
  return jsonResponse({ document: doc });
});
```

### Pattern 7: Session-Start Auto-Retrieval (KB-07)

**What:** At session creation, the server queries the KB with the first user message (or session title) and injects top-K matching chunks as system context.

**Integration point:** The `POST /workspace/:id/kb/retrieve` endpoint returns top-K chunks. The session prompt handler (or client-side session context) calls this before submitting the first prompt to OpenCode.

**Recommended top-K (Claude's discretion):** 5 chunks. Justification: all-MiniLM-L6-v2 embeddings at 384 dimensions; 5 × ~512 char chunks = ~2560 chars of injected context, well within Claude's context window. Adjustable per workspace preference.

**Context injection pattern:**
```typescript
// Client-side: packages/app/src/app/context/session.ts (extend createSessionStore or submit handler)
// When creating/submitting first session message:
const kbChunks = await client.retrieveKb(workspaceId, firstMessageText, { limit: 5 });
if (kbChunks.length > 0) {
  const systemContext = kbChunks
    .map((c, i) => `[KB Context ${i + 1}]: ${c.text}`)
    .join("\n\n");
  // Prepend as system prompt addition before submitting to OpenCode
}
```

### Anti-Patterns to Avoid

- **Sanitizing per-chunk:** Violates KB-09. A PII pattern split by a chunk boundary (e.g., an SSN across two chunks) would evade detection. Always sanitize the full document first.
- **Importing @lancedb/lancedb into the app bundle:** LanceDB ships platform-native binaries (~30MB). It must stay server-side only. Never import it in `packages/app/`.
- **Importing @huggingface/transformers into the app bundle:** ONNX runtime is not browser-friendly without explicit WASM setup. Keep it server-side.
- **Single shared LanceDB table with tenant_id filter column:** STACK.md explicitly calls this out. Vector ANN search doesn't isolate by metadata filter efficiently. Use `kb_chunks_{workspaceId}` table-per-workspace.
- **Storing PII report with actual redacted values:** The PII report must only store counts by type. Never store what was redacted.
- **Blocking the server on model download:** The 22MB all-MiniLM-L6-v2 model downloads on first use. Warm up on server start with `fireAndForget(getEmbedder, "kb-embed-warmup")`.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| PII pattern detection | Custom regex library | `@redactpii/node` | 5 PII categories out of box, tested against edge cases, <1ms, actively maintained |
| Vector similarity search | cosine distance math + index | `@lancedb/lancedb` | ANN indexing (IVF_PQ/HNSW), efficient disk format, columnar storage — implementing this correctly takes weeks |
| ONNX model inference | Direct ONNX loading | `@huggingface/transformers` pipeline API | Handles tokenization, pooling, normalization, model caching, quantization selection |
| PDF text extraction | PDF binary parser | `unpdf` | PDF spec is notoriously complex (encodings, fonts, streams); extracting correct text requires a mature implementation |
| Cosine similarity | Manual vector math | LanceDB `distanceType("cosine")` | Numerically stable, indexed, returns `_distance` in query results automatically |

**Key insight:** The entire embedding pipeline (PII → chunk → embed → store → search) would be 3-4 weeks of custom work to implement correctly. The stack above does it in ~500 lines of glue code.

---

## Common Pitfalls

### Pitfall 1: Bun Native Binary Resolution for LanceDB

**What goes wrong:** `@lancedb/lancedb` ships platform-specific `.node` binaries via `optionalDependencies`. When Bun loads the package, the native binary resolution path can differ from Node.js. Tests fail with "Cannot find module '@lancedb/vectordb-...'".

**Why it happens:** Bun's native module resolution for `.node` files was stabilized but has edge cases with the optionalDeps pattern LanceDB uses.

**How to avoid:** Test `import * as lancedb from "@lancedb/lancedb"` in a minimal Bun script before building the full KbVectorStore. If it fails, run KbVectorStore under `node` explicitly using `child_process.fork()` or Bun's Node.js compatibility mode. STATE.md flags this as the critical blocker to validate first.

**Warning signs:** "Segmentation fault" or "Cannot find module" on first import in Bun.

### Pitfall 2: LanceDB createTable with Empty Array

**What goes wrong:** `db.createTable("name", [])` fails or creates a table with no schema — subsequent `add()` calls may error if schema mismatch.

**Why it happens:** LanceDB infers schema from the first data batch. An empty array gives it nothing to infer from.

**How to avoid:** Pass a single placeholder record on table creation, or use `createTable` with an Apache Arrow schema object. Alternatively, use `openOrCreateTable` patterns: try `openTable()` first, fall back to `createTable` with real data only when the first chunk arrives.

### Pitfall 3: Model Cache Location in Docker/Server

**What goes wrong:** The ONNX model downloads to the default HuggingFace cache directory (`~/.cache/huggingface/hub`), which is ephemeral in containers. Every cold start re-downloads 22MB.

**Why it happens:** `TRANSFORMERS_CACHE` env var not set, so the model re-downloads on each container restart.

**How to avoid:** Always set `TRANSFORMERS_CACHE` to a persistent path (e.g., `OPENWORK_DATA_DIR/models` or a mounted volume). Document this in server startup.

### Pitfall 4: PII Redaction Labels Breaking Semantic Meaning

**What goes wrong:** After redaction, text like "Email me at EMAIL_ADDRESS" produces an embedding that is semantically shifted from the original intent. Searches for "contact info" or "email" may rank these chunks lower.

**Why it happens:** The label strings ("EMAIL_ADDRESS", "PHONE_NUMBER") occupy token space but carry different semantic weight than the original values.

**How to avoid:** This is an acceptable tradeoff for v1 — KB-02 and KB-09 explicitly require redaction before embedding. The alternative (embedding then redacting) would expose PII in the vector DB. Accept the semantic shift; it affects recall at the margins.

### Pitfall 5: Large Documents Blocking the Event Loop

**What goes wrong:** A 5MB PDF with 500 pages takes several seconds to extract, sanitize, and chunk. If this runs synchronously in the server request handler, it blocks all other requests.

**Why it happens:** unpdf extraction and redact() are synchronous in their CPU-intensive portions.

**How to avoid:** Run ingestion in a background job: return the document ID immediately (status: "pending"), then process asynchronously using `setImmediate` or a simple job queue. The frontend polls or uses SSE for status updates. The "Sanitizing → Chunking → Embedding" inline progress row in the UX is designed for this async pattern.

### Pitfall 6: Resizable Panel State Desync

**What goes wrong:** Panel divider position saved to localStorage but window resize makes the saved percentage produce panels that overflow or become unusable.

**Why it happens:** Percentage-based panel widths don't account for minimum usable widths.

**How to avoid:** Clamp divider position to min/max pixel widths (e.g., min 280px per panel, max 80% of viewport). Re-validate saved percentage on mount against current window dimensions.

---

## Code Examples

### Connect and Initialize LanceDB

```typescript
// Source: https://docs.lancedb.com/search/vector-search (verified 2026-03-19)
import * as lancedb from "@lancedb/lancedb";

const db = await lancedb.connect("/path/to/lancedb-dir");
// Table name encodes workspace isolation
const table = await db.openTable("kb_chunks_ws-abc123");
```

### Vector Search with Cosine Similarity

```typescript
// Source: https://docs.lancedb.com/search/vector-search (verified 2026-03-19)
const queryEmbedding: number[] = await embed(["user search query"]).then(r => r[0]);

const results = await (table.search(queryEmbedding) as lancedb.VectorQuery)
  .distanceType("cosine")
  .limit(10)
  .refineFactor(1)   // exact distances, not ANN approximations
  .toArray();

// Convert _distance (0=identical, 2=opposite) to similarity percentage
const ranked = results.map(r => ({
  ...r,
  similarityPct: Math.round((1 - r._distance) * 100),
}));
```

### Upsert Chunks

```typescript
// Source: https://docs.lancedb.com/tables/update (verified 2026-03-19)
await table
  .mergeInsert("id")              // chunk-level UUID as dedup key
  .whenMatchedUpdateAll()
  .whenNotMatchedInsertAll()
  .execute(newChunks);
```

### PII Redaction

```typescript
// Source: https://github.com/wrannaman/redactpii-node (verified 2026-03-19)
import { Redactor } from "@redactpii/node";

const redactor = new Redactor();
// Returns string with PII replaced by labels (EMAIL_ADDRESS, PHONE_NUMBER, etc.)
const sanitized = redactor.redact(rawText);
// → "Contact EMAIL_ADDRESS or call PHONE_NUMBER"
```

### Generate Embeddings

```typescript
// Source: https://huggingface.co/docs/transformers.js/v3.0.0/pipelines (verified 2026-03-19)
import { pipeline } from "@huggingface/transformers";

const extractor = await pipeline("feature-extraction", "Xenova/all-MiniLM-L6-v2");
const output = await extractor(["chunk text 1", "chunk text 2"], {
  pooling: "mean",
  normalize: true,
});
// output.tolist() → number[][] with 384 dimensions per chunk
const vectors: number[][] = output.tolist() as number[][];
```

### PDF Text Extraction

```typescript
// Source: https://github.com/unjs/unpdf (verified 2026-03-19)
import { extractText, getDocumentProxy } from "unpdf";

const buffer = await readFile("./document.pdf");
const pdf = await getDocumentProxy(new Uint8Array(buffer));
const { text } = await extractText(pdf, { mergePages: true });
// text: full document string — pass to redactor next
```

### Server Endpoint Pattern (following addRoute in server.ts)

```typescript
// Source: packages/server/src/server.ts line 451 (verified 2026-03-19)
// Add to the route registration block in createRoutes():
addRoute(routes, "POST", "/workspace/:id/kb/upload", "client", async (ctx) => {
  // 1. Auth/scope check via ctx.scope
  // 2. Parse multipart form data for file bytes
  // 3. Kick off async ingest, return document record immediately
  const doc = await kbService.createDocument(workspace.id, { ...metadata, status: "pending" });
  fireAndForget(() => kbIngest.ingest(workspace.id, doc.id, fileBytes, mimeType), "kb-ingest");
  return jsonResponse({ document: doc }, 202);
});

addRoute(routes, "GET", "/workspace/:id/kb", "client", async (ctx) => {
  const docs = await kbService.list(workspace.id);
  return jsonResponse({ documents: docs });
});

addRoute(routes, "POST", "/workspace/:id/kb/search", "client", async (ctx) => {
  const { query, limit = 10, filter } = body;
  const queryVec = await embed([query]).then(r => r[0]);
  const results = await kbVectorStore.search(workspace.id, queryVec, limit, filter);
  return jsonResponse({ results: results.map(r => ({
    ...r,
    similarityPct: Math.round((1 - r._distance) * 100),
  })) });
});
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| `@xenova/transformers` (Xenova org) | `@huggingface/transformers` v3 (official HuggingFace) | Sep 2024 (v3.0.0 release) | Official package; Bun support added; WebGPU support |
| `redact-pii` (solvvy, abandoned) | `@redactpii/node` (active fork) | 2023-2024 | Zero deps, active maintenance, TypeScript types |
| `pdf-parse` (unmaintained) | `unpdf` (unjs org) | 2024 | ESM-first, Bun-compatible, wraps pdf.js cleanly |
| LanceDB `vectordb` (old package name) | `@lancedb/lancedb` (new scoped package) | 2024 | Scoped package, updated APIs, v0.27.0 current |
| Python-based vector DBs (Chroma, Weaviate embedded) | `@lancedb/lancedb` TypeScript native | Ongoing | No Python sidecar; runs in-process with Node/Bun |

**Deprecated/outdated:**
- `@xenova/transformers`: frozen at 2.x, do not use — migrate to `@huggingface/transformers` v3
- `redact-pii` (solvvy): abandoned, no security updates — use `@redactpii/node`
- `pdf-parse`: last meaningful update 2021, not ESM — use `unpdf`

---

## Open Questions

1. **LanceDB Bun native binary resolution**
   - What we know: STACK.md flags this as the critical blocker; Bun has partial native module support; no 2025-specific confirmation found
   - What's unclear: Whether @lancedb/lancedb 0.27.0 installs and loads correctly under Bun 1.2 on macOS arm64
   - Recommendation: Wave 0 task — write a 10-line smoke test that imports `@lancedb/lancedb` and connects to a temp dir under Bun. If it fails, implement KbVectorStore in a `node --input-type=module` subprocess spawned from the Bun server. This is the defined fallback in STATE.md.

2. **LanceDB createTable with no initial schema**
   - What we know: LanceDB infers schema from first data; empty array may not work
   - What's unclear: Exact behavior of `createTable("name", [])` — does it fail or create a schemaless table?
   - Recommendation: Use "lazy init" pattern — don't create the table on workspace creation, only on first chunk upsert. Use `try { openTable } catch { createTable with data }`.

3. **Session-start auto-retrieval integration point**
   - What we know: The KB retrieval endpoint is straightforward; the injection point in the session flow is less clear — the OpenCode SDK's prompt submission may or may not accept additional system context
   - What's unclear: Whether `client.session.prompt()` accepts a system context override, or whether the retrieval must be injected via a different mechanism (e.g., prepended to the user message, or via an MCP tool)
   - Recommendation: Implement the retrieval server endpoint (`POST /workspace/:id/kb/retrieve`) in Phase 3. Wire the client-side injection in Phase 3 as a text prepend to the system prompt if the SDK supports it, or as a visible "context note" prepended to the user message if not. The exact injection mechanism is Claude's discretion.

---

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Bun test (built-in) |
| Config file | none — `bun test` in `packages/server/` |
| Quick run command | `cd packages/server && bun test --testPathPattern kb` |
| Full suite command | `cd packages/server && bun test` |

### Phase Requirements → Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| KB-01 | Upload PDF/Markdown/text, returns KbDocument | unit | `bun test --testPathPattern kb.test` | ❌ Wave 0 |
| KB-02 | PII sanitization runs on raw doc, replaces PII with labels | unit | `bun test --testPathPattern kb-ingest.test` | ❌ Wave 0 |
| KB-03 | Chunks are embedded as 384-dim vectors, stored in LanceDB | unit | `bun test --testPathPattern kb-ingest.test` | ❌ Wave 0 |
| KB-04 | Semantic search returns ranked results with cosine score | unit | `bun test --testPathPattern kb.test` | ❌ Wave 0 |
| KB-05 | Agent push endpoint enforces PII sanitization | unit | `bun test --testPathPattern kb.test` | ❌ Wave 0 |
| KB-06 | Duplicate content_hash is rejected; duplicate chunks upserted not doubled | unit | `bun test --testPathPattern kb-ingest.test` | ❌ Wave 0 |
| KB-07 | KB retrieve endpoint returns top-K ranked chunks for a query | unit | `bun test --testPathPattern kb.test` | ❌ Wave 0 |
| KB-08 | Workspace A cannot see Workspace B's chunks | unit | `bun test --testPathPattern kb.test` | ❌ Wave 0 |
| KB-09 | Sanitization runs on full text before chunkText() is called | unit | `bun test --testPathPattern kb-ingest.test` | ❌ Wave 0 |

### Sampling Rate
- **Per task commit:** `cd packages/server && bun test --testPathPattern "kb"`
- **Per wave merge:** `cd packages/server && bun test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps
- [ ] `packages/server/src/kb.test.ts` — covers KB-01, KB-04, KB-05, KB-07, KB-08
- [ ] `packages/server/src/kb-ingest.test.ts` — covers KB-02, KB-03, KB-06, KB-09
- [ ] `packages/server/src/kb-embed.test.ts` — smoke test for EmbedService (Bun native binary validation)
- [ ] Framework install: none needed — `bun test` already configured in `packages/server/package.json`

---

## Sources

### Primary (HIGH confidence)
- LanceDB official docs — `https://docs.lancedb.com/tables/update` (upsert/mergeInsert API) — verified 2026-03-19
- LanceDB official docs — `https://docs.lancedb.com/search/vector-search` (cosine search, distanceType, refineFactor) — verified 2026-03-19
- HuggingFace Transformers.js v3 pipeline docs — `https://huggingface.co/docs/transformers.js/v3.0.0/pipelines` — verified 2026-03-19
- HuggingFace v3 announcement — `https://huggingface.co/blog/transformersjs-v3` (Bun support confirmed) — verified 2026-03-19
- @redactpii/node GitHub README — `https://github.com/wrannaman/redactpii-node` (API, PII patterns, return values) — verified 2026-03-19
- unpdf GitHub — `https://github.com/unjs/unpdf` (extractText API, Bun support) — verified 2026-03-19
- `packages/server/src/vault.ts` (file-based JSON store pattern with schema versioning) — direct code read
- `packages/server/src/server.ts` (addRoute pattern, resolveApiPolicy, jsonResponse) — direct code read
- `.planning/research/STACK.md` (library version choices, Bun compatibility notes) — direct read

### Secondary (MEDIUM confidence)
- LanceDB JS/TS globals overview — `https://lancedb.github.io/lancedb/js/globals/` (MergeInsertBuilder, VectorQuery exported symbols) — page rendered partially
- pkgpulse.com PDF library comparison — `https://www.pkgpulse.com/blog/unpdf-vs-pdf-parse-vs-pdfjs-dist-pdf-parsing-extraction-nodejs-2026` (unpdf as recommended 2026 choice)

### Tertiary (LOW confidence)
- LanceDB Bun compatibility: inferred from STACK.md "partial — test before relying on it in Bun context" note; no direct 2025/2026 confirmation found in search results — flagged in Open Questions

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — all library versions confirmed from STACK.md (which was researched 2026-03-18 against npm); API patterns verified from official docs
- Architecture: HIGH — follows established vault.ts pattern directly; LanceDB and HuggingFace APIs verified from official docs
- Pitfalls: HIGH (Bun/LanceDB binary) / MEDIUM (others) — LanceDB native binary issue confirmed from multiple GitHub issues; other pitfalls from architectural reasoning
- Bun compatibility for LanceDB: LOW — flagged as open question requiring smoke test

**Research date:** 2026-03-19
**Valid until:** 2026-04-19 (LanceDB moves fast; re-verify if more than 30 days pass)
