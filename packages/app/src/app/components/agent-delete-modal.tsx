import {
  For,
  Show,
  createMemo,
  createSignal,
  type JSX,
} from "solid-js";
import { AlertTriangle, X } from "lucide-solid";
import Button from "./button";

// ============================================================
// Props
// ============================================================

export type AgentDeleteModalProps = {
  artifactType: "mcp" | "tool" | "skill";
  artifactName: string;
  affectedItems?: string[];
  onConfirm: () => void;
  onCancel: () => void;
};

// ============================================================
// AgentDeleteModal
// ============================================================

export default function AgentDeleteModal(props: AgentDeleteModalProps): JSX.Element {
  const [confirmInput, setConfirmInput] = createSignal("");

  const isConfirmed = createMemo(() => confirmInput().trim() === props.artifactName);

  const typeLabel = () => {
    switch (props.artifactType) {
      case "mcp":
        return "MCP Server";
      case "tool":
        return "Tool";
      case "skill":
        return "Skill";
      default:
        return props.artifactType;
    }
  };

  return (
    <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
      {/* Backdrop */}
      <div
        class="absolute inset-0 bg-gray-1/70 backdrop-blur-sm"
        onClick={props.onCancel}
      />

      <div class="relative w-full max-w-md bg-gray-2 border border-gray-6 rounded-2xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div class="flex items-center justify-between px-6 py-4 border-b border-gray-6">
          <div class="flex items-center gap-2">
            <AlertTriangle size={18} class="text-red-11 shrink-0" />
            <h2 class="text-base font-semibold text-gray-12">
              Delete {typeLabel()}: {props.artifactName}
            </h2>
          </div>
          <button
            type="button"
            class="p-2 text-gray-10 hover:text-gray-12 hover:bg-gray-4 rounded-lg transition-colors"
            onClick={props.onCancel}
          >
            <X size={16} />
          </button>
        </div>

        {/* Content */}
        <div class="px-6 py-5 space-y-4">
          {/* Impact assessment */}
          <Show when={props.affectedItems && props.affectedItems.length > 0}>
            <div>
              <div class="text-xs font-medium text-gray-10 uppercase tracking-wider mb-2">
                This will also affect
              </div>
              <div class="rounded-lg border border-amber-6 bg-amber-2 px-4 py-3 space-y-1">
                <For each={props.affectedItems}>
                  {(item) => (
                    <div class="text-sm text-amber-11">• {item}</div>
                  )}
                </For>
              </div>
            </div>
          </Show>

          {/* Typed confirmation */}
          <div>
            <label class="block text-sm text-gray-11 mb-2">
              Type <span class="font-mono font-medium text-gray-12">'{props.artifactName}'</span> to confirm deletion
            </label>
            <input
              type="text"
              class="w-full px-3 py-2 text-sm bg-gray-1 border border-gray-6 rounded-lg text-gray-12 placeholder-gray-9 focus:outline-none focus:border-red-7 font-mono"
              placeholder={props.artifactName}
              value={confirmInput()}
              onInput={(e) => setConfirmInput(e.currentTarget.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && isConfirmed()) {
                  props.onConfirm();
                }
              }}
            />
            <p class="mt-1 text-xs text-gray-9">
              This action cannot be undone.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div class="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-6">
          <Button variant="ghost" onClick={props.onCancel}>
            Cancel
          </Button>
          <button
            type="button"
            class="px-4 py-2 text-sm font-medium rounded-xl transition-colors disabled:opacity-40 disabled:cursor-not-allowed bg-red-9 text-white hover:bg-red-10 border border-red-9 hover:border-red-10"
            onClick={props.onConfirm}
            disabled={!isConfirmed()}
          >
            Delete {typeLabel()}
          </button>
        </div>
      </div>
    </div>
  );
}
