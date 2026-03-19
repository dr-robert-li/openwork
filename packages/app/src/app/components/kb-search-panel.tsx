import { For, Show, createSignal } from "solid-js";
import { Search } from "lucide-solid";
import { useKb } from "../context/kb";
import type { KbDocument } from "../types";

type KbSearchPanelProps = {
  documents: KbDocument[];
};

const RESULT_LIMITS = [10, 20, 50] as const;
type ResultLimit = (typeof RESULT_LIMITS)[number];

export default function KbSearchPanel(props: KbSearchPanelProps) {
  const kb = useKb();

  const [query, setQuery] = createSignal("");
  const [filterDocId, setFilterDocId] = createSignal<string>("");
  const [filterSource, setFilterSource] = createSignal<"all" | "user" | "agent">("all");
  const [filterDateFrom, setFilterDateFrom] = createSignal("");
  const [filterDateTo, setFilterDateTo] = createSignal("");
  const [limit, setLimit] = createSignal<ResultLimit>(10);
  const [page, setPage] = createSignal(1);

  const pagedResults = () => {
    const all = kb.searchResults();
    return all.slice(0, limit() * page());
  };

  const hasMore = () => kb.searchResults().length > limit() * page();

  const doSearch = async () => {
    const q = query().trim();
    if (!q) return;

    setPage(1);

    const sourceType =
      filterSource() === "user"
        ? ("user-upload" as const)
        : filterSource() === "agent"
          ? ("agent-push" as const)
          : null;

    const dateFromMs = filterDateFrom()
      ? new Date(filterDateFrom()).getTime()
      : null;
    const dateToMs = filterDateTo()
      ? new Date(filterDateTo()).getTime() + 86_399_000 // end of day
      : null;

    await kb.searchKb(q, {
      limit: limit() * 3, // fetch more for pagination
      docId: filterDocId() || undefined,
      sourceType: sourceType ?? undefined,
      dateFrom: dateFromMs ?? undefined,
      dateTo: dateToMs ?? undefined,
    });
  };

  const handleKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Enter") void doSearch();
  };

  const docById = (id: string) =>
    props.documents.find((d) => d.id === id);

  return (
    <div class="flex flex-col h-full gap-3">
      {/* Search input */}
      <div class="relative">
        <Search size={14} class="absolute left-3 top-1/2 -translate-y-1/2 text-gray-9 pointer-events-none" />
        <input
          type="text"
          placeholder="Search knowledge base..."
          value={query()}
          onInput={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={handleKeyDown}
          class="w-full h-9 pl-9 pr-3 text-sm rounded-xl border border-gray-6 bg-gray-2 text-gray-12 placeholder:text-gray-9 focus:outline-none focus:ring-2 focus:ring-blue-8"
        />
      </div>

      {/* Filters row */}
      <div class="grid grid-cols-1 gap-2">
        {/* Filter by document */}
        <select
          class="h-8 px-2 text-xs rounded-lg border border-gray-6 bg-gray-2 text-gray-12 focus:outline-none focus:ring-2 focus:ring-blue-8"
          value={filterDocId()}
          onChange={(e) => setFilterDocId(e.currentTarget.value)}
        >
          <option value="">All documents</option>
          <For each={props.documents}>
            {(doc) => <option value={doc.id}>{doc.name}</option>}
          </For>
        </select>

        {/* Filter by source type */}
        <div class="flex gap-1">
          {(["all", "user", "agent"] as const).map((type) => (
            <button
              type="button"
              class={`flex-1 py-1 text-xs rounded-lg border transition-colors ${filterSource() === type ? "bg-blue-9 text-white border-blue-9" : "border-gray-6 text-gray-11 hover:bg-gray-3"}`}
              onClick={() => setFilterSource(type)}
            >
              {type === "all" ? "All" : type === "user" ? "User" : "Agent"}
            </button>
          ))}
        </div>

        {/* Date range */}
        <div class="flex gap-1.5 items-center">
          <input
            type="date"
            value={filterDateFrom()}
            onChange={(e) => setFilterDateFrom(e.currentTarget.value)}
            class="flex-1 h-8 px-2 text-xs rounded-lg border border-gray-6 bg-gray-2 text-gray-12 focus:outline-none focus:ring-2 focus:ring-blue-8"
            title="From date"
          />
          <span class="text-xs text-gray-9 shrink-0">–</span>
          <input
            type="date"
            value={filterDateTo()}
            onChange={(e) => setFilterDateTo(e.currentTarget.value)}
            class="flex-1 h-8 px-2 text-xs rounded-lg border border-gray-6 bg-gray-2 text-gray-12 focus:outline-none focus:ring-2 focus:ring-blue-8"
            title="To date"
          />
        </div>
      </div>

      {/* Result count + Search button row */}
      <div class="flex items-center gap-2">
        <select
          class="h-7 px-2 text-xs rounded-lg border border-gray-6 bg-gray-2 text-gray-12 focus:outline-none"
          value={limit()}
          onChange={(e) => setLimit(Number(e.currentTarget.value) as ResultLimit)}
        >
          {RESULT_LIMITS.map((n) => (
            <option value={n}>{n} results</option>
          ))}
        </select>
        <button
          type="button"
          disabled={kb.isSearching() || !query().trim()}
          class="flex-1 h-7 text-xs rounded-lg bg-blue-9 text-white hover:bg-blue-10 disabled:opacity-50 transition-colors"
          onClick={doSearch}
        >
          {kb.isSearching() ? "Searching..." : "Search"}
        </button>
      </div>

      {/* Results */}
      <div class="flex-1 overflow-y-auto space-y-2 min-h-0">
        <Show when={!kb.isSearching() && kb.searchResults().length === 0 && !kb.searchQuery()}>
          <div class="flex flex-col items-center justify-center gap-3 py-16 text-center">
            <Search size={32} class="text-gray-7" />
            <p class="text-sm text-gray-9">Search your knowledge base...</p>
            <p class="text-xs text-gray-8">Type a query and press Enter or click Search</p>
          </div>
        </Show>

        <Show when={!kb.isSearching() && kb.searchResults().length === 0 && kb.searchQuery()}>
          <div class="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <p class="text-sm text-gray-9">No results found</p>
            <p class="text-xs text-gray-8">Try different keywords or adjust filters</p>
          </div>
        </Show>

        <Show when={kb.isSearching()}>
          <div class="space-y-3">
            <For each={[1, 2, 3]}>
              {() => (
                <div class="rounded-xl border border-gray-5 p-4 space-y-2 animate-pulse">
                  <div class="h-3 bg-gray-4 rounded w-16" />
                  <div class="h-2.5 bg-gray-3 rounded w-full" />
                  <div class="h-2.5 bg-gray-3 rounded w-3/4" />
                </div>
              )}
            </For>
          </div>
        </Show>

        <Show when={!kb.isSearching() && pagedResults().length > 0}>
          <For each={pagedResults()}>
            {(result) => {
              const doc = docById(result.doc_id);
              const similarityPct = Math.round(result.similarityPct);

              return (
                <div class="rounded-xl border border-gray-5 bg-gray-1 p-4 space-y-2 hover:border-gray-7 transition-colors">
                  <div class="flex items-start justify-between gap-2">
                    <span
                      class={`text-sm font-bold tabular-nums shrink-0 ${similarityPct >= 80 ? "text-green-9" : similarityPct >= 50 ? "text-blue-9" : "text-gray-9"}`}
                    >
                      {similarityPct}% match
                    </span>
                    <Show when={doc}>
                      <span class="text-xs text-gray-9 truncate text-right min-w-0">{doc!.name}</span>
                    </Show>
                  </div>
                  <p class="text-xs text-gray-11 leading-relaxed line-clamp-4 font-mono whitespace-pre-wrap">
                    {result.text.slice(0, 250)}{result.text.length > 250 ? "..." : ""}
                  </p>
                </div>
              );
            }}
          </For>

          <Show when={hasMore()}>
            <button
              type="button"
              class="w-full py-2 text-xs text-blue-9 hover:underline"
              onClick={() => setPage((p) => p + 1)}
            >
              Load more results
            </button>
          </Show>
        </Show>
      </div>
    </div>
  );
}
