import { createHash } from "node:crypto";
import { Redactor } from "@redactpii/node";
import { extractText, getDocumentProxy } from "unpdf";
import { embed } from "./kb-embed.js";
import { KbVectorStore, type KbChunkRecord } from "./kb-store.js";
import { KbService, type KbDocument, type PiiReport } from "./kb.js";
import { ApiError } from "./errors.js";

// ============================================================
// PII sanitization
// ============================================================

const redactor = new Redactor();

const PII_LABELS = [
  "EMAIL_ADDRESS",
  "PHONE_NUMBER",
  "CREDIT_CARD_NUMBER",
  "SSN",
  "PERSON_NAME",
];

/**
 * Sanitize full document text using @redactpii/node.
 * KB-09: This MUST run on the FULL document text before any chunking.
 * Never call sanitizeText per-chunk — PII patterns can straddle chunk boundaries.
 */
export function sanitizeText(rawText: string): { sanitized: string; piiReport: PiiReport } {
  const sanitized = redactor.redact(rawText);
  const byType: Record<string, number> = {};
  let total = 0;

  for (const label of PII_LABELS) {
    const count = (sanitized.match(new RegExp(label, "g")) ?? []).length;
    if (count > 0) {
      byType[label] = count;
      total += count;
    }
  }

  return { sanitized, piiReport: { total, byType } };
}

// ============================================================
// Chunking
// ============================================================

/**
 * Fixed-window chunking with overlap.
 * Default: 512 chars per chunk, 64 char overlap (standard RAG sweet spot for all-MiniLM-L6-v2).
 *
 * Example: chunkText("abcdefghij", 5, 2) → ["abcde", "defgh", "ghij"]
 */
export function chunkText(text: string, chunkSize = 512, overlap = 64): string[] {
  if (!text) return [];
  const chunks: string[] = [];
  const step = Math.max(1, chunkSize - overlap);
  let start = 0;
  while (start < text.length) {
    chunks.push(text.slice(start, start + chunkSize));
    start += step;
    // Don't add a redundant trailing chunk that is entirely within the previous overlap window
    if (start < text.length && start + chunkSize > text.length && text.length - start <= overlap) {
      // The remaining text is already covered by the previous chunk's overlap — skip
      break;
    }
  }
  return chunks;
}

// ============================================================
// Document text extraction
// ============================================================

/**
 * Extract plain text from a document buffer based on mimeType.
 * - PDF: uses unpdf (getDocumentProxy + extractText with mergePages)
 * - text/*, application/json: UTF-8 decode
 */
export async function extractDocumentText(buffer: Uint8Array, mimeType: string): Promise<string> {
  if (mimeType === "application/pdf") {
    const pdf = await getDocumentProxy(buffer);
    const { text } = await extractText(pdf, { mergePages: true });
    return text;
  }
  // text/plain, text/markdown, application/json, etc.
  const decoder = new TextDecoder("utf-8");
  return decoder.decode(buffer);
}

// ============================================================
// KbIngestService — pipeline orchestrator
// ============================================================

const EMBED_BATCH_SIZE = 32;

export class KbIngestService {
  private kbService: KbService;
  private kbVectorStore: KbVectorStore;

  constructor(kbService: KbService, kbVectorStore: KbVectorStore) {
    this.kbService = kbService;
    this.kbVectorStore = kbVectorStore;
  }

  /**
   * Full ingestion pipeline for a document.
   * Pipeline order (KB-09 enforced):
   *   extract text → sanitize FULL doc → compute hash → chunk → embed in batches → upsert → update status
   */
  async ingest(
    workspaceId: string,
    docId: string,
    rawContent: Uint8Array | string,
    mimeType: string,
  ): Promise<void> {
    try {
      // Step 1: Update status to "sanitizing"
      await this.kbService.updateDocument(docId, { status: "sanitizing" });

      // Step 2: Extract text
      let rawText: string;
      if (typeof rawContent === "string") {
        rawText = rawContent;
      } else {
        rawText = await extractDocumentText(rawContent, mimeType);
      }

      // Step 3: Sanitize FULL document text (KB-09: never per-chunk)
      const { sanitized, piiReport } = sanitizeText(rawText);

      // Step 4: Compute content hash of sanitized text; check for duplicate
      const contentHash = createHash("sha256").update(sanitized).digest("hex");

      // Check for duplicate by content hash (KB-06)
      const existingDocs = await this.kbService.list();
      const isDuplicate = existingDocs.some((d) => d.contentHash === contentHash && d.id !== docId);
      if (isDuplicate) {
        await this.kbService.updateDocument(docId, {
          status: "error",
          errorMessage: "Duplicate content",
        });
        return;
      }

      // Update doc with contentHash and piiReport, transition to chunking
      await this.kbService.updateDocument(docId, {
        status: "chunking",
        contentHash,
        piiReport,
      });

      // Step 5: Chunk sanitized text
      const chunks = chunkText(sanitized);

      // Step 6: Update status to "embedding"
      await this.kbService.updateDocument(docId, { status: "embedding" });

      // Step 7: Embed chunks in batches of EMBED_BATCH_SIZE to avoid OOM
      const allVectors: number[][] = [];
      for (let i = 0; i < chunks.length; i += EMBED_BATCH_SIZE) {
        const batch = chunks.slice(i, i + EMBED_BATCH_SIZE);
        const batchVectors = await embed(batch);
        allVectors.push(...batchVectors);
      }

      // Step 8: Build KbChunkRecord[] with deterministic IDs
      const doc = await this.kbService.getDocument(docId);
      const sourceType = doc?.sourceType ?? "user-upload";
      const now = Date.now();

      const chunkRecords: KbChunkRecord[] = chunks.map((text, idx) => {
        const chunkId = createHash("sha256")
          .update(`${workspaceId}${docId}${idx}${text}`)
          .digest("hex")
          .slice(0, 16);
        return {
          id: chunkId,
          doc_id: docId,
          workspace_id: workspaceId,
          chunk_index: idx,
          text,
          vector: allVectors[idx],
          source_type: sourceType,
          created_at: now,
        };
      });

      // Step 9: Upsert chunks to LanceDB
      if (chunkRecords.length > 0) {
        await this.kbVectorStore.upsertChunks(workspaceId, chunkRecords);
      }

      // Step 10: Update doc status to "ready"
      await this.kbService.updateDocument(docId, {
        status: "ready",
        chunkCount: chunks.length,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.kbService.updateDocument(docId, {
        status: "error",
        errorMessage: message,
      });
      throw error;
    }
  }

  /**
   * Convenience method for agent-push and paste flows.
   * Creates the document metadata then runs the full pipeline.
   * Returns the created document immediately (pipeline runs async).
   */
  async ingestText(
    workspaceId: string,
    content: string,
    meta: {
      name: string;
      mimeType: string;
      sourceType: KbDocument["sourceType"];
    },
  ): Promise<KbDocument> {
    // Pre-compute content hash (placeholder — will be updated during ingest)
    const placeholderHash = createHash("sha256")
      .update(`${workspaceId}${Date.now()}${meta.name}`)
      .digest("hex");

    const doc = await this.kbService.createDocument({
      name: meta.name,
      mimeType: meta.mimeType,
      sourceType: meta.sourceType,
      sizeBytes: content.length,
      contentHash: placeholderHash,
    });

    // Run pipeline synchronously (caller fires-and-forgets at the route level)
    // But also return the doc immediately for the agent-push response
    this.ingest(workspaceId, doc.id, content, meta.mimeType).catch(() => {
      // Status set to "error" inside ingest on failure
    });

    return doc;
  }
}
