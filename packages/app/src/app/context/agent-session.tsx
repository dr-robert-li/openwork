import {
  createContext,
  createSignal,
  useContext,
  type JSX,
} from "solid-js";
import { createStore, produce } from "solid-js/store";

// ============================================================
// Types
// ============================================================

export type AgentArtifact = {
  type: "mcp" | "tool" | "skill" | "api";
  name: string;
  timestamp: number;
  sessionId: string;
};

export type ExploredApi = {
  title: string;
  version: string;
  endpointCount: number;
  specUrl?: string;
};

export type AgentToastMessage = {
  text: string;
  undoFn?: () => void;
};

// ============================================================
// Context value shape
// ============================================================

export type AgentSessionContextValue = {
  panelOpen: () => boolean;
  artifacts: AgentArtifact[];
  exploredApis: ExploredApi[];
  kbContextItems: string[];
  hasBeenOpened: () => boolean;
  toastMessage: () => AgentToastMessage | null;
  registerArtifact: (artifact: AgentArtifact) => void;
  removeArtifact: (name: string) => void;
  togglePanel: () => void;
  addExploredApi: (api: ExploredApi) => void;
  setKbContextItems: (items: string[]) => void;
  clearToast: () => void;
};

// ============================================================
// Context
// ============================================================

const AgentSessionContext = createContext<AgentSessionContextValue | undefined>(undefined);

export function useAgentSession(): AgentSessionContextValue {
  const ctx = useContext(AgentSessionContext);
  if (!ctx) throw new Error("useAgentSession must be used within AgentSessionProvider");
  return ctx;
}

// ============================================================
// Provider
// ============================================================

export type AgentSessionProviderProps = {
  children: JSX.Element;
  approveDeleteFn?: (params: { artifactType: string; artifactName: string; confirmName: string }) => Promise<{ deleted: boolean }>;
};

export function AgentSessionProvider(props: AgentSessionProviderProps): JSX.Element {
  const [panelOpen, setPanelOpen] = createSignal(false);
  const [hasBeenOpened, setHasBeenOpened] = createSignal(false);
  const [toastMessage, setToastMessage] = createSignal<AgentToastMessage | null>(null);

  const [artifacts, setArtifacts] = createStore<AgentArtifact[]>([]);
  const [exploredApis, setExploredApis] = createStore<ExploredApi[]>([]);
  const [kbContextItems, setKbContextItems] = createStore<string[]>([]);

  let toastTimer: ReturnType<typeof setTimeout> | null = null;

  const clearToast = () => {
    setToastMessage(null);
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
  };

  const removeArtifact = (name: string) => {
    setArtifacts(produce((items) => {
      const idx = items.findIndex((a) => a.name === name);
      if (idx !== -1) items.splice(idx, 1);
    }));
  };

  const registerArtifact = (artifact: AgentArtifact) => {
    setArtifacts(produce((items) => {
      items.push(artifact);
    }));

    // Show toast
    if (toastTimer) clearTimeout(toastTimer);

    const undoFn = () => {
      removeArtifact(artifact.name);
      void props.approveDeleteFn?.({
        artifactType: artifact.type,
        artifactName: artifact.name,
        confirmName: artifact.name,
      });
      clearToast();
    };

    setToastMessage({
      text: `Agent created ${artifact.type}: ${artifact.name}`,
      undoFn,
    });

    toastTimer = setTimeout(() => {
      setToastMessage(null);
      toastTimer = null;
    }, 8000);

    // Auto-open panel only if it has been opened before (per RESEARCH.md Pitfall 5)
    if (hasBeenOpened()) {
      setPanelOpen(true);
    }
  };

  const togglePanel = () => {
    const next = !panelOpen();
    setPanelOpen(next);
    if (next) setHasBeenOpened(true);
  };

  const addExploredApi = (api: ExploredApi) => {
    setExploredApis(produce((items) => {
      items.push(api);
    }));
  };

  const ctx: AgentSessionContextValue = {
    panelOpen,
    artifacts,
    exploredApis,
    kbContextItems,
    hasBeenOpened,
    toastMessage,
    registerArtifact,
    removeArtifact,
    togglePanel,
    addExploredApi,
    setKbContextItems: (items: string[]) => {
      setKbContextItems(items);
    },
    clearToast,
  };

  // Render children + toast UI
  const Toast = (): JSX.Element | null => {
    const msg = toastMessage();
    if (!msg) return null;

    return (
      <div
        class="fixed bottom-4 right-4 z-50 flex items-center gap-3 bg-gray-2 border border-gray-6 shadow-xl rounded-xl px-4 py-3 text-sm text-gray-12 max-w-sm"
        role="status"
        aria-live="polite"
      >
        <span class="flex-1">{msg.text}</span>
        {msg.undoFn && (
          <button
            type="button"
            class="text-xs font-medium text-blue-11 hover:text-blue-12 transition-colors shrink-0"
            onClick={msg.undoFn}
          >
            Undo
          </button>
        )}
        <button
          type="button"
          class="text-gray-9 hover:text-gray-12 transition-colors shrink-0 text-xs"
          onClick={clearToast}
          aria-label="Dismiss"
        >
          ×
        </button>
      </div>
    );
  };

  // Use a render function to combine context and toast
  return AgentSessionContext.Provider({
    value: ctx,
    get children() {
      return [props.children, Toast()] as unknown as JSX.Element;
    },
  });
}
