import {
  Show,
  createSignal,
} from "solid-js";
import { CheckCircle2, ChevronDown, ChevronRight, Loader2, MoreHorizontal, RefreshCw, Trash2, Eye } from "lucide-solid";
import type { KbChunk, KbDocument, KbDocumentStatus } from "../types";
import KbChunkViewer from "./kb-chunk-viewer";
import { useKb } from "../context/kb";
import type { OpenworkServerClient } from "../lib/openwork-server";

type KbDocumentRowProps = {
  document: KbDocument;
  client: OpenworkServerClient;
  workspaceId: string;
};

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatRelative(ts: number): string {
  const diff = Date.now() - ts;
  const m = Math.floor(diff / 60_000);
  const h = Math.floor(diff / 3_600_000);
  const d = Math.floor(diff / 86_400_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  if (h < 24) return `${h}h ago`;
  return `${d}d ago`;
}

const STATUS_STEPS: KbDocumentStatus[] = ["sanitizing", "chunking", "embedding"];

function StatusIndicator(props: { status: KbDocumentStatus }) {
  const isActive = (step: KbDocumentStatus) => props.status === step;
  const isPassed = (step: KbDocumentStatus) => {
    const idx = STATUS_STEPS.indexOf(step);
    const cur = STATUS_STEPS.indexOf(props.status);
    return cur > idx;
  };

  if (props.status === "ready") {
    return (
      <div class="flex items-center gap-1.5 text-xs text-green-9">
        <CheckCircle2 size={12} />
        <span>Ready</span>
      </div>
    );
  }

  if (props.status === "error") {
    return (
      <div class="flex items-center gap-1.5 text-xs text-red-9">
        <span class="w-2 h-2 rounded-full bg-red-9 shrink-0" />
        <span>Error</span>
      </div>
    );
  }

  if (props.status === "pending") {
    return (
      <div class="flex items-center gap-1.5 text-xs text-gray-9">
        <span class="w-2 h-2 rounded-full bg-gray-7 shrink-0" />
        <span>Pending</span>
      </div>
    );
  }

  // Processing: sanitizing / chunking / embedding
  return (
    <div class="flex items-center gap-1 flex-wrap">
      {STATUS_STEPS.map((step, idx) => {
        const active = isActive(step);
        const passed = isPassed(step);
        const label = step.charAt(0).toUpperCase() + step.slice(1);
        return (
          <>
            {idx > 0 && <span class="text-gray-7 text-xs">›</span>}
            <span
              class={`text-xs flex items-center gap-0.5 ${active ? "text-blue-9 font-medium" : passed ? "text-green-9 line-through" : "text-gray-7"}`}
            >
              {active && <Loader2 size={10} class="animate-spin shrink-0" />}
              {label}
            </span>
          </>
        );
      })}
    </div>
  );
}

export default function KbDocumentRow(props: KbDocumentRowProps) {
  const kb = useKb();
  const [expanded, setExpanded] = createSignal(false);
  const [piiExpanded, setPiiExpanded] = createSignal(false);
  const [chunksOpen, setChunksOpen] = createSignal(false);
  const [chunks, setChunks] = createSignal<KbChunk[]>([]);
  const [chunksLoading, setChunksLoading] = createSignal(false);
  const [menuOpen, setMenuOpen] = createSignal(false);
  const [deleteConfirm, setDeleteConfirm] = createSignal(false);

  const doc = () => props.document;
  const hasPii = () => (doc().piiReport?.total ?? 0) > 0;

  const toggleChunks = async () => {
    if (!chunksOpen()) {
      setChunksLoading(true);
      try {
        const result = await props.client.listKbChunks(props.workspaceId, doc().id);
        setChunks(result.chunks ?? []);
      } catch {
        setChunks([]);
      } finally {
        setChunksLoading(false);
      }
    }
    setChunksOpen((v) => !v);
  };

  const handleDelete = async () => {
    if (!deleteConfirm()) {
      setDeleteConfirm(true);
      setTimeout(() => setDeleteConfirm(false), 3000);
      return;
    }
    await kb.deleteDocument(doc().id);
  };

  const handleReindex = async () => {
    setMenuOpen(false);
    await kb.reindexDocument(doc().id);
  };

  const sourceTypeLabel = () => {
    const st = doc().sourceType;
    if (st === "agent-push") return "Agent";
    if (st === "url-fetch") return "URL";
    if (st === "paste") return "Paste";
    return "User";
  };

  const sourceBadgeClass = () => {
    const st = doc().sourceType;
    if (st === "agent-push") return "bg-purple-3 text-purple-9 border-purple-6";
    return "bg-blue-3 text-blue-9 border-blue-6";
  };

  return (
    <tr class="group">
      <td colspan={7} class="p-0">
        {/* Main row */}
        <div
          class="grid items-start gap-2 px-4 py-3 hover:bg-gray-2 cursor-pointer transition-colors"
          style={{ "grid-template-columns": "1fr auto auto auto auto auto auto" }}
          onClick={() => setExpanded((v) => !v)}
        >
          {/* Name + source badge */}
          <div class="flex items-start gap-2 min-w-0">
            {expanded() ? <ChevronDown size={14} class="mt-0.5 shrink-0 text-gray-9" /> : <ChevronRight size={14} class="mt-0.5 shrink-0 text-gray-9" />}
            <div class="min-w-0">
              <div class="text-sm font-medium text-gray-12 truncate">{doc().name}</div>
              <div class="flex items-center gap-1.5 mt-0.5 flex-wrap">
                <span class={`text-[10px] font-medium px-1.5 py-0.5 rounded border ${sourceBadgeClass()}`}>
                  {sourceTypeLabel()}
                </span>
                <Show when={doc().mimeType}>
                  <span class="text-[10px] text-gray-9 font-mono">{doc().mimeType}</span>
                </Show>
              </div>
            </div>
          </div>

          {/* Size */}
          <div class="text-xs text-gray-9 whitespace-nowrap pt-0.5">{formatBytes(doc().sizeBytes)}</div>

          {/* Chunks */}
          <div class="text-xs text-gray-9 whitespace-nowrap pt-0.5">{doc().chunkCount} chunks</div>

          {/* PII badge */}
          <div class="pt-0.5">
            <Show
              when={hasPii()}
              fallback={<span class="text-xs text-gray-7">—</span>}
            >
              <button
                type="button"
                class="text-[10px] font-medium px-1.5 py-0.5 rounded border bg-amber-3 text-amber-9 border-amber-6 hover:bg-amber-4 transition-colors whitespace-nowrap"
                onClick={(e) => { e.stopPropagation(); setPiiExpanded((v) => !v); }}
                title="View PII redaction report"
              >
                {doc().piiReport.total} PII redacted
              </button>
            </Show>
          </div>

          {/* Upload date */}
          <div class="text-xs text-gray-9 whitespace-nowrap pt-0.5">{formatRelative(doc().createdAt)}</div>

          {/* Status */}
          <div class="pt-0.5">
            <StatusIndicator status={doc().status} />
          </div>

          {/* Actions menu */}
          <div class="relative pt-0.5" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              class="opacity-0 group-hover:opacity-100 flex h-6 w-6 items-center justify-center rounded text-gray-9 hover:bg-gray-4 transition-all"
              onClick={() => setMenuOpen((v) => !v)}
            >
              <MoreHorizontal size={14} />
            </button>
            <Show when={menuOpen()}>
              <div class="absolute right-0 top-7 z-30 min-w-[140px] rounded-xl border border-gray-5 bg-gray-1 shadow-lg py-1">
                <button
                  type="button"
                  class="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-gray-12 hover:bg-gray-3"
                  onClick={() => { setMenuOpen(false); void toggleChunks(); }}
                >
                  <Eye size={12} />
                  View Chunks
                </button>
                <button
                  type="button"
                  class="flex w-full items-center gap-2 px-3 py-1.5 text-xs text-gray-12 hover:bg-gray-3"
                  onClick={handleReindex}
                >
                  <RefreshCw size={12} />
                  Re-index
                </button>
                <div class="my-1 border-t border-gray-5" />
                <button
                  type="button"
                  class={`flex w-full items-center gap-2 px-3 py-1.5 text-xs ${deleteConfirm() ? "text-red-9 font-medium" : "text-gray-12 hover:bg-gray-3"}`}
                  onClick={handleDelete}
                >
                  <Trash2 size={12} />
                  {deleteConfirm() ? "Click to confirm" : "Delete"}
                </button>
              </div>
            </Show>
          </div>
        </div>

        {/* PII report expansion */}
        <Show when={expanded() && piiExpanded() && hasPii()}>
          <div class="mx-4 mb-3 rounded-lg border border-amber-6 bg-amber-2 px-4 py-3">
            <p class="text-xs font-medium text-amber-11 mb-2">PII Redaction Report</p>
            <div class="flex flex-wrap gap-2">
              {Object.entries(doc().piiReport.byType ?? {}).map(([type, count]) => (
                <span class="text-[10px] font-mono bg-amber-3 text-amber-11 border border-amber-6 px-2 py-0.5 rounded">
                  {count} {type}
                </span>
              ))}
            </div>
            <p class="text-[10px] text-amber-9 mt-2">Actual values are never stored or shown.</p>
          </div>
        </Show>

        {/* Error message */}
        <Show when={expanded() && doc().status === "error" && doc().errorMessage}>
          <div class="mx-4 mb-3 rounded-lg border border-red-6 bg-red-2 px-4 py-3 text-xs text-red-11">
            {doc().errorMessage}
          </div>
        </Show>

        {/* Chunk viewer */}
        <Show when={chunksOpen()}>
          <div class="mx-4 mb-3">
            <Show when={chunksLoading()} fallback={<KbChunkViewer chunks={chunks()} />}>
              <div class="flex items-center gap-2 py-4 text-xs text-gray-9">
                <Loader2 size={13} class="animate-spin" />
                Loading chunks...
              </div>
            </Show>
          </div>
        </Show>
      </td>
    </tr>
  );
}
