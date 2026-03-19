import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import * as lancedb from "@lancedb/lancedb";
import { KbService, type KbDocument } from "./kb.js";
import { KbVectorStore } from "./kb-store.js";
import { embed } from "./kb-embed.js";

// ============================================================
// LanceDB import smoke test (Bun native binary validation)
// ============================================================

describe("LanceDB smoke test", () => {
  it("connects to a temp directory and returns a connection object", async () => {
    const dir = await mkdtemp(join(tmpdir(), "lancedb-smoke-"));
    try {
      const db = await lancedb.connect(dir);
      expect(db).toBeTruthy();
      const tables = await db.tableNames();
      expect(Array.isArray(tables)).toBe(true);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

// ============================================================
// KbService tests
// ============================================================

describe("KbService", () => {
  let tempDir: string;
  let service: KbService;
  const workspaceId = "test-ws-001";

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "kb-service-test-"));
    process.env.OPENWORK_DATA_DIR = tempDir;
    service = new KbService(workspaceId);
  });

  afterEach(async () => {
    delete process.env.OPENWORK_DATA_DIR;
    await rm(tempDir, { recursive: true, force: true });
  });

  it("createDocument stores metadata with status pending and returns KbDocument with id", async () => {
    const doc = await service.createDocument({
      name: "test.pdf",
      mimeType: "application/pdf",
      sourceType: "user-upload",
      sizeBytes: 1024,
      contentHash: "abc123",
    });
    expect(doc.id).toBeTruthy();
    expect(doc.status).toBe("pending");
    expect(doc.name).toBe("test.pdf");
    expect(doc.workspaceId).toBe(workspaceId);
    expect(doc.createdAt).toBeGreaterThan(0);
  });

  it("list returns all documents for a workspaceId", async () => {
    await service.createDocument({
      name: "a.md",
      mimeType: "text/markdown",
      sourceType: "user-upload",
      sizeBytes: 100,
      contentHash: "hash1",
    });
    await service.createDocument({
      name: "b.txt",
      mimeType: "text/plain",
      sourceType: "agent-push",
      sizeBytes: 200,
      contentHash: "hash2",
    });
    const docs = await service.list();
    expect(docs.length).toBe(2);
  });

  it("getDocument returns single document by id", async () => {
    const created = await service.createDocument({
      name: "single.txt",
      mimeType: "text/plain",
      sourceType: "user-upload",
      sizeBytes: 50,
      contentHash: "singlehash",
    });
    const retrieved = await service.getDocument(created.id);
    expect(retrieved).toBeTruthy();
    expect(retrieved!.id).toBe(created.id);
    expect(retrieved!.name).toBe("single.txt");
  });

  it("getDocument returns null for unknown id", async () => {
    const result = await service.getDocument("nonexistent-id");
    expect(result).toBeNull();
  });

  it("updateDocument updates status and chunkCount fields", async () => {
    const doc = await service.createDocument({
      name: "update-test.pdf",
      mimeType: "application/pdf",
      sourceType: "user-upload",
      sizeBytes: 512,
      contentHash: "updatehash",
    });
    const updated = await service.updateDocument(doc.id, {
      status: "ready",
      chunkCount: 42,
    });
    expect(updated!.status).toBe("ready");
    expect(updated!.chunkCount).toBe(42);
  });

  it("updateDocument updates piiReport", async () => {
    const doc = await service.createDocument({
      name: "pii-doc.txt",
      mimeType: "text/plain",
      sourceType: "user-upload",
      sizeBytes: 100,
      contentHash: "piihash",
    });
    const updated = await service.updateDocument(doc.id, {
      piiReport: { total: 3, byType: { EMAIL_ADDRESS: 2, PHONE_NUMBER: 1 } },
    });
    expect(updated!.piiReport.total).toBe(3);
    expect(updated!.piiReport.byType.EMAIL_ADDRESS).toBe(2);
  });

  it("deleteDocument removes document metadata", async () => {
    const doc = await service.createDocument({
      name: "to-delete.txt",
      mimeType: "text/plain",
      sourceType: "user-upload",
      sizeBytes: 10,
      contentHash: "deletehash",
    });
    await service.deleteDocument(doc.id);
    const docs = await service.list();
    expect(docs.find((d) => d.id === doc.id)).toBeUndefined();
  });

  it("createDocument with matching content_hash rejects as duplicate", async () => {
    await service.createDocument({
      name: "original.txt",
      mimeType: "text/plain",
      sourceType: "user-upload",
      sizeBytes: 100,
      contentHash: "duplicate-hash",
    });
    await expect(
      service.createDocument({
        name: "duplicate.txt",
        mimeType: "text/plain",
        sourceType: "user-upload",
        sizeBytes: 100,
        contentHash: "duplicate-hash",
      }),
    ).rejects.toThrow();
  });

  it("persists and reloads documents across service instances", async () => {
    await service.createDocument({
      name: "persisted.txt",
      mimeType: "text/plain",
      sourceType: "user-upload",
      sizeBytes: 10,
      contentHash: "persisthash",
    });
    const service2 = new KbService(workspaceId);
    const docs = await service2.list();
    expect(docs.length).toBe(1);
    expect(docs[0].name).toBe("persisted.txt");
  });
});

// ============================================================
// KbVectorStore tests
// ============================================================

describe("KbVectorStore", () => {
  let tempDir: string;
  let store: KbVectorStore;
  const wsA = "workspace-a";
  const wsB = "workspace-b";

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "kb-store-test-"));
    store = new KbVectorStore();
    await store.connect(tempDir);
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  function makeChunk(id: string, workspaceId: string, docId: string, chunkIndex: number) {
    return {
      id,
      doc_id: docId,
      workspace_id: workspaceId,
      chunk_index: chunkIndex,
      text: `chunk text for ${id}`,
      vector: Array.from({ length: 384 }, (_, i) => (i === chunkIndex ? 1 : 0)),
      source_type: "user-upload",
      created_at: Date.now(),
    };
  }

  it("upsertChunks stores chunk records", async () => {
    const chunks = [makeChunk("chunk-1", wsA, "doc-1", 0), makeChunk("chunk-2", wsA, "doc-1", 1)];
    await store.upsertChunks(wsA, chunks);
    // No error means success — verify by searching
    const queryVec = Array.from({ length: 384 }, (_, i) => (i === 0 ? 1 : 0));
    const results = await store.search(wsA, queryVec, 10);
    expect(results.length).toBeGreaterThan(0);
  });

  it("search returns chunks ranked by cosine distance with _distance field", async () => {
    const chunks = [makeChunk("dist-chunk-0", wsA, "doc-dist", 0), makeChunk("dist-chunk-1", wsA, "doc-dist", 1)];
    await store.upsertChunks(wsA, chunks);

    const queryVec = Array.from({ length: 384 }, (_, i) => (i === 0 ? 1 : 0));
    const results = await store.search(wsA, queryVec, 10);
    expect(results.length).toBeGreaterThan(0);
    expect(typeof results[0]._distance).toBe("number");
    // Best match should be chunk-0 (exact alignment)
    expect(results[0].id).toBe("dist-chunk-0");
  });

  it("tenant isolation: workspace A chunks not visible to workspace B search", async () => {
    const chunksA = [makeChunk("ws-a-chunk", wsA, "doc-a", 0)];
    await store.upsertChunks(wsA, chunksA);

    const queryVec = Array.from({ length: 384 }, (_, i) => (i === 0 ? 1 : 0));
    // wsB has no table yet — should return empty
    const resultsB = await store.search(wsB, queryVec, 10);
    expect(resultsB.length).toBe(0);
  });

  it("deleteByDocId removes all chunks for a document", async () => {
    const chunks = [makeChunk("del-chunk-0", wsA, "doc-del", 0), makeChunk("del-chunk-1", wsA, "doc-del", 1)];
    await store.upsertChunks(wsA, chunks);

    await store.deleteByDocId(wsA, "doc-del");

    const queryVec = Array.from({ length: 384 }, (_, i) => (i === 0 ? 1 : 0));
    const results = await store.search(wsA, queryVec, 10);
    const stillHere = results.filter((r) => r.doc_id === "doc-del");
    expect(stillHere.length).toBe(0);
  });

  it("upsertChunks with same id updates not doubles (mergeInsert)", async () => {
    const chunk = makeChunk("upsert-chunk", wsA, "doc-upsert", 0);
    await store.upsertChunks(wsA, [chunk]);
    // upsert same id with different text
    await store.upsertChunks(wsA, [{ ...chunk, text: "updated text" }]);

    const queryVec = Array.from({ length: 384 }, (_, i) => (i === 0 ? 1 : 0));
    const results = await store.search(wsA, queryVec, 10);
    const matching = results.filter((r) => r.id === "upsert-chunk");
    expect(matching.length).toBe(1);
  });
});

// ============================================================
// EmbedService tests
// ============================================================

describe("embed()", () => {
  it("returns number[][] with 384 dimensions per input text", async () => {
    const vectors = await embed(["hello world"]);
    expect(vectors.length).toBe(1);
    expect(vectors[0].length).toBe(384);
    expect(typeof vectors[0][0]).toBe("number");
  }, 30000);

  it("handles multiple texts", async () => {
    const vectors = await embed(["first text", "second text"]);
    expect(vectors.length).toBe(2);
    expect(vectors[0].length).toBe(384);
    expect(vectors[1].length).toBe(384);
  }, 30000);
});
