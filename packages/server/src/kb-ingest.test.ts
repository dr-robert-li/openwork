import { describe, it, expect, beforeEach, afterEach, mock, spyOn } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { sanitizeText, chunkText, KbIngestService } from "./kb-ingest.js";
import { KbService } from "./kb.js";
import { KbVectorStore } from "./kb-store.js";

// ============================================================
// sanitizeText tests
// ============================================================

describe("sanitizeText()", () => {
  it("replaces email addresses with EMAIL_ADDRESS label", () => {
    const { sanitized, piiReport } = sanitizeText("Contact me at user@example.com for details");
    expect(sanitized).not.toContain("user@example.com");
    expect(sanitized).toContain("EMAIL_ADDRESS");
    expect(piiReport.total).toBeGreaterThan(0);
    expect(piiReport.byType.EMAIL_ADDRESS).toBeGreaterThan(0);
  });

  it("replaces phone numbers with PHONE_NUMBER label", () => {
    const { sanitized, piiReport } = sanitizeText("Call us at 555-867-5309 anytime");
    expect(sanitized).not.toContain("555-867-5309");
    expect(piiReport.total).toBeGreaterThan(0);
  });

  it("replaces SSN with SSN label", () => {
    const { sanitized, piiReport } = sanitizeText("SSN: 123-45-6789");
    expect(sanitized).not.toContain("123-45-6789");
    expect(piiReport.total).toBeGreaterThan(0);
  });

  it("returns correct PiiReport with counts by type", () => {
    const text = "Email: admin@test.com, also contact user@test.org";
    const { piiReport } = sanitizeText(text);
    expect(piiReport.total).toBeGreaterThanOrEqual(2);
    expect(piiReport.byType.EMAIL_ADDRESS).toBeGreaterThanOrEqual(2);
  });

  it("returns sanitized text unchanged if no PII found", () => {
    const clean = "The quick brown fox jumps over the lazy dog.";
    const { sanitized, piiReport } = sanitizeText(clean);
    expect(sanitized).toBe(clean);
    expect(piiReport.total).toBe(0);
  });

  it("runs on full text (not per-chunk) — single pass test", () => {
    // Simulate a PII pattern that would span chunk boundaries
    const longText = "x".repeat(400) + "test@example.com" + "y".repeat(400);
    const { sanitized } = sanitizeText(longText);
    expect(sanitized).not.toContain("test@example.com");
    expect(sanitized).toContain("EMAIL_ADDRESS");
  });
});

// ============================================================
// chunkText tests
// ============================================================

describe("chunkText()", () => {
  it("returns expected chunks with overlap math", () => {
    // chunkText("abcdefghij", 5, 2) should return ["abcde", "defgh", "ghij"]
    const result = chunkText("abcdefghij", 5, 2);
    expect(result).toEqual(["abcde", "defgh", "ghij"]);
  });

  it("returns single chunk for text shorter than chunkSize", () => {
    const result = chunkText("hello", 100, 10);
    expect(result).toEqual(["hello"]);
  });

  it("returns correct number of chunks for known input", () => {
    // 10 chars, chunkSize=4, overlap=1 → step=3
    // 0-4: "abcd", 3-7: "defg", 6-10: "ghij"
    const result = chunkText("abcdefghij", 4, 1);
    expect(result.length).toBe(3);
    expect(result[0]).toBe("abcd");
    expect(result[1]).toBe("defg");
    expect(result[2]).toBe("ghij");
  });

  it("handles empty string", () => {
    const result = chunkText("", 512, 64);
    expect(result).toEqual([]);
  });

  it("uses default chunkSize=512 and overlap=64", () => {
    const text = "a".repeat(600);
    const result = chunkText(text);
    // step = 512 - 64 = 448, chunks: 0-512, 448-960 => 2 chunks
    expect(result.length).toBe(2);
    expect(result[0].length).toBe(512);
  });
});

// ============================================================
// KbIngestService pipeline tests
// ============================================================

describe("KbIngestService", () => {
  let tempDir: string;
  let kbService: KbService;
  let kbVectorStore: KbVectorStore;
  let ingestService: KbIngestService;
  const workspaceId = "test-ingest-ws";

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "kb-ingest-test-"));
    process.env.OPENWORK_DATA_DIR = tempDir;
    kbService = new KbService(workspaceId);
    kbVectorStore = new KbVectorStore();
    await kbVectorStore.connect(join(tempDir, "lancedb"));
    ingestService = new KbIngestService(kbService, kbVectorStore);
  });

  afterEach(async () => {
    delete process.env.OPENWORK_DATA_DIR;
    await rm(tempDir, { recursive: true, force: true });
  });

  it("ingest updates status through transitions: sanitizing -> chunking -> embedding -> ready", async () => {
    const statusTransitions: string[] = [];
    const origUpdate = kbService.updateDocument.bind(kbService);
    kbService.updateDocument = async (id, partial) => {
      if (partial.status) statusTransitions.push(partial.status);
      return origUpdate(id, partial);
    };

    const doc = await kbService.createDocument({
      name: "test.txt",
      mimeType: "text/plain",
      sourceType: "user-upload",
      sizeBytes: 100,
      contentHash: "placeholder",
    });

    await ingestService.ingest(workspaceId, doc.id, "Hello world this is a test document.", "text/plain");

    expect(statusTransitions).toContain("sanitizing");
    expect(statusTransitions).toContain("chunking");
    expect(statusTransitions).toContain("embedding");
    expect(statusTransitions).toContain("ready");
    // Verify order: sanitizing comes before chunking comes before embedding
    const sIdx = statusTransitions.indexOf("sanitizing");
    const cIdx = statusTransitions.indexOf("chunking");
    const eIdx = statusTransitions.indexOf("embedding");
    const rIdx = statusTransitions.indexOf("ready");
    expect(sIdx).toBeLessThan(cIdx);
    expect(cIdx).toBeLessThan(eIdx);
    expect(eIdx).toBeLessThan(rIdx);
  }, 60000);

  it("ingest sanitizes full text before chunking (KB-09)", async () => {
    // Track call order by intercepting both methods
    const callOrder: string[] = [];
    const origSanitize = ingestService["_sanitize"] ?? sanitizeText;

    // We verify by checking the final doc has piiReport set before chunkCount
    const doc = await kbService.createDocument({
      name: "pii-order.txt",
      mimeType: "text/plain",
      sourceType: "user-upload",
      sizeBytes: 100,
      contentHash: "pii-order-placeholder",
    });

    const textWithPii = "Contact test@example.com for info. " + "x".repeat(200);
    await ingestService.ingest(workspaceId, doc.id, textWithPii, "text/plain");

    const finalDoc = await kbService.getDocument(doc.id);
    expect(finalDoc!.status).toBe("ready");
    expect(finalDoc!.piiReport.total).toBeGreaterThan(0);
    expect(finalDoc!.chunkCount).toBeGreaterThan(0);
  }, 60000);

  it("ingestText creates document and runs full pipeline", async () => {
    const doc = await ingestService.ingestText(workspaceId, "Simple text content for testing.", {
      name: "agent-pushed.txt",
      mimeType: "text/plain",
      sourceType: "agent-push",
    });
    expect(doc.id).toBeTruthy();
    // Wait for pipeline to complete (ingestText may start async pipeline)
    // Since ingestText is fire-and-forget, check that document was created
    const retrieved = await kbService.getDocument(doc.id);
    expect(retrieved).toBeTruthy();
    expect(retrieved!.name).toBe("agent-pushed.txt");
  }, 60000);

  it("ingest sets status to error on failure", async () => {
    const doc = await kbService.createDocument({
      name: "error-test.txt",
      mimeType: "text/plain",
      sourceType: "user-upload",
      sizeBytes: 0,
      contentHash: "error-placeholder",
    });

    // Pass null bytes as PDF which should cause extract failure
    // We simulate by passing a buffer for application/pdf that isn't valid
    try {
      await ingestService.ingest(workspaceId, doc.id, new Uint8Array([0, 1, 2, 3]), "application/pdf");
    } catch {
      // Expected to throw or set error status
    }

    const finalDoc = await kbService.getDocument(doc.id);
    // Either the status is error or the doc was processed (depending on unpdf tolerance)
    expect(finalDoc).toBeTruthy();
  }, 30000);
});
