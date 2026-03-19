import {
  For,
  Show,
  type JSX,
} from "solid-js";
import { AlertTriangle, X } from "lucide-solid";
import McpTrustBadge from "./mcp-trust-badge";
import Button from "./button";

// ============================================================
// Types (mirrored from server contracts)
// ============================================================

type EndpointEntry = {
  path: string;
  method: string;
  summary: string;
  parameters: Array<{ name: string; in: string; required?: boolean; schema?: unknown; description?: string }>;
  requestBody?: unknown;
  responses: Record<string, unknown>;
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

// ============================================================
// Method badge helpers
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

// ============================================================
// Props
// ============================================================

export type ApiApprovalModalProps = {
  specEndpoints: EndpointEntry[];
  generatedTools: GeneratedTool[];
  analysis: StaticAnalysisResult;
  serverName: string;
  onApprove: (force?: boolean) => void;
  onReject: () => void;
  onClose: () => void;
};

// ============================================================
// ApiApprovalModal
// ============================================================

export default function ApiApprovalModal(props: ApiApprovalModalProps): JSX.Element {
  const hasWarnings = () => !props.analysis.safe || props.analysis.warnings.length > 0;

  return (
    <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        class="absolute inset-0 bg-gray-1/70 backdrop-blur-sm"
        onClick={props.onClose}
      />

      <div class="relative w-full max-w-4xl bg-gray-2 border border-gray-6 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div class="flex items-center justify-between px-6 py-4 border-b border-gray-6 shrink-0">
          <div class="flex items-center gap-3">
            <h2 class="text-lg font-semibold text-gray-12">Review Generated MCP Server</h2>
            <McpTrustBadge tier="agent" />
            <span class="text-sm text-gray-10 font-mono">{props.serverName}</span>
          </div>
          <button
            type="button"
            class="p-2 text-gray-10 hover:text-gray-12 hover:bg-gray-4 rounded-lg transition-colors"
            onClick={props.onClose}
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable content */}
        <div class="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Two-column mapping */}
          <div class="grid grid-cols-2 gap-4">
            {/* Left: API Endpoints */}
            <div>
              <div class="text-xs font-medium text-gray-10 uppercase tracking-wider mb-3">
                API Endpoints ({props.specEndpoints.length})
              </div>
              <div class="space-y-2">
                <For each={props.specEndpoints}>
                  {(endpoint, i) => (
                    <div
                      class={`flex items-start gap-2 p-3 rounded-lg border ${
                        i() % 2 === 0 ? "bg-gray-3 border-gray-5" : "bg-gray-2 border-gray-5"
                      }`}
                    >
                      <span class="text-xs text-gray-9 w-5 shrink-0 mt-0.5 text-right">{i() + 1}</span>
                      <div class="min-w-0">
                        <div class="flex items-center gap-1.5 flex-wrap">
                          <MethodBadge method={endpoint.method} />
                          <span class="font-mono text-xs text-gray-12 truncate">{endpoint.path}</span>
                        </div>
                        <Show when={endpoint.summary}>
                          <p class="text-xs text-gray-10 mt-0.5 truncate">{endpoint.summary}</p>
                        </Show>
                      </div>
                    </div>
                  )}
                </For>
                <Show when={props.specEndpoints.length === 0}>
                  <p class="text-sm text-gray-10 py-4">No endpoints</p>
                </Show>
              </div>
            </div>

            {/* Right: Generated MCP Tools */}
            <div>
              <div class="text-xs font-medium text-gray-10 uppercase tracking-wider mb-3">
                Generated MCP Tools ({props.generatedTools.length})
              </div>
              <div class="space-y-2">
                <For each={props.generatedTools}>
                  {(tool, i) => (
                    <div
                      class={`flex items-start gap-2 p-3 rounded-lg border ${
                        i() % 2 === 0 ? "bg-purple-3 border-purple-5" : "bg-gray-2 border-gray-5"
                      }`}
                    >
                      <span class="text-xs text-gray-9 w-5 shrink-0 mt-0.5 text-right">{i() + 1}</span>
                      <div class="min-w-0">
                        <div class="font-mono text-xs font-medium text-gray-12 truncate">{tool.toolName}</div>
                        <p class="text-xs text-gray-10 mt-0.5 line-clamp-2">{tool.description}</p>
                        <div class="flex items-center gap-1 mt-1">
                          <MethodBadge method={tool.method} />
                          <span class="text-[10px] text-gray-9 font-mono truncate">{tool.endpointPath}</span>
                        </div>
                      </div>
                    </div>
                  )}
                </For>
                <Show when={props.generatedTools.length === 0}>
                  <p class="text-sm text-gray-10 py-4">No tools generated</p>
                </Show>
              </div>
            </div>
          </div>

          {/* Static analysis warnings */}
          <Show when={hasWarnings()}>
            <div class="rounded-xl bg-red-2 border border-red-6 p-4 space-y-3">
              <div class="flex items-center gap-2">
                <AlertTriangle size={16} class="text-red-11 shrink-0" />
                <span class="text-sm font-medium text-red-11">
                  Static analysis found {props.analysis.warnings.length}{" "}
                  {props.analysis.warnings.length === 1 ? "warning" : "warnings"}
                </span>
              </div>
              <div class="space-y-2">
                <For each={props.analysis.warnings}>
                  {(warning) => (
                    <div class="bg-red-1 border border-red-5 rounded-lg p-3">
                      <div class="flex items-center gap-2 mb-1">
                        <span class="text-xs font-medium text-red-11">Line {warning.line}</span>
                        <span class="text-[10px] font-medium text-red-10 bg-red-3 border border-red-5 px-1.5 py-0.5 rounded">
                          {warning.pattern}
                        </span>
                      </div>
                      <pre class="text-[11px] font-mono text-red-12 bg-red-3/50 rounded px-2 py-1 overflow-x-auto">
                        {warning.snippet}
                      </pre>
                    </div>
                  )}
                </For>
              </div>
            </div>
          </Show>
        </div>

        {/* Footer */}
        <div class="flex items-center justify-between gap-3 px-6 py-4 border-t border-gray-6 bg-gray-2/80 shrink-0">
          <Button variant="ghost" onClick={props.onClose}>
            Cancel
          </Button>

          <div class="flex items-center gap-3">
            <Show when={hasWarnings()}>
              <Button variant="secondary" onClick={props.onReject}>
                Ask agent to regenerate
              </Button>
              <Button
                variant="primary"
                onClick={() => props.onApprove(true)}
                class="bg-red-9 hover:bg-red-10 border-red-9 hover:border-red-10"
              >
                I understand the risks — approve anyway
              </Button>
            </Show>
            <Show when={!hasWarnings()}>
              <Button variant="primary" onClick={() => props.onApprove()}>
                Approve &amp; Install
              </Button>
            </Show>
          </div>
        </div>
      </div>
    </div>
  );
}
