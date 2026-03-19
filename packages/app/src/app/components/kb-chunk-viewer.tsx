import { For, Show, createSignal } from "solid-js";
import type { KbChunk } from "../types";

// PII label patterns as emitted by @redactpii/node
const PII_LABEL_PATTERN = /(\[REDACTED:([A-Z_]+)\])/g;

function highlightRedactions(text: string): string {
  // Escape HTML first, then wrap [REDACTED:*] spans
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(
      /\[REDACTED:([A-Z_]+)\]/g,
      '<span class="bg-amber-200 dark:bg-amber-800 rounded px-1 text-xs font-mono">[REDACTED:$1]</span>',
    );
}

type KbChunkViewerProps = {
  chunks: KbChunk[];
};

export default function KbChunkViewer(props: KbChunkViewerProps) {
  const [expandedChunks, setExpandedChunks] = createSignal<Set<string>>(new Set());

  const toggleChunk = (id: string) => {
    setExpandedChunks((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  };

  const PREVIEW_LEN = 200;

  return (
    <div class="max-h-[400px] overflow-y-auto rounded-lg border border-gray-5 bg-gray-1 divide-y divide-gray-4">
      <Show when={props.chunks.length === 0}>
        <div class="px-4 py-6 text-sm text-gray-9 text-center">No chunks found</div>
      </Show>
      <For each={props.chunks}>
        {(chunk) => {
          const isExpanded = () => expandedChunks().has(chunk.id);
          const hasMore = chunk.text.length > PREVIEW_LEN;
          const preview = chunk.text.slice(0, PREVIEW_LEN);

          return (
            <div class="px-4 py-3 space-y-1.5">
              <div class="flex items-center gap-2">
                <span class="text-xs font-mono text-gray-9 bg-gray-3 px-1.5 py-0.5 rounded">
                  #{chunk.chunk_index + 1}
                </span>
                <span class="text-xs text-gray-9 capitalize">{chunk.source_type?.replace(/-/g, " ")}</span>
              </div>
              <div
                class="text-sm text-gray-12 leading-relaxed font-mono whitespace-pre-wrap break-words"
                // eslint-disable-next-line solid/no-innerhtml
                innerHTML={highlightRedactions(isExpanded() ? chunk.text : preview + (hasMore && !isExpanded() ? "..." : ""))}
              />
              <Show when={hasMore}>
                <button
                  type="button"
                  class="text-xs text-blue-9 hover:underline focus:outline-none"
                  onClick={() => toggleChunk(chunk.id)}
                >
                  {isExpanded() ? "Show less" : "Show more"}
                </button>
              </Show>
            </div>
          );
        }}
      </For>
    </div>
  );
}
