import {
  For,
  Show,
  createSignal,
  type JSX,
} from "solid-js";
import {
  BookOpen,
  Box,
  ChevronDown,
  ChevronRight,
  Code,
  PanelRightClose,
  PanelRightOpen,
  Trash2,
  Wrench,
} from "lucide-solid";
import { useAgentSession } from "../context/agent-session";
import AgentDeleteModal from "./agent-delete-modal";

// ============================================================
// Types
// ============================================================

type McpServerInfo = {
  name: string;
  status: "connected" | "disconnected" | "error";
  toolCount?: number;
};

type AgentTool = {
  name: string;
  description?: string;
};

// ============================================================
// Props
// ============================================================

export type AgentSessionPanelProps = {
  mcpServers?: McpServerInfo[];
  agentTools?: AgentTool[];
  onNavigateTo?: (tab: "explorer" | "kb" | "mcp") => void;
  onDisconnectMcp?: (name: string) => void;
};

// ============================================================
// Helpers
// ============================================================

function SectionHeader(props: {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  icon: JSX.Element;
}) {
  return (
    <button
      type="button"
      class="w-full flex items-center gap-2 py-2.5 px-3 hover:bg-gray-3 rounded-lg transition-colors text-left"
      onClick={props.onToggle}
    >
      <span class="text-gray-9">{props.icon}</span>
      <span class="text-xs font-medium text-gray-11 flex-1">{props.title}</span>
      <Show when={props.count > 0}>
        <span class="text-[10px] font-medium text-gray-9 bg-gray-4 px-1.5 py-0.5 rounded-full">
          {props.count}
        </span>
      </Show>
      <Show when={props.open} fallback={<ChevronRight size={12} class="text-gray-9 shrink-0" />}>
        <ChevronDown size={12} class="text-gray-9 shrink-0" />
      </Show>
    </button>
  );
}

function StatusDot(props: { status: "connected" | "disconnected" | "error" }) {
  const colorClass = () => {
    switch (props.status) {
      case "connected":
        return "bg-green-9";
      case "error":
        return "bg-red-9";
      default:
        return "bg-gray-6";
    }
  };
  return <span class={`inline-block w-2 h-2 rounded-full shrink-0 ${colorClass()}`} />;
}

// ============================================================
// AgentSessionPanel
// ============================================================

export default function AgentSessionPanel(props: AgentSessionPanelProps): JSX.Element {
  const session = useAgentSession();

  // Section open/close state
  const [mcpOpen, setMcpOpen] = createSignal(true);
  const [toolsOpen, setToolsOpen] = createSignal(true);
  const [apisOpen, setApisOpen] = createSignal(true);
  const [kbOpen, setKbOpen] = createSignal(true);

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = createSignal<{
    type: "mcp" | "tool" | "skill";
    name: string;
  } | null>(null);

  const handleDelete = (type: "mcp" | "tool" | "skill", name: string) => {
    setDeleteTarget({ type, name });
  };

  const confirmDelete = () => {
    const target = deleteTarget();
    if (!target) return;
    session.removeArtifact(target.name);
    setDeleteTarget(null);
  };

  const mcpServers = () => props.mcpServers ?? [];
  const agentTools = () => props.agentTools ?? [];

  // Agent-created MCP artifacts
  const agentMcpArtifacts = () =>
    session.artifacts.filter((a) => a.type === "mcp");

  const agentToolArtifacts = () =>
    session.artifacts.filter((a) => a.type === "tool" || a.type === "skill");

  const panelOpen = () => session.panelOpen();

  return (
    <>
      {/* Toggle button — always visible */}
      <button
        type="button"
        class="fixed top-4 right-4 z-40 p-2 bg-gray-2 border border-gray-6 rounded-lg text-gray-10 hover:text-gray-12 hover:bg-gray-3 transition-colors shadow-sm"
        onClick={session.togglePanel}
        title={panelOpen() ? "Close session panel" : "Open session panel"}
        aria-label={panelOpen() ? "Close session panel" : "Open session panel"}
      >
        <Show when={panelOpen()} fallback={<PanelRightOpen size={16} />}>
          <PanelRightClose size={16} />
        </Show>
      </button>

      {/* Side panel */}
      <div
        class={`fixed top-0 right-0 h-full z-30 flex flex-col bg-gray-2 border-l border-gray-6 shadow-xl transition-transform duration-200 w-72 ${
          panelOpen() ? "translate-x-0" : "translate-x-full"
        }`}
        aria-hidden={!panelOpen()}
      >
        {/* Panel header */}
        <div class="flex items-center justify-between px-4 py-3 border-b border-gray-6 shrink-0 pt-14">
          <h3 class="text-sm font-semibold text-gray-12">Session</h3>
        </div>

        {/* Scrollable sections */}
        <div class="flex-1 overflow-y-auto px-2 py-2 space-y-1">

          {/* 1. Connected MCP Servers */}
          <SectionHeader
            title="Connected MCP Servers"
            count={mcpServers().length + agentMcpArtifacts().length}
            open={mcpOpen()}
            onToggle={() => setMcpOpen((v) => !v)}
            icon={<Box size={13} />}
          />
          <Show when={mcpOpen()}>
            <div class="pl-3 space-y-1 pb-2">
              {/* Pre-existing MCP servers */}
              <For each={mcpServers()}>
                {(server) => (
                  <div class="flex items-center gap-2 py-1.5 px-2 rounded-lg hover:bg-gray-3 group">
                    <StatusDot status={server.status} />
                    <span class="text-xs text-gray-12 flex-1 truncate">{server.name}</span>
                    <Show when={server.toolCount !== undefined}>
                      <span class="text-[10px] text-gray-9">{server.toolCount} tools</span>
                    </Show>
                    <button
                      type="button"
                      class="text-xs text-gray-9 hover:text-gray-12 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => props.onDisconnectMcp?.(server.name)}
                      title="Disconnect"
                    >
                      Disconnect
                    </button>
                  </div>
                )}
              </For>

              {/* Agent-created MCP servers */}
              <For each={agentMcpArtifacts()}>
                {(artifact) => (
                  <div class="flex items-center gap-2 py-1.5 px-2 rounded-lg hover:bg-gray-3 group">
                    <StatusDot status="connected" />
                    <span class="text-xs text-gray-12 flex-1 truncate">{artifact.name}</span>
                    <span class="text-[10px] text-purple-11 bg-purple-3 border border-purple-5 px-1 py-0.5 rounded">
                      Agent
                    </span>
                    <button
                      type="button"
                      class="p-1 text-gray-9 hover:text-red-11 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => handleDelete("mcp", artifact.name)}
                      title="Delete"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                )}
              </For>

              <Show when={mcpServers().length === 0 && agentMcpArtifacts().length === 0}>
                <p class="text-xs text-gray-9 px-2 py-1.5">No MCP servers connected</p>
              </Show>

              <Show when={props.onNavigateTo}>
                <button
                  type="button"
                  class="text-xs text-blue-11 hover:text-blue-12 transition-colors px-2 pt-1"
                  onClick={() => props.onNavigateTo?.("mcp")}
                >
                  Open MCP Discovery →
                </button>
              </Show>
            </div>
          </Show>

          {/* 2. Agent-created tools */}
          <SectionHeader
            title="Agent-Created Tools"
            count={agentToolArtifacts().length + agentTools().length}
            open={toolsOpen()}
            onToggle={() => setToolsOpen((v) => !v)}
            icon={<Wrench size={13} />}
          />
          <Show when={toolsOpen()}>
            <div class="pl-3 space-y-1 pb-2">
              <For each={agentToolArtifacts()}>
                {(artifact) => (
                  <div class="flex items-center gap-2 py-1.5 px-2 rounded-lg hover:bg-gray-3 group">
                    <span class="text-xs text-gray-12 flex-1 truncate">{artifact.name}</span>
                    <span class="text-[10px] text-gray-10 capitalize">{artifact.type}</span>
                    <button
                      type="button"
                      class="p-1 text-gray-9 hover:text-red-11 opacity-0 group-hover:opacity-100 transition-opacity"
                      onClick={() => handleDelete(artifact.type as "tool" | "skill", artifact.name)}
                      title="Delete"
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                )}
              </For>
              <For each={agentTools()}>
                {(tool) => (
                  <div class="flex items-center gap-2 py-1.5 px-2 rounded-lg">
                    <span class="text-xs text-gray-12 flex-1 truncate">{tool.name}</span>
                    <Show when={tool.description}>
                      <span class="text-[10px] text-gray-9 truncate max-w-[80px]" title={tool.description}>
                        {tool.description}
                      </span>
                    </Show>
                  </div>
                )}
              </For>
              <Show when={agentToolArtifacts().length === 0 && agentTools().length === 0}>
                <p class="text-xs text-gray-9 px-2 py-1.5">No agent tools yet</p>
              </Show>
            </div>
          </Show>

          {/* 3. Available APIs */}
          <SectionHeader
            title="Available APIs"
            count={session.exploredApis.length}
            open={apisOpen()}
            onToggle={() => setApisOpen((v) => !v)}
            icon={<Code size={13} />}
          />
          <Show when={apisOpen()}>
            <div class="pl-3 space-y-1 pb-2">
              <For each={session.exploredApis}>
                {(api) => (
                  <div class="flex items-center gap-2 py-1.5 px-2 rounded-lg hover:bg-gray-3">
                    <span class="text-xs text-gray-12 flex-1 truncate">{api.title}</span>
                    <span class="text-[10px] text-gray-9">{api.endpointCount} endpoints</span>
                  </div>
                )}
              </For>
              <Show when={session.exploredApis.length === 0}>
                <p class="text-xs text-gray-9 px-2 py-1.5">No APIs explored yet</p>
              </Show>
              <Show when={props.onNavigateTo}>
                <button
                  type="button"
                  class="text-xs text-blue-11 hover:text-blue-12 transition-colors px-2 pt-1"
                  onClick={() => props.onNavigateTo?.("explorer")}
                >
                  Open API Explorer →
                </button>
              </Show>
            </div>
          </Show>

          {/* 4. KB context */}
          <SectionHeader
            title="KB Context"
            count={session.kbContextItems.length}
            open={kbOpen()}
            onToggle={() => setKbOpen((v) => !v)}
            icon={<BookOpen size={13} />}
          />
          <Show when={kbOpen()}>
            <div class="pl-3 space-y-1 pb-2">
              <For each={session.kbContextItems}>
                {(item) => (
                  <div class="py-1.5 px-2 rounded-lg hover:bg-gray-3">
                    <span class="text-xs text-gray-11 truncate block">{item}</span>
                  </div>
                )}
              </For>
              <Show when={session.kbContextItems.length === 0}>
                <p class="text-xs text-gray-9 px-2 py-1.5">No KB context injected</p>
              </Show>
              <Show when={props.onNavigateTo}>
                <button
                  type="button"
                  class="text-xs text-blue-11 hover:text-blue-12 transition-colors px-2 pt-1"
                  onClick={() => props.onNavigateTo?.("kb")}
                >
                  Open Knowledge Base →
                </button>
              </Show>
            </div>
          </Show>
        </div>
      </div>

      {/* Delete confirmation modal */}
      <Show when={deleteTarget()}>
        {(target) => (
          <AgentDeleteModal
            artifactType={target().type}
            artifactName={target().name}
            onConfirm={confirmDelete}
            onCancel={() => setDeleteTarget(null)}
          />
        )}
      </Show>
    </>
  );
}
