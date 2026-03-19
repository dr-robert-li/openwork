import {
  For,
  Show,
  createSignal,
  type JSX,
} from "solid-js";
import {
  ChevronDown,
  ChevronRight,
  Code,
  ExternalLink,
  Loader2,
} from "lucide-solid";
import type { OpenworkServerClient } from "../lib/openwork-server";
import { useAgentSession } from "../context/agent-session";
import ApiApprovalModal from "../components/api-approval-modal";

// ============================================================
// Types mirrored from server (Plan 01 contracts)
// ============================================================

type ParameterEntry = {
  name: string;
  in: string;
  required?: boolean;
  schema?: unknown;
  description?: string;
};

type EndpointEntry = {
  path: string;
  method: string;
  summary: string;
  parameters: ParameterEntry[];
  requestBody?: unknown;
  responses: Record<string, unknown>;
};

type ParsedSpecInfo = {
  title: string;
  version: string;
  description?: string;
};

type GeneratedTool = {
  toolName: string;
  description: string;
  endpointPath: string;
  method: string;
};

type StaticAnalysisResult = {
  safe: boolean;
  warnings: Array<{ line: number; pattern: string; snippet: string }>;
};

type GenerationResult = {
  code: string;
  toolMappings: GeneratedTool[];
  analysis: StaticAnalysisResult;
  serverName: string;
};

// ============================================================
// Helpers
// ============================================================

const METHOD_COLORS: Record<string, string> = {
  GET: "bg-green-3 text-green-11 border-green-6",
  POST: "bg-blue-3 text-blue-11 border-blue-6",
  PUT: "bg-orange-3 text-orange-11 border-orange-6",
  DELETE: "bg-red-3 text-red-11 border-red-6",
  PATCH: "bg-yellow-3 text-yellow-11 border-yellow-6",
};

function MethodBadge(props: { method: string }) {
  const color = () => METHOD_COLORS[props.method.toUpperCase()] ?? "bg-gray-3 text-gray-11 border-gray-6";
  return (
    <span class={`inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded border ${color()}`}>
      {props.method.toUpperCase()}
    </span>
  );
}

function SchemaBlock(props: { value: unknown }) {
  const text = () => {
    try {
      return JSON.stringify(props.value, null, 2);
    } catch {
      return String(props.value);
    }
  };
  return (
    <pre class="text-[11px] text-gray-11 bg-gray-1 border border-gray-5 rounded-lg p-3 overflow-x-auto whitespace-pre-wrap max-h-40">
      {text()}
    </pre>
  );
}

// ============================================================
// EndpointDetail — shown when a method is expanded
// ============================================================

function EndpointDetail(props: { endpoint: EndpointEntry }) {
  const [responseTab, setResponseTab] = createSignal<string | null>(null);

  const responseCodes = () => Object.keys(props.endpoint.responses);

  return (
    <div class="pl-4 border-l border-gray-5 space-y-4 py-3">
      <Show when={props.endpoint.summary}>
        <p class="text-sm text-gray-11">{props.endpoint.summary}</p>
      </Show>

      {/* Parameters */}
      <Show when={props.endpoint.parameters.length > 0}>
        <div>
          <div class="text-xs font-medium text-gray-10 uppercase tracking-wider mb-2">Parameters</div>
          <div class="rounded-lg border border-gray-6 overflow-hidden">
            <table class="w-full text-xs">
              <thead>
                <tr class="bg-gray-3 border-b border-gray-6">
                  <th class="text-left px-3 py-2 text-gray-10 font-medium">Name</th>
                  <th class="text-left px-3 py-2 text-gray-10 font-medium">In</th>
                  <th class="text-left px-3 py-2 text-gray-10 font-medium">Type</th>
                  <th class="text-left px-3 py-2 text-gray-10 font-medium">Required</th>
                  <th class="text-left px-3 py-2 text-gray-10 font-medium">Description</th>
                </tr>
              </thead>
              <tbody>
                <For each={props.endpoint.parameters}>
                  {(param) => (
                    <tr class="border-b border-gray-5 last:border-0">
                      <td class="px-3 py-2 font-mono text-gray-12">{param.name}</td>
                      <td class="px-3 py-2 text-gray-10">{param.in}</td>
                      <td class="px-3 py-2 text-gray-10">
                        {typeof (param.schema as any)?.type === "string" ? (param.schema as any).type : "—"}
                      </td>
                      <td class="px-3 py-2">
                        <Show when={param.required}>
                          <span class="text-[10px] font-medium text-red-11 bg-red-3 border border-red-6 px-1.5 py-0.5 rounded">
                            Required
                          </span>
                        </Show>
                        <Show when={!param.required}>
                          <span class="text-gray-9">—</span>
                        </Show>
                      </td>
                      <td class="px-3 py-2 text-gray-10">{param.description ?? "—"}</td>
                    </tr>
                  )}
                </For>
              </tbody>
            </table>
          </div>
        </div>
      </Show>

      {/* Request Body */}
      <Show when={props.endpoint.requestBody}>
        <div>
          <div class="text-xs font-medium text-gray-10 uppercase tracking-wider mb-2">Request Body</div>
          <SchemaBlock value={props.endpoint.requestBody} />
        </div>
      </Show>

      {/* Response Schemas */}
      <Show when={responseCodes().length > 0}>
        <div>
          <div class="text-xs font-medium text-gray-10 uppercase tracking-wider mb-2">Responses</div>
          {/* Tab bar */}
          <div class="flex gap-1 mb-2">
            <For each={responseCodes()}>
              {(code) => (
                <button
                  type="button"
                  class={`text-xs px-2.5 py-1 rounded-md border transition-colors ${
                    (responseTab() ?? responseCodes()[0]) === code
                      ? "bg-gray-4 border-gray-6 text-gray-12 font-medium"
                      : "border-transparent text-gray-10 hover:bg-gray-3 hover:text-gray-12"
                  }`}
                  onClick={() => setResponseTab(code)}
                >
                  {code}
                </button>
              )}
            </For>
          </div>
          <SchemaBlock value={props.endpoint.responses[responseTab() ?? responseCodes()[0]!]} />
        </div>
      </Show>
    </div>
  );
}

// ============================================================
// PathGroup — groups methods under a single path
// ============================================================

function PathGroup(props: { path: string; endpoints: EndpointEntry[] }) {
  const [pathOpen, setPathOpen] = createSignal(false);
  const [expandedMethod, setExpandedMethod] = createSignal<string | null>(null);

  const toggleMethod = (method: string) => {
    setExpandedMethod((prev) => (prev === method ? null : method));
  };

  return (
    <div class="border border-gray-6 rounded-xl overflow-hidden">
      {/* Path header */}
      <button
        type="button"
        class="w-full flex items-center gap-2 px-4 py-3 bg-gray-3 hover:bg-gray-4 transition-colors text-left"
        onClick={() => setPathOpen((v) => !v)}
      >
        <Show when={pathOpen()} fallback={<ChevronRight size={14} class="text-gray-9 shrink-0" />}>
          <ChevronDown size={14} class="text-gray-9 shrink-0" />
        </Show>
        <span class="font-mono text-sm text-gray-12">{props.path}</span>
        <span class="ml-auto text-xs text-gray-10">
          {props.endpoints.length} {props.endpoints.length === 1 ? "method" : "methods"}
        </span>
      </button>

      {/* Methods */}
      <Show when={pathOpen()}>
        <div class="divide-y divide-gray-5">
          <For each={props.endpoints}>
            {(endpoint) => (
              <div class="bg-gray-2">
                {/* Method row */}
                <button
                  type="button"
                  class="w-full flex items-center gap-3 px-4 py-2.5 hover:bg-gray-3 transition-colors text-left"
                  onClick={() => toggleMethod(endpoint.method)}
                >
                  <Show
                    when={expandedMethod() === endpoint.method}
                    fallback={<ChevronRight size={12} class="text-gray-9 shrink-0" />}
                  >
                    <ChevronDown size={12} class="text-gray-9 shrink-0" />
                  </Show>
                  <MethodBadge method={endpoint.method} />
                  <span class="text-sm text-gray-11 truncate">{endpoint.summary || endpoint.path}</span>
                </button>

                {/* Expanded detail */}
                <Show when={expandedMethod() === endpoint.method}>
                  <div class="px-4 pb-4">
                    <EndpointDetail endpoint={endpoint} />
                  </div>
                </Show>
              </div>
            )}
          </For>
        </div>
      </Show>
    </div>
  );
}

// ============================================================
// Props
// ============================================================

export type ApiExplorerPageProps = {
  workspaceId?: string | null;
  client?: OpenworkServerClient | null;
};

// ============================================================
// ApiExplorerPage
// ============================================================

export default function ApiExplorerPage(props: ApiExplorerPageProps): JSX.Element {
  const agentSession = useAgentSession();

  // Input state
  const [specUrl, setSpecUrl] = createSignal("");
  const [rawSpec, setRawSpec] = createSignal("");
  const [showPaste, setShowPaste] = createSignal(false);

  // Spec state
  const [specInfo, setSpecInfo] = createSignal<ParsedSpecInfo | null>(null);
  const [endpoints, setEndpoints] = createSignal<EndpointEntry[]>([]);
  const [loadingSpec, setLoadingSpec] = createSignal(false);
  const [specError, setSpecError] = createSignal<string | null>(null);

  // Generation state
  const [generationResult, setGenerationResult] = createSignal<GenerationResult | null>(null);
  const [generating, setGenerating] = createSignal(false);
  const [generateError, setGenerateError] = createSignal<string | null>(null);
  const [approvalOpen, setApprovalOpen] = createSignal(false);

  const workspaceId = () => props.workspaceId ?? "";
  const client = () => props.client ?? null;

  // Group endpoints by path
  const groupedPaths = () => {
    const map = new Map<string, EndpointEntry[]>();
    for (const ep of endpoints()) {
      const existing = map.get(ep.path) ?? [];
      existing.push(ep);
      map.set(ep.path, existing);
    }
    return Array.from(map.entries()).map(([path, eps]) => ({ path, endpoints: eps }));
  };

  const handleLoadUrl = async () => {
    const url = specUrl().trim();
    if (!url || !client() || !workspaceId()) return;
    setLoadingSpec(true);
    setSpecError(null);
    setEndpoints([]);
    setSpecInfo(null);
    try {
      const result = await client()!.parseSpec(workspaceId(), { url });
      setSpecInfo(result.info);
      setEndpoints(result.endpoints);
    } catch (e) {
      setSpecError(e instanceof Error ? e.message : "Failed to load spec. Check the URL or content and try again.");
    } finally {
      setLoadingSpec(false);
    }
  };

  const handleLoadRaw = async () => {
    const raw = rawSpec().trim();
    if (!raw || !client() || !workspaceId()) return;
    setLoadingSpec(true);
    setSpecError(null);
    setEndpoints([]);
    setSpecInfo(null);
    try {
      const result = await client()!.parseSpec(workspaceId(), { raw });
      setSpecInfo(result.info);
      setEndpoints(result.endpoints);
    } catch (e) {
      setSpecError(e instanceof Error ? e.message : "Failed to load spec. Check the URL or content and try again.");
    } finally {
      setLoadingSpec(false);
    }
  };

  const handleGenerateMcp = async () => {
    if (!client() || !workspaceId()) return;
    const url = specUrl().trim();
    const raw = rawSpec().trim();
    if (!url && !raw) return;
    setGenerating(true);
    setGenerateError(null);
    try {
      const result = await client()!.generateMcp(workspaceId(), {
        specUrl: url || undefined,
        specRaw: raw || undefined,
      });
      setGenerationResult(result);
      setApprovalOpen(true);
    } catch (e) {
      setGenerateError(e instanceof Error ? e.message : "Failed to generate MCP server.");
    } finally {
      setGenerating(false);
    }
  };

  const handleApprove = async (force?: boolean) => {
    const gen = generationResult();
    if (!gen || !client() || !workspaceId()) return;
    await client()!.registerAgentMcp(workspaceId(), {
      serverName: gen.serverName,
      code: gen.code,
      toolMappings: gen.toolMappings,
    });
    setApprovalOpen(false);
    agentSession.registerArtifact({
      type: "mcp",
      name: gen.serverName,
      timestamp: Date.now(),
      sessionId: workspaceId(),
    });
  };

  const hasSpec = () => endpoints().length > 0;
  const canGenerate = () => hasSpec() && !generating() && Boolean(workspaceId());

  return (
    <div class="min-h-0 flex-1 overflow-y-auto">
      <div class="mx-auto max-w-5xl px-6 md:px-10 py-8 space-y-8">
        {/* Header */}
        <div class="flex items-center gap-3">
          <Code size={22} class="text-gray-10 shrink-0" />
          <div>
            <h1 class="text-xl font-semibold text-gray-12">API Explorer</h1>
            <p class="text-sm text-gray-10 mt-0.5">
              Load an OpenAPI spec to explore endpoints and generate an MCP server.
            </p>
          </div>
        </div>

        {/* Input section */}
        <div class="space-y-4">
          {/* URL input */}
          <div class="flex gap-2">
            <input
              type="url"
              class="flex-1 px-3 py-2 text-sm bg-gray-2 border border-gray-6 rounded-xl text-gray-12 placeholder-gray-9 focus:outline-none focus:border-gray-8"
              placeholder="Enter OpenAPI spec URL..."
              value={specUrl()}
              onInput={(e) => setSpecUrl(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  void handleLoadUrl();
                }
              }}
              disabled={loadingSpec()}
            />
            <button
              type="button"
              class="px-4 py-2 text-sm font-medium bg-gray-3 border border-gray-6 rounded-xl text-gray-12 hover:bg-gray-4 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
              onClick={() => void handleLoadUrl()}
              disabled={!specUrl().trim() || loadingSpec() || !workspaceId()}
            >
              <Show when={loadingSpec()} fallback="Load">
                <Loader2 size={14} class="animate-spin inline-block" />
              </Show>
            </button>
          </div>

          {/* Toggle paste area */}
          <div>
            <button
              type="button"
              class="flex items-center gap-1.5 text-xs text-gray-10 hover:text-gray-12 transition-colors"
              onClick={() => setShowPaste((v) => !v)}
            >
              <Show when={showPaste()} fallback={<ChevronRight size={12} />}>
                <ChevronDown size={12} />
              </Show>
              Paste raw spec (JSON or YAML)
            </button>
            <Show when={showPaste()}>
              <div class="mt-2 space-y-2">
                <textarea
                  class="w-full px-3 py-2 text-sm font-mono bg-gray-2 border border-gray-6 rounded-xl text-gray-12 placeholder-gray-9 focus:outline-none focus:border-gray-8 h-40 resize-none"
                  placeholder="Paste OpenAPI JSON or YAML here..."
                  value={rawSpec()}
                  onInput={(e) => setRawSpec(e.currentTarget.value)}
                  disabled={loadingSpec()}
                />
                <button
                  type="button"
                  class="px-4 py-2 text-sm font-medium bg-gray-3 border border-gray-6 rounded-xl text-gray-12 hover:bg-gray-4 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                  onClick={() => void handleLoadRaw()}
                  disabled={!rawSpec().trim() || loadingSpec() || !workspaceId()}
                >
                  <Show when={loadingSpec()} fallback="Load Spec">
                    <Loader2 size={14} class="animate-spin inline-block mr-1" />
                    Loading...
                  </Show>
                </button>
              </div>
            </Show>
          </div>

          {/* Agent note */}
          <p class="text-xs text-gray-9 italic">
            Agents can also explore APIs during sessions
          </p>
        </div>

        {/* Error */}
        <Show when={specError()}>
          <div class="rounded-xl bg-red-2 border border-red-6 px-4 py-3 text-sm text-red-11">
            {specError()}
          </div>
        </Show>

        {/* Loading skeleton */}
        <Show when={loadingSpec()}>
          <div class="space-y-3">
            <div class="h-4 bg-gray-3 rounded-lg animate-pulse w-1/3" />
            <div class="h-12 bg-gray-3 rounded-xl animate-pulse" />
            <div class="h-12 bg-gray-3 rounded-xl animate-pulse" />
            <div class="h-12 bg-gray-3 rounded-xl animate-pulse" />
          </div>
        </Show>

        {/* Spec loaded: header + generate button */}
        <Show when={hasSpec()}>
          <div class="flex items-start justify-between gap-4">
            <div>
              <h2 class="text-lg font-semibold text-gray-12">{specInfo()?.title}</h2>
              <Show when={specInfo()?.version}>
                <p class="text-xs text-gray-10 mt-0.5">v{specInfo()?.version}</p>
              </Show>
              <Show when={specInfo()?.description}>
                <p class="text-sm text-gray-11 mt-1">{specInfo()?.description}</p>
              </Show>
            </div>
            <div class="flex flex-col items-end gap-2 shrink-0">
              <button
                type="button"
                class="flex items-center gap-2 px-4 py-2 text-sm font-medium bg-purple-9 text-white rounded-xl hover:bg-purple-10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                onClick={() => void handleGenerateMcp()}
                disabled={!canGenerate()}
              >
                <Show when={generating()} fallback={<Code size={14} />}>
                  <Loader2 size={14} class="animate-spin" />
                </Show>
                <Show when={generating()} fallback="Generate MCP Server">
                  Generating...
                </Show>
              </button>
              <Show when={generateError()}>
                <p class="text-xs text-red-11">{generateError()}</p>
              </Show>
            </div>
          </div>

          {/* Endpoint tree */}
          <div class="space-y-2">
            <div class="text-xs font-medium text-gray-10 uppercase tracking-wider">
              Endpoints ({endpoints().length})
            </div>
            <Show when={groupedPaths().length === 0}>
              <p class="text-sm text-gray-10 py-4">No endpoints found in this spec.</p>
            </Show>
            <For each={groupedPaths()}>
              {(group) => <PathGroup path={group.path} endpoints={group.endpoints} />}
            </For>
          </div>
        </Show>

        {/* No spec loaded yet — empty state */}
        <Show when={!hasSpec() && !loadingSpec() && !specError()}>
          <div class="flex flex-col items-center justify-center py-16 gap-3">
            <div class="w-12 h-12 rounded-2xl bg-gray-3 flex items-center justify-center">
              <ExternalLink size={20} class="text-gray-9" />
            </div>
            <p class="text-sm text-gray-10">Enter a spec URL above or paste raw content to explore endpoints.</p>
          </div>
        </Show>
      </div>

      {/* Approval Modal */}
      <Show when={approvalOpen() && generationResult()}>
        {(gen) => (
          <ApiApprovalModal
            specEndpoints={endpoints()}
            generatedTools={gen().toolMappings}
            analysis={gen().analysis}
            serverName={gen().serverName}
            onApprove={(force) => void handleApprove(force)}
            onReject={() => setApprovalOpen(false)}
            onClose={() => setApprovalOpen(false)}
          />
        )}
      </Show>
    </div>
  );
}
