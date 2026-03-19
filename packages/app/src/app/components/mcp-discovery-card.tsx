import { For, Show, createSignal } from "solid-js";
import { MoreHorizontal, Server } from "lucide-solid";
import type { McpDiscoveryEntry, McpStatusMap } from "../types";
import McpTrustBadge from "./mcp-trust-badge";

export type McpDiscoveryCardProps = {
  entry: McpDiscoveryEntry;
  mcpStatuses: McpStatusMap;
  onCardClick: (entry: McpDiscoveryEntry) => void;
  onInstallClick: (entry: McpDiscoveryEntry) => void;
  onRemoveClick: (entry: McpDiscoveryEntry) => void;
};

type CardMcpStatus = "connected" | "needs_auth" | "needs_client_registration" | "failed" | "disabled" | "disconnected";

function statusDotClass(status: CardMcpStatus): string {
  switch (status) {
    case "connected": return "bg-green-9";
    case "needs_auth":
    case "needs_client_registration": return "bg-amber-9";
    case "disabled": return "bg-gray-8";
    case "disconnected": return "bg-gray-7";
    default: return "bg-red-9";
  }
}

function friendlyStatusText(status: CardMcpStatus): string {
  switch (status) {
    case "connected": return "Ready";
    case "needs_auth":
    case "needs_client_registration": return "Sign in needed";
    case "disabled": return "Paused";
    case "disconnected": return "Offline";
    default: return "Issue";
  }
}

export default function McpDiscoveryCard(props: McpDiscoveryCardProps) {
  const [menuOpen, setMenuOpen] = createSignal(false);

  const resolvedStatus = (): CardMcpStatus | null => {
    const installedAs = props.entry.installedAs;
    if (!installedAs) return null;
    const statusEntry = props.mcpStatuses[installedAs];
    if (!statusEntry) return "disconnected";
    return statusEntry.status as CardMcpStatus;
  };

  const isInstalled = () => !!props.entry.installedAs;

  const handleMenuToggle = (e: MouseEvent) => {
    e.stopPropagation();
    setMenuOpen(!menuOpen());
  };

  const handleRemove = (e: MouseEvent) => {
    e.stopPropagation();
    setMenuOpen(false);
    props.onRemoveClick(props.entry);
  };

  const handleInstall = (e: MouseEvent) => {
    e.stopPropagation();
    props.onInstallClick(props.entry);
  };

  return (
    <div
      class="relative rounded-lg border border-gray-6 bg-gray-2 p-4 hover:border-gray-8 transition-colors cursor-pointer"
      onClick={() => props.onCardClick(props.entry)}
    >
      {/* Trust badge — top right */}
      <div class="absolute top-3 right-3">
        <McpTrustBadge tier={props.entry.trustTier} />
      </div>

      {/* Icon + info */}
      <div class="flex items-start gap-3 pr-16">
        <div class="w-10 h-10 rounded-lg border border-gray-6 bg-gray-3 flex items-center justify-center shrink-0 overflow-hidden">
          <Show
            when={props.entry.iconUrl}
            fallback={<Server size={20} class="text-gray-10" />}
          >
            <img
              src={props.entry.iconUrl}
              alt=""
              class="w-full h-full object-cover"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
            />
          </Show>
        </div>

        <div class="min-w-0 flex-1">
          <div class="text-sm font-medium text-gray-12 truncate">
            {props.entry.title ?? props.entry.name}
          </div>
          <p class="text-xs text-gray-11 mt-0.5 line-clamp-2">
            {props.entry.description}
          </p>

          {/* Tags */}
          <Show when={props.entry.tags && props.entry.tags.length > 0}>
            <div class="flex flex-wrap gap-1 mt-1.5">
              <For each={props.entry.tags?.slice(0, 3)}>
                {(tag) => (
                  <span class="text-[10px] bg-gray-3 text-gray-10 rounded px-1.5 py-0.5">
                    {tag}
                  </span>
                )}
              </For>
            </div>
          </Show>
        </div>
      </div>

      {/* Bottom row */}
      <div class="mt-3 flex items-center justify-between">
        <Show
          when={isInstalled()}
          fallback={
            <button
              type="button"
              class="px-3 py-1.5 rounded-md text-xs font-medium bg-blue-9 text-white hover:bg-blue-10 transition-colors"
              onClick={handleInstall}
            >
              Install
            </button>
          }
        >
          {/* Installed state: status dot + friendly text + three-dot menu */}
          <div class="flex items-center gap-2">
            <div
              class={`w-2 h-2 rounded-full shrink-0 ${statusDotClass(resolvedStatus() ?? "disconnected")}`}
            />
            <span class="text-[11px] text-gray-11">
              {friendlyStatusText(resolvedStatus() ?? "disconnected")}
            </span>
          </div>

          {/* Three-dot menu */}
          <div class="relative">
            <button
              type="button"
              class="p-1 rounded-md text-gray-10 hover:text-gray-12 hover:bg-gray-4 transition-colors"
              onClick={handleMenuToggle}
              title="More options"
            >
              <MoreHorizontal size={14} />
            </button>

            <Show when={menuOpen()}>
              {/* Backdrop */}
              <div
                class="fixed inset-0 z-10"
                onClick={(e) => { e.stopPropagation(); setMenuOpen(false); }}
              />
              <div class="absolute right-0 bottom-6 z-20 bg-gray-2 border border-gray-6 rounded-lg shadow-lg py-1 min-w-[120px]">
                <button
                  type="button"
                  class="w-full text-left px-3 py-1.5 text-xs text-red-11 hover:bg-red-2 transition-colors"
                  onClick={handleRemove}
                >
                  Remove
                </button>
              </div>
            </Show>
          </div>
        </Show>
      </div>
    </div>
  );
}
