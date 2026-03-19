import {
  For,
  Show,
  createMemo,
  createSignal,
  onMount,
  onCleanup,
} from "solid-js";
import { Database } from "lucide-solid";
import type { Language } from "../../i18n";
import { t } from "../../i18n";
import type { OpenworkServerClient } from "../lib/openwork-server";
import type { KbDocument } from "../types";
import { KbProvider, useKb } from "../context/kb";
import KbUploadZone from "../components/kb-upload-zone";
import KbDocumentRow from "../components/kb-document-row";
import KbSearchPanel from "../components/kb-search-panel";

// ============================================================
// Types
// ============================================================

type KbPageProps = {
  openworkServerClient: OpenworkServerClient;
  openworkServerWorkspaceId: string;
  userScope: string;
  language: Language;
};

type SortCol = "name" | "sizeBytes" | "chunkCount" | "piiTotal" | "createdAt" | "status";
type SortDir = "asc" | "desc";

const LS_SPLIT_KEY = "kb-panel-split";
const MIN_PANEL_PX = 280;

// ============================================================
// Inner page (wrapped by KbProvider)
// ============================================================

function KnowledgeBasePageInner(props: KbPageProps) {
  const kb = useKb();
  const tr = (key: string) => t(key, props.language);

  const [sortCol, setSortCol] = createSignal<SortCol>("createdAt");
  const [sortDir, setSortDir] = createSignal<SortDir>("desc");

  // Resizable divider state
  const [splitPct, setSplitPct] = createSignal(50);
  let containerRef: HTMLDivElement | undefined;
  let dragging = false;

  onMount(() => {
    kb.loadDocuments();

    // Restore split from localStorage
    try {
      const stored = localStorage.getItem(LS_SPLIT_KEY);
      if (stored) {
        const pct = parseFloat(stored);
        if (!isNaN(pct)) setSplitPct(clampSplitPct(pct));
      }
    } catch {
      // ignore
    }
  });

  const clampSplitPct = (pct: number) => {
    if (!containerRef) return Math.max(20, Math.min(80, pct));
    const w = containerRef.offsetWidth;
    const minPct = (MIN_PANEL_PX / w) * 100;
    const maxPct = 100 - minPct;
    return Math.max(minPct, Math.min(maxPct, pct));
  };

  const onDividerPointerDown = (e: PointerEvent) => {
    dragging = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const onDividerPointerMove = (e: PointerEvent) => {
    if (!dragging || !containerRef) return;
    const rect = containerRef.getBoundingClientRect();
    const rawPct = ((e.clientX - rect.left) / rect.width) * 100;
    const clamped = clampSplitPct(rawPct);
    setSplitPct(clamped);
  };

  const onDividerPointerUp = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    try {
      localStorage.setItem(LS_SPLIT_KEY, String(splitPct()));
    } catch {
      // ignore
    }
  };

  onCleanup(() => {
    dragging = false;
  });

  // Sorting
  const toggleSort = (col: SortCol) => {
    if (sortCol() === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir("desc");
    }
  };

  const sortedDocs = createMemo<KbDocument[]>(() => {
    const docs = [...kb.state.documents];
    const col = sortCol();
    const dir = sortDir();
    docs.sort((a, b) => {
      let v = 0;
      if (col === "name") v = a.name.localeCompare(b.name);
      else if (col === "sizeBytes") v = a.sizeBytes - b.sizeBytes;
      else if (col === "chunkCount") v = a.chunkCount - b.chunkCount;
      else if (col === "piiTotal") v = (a.piiReport?.total ?? 0) - (b.piiReport?.total ?? 0);
      else if (col === "createdAt") v = a.createdAt - b.createdAt;
      else if (col === "status") v = a.status.localeCompare(b.status);
      return dir === "asc" ? v : -v;
    });
    return docs;
  });

  const SortHeader = (headerProps: { col: SortCol; label: string; class?: string }) => (
    <th
      class={`px-3 py-2 text-left text-xs font-medium text-gray-9 cursor-pointer hover:text-gray-12 select-none whitespace-nowrap ${headerProps.class ?? ""}`}
      onClick={() => toggleSort(headerProps.col)}
    >
      <span class="flex items-center gap-1">
        {headerProps.label}
        <Show when={sortCol() === headerProps.col}>
          <span class="text-[9px]">{sortDir() === "asc" ? "▲" : "▼"}</span>
        </Show>
      </span>
    </th>
  );

  return (
    <div
      ref={containerRef}
      class="flex h-full overflow-hidden select-none"
    >
      {/* Left panel: document management */}
      <div
        class="flex flex-col h-full overflow-hidden"
        style={{ width: `${splitPct()}%`, "min-width": `${MIN_PANEL_PX}px` }}
      >
        <div class="flex-1 flex flex-col overflow-hidden p-4 gap-4">
          {/* Upload zone */}
          <KbUploadZone onUploaded={() => kb.loadDocuments()} />

          {/* Documents table */}
          <div class="flex-1 overflow-auto rounded-xl border border-gray-5 bg-gray-1">
            <Show when={kb.state.loading && kb.state.documents.length === 0}>
              <div class="flex items-center justify-center py-16 text-sm text-gray-9">
                Loading documents...
              </div>
            </Show>

            <Show when={kb.state.error}>
              <div class="px-4 py-4 text-sm text-red-9">{kb.state.error}</div>
            </Show>

            <Show when={!kb.state.loading && kb.state.documents.length === 0 && !kb.state.error}>
              <div class="flex flex-col items-center justify-center gap-3 py-16 text-center">
                <Database size={32} class="text-gray-7" />
                <p class="text-sm text-gray-9">No documents yet</p>
                <p class="text-xs text-gray-8">Upload a PDF, Markdown, or text file to get started</p>
              </div>
            </Show>

            <Show when={kb.state.documents.length > 0}>
              <table class="w-full text-sm">
                <thead class="sticky top-0 bg-gray-2 border-b border-gray-5 z-10">
                  <tr>
                    <SortHeader col="name" label="Name" />
                    <SortHeader col="sizeBytes" label="Size" />
                    <SortHeader col="chunkCount" label="Chunks" />
                    <SortHeader col="piiTotal" label="PII" />
                    <SortHeader col="createdAt" label="Uploaded" />
                    <SortHeader col="status" label="Status" />
                    <th class="px-3 py-2 w-8" />
                  </tr>
                </thead>
                <tbody>
                  <For each={sortedDocs()}>
                    {(doc) => (
                      <KbDocumentRow
                        document={doc}
                        client={props.openworkServerClient}
                        workspaceId={props.openworkServerWorkspaceId}
                      />
                    )}
                  </For>
                </tbody>
              </table>
            </Show>
          </div>
        </div>
      </div>

      {/* Resizable divider */}
      <div
        class="w-1 cursor-col-resize bg-gray-5 hover:bg-blue-8 transition-colors shrink-0 self-stretch"
        onPointerDown={onDividerPointerDown}
        onPointerMove={onDividerPointerMove}
        onPointerUp={onDividerPointerUp}
        role="separator"
        aria-label="Resize panels"
      />

      {/* Right panel: search */}
      <div
        class="flex flex-col h-full overflow-hidden"
        style={{ width: `${100 - splitPct()}%`, "min-width": `${MIN_PANEL_PX}px` }}
      >
        <div class="flex-1 overflow-hidden p-4">
          <KbSearchPanel documents={kb.state.documents} />
        </div>
      </div>
    </div>
  );
}

// ============================================================
// Exported page (provides KbProvider)
// ============================================================

export default function KnowledgeBasePage(props: KbPageProps) {
  return (
    <KbProvider
      workspaceId={props.openworkServerWorkspaceId}
      client={props.openworkServerClient}
    >
      <KnowledgeBasePageInner {...props} />
    </KbProvider>
  );
}
