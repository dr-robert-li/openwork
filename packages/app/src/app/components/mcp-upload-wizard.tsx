import {
  For,
  Show,
  createSignal,
} from "solid-js";
import { Loader2, X } from "lucide-solid";
import type { McpDiscoveryEntry } from "../types";
import type { OpenworkServerClient } from "../lib/openwork-server";
import { listToolsForServer } from "../lib/mcp-discovery";
import Button from "./button";

export type McpUploadWizardProps = {
  open: boolean;
  onClose: () => void;
  onAdded: (entry: McpDiscoveryEntry) => void;
  workspaceId: string;
  openworkServerClient: OpenworkServerClient | null;
};

type WizardMode = "quick" | "import" | "wizard";
type WizardStep = 1 | 2 | 3;

function makeStubEntry(
  name: string,
  type: "remote" | "local",
  urlOrCommand: string,
  tools: Array<{ name: string; description: string }> | null,
): McpDiscoveryEntry {
  return {
    id: `user-${name}-${Date.now()}`,
    name,
    description: `Custom ${type === "remote" ? "remote" : "local"} MCP server`,
    trustTier: "user",
    source: "user",
    transportType: type,
    remoteUrl: type === "remote" ? urlOrCommand : undefined,
    localCommand: type === "local" ? urlOrCommand.split(/\s+/) : undefined,
    requiresAuth: false,
    tools: tools ?? undefined,
    installedAs: name,
  };
}

export default function McpUploadWizard(props: McpUploadWizardProps) {
  const [mode, setMode] = createSignal<WizardMode>("quick");

  // Quick add state
  const [quickInput, setQuickInput] = createSignal("");
  const [quickTesting, setQuickTesting] = createSignal(false);
  const [quickTools, setQuickTools] = createSignal<Array<{ name: string; description: string }> | null>(null);
  const [quickError, setQuickError] = createSignal<string | null>(null);
  const [quickName, setQuickName] = createSignal("");

  // Import state
  const [importText, setImportText] = createSignal("");
  const [importError, setImportError] = createSignal<string | null>(null);
  const [importParsed, setImportParsed] = createSignal<Array<{ name: string; url?: string; command?: string[] }>>([]);

  // Step wizard state
  const [wizardStep, setWizardStep] = createSignal<WizardStep>(1);
  const [wizardType, setWizardType] = createSignal<"remote" | "local">("remote");
  const [wizardUrl, setWizardUrl] = createSignal("");
  const [wizardCommand, setWizardCommand] = createSignal("");
  const [wizardName, setWizardName] = createSignal("");
  const [wizardHeaders, setWizardHeaders] = createSignal<Array<{ name: string; value: string }>>([]);
  const [wizardTesting, setWizardTesting] = createSignal(false);
  const [wizardTools, setWizardTools] = createSignal<Array<{ name: string; description: string }> | null>(null);
  const [wizardError, setWizardError] = createSignal<string | null>(null);

  // Adding state
  const [adding, setAdding] = createSignal(false);
  const [addError, setAddError] = createSignal<string | null>(null);

  const resetAll = () => {
    setMode("quick");
    setQuickInput(""); setQuickTesting(false); setQuickTools(null); setQuickError(null); setQuickName("");
    setImportText(""); setImportError(null); setImportParsed([]);
    setWizardStep(1); setWizardType("remote"); setWizardUrl(""); setWizardCommand("");
    setWizardName(""); setWizardHeaders([]); setWizardTesting(false); setWizardTools(null); setWizardError(null);
    setAdding(false); setAddError(null);
  };

  const handleClose = () => {
    resetAll();
    props.onClose();
  };

  // ─── Quick Add ────────────────────────────────────────────────

  const detectQuickType = (input: string): { type: "remote" | "local"; value: string } => {
    const trimmed = input.trim();
    if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
      return { type: "remote", value: trimmed };
    }
    return { type: "local", value: trimmed };
  };

  const handleQuickTest = async () => {
    const input = quickInput().trim();
    if (!input) return;
    const { type, value } = detectQuickType(input);

    // Auto-generate name from URL/command
    if (!quickName()) {
      const auto = type === "remote"
        ? new URL(value).hostname.replace(/^www\./, "")
        : value.split(/\s+/).find((p) => p.startsWith("@"))?.replace(/^@/, "").split("/").pop() ?? "custom-mcp";
      setQuickName(auto.replace(/[^a-z0-9-]/g, "-").toLowerCase());
    }

    setQuickTesting(true);
    setQuickError(null);
    setQuickTools(null);

    try {
      const stub = makeStubEntry(quickName() || "test", type, value, null);
      const result = await listToolsForServer(stub);
      setQuickTools(result);
      if (!result) {
        setQuickError("Could not load tools — server may be unavailable or require credentials.");
      }
    } catch (e) {
      setQuickError(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      setQuickTesting(false);
    }
  };

  const handleQuickAdd = async () => {
    const input = quickInput().trim();
    const name = quickName().trim();
    const client = props.openworkServerClient;
    if (!input || !name || !client || adding()) return;

    const { type, value } = detectQuickType(input);
    setAdding(true);
    setAddError(null);

    try {
      const config: Record<string, unknown> = type === "remote"
        ? { type: "remote", url: value }
        : { type: "local", command: value.split(/\s+/) };

      await client.addMcp(props.workspaceId, { name, config });
      const entry = makeStubEntry(name, type, value, quickTools());
      props.onAdded(entry);
    } catch (e) {
      setAddError(e instanceof Error ? e.message : "Failed to add server.");
    } finally {
      setAdding(false);
    }
  };

  // ─── Import ──────────────────────────────────────────────────

  const handleImportParse = () => {
    const text = importText().trim();
    setImportError(null);
    setImportParsed([]);

    if (!text) return;

    try {
      let parsed: unknown;
      // Try JSON first
      try {
        parsed = JSON.parse(text);
      } catch {
        // Try to parse simple YAML-like key:value (basic)
        setImportError("Only JSON format is supported. Please paste valid JSON.");
        return;
      }

      // Normalize: could be a single object or array
      const items: unknown[] = Array.isArray(parsed) ? parsed : [parsed];
      const result: Array<{ name: string; url?: string; command?: string[] }> = [];

      for (const item of items) {
        if (typeof item !== "object" || item === null) continue;
        const obj = item as Record<string, unknown>;
        const name = typeof obj.name === "string" ? obj.name : null;
        const url = typeof obj.url === "string" ? obj.url : undefined;
        const command = Array.isArray(obj.command) && obj.command.every((c) => typeof c === "string")
          ? (obj.command as string[])
          : undefined;

        if (!name || (!url && !command)) continue;
        result.push({ name, url, command });
      }

      if (result.length === 0) {
        setImportError('No valid servers found. Each entry needs at least "name" and "url" or "command".');
        return;
      }

      setImportParsed(result);
    } catch (e) {
      setImportError(e instanceof Error ? e.message : "Failed to parse config.");
    }
  };

  const handleImportAll = async () => {
    const items = importParsed();
    const client = props.openworkServerClient;
    if (!items.length || !client || adding()) return;

    setAdding(true);
    setAddError(null);

    try {
      let lastEntry: McpDiscoveryEntry | null = null;
      for (const item of items) {
        const config: Record<string, unknown> = item.url
          ? { type: "remote", url: item.url }
          : { type: "local", command: item.command };

        await client.addMcp(props.workspaceId, { name: item.name, config });
        lastEntry = makeStubEntry(
          item.name,
          item.url ? "remote" : "local",
          item.url ?? (item.command?.join(" ") ?? ""),
          null,
        );
      }
      if (lastEntry) props.onAdded(lastEntry);
    } catch (e) {
      setAddError(e instanceof Error ? e.message : "Failed to import servers.");
    } finally {
      setAdding(false);
    }
  };

  // ─── Step Wizard ─────────────────────────────────────────────

  const handleWizardTest = async () => {
    const url = wizardUrl().trim();
    const cmd = wizardCommand().trim();
    const type = wizardType();

    if (type === "remote" && !url) return;
    if (type === "local" && !cmd) return;

    setWizardTesting(true);
    setWizardError(null);
    setWizardTools(null);

    try {
      const stub = makeStubEntry(
        wizardName() || "test",
        type,
        type === "remote" ? url : cmd,
        null,
      );
      const result = await listToolsForServer(stub);
      setWizardTools(result);
      if (!result) {
        setWizardError("Could not load tools — server may require credentials.");
      }
      setWizardStep(3);
    } catch (e) {
      setWizardError(e instanceof Error ? e.message : "Connection failed.");
    } finally {
      setWizardTesting(false);
    }
  };

  const handleWizardConfirm = async () => {
    const name = wizardName().trim() || (
      wizardType() === "remote"
        ? (() => { try { return new URL(wizardUrl().trim()).hostname.replace(/\./g, "-"); } catch { return "custom-mcp"; } })()
        : "custom-mcp"
    );
    const client = props.openworkServerClient;
    if (!client || adding()) return;

    setAdding(true);
    setAddError(null);

    try {
      const url = wizardUrl().trim();
      const cmd = wizardCommand().trim();
      const type = wizardType();

      const headersObj: Record<string, string> = {};
      for (const h of wizardHeaders()) {
        if (h.name.trim() && h.value.trim()) headersObj[h.name] = h.value;
      }

      const config: Record<string, unknown> = type === "remote"
        ? { type: "remote", url, ...(Object.keys(headersObj).length > 0 ? { headers: headersObj } : {}) }
        : { type: "local", command: cmd.split(/\s+/) };

      await client.addMcp(props.workspaceId, { name, config });
      const entry = makeStubEntry(name, type, type === "remote" ? url : cmd, wizardTools());
      props.onAdded(entry);
    } catch (e) {
      setAddError(e instanceof Error ? e.message : "Failed to add server.");
    } finally {
      setAdding(false);
    }
  };

  const addWizardHeader = () => {
    setWizardHeaders((prev) => [...prev, { name: "", value: "" }]);
  };

  const removeWizardHeader = (index: number) => {
    setWizardHeaders((prev) => prev.filter((_, i) => i !== index));
  };

  const updateWizardHeader = (index: number, field: "name" | "value", value: string) => {
    setWizardHeaders((prev) => prev.map((h, i) => i === index ? { ...h, [field]: value } : h));
  };

  const tabClass = (active: boolean) =>
    `px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
      active ? "bg-gray-4 text-gray-12" : "text-gray-10 hover:text-gray-12 hover:bg-gray-3"
    }`;

  return (
    <Show when={props.open}>
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div
          class="absolute inset-0 bg-gray-1/70 backdrop-blur-sm"
          onClick={handleClose}
        />

        <div class="relative w-full max-w-xl bg-gray-2 border border-gray-6 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
          {/* Header */}
          <div class="flex items-center justify-between px-6 py-4 border-b border-gray-6 shrink-0">
            <div>
              <h2 class="text-lg font-semibold text-gray-12">Add Custom Server</h2>
              <p class="text-sm text-gray-11">Add an MCP server by URL, command, or config.</p>
            </div>
            <button
              type="button"
              class="p-2 text-gray-10 hover:text-gray-12 hover:bg-gray-4 rounded-lg transition-colors"
              onClick={handleClose}
            >
              <X size={18} />
            </button>
          </div>

          {/* Mode tabs */}
          <div class="flex items-center gap-1 px-6 py-3 border-b border-gray-6 shrink-0">
            <button type="button" class={tabClass(mode() === "quick")} onClick={() => setMode("quick")}>
              Quick Add
            </button>
            <button type="button" class={tabClass(mode() === "import")} onClick={() => setMode("import")}>
              Import Config
            </button>
            <button type="button" class={tabClass(mode() === "wizard")} onClick={() => setMode("wizard")}>
              Step-by-Step
            </button>
          </div>

          {/* Content */}
          <div class="flex-1 overflow-y-auto px-6 py-5">

            {/* ── Quick Add ── */}
            <Show when={mode() === "quick"}>
              <div class="space-y-4">
                <div>
                  <label class="block text-xs font-medium text-gray-11 mb-1">
                    Server URL or command
                  </label>
                  <input
                    type="text"
                    class="w-full px-3 py-2 text-sm bg-gray-1 border border-gray-6 rounded-lg text-gray-12 placeholder-gray-9 focus:outline-none focus:border-gray-8"
                    placeholder="https://api.example.com/mcp  or  npx -y @scope/package"
                    value={quickInput()}
                    onInput={(e) => { setQuickInput(e.currentTarget.value); setQuickTools(null); setQuickError(null); }}
                  />
                </div>
                <div>
                  <label class="block text-xs font-medium text-gray-11 mb-1">
                    Server name
                  </label>
                  <input
                    type="text"
                    class="w-full px-3 py-2 text-sm bg-gray-1 border border-gray-6 rounded-lg text-gray-12 placeholder-gray-9 focus:outline-none focus:border-gray-8"
                    placeholder="my-mcp-server"
                    value={quickName()}
                    onInput={(e) => setQuickName(e.currentTarget.value)}
                  />
                </div>

                <Button
                  variant="outline"
                  onClick={() => { void handleQuickTest(); }}
                  disabled={!quickInput().trim() || quickTesting()}
                >
                  <Show when={quickTesting()} fallback="Test Connection">
                    <Loader2 size={14} class="animate-spin" />
                    Testing...
                  </Show>
                </Button>

                <Show when={quickError()}>
                  <div class="text-xs text-amber-11 bg-amber-2 border border-amber-6 rounded-lg px-3 py-2">
                    {quickError()}
                  </div>
                </Show>

                <Show when={quickTools() && quickTools()!.length > 0}>
                  <div>
                    <div class="text-xs font-medium text-gray-10 mb-1.5">
                      Tools ({quickTools()!.length} found)
                    </div>
                    <div class="max-h-40 overflow-y-auto space-y-1 rounded-lg border border-gray-6 bg-gray-1 p-3">
                      <For each={quickTools()!}>
                        {(tool) => (
                          <div class="text-xs">
                            <span class="font-medium text-gray-12">{tool.name}</span>
                            <span class="text-gray-10 ml-2">{tool.description}</span>
                          </div>
                        )}
                      </For>
                    </div>
                  </div>
                </Show>

                <Show when={addError()}>
                  <div class="text-xs text-red-11 bg-red-2 border border-red-6 rounded-lg px-3 py-2">
                    {addError()}
                  </div>
                </Show>
              </div>
            </Show>

            {/* ── Import Config ── */}
            <Show when={mode() === "import"}>
              <div class="space-y-4">
                <div>
                  <label class="block text-xs font-medium text-gray-11 mb-1">
                    Paste JSON config
                  </label>
                  <textarea
                    class="w-full h-40 px-3 py-2 text-xs font-mono bg-gray-1 border border-gray-6 rounded-lg text-gray-12 placeholder-gray-9 focus:outline-none focus:border-gray-8 resize-none"
                    placeholder={'[{ "name": "my-server", "url": "https://..." }]'}
                    value={importText()}
                    onInput={(e) => { setImportText(e.currentTarget.value); setImportError(null); setImportParsed([]); }}
                  />
                </div>

                <Button variant="outline" onClick={handleImportParse} disabled={!importText().trim()}>
                  Parse
                </Button>

                <Show when={importError()}>
                  <div class="text-xs text-red-11 bg-red-2 border border-red-6 rounded-lg px-3 py-2">
                    {importError()}
                  </div>
                </Show>

                <Show when={importParsed().length > 0}>
                  <div>
                    <div class="text-xs font-medium text-gray-11 mb-1.5">
                      {importParsed().length} server{importParsed().length === 1 ? "" : "s"} to import:
                    </div>
                    <div class="space-y-1">
                      <For each={importParsed()}>
                        {(item) => (
                          <div class="text-xs text-gray-11 bg-gray-3 rounded px-2 py-1">
                            <span class="font-medium text-gray-12">{item.name}</span>
                            <span class="text-gray-10 ml-2 truncate">{item.url ?? item.command?.join(" ")}</span>
                          </div>
                        )}
                      </For>
                    </div>
                  </div>
                </Show>

                <Show when={addError()}>
                  <div class="text-xs text-red-11 bg-red-2 border border-red-6 rounded-lg px-3 py-2">
                    {addError()}
                  </div>
                </Show>
              </div>
            </Show>

            {/* ── Step-by-Step Wizard ── */}
            <Show when={mode() === "wizard"}>
              <div class="space-y-4">
                {/* Step indicators */}
                <div class="flex items-center gap-2 text-xs text-gray-10">
                  <span class={wizardStep() === 1 ? "text-gray-12 font-medium" : ""}>1. Type</span>
                  <span>›</span>
                  <span class={wizardStep() === 2 ? "text-gray-12 font-medium" : ""}>2. Details</span>
                  <span>›</span>
                  <span class={wizardStep() === 3 ? "text-gray-12 font-medium" : ""}>3. Confirm</span>
                </div>

                {/* Step 1 */}
                <Show when={wizardStep() === 1}>
                  <div>
                    <div class="text-xs font-medium text-gray-11 mb-2">Choose server type</div>
                    <div class="grid grid-cols-2 gap-3">
                      <button
                        type="button"
                        class={`rounded-lg border p-4 text-left transition-colors ${
                          wizardType() === "remote"
                            ? "border-blue-7 bg-blue-2"
                            : "border-gray-6 bg-gray-3 hover:bg-gray-4"
                        }`}
                        onClick={() => setWizardType("remote")}
                      >
                        <div class="text-sm font-medium text-gray-12">Remote</div>
                        <div class="text-xs text-gray-10 mt-1">HTTPS URL endpoint</div>
                      </button>
                      <button
                        type="button"
                        class={`rounded-lg border p-4 text-left transition-colors ${
                          wizardType() === "local"
                            ? "border-blue-7 bg-blue-2"
                            : "border-gray-6 bg-gray-3 hover:bg-gray-4"
                        }`}
                        onClick={() => setWizardType("local")}
                      >
                        <div class="text-sm font-medium text-gray-12">Local</div>
                        <div class="text-xs text-gray-10 mt-1">npx / local command</div>
                      </button>
                    </div>
                    <div class="mt-4">
                      <Button onClick={() => setWizardStep(2)}>Next</Button>
                    </div>
                  </div>
                </Show>

                {/* Step 2 */}
                <Show when={wizardStep() === 2}>
                  <div class="space-y-3">
                    <div>
                      <label class="block text-xs font-medium text-gray-11 mb-1">Server name</label>
                      <input
                        type="text"
                        class="w-full px-3 py-2 text-sm bg-gray-1 border border-gray-6 rounded-lg text-gray-12 placeholder-gray-9 focus:outline-none focus:border-gray-8"
                        placeholder="my-mcp-server"
                        value={wizardName()}
                        onInput={(e) => setWizardName(e.currentTarget.value)}
                      />
                    </div>

                    <Show when={wizardType() === "remote"}>
                      <div>
                        <label class="block text-xs font-medium text-gray-11 mb-1">Server URL</label>
                        <input
                          type="text"
                          class="w-full px-3 py-2 text-sm bg-gray-1 border border-gray-6 rounded-lg text-gray-12 placeholder-gray-9 focus:outline-none focus:border-gray-8"
                          placeholder="https://api.example.com/mcp"
                          value={wizardUrl()}
                          onInput={(e) => setWizardUrl(e.currentTarget.value)}
                        />
                      </div>

                      <div>
                        <div class="flex items-center justify-between mb-1">
                          <label class="text-xs font-medium text-gray-11">Headers (optional)</label>
                          <button type="button" class="text-xs text-blue-11 hover:text-blue-12" onClick={addWizardHeader}>
                            + Add header
                          </button>
                        </div>
                        <For each={wizardHeaders()}>
                          {(header, index) => (
                            <div class="flex items-center gap-2 mt-1.5">
                              <input
                                type="text"
                                class="flex-1 px-2 py-1.5 text-xs bg-gray-1 border border-gray-6 rounded-md text-gray-12"
                                placeholder="Header-Name"
                                value={header.name}
                                onInput={(e) => updateWizardHeader(index(), "name", e.currentTarget.value)}
                              />
                              <input
                                type="text"
                                class="flex-1 px-2 py-1.5 text-xs bg-gray-1 border border-gray-6 rounded-md text-gray-12"
                                placeholder="Value"
                                value={header.value}
                                onInput={(e) => updateWizardHeader(index(), "value", e.currentTarget.value)}
                              />
                              <button
                                type="button"
                                class="text-gray-9 hover:text-red-11"
                                onClick={() => removeWizardHeader(index())}
                              >
                                <X size={12} />
                              </button>
                            </div>
                          )}
                        </For>
                      </div>
                    </Show>

                    <Show when={wizardType() === "local"}>
                      <div>
                        <label class="block text-xs font-medium text-gray-11 mb-1">Command</label>
                        <input
                          type="text"
                          class="w-full px-3 py-2 text-sm font-mono bg-gray-1 border border-gray-6 rounded-lg text-gray-12 placeholder-gray-9 focus:outline-none focus:border-gray-8"
                          placeholder="npx -y @modelcontextprotocol/server-github"
                          value={wizardCommand()}
                          onInput={(e) => setWizardCommand(e.currentTarget.value)}
                        />
                      </div>
                    </Show>

                    <Show when={wizardError()}>
                      <div class="text-xs text-amber-11 bg-amber-2 border border-amber-6 rounded-lg px-3 py-2">
                        {wizardError()}
                      </div>
                    </Show>

                    <div class="flex items-center gap-2">
                      <Button variant="ghost" onClick={() => setWizardStep(1)}>Back</Button>
                      <Button
                        variant="outline"
                        onClick={() => { void handleWizardTest(); }}
                        disabled={wizardTesting() || (wizardType() === "remote" ? !wizardUrl().trim() : !wizardCommand().trim())}
                      >
                        <Show when={wizardTesting()} fallback="Test Connection">
                          <Loader2 size={14} class="animate-spin" />
                          Testing...
                        </Show>
                      </Button>
                    </div>
                  </div>
                </Show>

                {/* Step 3 */}
                <Show when={wizardStep() === 3}>
                  <div class="space-y-3">
                    <div class="text-sm font-medium text-gray-12">Connection successful</div>

                    <Show when={wizardTools() && wizardTools()!.length > 0}>
                      <div>
                        <div class="text-xs font-medium text-gray-10 mb-1.5">
                          Tools ({wizardTools()!.length} found)
                        </div>
                        <div class="max-h-40 overflow-y-auto space-y-1 rounded-lg border border-gray-6 bg-gray-1 p-3">
                          <For each={wizardTools()!}>
                            {(tool) => (
                              <div class="text-xs">
                                <span class="font-medium text-gray-12">{tool.name}</span>
                                <span class="text-gray-10 ml-2">{tool.description}</span>
                              </div>
                            )}
                          </For>
                        </div>
                      </div>
                    </Show>

                    <Show when={addError()}>
                      <div class="text-xs text-red-11 bg-red-2 border border-red-6 rounded-lg px-3 py-2">
                        {addError()}
                      </div>
                    </Show>

                    <div class="flex items-center gap-2">
                      <Button variant="ghost" onClick={() => setWizardStep(2)}>Back</Button>
                      <Button
                        onClick={() => { void handleWizardConfirm(); }}
                        disabled={adding()}
                      >
                        <Show when={adding()} fallback="Add Server">
                          <Loader2 size={14} class="animate-spin" />
                          Adding...
                        </Show>
                      </Button>
                    </div>
                  </div>
                </Show>
              </div>
            </Show>
          </div>

          {/* Footer */}
          <div class="flex items-center justify-between px-6 py-4 border-t border-gray-6 bg-gray-2/80 shrink-0">
            <Button variant="ghost" onClick={handleClose}>Cancel</Button>

            <Show when={mode() === "quick"}>
              <Button
                onClick={() => { void handleQuickAdd(); }}
                disabled={!quickInput().trim() || !quickName().trim() || adding()}
              >
                <Show when={adding()} fallback="Add Server">
                  <Loader2 size={14} class="animate-spin" />
                  Adding...
                </Show>
              </Button>
            </Show>

            <Show when={mode() === "import"}>
              <Button
                onClick={() => { void handleImportAll(); }}
                disabled={importParsed().length === 0 || adding()}
              >
                <Show when={adding()} fallback={`Import ${importParsed().length > 0 ? importParsed().length : ""} Server${importParsed().length !== 1 ? "s" : ""}`}>
                  <Loader2 size={14} class="animate-spin" />
                  Importing...
                </Show>
              </Button>
            </Show>
          </div>
        </div>
      </div>
    </Show>
  );
}
