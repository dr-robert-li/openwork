import {
  createContext,
  createSignal,
  useContext,
  type ParentProps,
} from "solid-js";
import { createStore } from "solid-js/store";
import type { KbDocument, KbSearchResult } from "../types";
import type { OpenworkServerClient } from "../lib/openwork-server";

// ============================================================
// Types
// ============================================================

export type KbState = {
  documents: KbDocument[];
  loading: boolean;
  error: string | null;
};

type KbSearchOpts = {
  limit?: number;
  docId?: string;
  sourceType?: "user-upload" | "agent-push" | null;
  dateFrom?: number | null;
  dateTo?: number | null;
};

// ============================================================
// Context
// ============================================================

type KbContextValue = {
  state: KbState;
  searchResults: () => KbSearchResult[];
  searchQuery: () => string;
  isSearching: () => boolean;
  loadDocuments: () => Promise<void>;
  uploadFile: (file: File) => Promise<KbDocument>;
  uploadText: (title: string, content: string) => Promise<KbDocument>;
  uploadUrl: (url: string, title?: string) => Promise<KbDocument>;
  deleteDocument: (docId: string) => Promise<void>;
  reindexDocument: (docId: string) => Promise<void>;
  searchKb: (query: string, opts?: KbSearchOpts) => Promise<void>;
};

const KbContext = createContext<KbContextValue | undefined>(undefined);

// ============================================================
// Provider
// ============================================================

export function KbProvider(
  props: ParentProps & {
    workspaceId: string;
    client: OpenworkServerClient;
  },
) {
  const [state, setState] = createStore<KbState>({
    documents: [],
    loading: false,
    error: null,
  });

  const [searchResults, setSearchResults] = createSignal<KbSearchResult[]>([]);
  const [searchQuery, setSearchQuery] = createSignal("");
  const [isSearching, setIsSearching] = createSignal(false);

  // Track active polling timer IDs so we can cancel on cleanup
  const pollingTimers = new Map<string, ReturnType<typeof setTimeout>>();

  const pollDocumentStatus = (docId: string) => {
    const existing = pollingTimers.get(docId);
    if (existing) clearTimeout(existing);

    const poll = async () => {
      try {
        const result = await props.client.getKbDocument(props.workspaceId, docId);
        const doc = result.document;

        setState("documents", (list) =>
          list.map((d) => (d.id === docId ? doc : d)),
        );

        // Stop polling once terminal
        if (doc.status === "ready" || doc.status === "error") {
          pollingTimers.delete(docId);
          return;
        }

        // Continue polling
        const timer = setTimeout(poll, 2000);
        pollingTimers.set(docId, timer);
      } catch {
        pollingTimers.delete(docId);
      }
    };

    const timer = setTimeout(poll, 2000);
    pollingTimers.set(docId, timer);
  };

  const loadDocuments = async () => {
    setState("loading", true);
    setState("error", null);
    try {
      const result = await props.client.listKbDocuments(props.workspaceId);
      const docs = result.documents ?? [];
      setState("documents", docs);

      // Start polling for any non-terminal documents
      for (const doc of docs) {
        if (doc.status !== "ready" && doc.status !== "error") {
          pollDocumentStatus(doc.id);
        }
      }
    } catch (err) {
      setState("error", err instanceof Error ? err.message : "Failed to load documents");
    } finally {
      setState("loading", false);
    }
  };

  const uploadFile = async (file: File): Promise<KbDocument> => {
    const result = await props.client.uploadKbDocument(props.workspaceId, file);
    const doc = result.documents[0];
    if (!doc) throw new Error("Upload failed: no document returned");
    setState("documents", (list) => [doc, ...list]);
    pollDocumentStatus(doc.id);
    return doc;
  };

  const uploadText = async (title: string, content: string): Promise<KbDocument> => {
    const result = await props.client.uploadKbText(props.workspaceId, { title, content });
    const doc = result.documents[0];
    if (!doc) throw new Error("Upload failed: no document returned");
    setState("documents", (list) => [doc, ...list]);
    pollDocumentStatus(doc.id);
    return doc;
  };

  const uploadUrl = async (url: string, title?: string): Promise<KbDocument> => {
    const result = await props.client.fetchKbUrl(props.workspaceId, { url, title });
    const doc = result.documents[0];
    if (!doc) throw new Error("Upload failed: no document returned");
    setState("documents", (list) => [doc, ...list]);
    pollDocumentStatus(doc.id);
    return doc;
  };

  const deleteDocument = async (docId: string): Promise<void> => {
    // Cancel polling if active
    const existing = pollingTimers.get(docId);
    if (existing) {
      clearTimeout(existing);
      pollingTimers.delete(docId);
    }
    await props.client.deleteKbDocument(props.workspaceId, docId);
    setState("documents", (list) => list.filter((d) => d.id !== docId));
  };

  const reindexDocument = async (docId: string): Promise<void> => {
    await props.client.reindexKbDocument(props.workspaceId, docId);
    // Optimistically update the document status in the local store
    setState("documents", (list) =>
      list.map((d) => (d.id === docId ? { ...d, status: "pending" as const, chunkCount: 0 } : d)),
    );
    pollDocumentStatus(docId);
  };

  const searchKb = async (query: string, opts?: KbSearchOpts): Promise<void> => {
    const trimmed = query.trim();
    setSearchQuery(trimmed);
    if (!trimmed) {
      setSearchResults([]);
      return;
    }

    setIsSearching(true);
    try {
      const filter: Record<string, unknown> = {};
      if (opts?.docId) filter.doc_id = opts.docId;
      if (opts?.sourceType) filter.source_type = opts.sourceType;
      if (opts?.dateFrom != null) filter.created_at_gte = opts.dateFrom;
      if (opts?.dateTo != null) filter.created_at_lte = opts.dateTo;

      const result = await props.client.searchKb(props.workspaceId, {
        query: trimmed,
        limit: opts?.limit ?? 10,
        filter: Object.keys(filter).length > 0 ? filter : undefined,
      });
      setSearchResults(result.results ?? []);
    } catch {
      setSearchResults([]);
    } finally {
      setIsSearching(false);
    }
  };

  const value: KbContextValue = {
    get state() {
      return state;
    },
    searchResults,
    searchQuery,
    isSearching,
    loadDocuments,
    uploadFile,
    uploadText,
    uploadUrl,
    deleteDocument,
    reindexDocument,
    searchKb,
  };

  return <KbContext.Provider value={value}>{props.children}</KbContext.Provider>;
}

// ============================================================
// Hook
// ============================================================

export function useKb(): KbContextValue {
  const ctx = useContext(KbContext);
  if (!ctx) {
    throw new Error("useKb must be used inside a KbProvider");
  }
  return ctx;
}
