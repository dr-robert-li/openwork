import {
  For,
  Show,
  createSignal,
  onCleanup,
} from "solid-js";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  Loader2,
  RotateCw,
  Trash2,
  XCircle,
} from "lucide-solid";
import type { SecretMeta, OpenworkAuditEntry } from "../lib/openwork-server";
import type { Language } from "../../i18n";
import { t } from "../../i18n";
import { useVault } from "../context/vault";

// ============================================================
// Types
// ============================================================

type SecretRowProps = {
  secret: SecretMeta;
  userTokenHash?: string;
  userScope: "owner" | "collaborator" | "viewer";
  language: Language;
  selected?: boolean;
  onSelect?: (secretId: string, checked: boolean) => void;
  onRevealChange?: (secretId: string, value: string | null) => void;
  onDelete: (secretId: string) => void;
  onRotate: (secretId: string) => void;
  onCompleteRotation?: (secretId: string) => void;
  onCancelRotation?: (secretId: string) => void;
};

// ============================================================
// Helpers
// ============================================================

function formatDate(ms: number): string {
  return new Date(ms).toLocaleString();
}

function formatRelativeTime(ms: number): string {
  const diff = Date.now() - ms;
  const secs = Math.floor(diff / 1000);
  if (secs < 60) return "just now";
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function expiryClass(expiresAt?: number): string {
  if (!expiresAt) return "";
  const warnThreshold = Date.now() + 7 * 24 * 60 * 60 * 1000;
  if (expiresAt <= Date.now()) return "bg-red-2";
  if (expiresAt <= warnThreshold) return "bg-yellow-2";
  return "";
}

// ============================================================
// SecretRow component
// ============================================================

export default function SecretRow(props: SecretRowProps) {
  const vault = useVault();
  const tr = (key: string) => t(key, props.language);

  const [revealedValue, setRevealedValue] = createSignal<string | null>(null);
  const [revealing, setRevealing] = createSignal(false);
  const [expanded, setExpanded] = createSignal(false);
  const [auditEntries, setAuditEntries] = createSignal<OpenworkAuditEntry[] | null>(null);
  const [auditLoading, setAuditLoading] = createSignal(false);
  const [auditError, setAuditError] = createSignal<string | null>(null);

  // Cache per-secret audit entries to avoid refetching
  const [auditCache] = createSignal(new Map<string, OpenworkAuditEntry[]>());
  const [rotationActionBusy, setRotationActionBusy] = createSignal(false);

  // Reset revealed value on cleanup (navigation away)
  onCleanup(() => {
    setRevealedValue(null);
    props.onRevealChange?.(props.secret.id, null);
  });

  const canReveal = () => {
    if (props.userScope === "owner") return true;
    if (props.userScope === "collaborator") {
      return props.secret.createdBy === props.userTokenHash;
    }
    return false;
  };

  const canDelete = () => props.userScope === "owner";
  const canRotate = () => props.userScope === "owner";

  const hasPendingRotation = () => props.secret.rotation?.status === "pending";
  const overlapExpired = () => {
    const rot = props.secret.rotation;
    return rot !== undefined && rot.overlapUntil < Date.now();
  };

  const handleCompleteRotation = async () => {
    setRotationActionBusy(true);
    try {
      await vault.completeRotation(props.secret.id);
      props.onCompleteRotation?.(props.secret.id);
    } catch {
      // ignore
    } finally {
      setRotationActionBusy(false);
    }
  };

  const handleCancelRotation = async () => {
    setRotationActionBusy(true);
    try {
      await vault.cancelRotation(props.secret.id);
      props.onCancelRotation?.(props.secret.id);
    } catch {
      // ignore
    } finally {
      setRotationActionBusy(false);
    }
  };

  const handleToggleReveal = async () => {
    if (revealedValue() !== null) {
      setRevealedValue(null);
      props.onRevealChange?.(props.secret.id, null);
      return;
    }
    if (!canReveal()) return;
    setRevealing(true);
    try {
      const value = await vault.revealSecret(props.secret.id);
      setRevealedValue(value);
      props.onRevealChange?.(props.secret.id, value);
    } catch {
      // ignore
    } finally {
      setRevealing(false);
    }
  };

  const handleExpandToggle = async () => {
    const newExpanded = !expanded();
    setExpanded(newExpanded);
    if (!newExpanded) return;

    const secretId = props.secret.id;
    const cached = auditCache().get(secretId);
    if (cached) {
      setAuditEntries(cached);
      return;
    }

    setAuditLoading(true);
    setAuditError(null);
    try {
      const entries = await vault.fetchSecretAudit(secretId);
      auditCache().set(secretId, entries);
      setAuditEntries(entries);
    } catch (err) {
      setAuditError(err instanceof Error ? err.message : "Failed to load history");
    } finally {
      setAuditLoading(false);
    }
  };

  const rowBg = () => {
    if (hasPendingRotation()) return "";
    return expiryClass(props.secret.expiresAt);
  };

  return (
    <>
      {/* Main row */}
      <tr class={`border-b border-gray-6 hover:bg-gray-3 ${rowBg()} transition-colors`}>
        {/* Expand chevron + checkbox column */}
        <td class="py-1 px-2 w-10">
          <div class="flex items-center gap-1">
            <Show when={props.onSelect}>
              <input
                type="checkbox"
                class="h-3 w-3 rounded border border-gray-7 accent-dls-accent cursor-pointer"
                checked={props.selected ?? false}
                onChange={(e) => props.onSelect?.(props.secret.id, e.currentTarget.checked)}
              />
            </Show>
            <button
              class="text-gray-9 hover:text-gray-12 transition-colors"
              onClick={handleExpandToggle}
              title={expanded() ? tr("vault.history.collapse") : tr("vault.history.expand")}
            >
              <Show when={expanded()} fallback={<ChevronRight size={14} />}>
                <ChevronDown size={14} />
              </Show>
            </button>
          </div>
        </td>

        {/* Key name */}
        <td class="py-1 px-2 font-mono text-xs text-gray-12 max-w-[180px] truncate">
          {props.secret.keyName}
          <Show when={hasPendingRotation()}>
            <Show
              when={overlapExpired()}
              fallback={
                <span class="ml-1 px-1 py-0.5 text-[10px] rounded bg-blue-3 text-blue-11 font-medium">
                  {tr("vault.rotation.pending")}
                </span>
              }
            >
              <span class="ml-1 px-1 py-0.5 text-[10px] rounded bg-yellow-3 text-yellow-11 font-medium">
                {tr("vault.rotation.expired")}
              </span>
            </Show>
          </Show>
        </td>

        {/* MCP server */}
        <td class="py-1 px-2 text-xs text-gray-11 max-w-[140px] truncate">
          {props.secret.mcpServerName}
        </td>

        {/* Type */}
        <td class="py-1 px-2 text-xs text-gray-10">
          {props.secret.secretType ?? "—"}
        </td>

        {/* Value cell: masked or revealed */}
        <td class="py-1 px-2">
          <div class="flex items-center gap-1">
            <span class="font-mono text-xs text-gray-10 select-none">
              {revealedValue() !== null ? revealedValue() : "**********"}
            </span>
            <Show when={canReveal()}>
              <button
                class="text-gray-9 hover:text-gray-12 transition-colors ml-1"
                onClick={handleToggleReveal}
                disabled={revealing()}
                title={revealedValue() !== null ? tr("vault.columns.hide_value") : tr("vault.columns.show_value")}
              >
                <Show when={revealing()}>
                  <Loader2 size={12} class="animate-spin" />
                </Show>
                <Show when={!revealing()}>
                  <Show when={revealedValue() !== null} fallback={<Eye size={12} />}>
                    <EyeOff size={12} />
                  </Show>
                </Show>
              </button>
            </Show>
          </div>
        </td>

        {/* Last modified */}
        <td class="py-1 px-2 text-xs text-gray-10">
          <span title={formatDate(props.secret.updatedAt)}>
            {formatRelativeTime(props.secret.updatedAt)}
          </span>
        </td>

        {/* Actions */}
        <td class="py-1 px-2">
          <div class="flex items-center gap-1">
            <Show when={canRotate() && !hasPendingRotation()}>
              <button
                class="text-gray-9 hover:text-blue-11 transition-colors"
                onClick={() => props.onRotate(props.secret.id)}
                title={tr("vault.rotation.start")}
              >
                <RotateCw size={12} />
              </button>
            </Show>
            <Show when={canDelete()}>
              <button
                class="text-gray-9 hover:text-red-11 transition-colors"
                onClick={() => props.onDelete(props.secret.id)}
                title={tr("common.delete")}
              >
                <Trash2 size={12} />
              </button>
            </Show>
          </div>
        </td>
      </tr>

      {/* Split-row display during active rotation */}
      <Show when={hasPendingRotation()}>
        <tr class="border-b border-gray-6 bg-gray-3/50">
          <td colSpan={7} class="py-0 px-0">
            <div class="border-l-4 border-blue-6 mx-0">
              {/* Old credential row (grayed out) */}
              <div class="flex items-center gap-2 px-4 py-1.5 bg-gray-3 text-gray-9 border-b border-gray-5">
                <span class="text-[10px] font-medium uppercase tracking-wide text-gray-8 w-16 flex-shrink-0">
                  {tr("vault.rotation.old_credential")}
                </span>
                <span class="font-mono text-xs text-gray-9">**********</span>
                <span class="text-[10px] text-gray-8 italic">({tr("vault.rotation.deactivating_after_overlap")})</span>
              </div>
              {/* New credential row (highlighted) */}
              <div class="flex items-center gap-2 px-4 py-1.5 bg-green-3">
                <span class="text-[10px] font-medium uppercase tracking-wide text-green-10 w-16 flex-shrink-0">
                  {tr("vault.rotation.new_credential")}
                </span>
                <span class="font-mono text-xs text-green-11">**********</span>
                <Show when={props.secret.rotation}>
                  {(rot) => (
                    <span class="text-[10px] text-green-10">
                      {tr("vault.rotation.overlap_until")}: {formatDate(rot().overlapUntil)}
                    </span>
                  )}
                </Show>
                {/* Complete / Cancel actions */}
                <div class="ml-auto flex items-center gap-1.5">
                  <Show when={rotationActionBusy()}>
                    <Loader2 size={11} class="animate-spin text-green-10" />
                  </Show>
                  <Show when={!rotationActionBusy()}>
                    <button
                      class="flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-green-9 text-white hover:bg-green-10 transition-colors font-medium"
                      onClick={handleCompleteRotation}
                      title={tr("vault.rotation.complete")}
                    >
                      <CheckCircle2 size={10} />
                      {tr("vault.rotation.complete")}
                    </button>
                    <button
                      class="flex items-center gap-1 px-2 py-0.5 text-[10px] rounded border border-gray-6 text-gray-10 hover:bg-gray-4 transition-colors"
                      onClick={handleCancelRotation}
                      title={tr("vault.rotation.cancel")}
                    >
                      <XCircle size={10} />
                      {tr("vault.rotation.cancel")}
                    </button>
                  </Show>
                </div>
              </div>
            </div>
          </td>
        </tr>
      </Show>

      {/* Expanded audit sub-table */}
      <Show when={expanded()}>
        <tr class="border-b border-gray-6 bg-gray-2">
          <td colSpan={7} class="py-1 pl-8 pr-2">
            <div class="border-l-2 border-gray-6 pl-3">
              <p class="text-xs font-semibold text-gray-10 mb-1">{tr("vault.audit.title")}</p>

              <Show when={auditLoading()}>
                <div class="flex items-center gap-1 text-xs text-gray-9 py-1">
                  <Loader2 size={11} class="animate-spin" />
                  <span>{tr("vault.history.loading")}</span>
                </div>
              </Show>

              <Show when={auditError()}>
                <p class="text-xs text-red-11 py-1">{auditError()}</p>
              </Show>

              <Show when={!auditLoading() && !auditError() && auditEntries() !== null}>
                <Show
                  when={auditEntries()!.length > 0}
                  fallback={<p class="text-xs text-gray-9 py-1">{tr("vault.history.empty")}</p>}
                >
                  <table class="w-full text-xs">
                    <thead>
                      <tr class="text-gray-9">
                        <th class="py-0.5 px-1 text-left font-normal">{tr("vault.audit.when")}</th>
                        <th class="py-0.5 px-1 text-left font-normal">{tr("vault.audit.action")}</th>
                        <th class="py-0.5 px-1 text-left font-normal">{tr("vault.audit.summary")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={auditEntries()!}>
                        {(entry) => (
                          <tr class="border-t border-gray-5">
                            <td class="py-0.5 px-1 text-gray-10 whitespace-nowrap" title={formatDate(entry.timestamp)}>
                              {formatRelativeTime(entry.timestamp)}
                            </td>
                            <td class="py-0.5 px-1 font-mono text-gray-11">{entry.action}</td>
                            <td class="py-0.5 px-1 text-gray-10 max-w-[300px] truncate">{entry.summary}</td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </Show>
              </Show>
            </div>
          </td>
        </tr>
      </Show>
    </>
  );
}
