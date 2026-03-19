import {
  For,
  Show,
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
} from "solid-js";
import { Search } from "lucide-solid";
import type { McpDiscoveryEntry, McpStatusMap } from "../types";
import type { OpenworkServerClient } from "../lib/openwork-server";
import { fetchDiscoveryEntries } from "../lib/mcp-discovery";
import McpDiscoveryCard from "../components/mcp-discovery-card";
import ConfirmModal from "../components/confirm-modal";
import McpInstallModal from "../components/mcp-install-modal";
import McpUploadWizard from "../components/mcp-upload-wizard";

export type McpDiscoveryPageProps = {
  mcpStatuses: McpStatusMap;
  reloadMcpEngine: () => void;
  workspaceId: string | null;
  openworkServerClient: OpenworkServerClient | null;
};

type SourceFilter = "all" | "official" | "registry" | "user" | "agent";

function SkeletonCard() {
  return (
    <div class="rounded-lg border border-gray-6 bg-gray-2 p-4 animate-pulse">
      <div class="flex items-start gap-3">
        <div class="w-10 h-10 rounded-lg bg-gray-4 shrink-0" />
        <div class="flex-1 space-y-2">
          <div class="h-3 bg-gray-4 rounded w-2/3" />
          <div class="h-3 bg-gray-4 rounded w-full" />
          <div class="h-3 bg-gray-4 rounded w-4/5" />
        </div>
      </div>
      <div class="mt-3 h-7 bg-gray-4 rounded w-16" />
    </div>
  );
}

export default function McpDiscoveryPage(props: McpDiscoveryPageProps) {
  const [entries, setEntries] = createSignal<McpDiscoveryEntry[]>([]);
  const [search, setSearch] = createSignal("");
  const [sourceFilter, setSourceFilter] = createSignal<SourceFilter>("all");
  const [loading, setLoading] = createSignal(true);
  const [selectedEntry, setSelectedEntry] = createSignal<McpDiscoveryEntry | null>(null);
  const [removeTarget, setRemoveTarget] = createSignal<McpDiscoveryEntry | null>(null);
  const [uploadWizardOpen, setUploadWizardOpen] = createSignal(false);
  const [toast, setToast] = createSignal<string | null>(null);
  const [error, setError] = createSignal<string | null>(null);

  // Toast auto-dismiss
  createEffect(() => {
    const msg = toast();
    if (!msg) return;
    const id = setTimeout(() => setToast(null), 2400);
    onCleanup(() => clearTimeout(id));
  });

  // Debounce timer ref
  let searchDebounceTimer: ReturnType<typeof setTimeout> | undefined;

  const doFetch = async (searchVal: string, sourceVal: SourceFilter) => {
    const client = props.openworkServerClient;
    const workspaceId = props.workspaceId;
    if (!client || !workspaceId) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const params: { search?: string; source?: string } = {};
      if (searchVal.trim()) params.search = searchVal.trim();
      if (sourceVal !== "all") params.source = sourceVal;

      const items = await fetchDiscoveryEntries(client, workspaceId, params);
      setEntries(items);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load MCP servers.");
      setEntries([]);
    } finally {
      setLoading(false);
    }
  };

  // Initial fetch on mount / when workspaceId or client changes
  createEffect(() => {
    const client = props.openworkServerClient;
    const workspaceId = props.workspaceId;
    if (!client || !workspaceId) return;
    void doFetch(search(), sourceFilter());
  });

  const handleSearchInput = (val: string) => {
    setSearch(val);
    if (searchDebounceTimer) clearTimeout(searchDebounceTimer);
    searchDebounceTimer = setTimeout(() => {
      void doFetch(val, sourceFilter());
    }, 300);
  };

  const handleSourceChange = (val: SourceFilter) => {
    setSourceFilter(val);
    void doFetch(search(), val);
  };

  // Client-side filter memo for immediate UI feedback
  const filteredEntries = createMemo(() => {
    const all = entries();
    const src = sourceFilter();
    const q = search().trim().toLowerCase();

    return all.filter((e) => {
      if (src !== "all") {
        const matchSrc =
          src === "official"
            ? e.source === "curated"
            : src === "registry"
            ? e.source === "registry"
            : src === "user"
            ? e.source === "user"
            : e.source === "agent";
        if (!matchSrc) return false;
      }
      if (q) {
        const name = (e.title ?? e.name).toLowerCase();
        const desc = e.description.toLowerCase();
        if (!name.includes(q) && !desc.includes(q)) return false;
      }
      return true;
    });
  });

  const handleCardClick = (entry: McpDiscoveryEntry) => {
    setSelectedEntry(entry);
  };

  const handleInstallClick = (entry: McpDiscoveryEntry) => {
    setSelectedEntry(entry);
  };

  const handleInstalled = (entry: McpDiscoveryEntry) => {
    setEntries((prev) =>
      prev.map((e) =>
        e.id === entry.id ? { ...e, installedAs: entry.installedAs ?? entry.name } : e,
      ),
    );
    setToast(`Installed ${entry.title ?? entry.name}`);
    props.reloadMcpEngine();
  };

  const handleRemoveClick = (entry: McpDiscoveryEntry) => {
    setRemoveTarget(entry);
  };

  const handleConfirmRemove = async () => {
    const target = removeTarget();
    if (!target) return;
    const client = props.openworkServerClient;
    const workspaceId = props.workspaceId;
    if (!client || !workspaceId) return;

    try {
      const name = target.installedAs ?? target.name;
      await client.removeMcp(workspaceId, name);
      setEntries((prev) =>
        prev.map((e) =>
          e.id === target.id ? { ...e, installedAs: undefined, installStatus: undefined } : e,
        ),
      );
      setToast(`Removed ${target.title ?? target.name}`);
      props.reloadMcpEngine();
    } catch {
      setToast("Failed to remove server");
    } finally {
      setRemoveTarget(null);
    }
  };

  const handleWizardAdded = () => {
    setUploadWizardOpen(false);
    setToast("Server added");
    // Re-fetch to show new entry
    void doFetch(search(), sourceFilter());
    props.reloadMcpEngine();
  };

  const sourceOptions: Array<{ value: SourceFilter; label: string }> = [
    { value: "all", label: "All Sources" },
    { value: "official", label: "Official" },
    { value: "registry", label: "Registry" },
    { value: "user", label: "User" },
    { value: "agent", label: "Agent" },
  ];

  return (
    <section class="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 class="text-3xl font-bold text-gray-12">MCP Servers</h2>
          <p class="text-sm text-gray-11 mt-1">
            Browse and install MCP servers from the registry and curated sources.
          </p>
        </div>
        <button
          type="button"
          class="shrink-0 px-3 py-1.5 rounded-md text-xs font-medium border border-gray-6 bg-gray-3 text-gray-12 hover:bg-gray-4 transition-colors"
          onClick={() => setUploadWizardOpen(true)}
        >
          + Add Custom
        </button>
      </div>

      {/* Search + filter bar */}
      <div class="flex flex-col gap-2 sm:flex-row">
        <div class="relative flex-1">
          <Search size={14} class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-10 pointer-events-none" />
          <input
            type="text"
            placeholder="Search servers..."
            class="w-full pl-9 pr-4 py-2 text-sm bg-gray-2 border border-gray-6 rounded-lg text-gray-12 placeholder-gray-9 focus:outline-none focus:border-gray-8 focus:ring-1 focus:ring-gray-7"
            value={search()}
            onInput={(e) => handleSearchInput(e.currentTarget.value)}
          />
        </div>
        <select
          class="px-3 py-2 text-sm bg-gray-2 border border-gray-6 rounded-lg text-gray-12 focus:outline-none focus:border-gray-8"
          value={sourceFilter()}
          onChange={(e) => handleSourceChange(e.currentTarget.value as SourceFilter)}
        >
          <For each={sourceOptions}>
            {(opt) => <option value={opt.value}>{opt.label}</option>}
          </For>
        </select>
      </div>

      {/* Error state */}
      <Show when={error()}>
        <div class="rounded-lg bg-red-2 border border-red-6 px-4 py-3 text-sm text-red-11">
          {error()}
        </div>
      </Show>

      {/* Loading skeleton */}
      <Show when={loading()}>
        <div class="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <For each={Array(8).fill(0)}>
            {() => <SkeletonCard />}
          </For>
        </div>
      </Show>

      {/* Card grid */}
      <Show when={!loading()}>
        <Show
          when={filteredEntries().length > 0}
          fallback={
            <div class="rounded-xl border border-dashed border-gray-6 px-5 py-16 text-center">
              <div class="text-sm font-medium text-gray-11">No servers found</div>
              <div class="text-xs text-gray-10 mt-1">
                Try a different search term or source filter.
              </div>
            </div>
          }
        >
          <div class="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            <For each={filteredEntries()}>
              {(entry) => (
                <McpDiscoveryCard
                  entry={entry}
                  mcpStatuses={props.mcpStatuses}
                  onCardClick={handleCardClick}
                  onInstallClick={handleInstallClick}
                  onRemoveClick={handleRemoveClick}
                />
              )}
            </For>
          </div>
        </Show>
      </Show>

      {/* Install modal */}
      <Show when={selectedEntry()}>
        {(entry) => (
          <McpInstallModal
            entry={entry()}
            open={true}
            onClose={() => setSelectedEntry(null)}
            onInstalled={handleInstalled}
            workspaceId={props.workspaceId ?? ""}
            openworkServerClient={props.openworkServerClient}
          />
        )}
      </Show>

      {/* Remove confirm */}
      <Show when={removeTarget()}>
        {(target) => (
          <ConfirmModal
            open={true}
            title="Remove server"
            message={`Remove ${target().title ?? target().name}? This will disconnect the server.`}
            confirmLabel="Remove"
            cancelLabel="Cancel"
            variant="danger"
            onConfirm={() => { void handleConfirmRemove(); }}
            onCancel={() => setRemoveTarget(null)}
          />
        )}
      </Show>

      {/* Upload wizard */}
      <Show when={uploadWizardOpen()}>
        <McpUploadWizard
          open={true}
          onClose={() => setUploadWizardOpen(false)}
          onAdded={handleWizardAdded}
          workspaceId={props.workspaceId ?? ""}
          openworkServerClient={props.openworkServerClient}
        />
      </Show>

      {/* Toast */}
      <Show when={toast()}>
        <div class="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 bg-gray-12 text-gray-1 text-sm rounded-lg shadow-lg pointer-events-none animate-in fade-in slide-in-from-bottom-2 duration-200">
          {toast()}
        </div>
      </Show>
    </section>
  );
}
