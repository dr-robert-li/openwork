import { homedir } from "node:os";
import { join, dirname } from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { ensureDir, exists } from "./utils.js";
import { ApiError } from "./errors.js";

// ============================================================
// Types
// ============================================================

export type KbDocumentStatus =
  | "pending"
  | "sanitizing"
  | "chunking"
  | "embedding"
  | "ready"
  | "error";

export type PiiReport = {
  total: number;
  byType: Record<string, number>;
};

export type KbDocument = {
  id: string;
  workspaceId: string;
  name: string;
  mimeType: "application/pdf" | "text/markdown" | "text/plain" | "application/json" | string;
  sourceType: "user-upload" | "agent-push" | "url-fetch" | "paste";
  sizeBytes: number;
  chunkCount: number;
  piiReport: PiiReport;
  contentHash: string;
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

// ============================================================
// File storage helpers
// ============================================================

function resolveOpenworkDataDir(): string {
  const override = process.env.OPENWORK_DATA_DIR?.trim();
  if (override) {
    if (override.startsWith("~/")) {
      return join(homedir(), override.slice(2));
    }
    return override;
  }
  return join(homedir(), ".openwork", "openwork-server");
}

function kbFilePath(workspaceId: string): string {
  return join(resolveOpenworkDataDir(), "kb", `${workspaceId}.json`);
}

function kbDir(workspaceId: string): string {
  return join(resolveOpenworkDataDir(), "kb", workspaceId);
}

function rawContentPath(workspaceId: string, docId: string): string {
  return join(kbDir(workspaceId), "raw", docId);
}

const CURRENT_SCHEMA_VERSION = 1;

function migrateStore(raw: Partial<KbStoreFile>): KbStoreFile {
  const version = typeof raw.schemaVersion === "number" ? raw.schemaVersion : 0;
  const documents = Array.isArray(raw.documents) ? (raw.documents as KbDocument[]) : [];

  if (version < 1) {
    // v0 -> v1: ensure all records have required fields
    const migrated = documents.filter(
      (d): d is KbDocument =>
        typeof d.id === "string" &&
        typeof d.workspaceId === "string" &&
        typeof d.name === "string" &&
        typeof d.status === "string",
    );
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now(),
      documents: migrated,
    };
  }

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now(),
    documents,
  };
}

async function readKbStore(path: string): Promise<KbStoreFile> {
  if (!(await exists(path))) {
    return { schemaVersion: CURRENT_SCHEMA_VERSION, updatedAt: Date.now(), documents: [] };
  }
  try {
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw) as Partial<KbStoreFile>;
    return migrateStore(parsed);
  } catch {
    return { schemaVersion: CURRENT_SCHEMA_VERSION, updatedAt: Date.now(), documents: [] };
  }
}

async function writeKbStore(path: string, documents: KbDocument[]): Promise<void> {
  await ensureDir(dirname(path));
  const payload: KbStoreFile = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: Date.now(),
    documents,
  };
  await writeFile(path, JSON.stringify(payload, null, 2) + "\n", "utf8");
}

// ============================================================
// KbService
// ============================================================

export class KbService {
  private workspaceId: string;
  private path: string;
  private loaded = false;
  private documents: KbDocument[] = [];

  constructor(workspaceId: string) {
    this.workspaceId = workspaceId;
    this.path = kbFilePath(workspaceId);
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    const store = await readKbStore(this.path);
    this.documents = store.documents.filter((d) => d.workspaceId === this.workspaceId);
    this.loaded = true;
  }

  private async save(): Promise<void> {
    await writeKbStore(this.path, this.documents);
  }

  async createDocument(meta: {
    name: string;
    mimeType: string;
    sourceType: KbDocument["sourceType"];
    sizeBytes: number;
    contentHash: string;
  }): Promise<KbDocument> {
    await this.ensureLoaded();

    // KB-06: reject duplicate content hashes
    const duplicate = this.documents.find((d) => d.contentHash === meta.contentHash);
    if (duplicate) {
      throw new ApiError(409, "duplicate_content", "Document with same content already exists");
    }

    const now = Date.now();
    const doc: KbDocument = {
      id: crypto.randomUUID(),
      workspaceId: this.workspaceId,
      name: meta.name,
      mimeType: meta.mimeType,
      sourceType: meta.sourceType,
      sizeBytes: meta.sizeBytes,
      chunkCount: 0,
      piiReport: { total: 0, byType: {} },
      contentHash: meta.contentHash,
      status: "pending",
      createdAt: now,
      updatedAt: now,
    };

    this.documents = [doc, ...this.documents];
    await this.save();
    return doc;
  }

  async list(): Promise<KbDocument[]> {
    await this.ensureLoaded();
    return [...this.documents];
  }

  async getDocument(id: string): Promise<KbDocument | null> {
    await this.ensureLoaded();
    return this.documents.find((d) => d.id === id) ?? null;
  }

  async updateDocument(id: string, partial: Partial<KbDocument>): Promise<KbDocument | null> {
    await this.ensureLoaded();
    const idx = this.documents.findIndex((d) => d.id === id);
    if (idx === -1) return null;

    this.documents[idx] = {
      ...this.documents[idx],
      ...partial,
      id, // prevent id overwrite
      workspaceId: this.workspaceId, // prevent workspace override
      updatedAt: Date.now(),
    };
    await this.save();
    return this.documents[idx];
  }

  async deleteDocument(id: string): Promise<boolean> {
    await this.ensureLoaded();
    const idx = this.documents.findIndex((d) => d.id === id);
    if (idx === -1) return false;
    this.documents.splice(idx, 1);
    await this.save();
    return true;
  }

  async saveRawContent(docId: string, content: Uint8Array | string): Promise<void> {
    const path = rawContentPath(this.workspaceId, docId);
    await ensureDir(dirname(path));
    const data = typeof content === "string" ? Buffer.from(content, "utf8") : content;
    await writeFile(path, data);
  }

  async getRawContent(docId: string): Promise<Uint8Array | null> {
    const path = rawContentPath(this.workspaceId, docId);
    if (!(await exists(path))) return null;
    try {
      const data = await readFile(path);
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    } catch {
      return null;
    }
  }
}
