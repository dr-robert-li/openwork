import * as lancedb from "@lancedb/lancedb";

// ============================================================
// Types
// ============================================================

export type KbChunkRecord = {
  id: string;
  doc_id: string;
  workspace_id: string;
  chunk_index: number;
  text: string;
  vector: number[]; // 384-dim float32 from all-MiniLM-L6-v2
  source_type: string;
  created_at: number;
};

// ============================================================
// KbVectorStore — LanceDB wrapper
// ============================================================

/**
 * Thin wrapper around @lancedb/lancedb.
 * One LanceDB table per workspaceId: kb_chunks_{workspaceId}.
 * Table-per-workspace pattern enforces KB-08 tenant isolation.
 */
export class KbVectorStore {
  private db: lancedb.Connection | null = null;
  private tables = new Map<string, lancedb.Table>();

  async connect(dataDir: string): Promise<void> {
    this.db = await lancedb.connect(dataDir);
  }

  private requireDb(): lancedb.Connection {
    if (!this.db) {
      throw new Error("KbVectorStore not connected — call connect() first");
    }
    return this.db;
  }

  /**
   * Get or open a LanceDB table for the given workspace.
   * Lazy init: table is only created on first upsert to avoid empty-schema issues.
   * Returns null if the table doesn't exist yet (for search use case).
   */
  private async getExistingTable(workspaceId: string): Promise<lancedb.Table | null> {
    const tableName = `kb_chunks_${workspaceId}`;
    if (this.tables.has(tableName)) return this.tables.get(tableName)!;
    const db = this.requireDb();
    const tableNames = await db.tableNames();
    if (!tableNames.includes(tableName)) return null;
    const table = await db.openTable(tableName);
    this.tables.set(tableName, table);
    return table;
  }

  private async getOrCreateTable(workspaceId: string, initialChunks: KbChunkRecord[]): Promise<lancedb.Table> {
    const tableName = `kb_chunks_${workspaceId}`;
    if (this.tables.has(tableName)) return this.tables.get(tableName)!;
    const db = this.requireDb();
    const tableNames = await db.tableNames();
    let table: lancedb.Table;
    if (tableNames.includes(tableName)) {
      table = await db.openTable(tableName);
    } else {
      // createTable with real data to infer schema — never with empty array (pitfall from RESEARCH.md)
      table = await db.createTable(tableName, initialChunks);
      this.tables.set(tableName, table);
      return table;
    }
    this.tables.set(tableName, table);
    return table;
  }

  /**
   * Upsert chunk records into the workspace table.
   * Uses mergeInsert("id") for idempotent updates — same chunk re-indexed = update, not duplicate (KB-06).
   */
  async upsertChunks(workspaceId: string, chunks: KbChunkRecord[]): Promise<void> {
    if (chunks.length === 0) return;
    const tableName = `kb_chunks_${workspaceId}`;
    const db = this.requireDb();
    const tableNames = await db.tableNames();

    if (!tableNames.includes(tableName)) {
      // First insert — create table with initial data to establish schema
      const table = await db.createTable(tableName, chunks);
      this.tables.set(tableName, table);
      return;
    }

    let table = this.tables.get(tableName);
    if (!table) {
      table = await db.openTable(tableName);
      this.tables.set(tableName, table);
    }

    await table
      .mergeInsert("id")
      .whenMatchedUpdateAll()
      .whenNotMatchedInsertAll()
      .execute(chunks);
  }

  /**
   * Search the workspace table for chunks similar to queryVector.
   * Returns empty array if the workspace has no table yet.
   * KB-08: per-workspace isolation enforced by table-per-workspace naming.
   */
  async search(
    workspaceId: string,
    queryVector: number[],
    limit: number,
    filter?: string,
  ): Promise<(KbChunkRecord & { _distance: number })[]> {
    const table = await this.getExistingTable(workspaceId);
    if (!table) return [];

    let query = (table.search(queryVector) as lancedb.VectorQuery)
      .distanceType("cosine")
      .limit(limit);

    if (filter) {
      query = query.where(filter);
    }

    return query.toArray() as Promise<(KbChunkRecord & { _distance: number })[]>;
  }

  /**
   * Delete all chunks for a document from the workspace table.
   */
  async deleteByDocId(workspaceId: string, docId: string): Promise<void> {
    const table = await this.getExistingTable(workspaceId);
    if (!table) return;
    await table.delete(`doc_id = '${docId}'`);
  }
}
