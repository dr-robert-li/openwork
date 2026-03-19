import {
  For,
  Show,
  createEffect,
  createSignal,
} from "solid-js";
import { AlertTriangle, Eye, EyeOff, ExternalLink, Loader2, X } from "lucide-solid";
import type { McpDiscoveryEntry } from "../types";
import type { OpenworkServerClient } from "../lib/openwork-server";
import { listToolsForServer } from "../lib/mcp-discovery";
import McpTrustBadge from "./mcp-trust-badge";
import Button from "./button";

export type McpInstallModalProps = {
  entry: McpDiscoveryEntry | null;
  open: boolean;
  onClose: () => void;
  onInstalled: (entry: McpDiscoveryEntry) => void;
  workspaceId: string;
  openworkServerClient: OpenworkServerClient | null;
};

type SecretFieldState = {
  name: string;
  description: string;
  value: string;
  reveal: boolean;
};

export default function McpInstallModal(props: McpInstallModalProps) {
  const [installing, setInstalling] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);
  const [tools, setTools] = createSignal<Array<{ name: string; description: string }> | null>(null);
  const [toolsLoading, setToolsLoading] = createSignal(false);
  const [secretFields, setSecretFields] = createSignal<SecretFieldState[]>([]);

  // Load tools and initialize secret fields when entry changes
  createEffect(() => {
    const entry = props.entry;
    if (!entry || !props.open) return;

    // Initialize secret fields
    const secrets = (entry.requiredHeaders ?? [])
      .filter((h) => h.isSecret)
      .map((h): SecretFieldState => ({
        name: h.name,
        description: h.description,
        value: "",
        reveal: false,
      }));
    setSecretFields(secrets);
    setError(null);

    // If tools already populated, use them
    if (entry.tools && entry.tools.length > 0) {
      setTools(entry.tools);
      return;
    }

    // For remote servers without tools, try to fetch them
    if ((entry.transportType === "remote" || entry.transportType === "both") && entry.remoteUrl) {
      setToolsLoading(true);
      setTools(null);
      void (async () => {
        try {
          const result = await listToolsForServer(entry);
          setTools(result);
        } finally {
          setToolsLoading(false);
        }
      })();
    } else {
      setTools(null);
    }
  });

  const updateSecretValue = (index: number, value: string) => {
    setSecretFields((prev) => prev.map((f, i) => (i === index ? { ...f, value } : f)));
  };

  const toggleReveal = (index: number) => {
    setSecretFields((prev) => prev.map((f, i) => (i === index ? { ...f, reveal: !f.reveal } : f)));
  };

  const isOauthServer = () => {
    // Detect OAuth from existing curated entries pattern
    const entry = props.entry;
    if (!entry) return false;
    return entry.requiresAuth && (!entry.requiredHeaders || entry.requiredHeaders.length === 0);
  };

  const handleInstall = async () => {
    const entry = props.entry;
    const client = props.openworkServerClient;
    if (!entry || !client || installing()) return;

    setInstalling(true);
    setError(null);

    try {
      const secrets = secretFields();

      // Build headers/env map with secret refs or plain values
      const headersMap: Record<string, string> = {};

      // Save secrets to vault and wire $SECRET refs
      for (const field of secrets) {
        if (!field.value.trim()) continue;
        const secretKey = `${entry.name}_${field.name}`.replace(/[^a-zA-Z0-9_]/g, "_").toUpperCase();
        try {
          await client.createSecret(props.workspaceId, {
            keyName: secretKey,
            value: field.value,
            mcpServerName: entry.name,
          });
          headersMap[field.name] = `$SECRET:${secretKey}`;
        } catch {
          // Fall back to plain value if vault save fails
          headersMap[field.name] = field.value;
        }
      }

      // Build MCP config
      let config: Record<string, unknown>;
      if (entry.transportType === "local" || (entry.transportType === "both" && entry.localCommand)) {
        config = {
          type: "local",
          command: entry.localCommand,
          ...(Object.keys(headersMap).length > 0 ? { env: headersMap } : {}),
        };
      } else {
        config = {
          type: "remote",
          url: entry.remoteUrl,
          ...(Object.keys(headersMap).length > 0 ? { headers: headersMap } : {}),
        };
      }

      await client.addMcp(props.workspaceId, { name: entry.name, config });

      const installedEntry: McpDiscoveryEntry = { ...entry, installedAs: entry.name };
      props.onInstalled(installedEntry);
      props.onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to install server. Please try again.");
    } finally {
      setInstalling(false);
    }
  };

  const showWarning = () => {
    const entry = props.entry;
    if (!entry) return false;
    return entry.trustTier !== "official";
  };

  const transportLabel = () => {
    const t = props.entry?.transportType;
    if (t === "remote") return "Remote";
    if (t === "local") return "Local (npx)";
    if (t === "both") return "Remote + Local";
    return "";
  };

  return (
    <Show when={props.open && props.entry}>
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <div
          class="absolute inset-0 bg-gray-1/70 backdrop-blur-sm"
          onClick={props.onClose}
        />

        <div class="relative w-full max-w-2xl bg-gray-2 border border-gray-6 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
          {/* Header */}
          <div class="flex items-start justify-between px-6 py-4 border-b border-gray-6 shrink-0">
            <div class="flex items-start gap-3 min-w-0">
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <h2 class="text-lg font-semibold text-gray-12 truncate">
                    {props.entry?.title ?? props.entry?.name}
                  </h2>
                  <Show when={props.entry}>
                    {(entry) => <McpTrustBadge tier={entry().trustTier} />}
                  </Show>
                  <Show when={props.entry?.version}>
                    <span class="text-xs text-gray-10">v{props.entry?.version}</span>
                  </Show>
                </div>
                <div class="flex items-center gap-3 mt-1 text-xs text-gray-10">
                  <span>{transportLabel()}</span>
                  <Show when={props.entry?.repositoryUrl}>
                    <a
                      href={props.entry?.repositoryUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex items-center gap-1 hover:text-gray-12 transition-colors"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Repository <ExternalLink size={10} />
                    </a>
                  </Show>
                  <Show when={props.entry?.websiteUrl}>
                    <a
                      href={props.entry?.websiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex items-center gap-1 hover:text-gray-12 transition-colors"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Website <ExternalLink size={10} />
                    </a>
                  </Show>
                </div>
              </div>
            </div>
            <button
              type="button"
              class="p-2 text-gray-10 hover:text-gray-12 hover:bg-gray-4 rounded-lg transition-colors shrink-0"
              onClick={props.onClose}
            >
              <X size={18} />
            </button>
          </div>

          {/* Scrollable content */}
          <div class="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            {/* Warning banner */}
            <Show when={showWarning()}>
              <div class="flex items-start gap-3 bg-amber-2 border border-amber-6 rounded-lg px-4 py-3">
                <AlertTriangle size={16} class="text-amber-11 shrink-0 mt-0.5" />
                <p class="text-xs text-amber-11">
                  This server is unverified. Review tool descriptions carefully before installing.
                </p>
              </div>
            </Show>

            {/* Description */}
            <div>
              <div class="text-xs font-medium text-gray-10 uppercase tracking-wider mb-1.5">
                Description
              </div>
              <p class="text-sm text-gray-12">{props.entry?.description}</p>
            </div>

            {/* Tools list — critical anti-poisoning section */}
            <div>
              <div class="text-xs font-medium text-gray-10 uppercase tracking-wider mb-1.5">
                Tools
                <Show when={tools() && tools()!.length > 0}>
                  <span class="ml-1 text-gray-9">({tools()!.length})</span>
                </Show>
              </div>

              <Show when={toolsLoading()}>
                <div class="flex items-center gap-2 text-xs text-gray-10 py-2">
                  <Loader2 size={12} class="animate-spin" />
                  Loading tools...
                </div>
              </Show>

              <Show when={!toolsLoading()}>
                <Show
                  when={tools() && tools()!.length > 0}
                  fallback={
                    <Show
                      when={props.entry?.transportType === "local" && props.entry?.requiresAuth}
                      fallback={
                        <div class="text-xs text-gray-10 py-2">
                          Could not load tools — server may require credentials.
                        </div>
                      }
                    >
                      <div class="text-xs text-gray-10 py-2">
                        Tool details available after credentials are entered.
                      </div>
                    </Show>
                  }
                >
                  {/* NO line-clamp here — full descriptions required (anti-poisoning MCP-07) */}
                  <div class="max-h-60 overflow-y-auto space-y-2 rounded-lg border border-gray-6 bg-gray-1 p-3">
                    <For each={tools()!}>
                      {(tool) => (
                        <div class="text-xs">
                          <div class="font-medium text-gray-12">{tool.name}</div>
                          <div class="text-gray-11 mt-0.5">{tool.description}</div>
                        </div>
                      )}
                    </For>
                  </div>
                </Show>
              </Show>
            </div>

            {/* Secret fields */}
            <Show when={secretFields().length > 0}>
              <div>
                <div class="text-xs font-medium text-gray-10 uppercase tracking-wider mb-2">
                  Credentials
                </div>
                <div class="space-y-3">
                  <For each={secretFields()}>
                    {(field, index) => (
                      <div>
                        <label class="block text-xs font-medium text-gray-11 mb-1">
                          {field.name}
                        </label>
                        <div class="relative">
                          <input
                            type={field.reveal ? "text" : "password"}
                            class="w-full pr-9 px-3 py-2 text-sm bg-gray-1 border border-gray-6 rounded-lg text-gray-12 placeholder-gray-9 focus:outline-none focus:border-gray-8"
                            placeholder={`Enter ${field.name}`}
                            value={field.value}
                            onInput={(e) => updateSecretValue(index(), e.currentTarget.value)}
                          />
                          <button
                            type="button"
                            class="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-9 hover:text-gray-12"
                            onClick={() => toggleReveal(index())}
                          >
                            <Show when={field.reveal} fallback={<Eye size={14} />}>
                              <EyeOff size={14} />
                            </Show>
                          </button>
                        </div>
                        <p class="mt-0.5 text-[11px] text-gray-10">{field.description}</p>
                      </div>
                    )}
                  </For>
                </div>
              </div>
            </Show>

            {/* OAuth notice */}
            <Show when={isOauthServer()}>
              <div class="text-xs text-gray-11 bg-gray-3 rounded-lg px-3 py-2">
                This server uses OAuth. You'll be redirected to authorize after install.
              </div>
            </Show>

            {/* Error */}
            <Show when={error()}>
              <div class="rounded-lg bg-red-2 border border-red-6 px-3 py-2 text-xs text-red-11">
                {error()}
              </div>
            </Show>
          </div>

          {/* Footer */}
          <div class="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-6 bg-gray-2/80 shrink-0">
            <Button variant="ghost" onClick={props.onClose} disabled={installing()}>
              Cancel
            </Button>
            <Button
              variant="primary"
              onClick={() => { void handleInstall(); }}
              disabled={installing()}
            >
              <Show when={installing()} fallback="Install">
                <Loader2 size={14} class="animate-spin" />
                Installing...
              </Show>
            </Button>
          </div>
        </div>
      </div>
    </Show>
  );
}
