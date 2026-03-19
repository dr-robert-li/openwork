import {
  For,
  Show,
  createMemo,
  createSignal,
  onCleanup,
  onMount,
} from "solid-js";
import {
  ChevronDown,
  Key,
  Loader2,
  Plus,
  RotateCw,
  Upload,
} from "lucide-solid";
import type { SecretMeta, SecretType, OpenworkServerClient } from "../lib/openwork-server";
import type { Language } from "../../i18n";
import { t } from "../../i18n";
import { VaultProvider, useVault } from "../context/vault";
import SecretRow from "../components/secret-row";
import BulkPasteModal from "../components/bulk-paste-modal";
import RotateSecretModal, { type RotateTarget } from "../components/rotate-secret-modal";

// ============================================================
// Types
// ============================================================

type SortColumn = "keyName" | "mcpServerName" | "secretType" | "updatedAt";
type SortDir = "asc" | "desc";

type VaultPageProps = {
  workspaceId: string;
  client: OpenworkServerClient;
  userTokenHash?: string;
  userScope: "owner" | "collaborator" | "viewer";
  language: Language;
};

// ============================================================
// Inner page (requires VaultProvider context)
// ============================================================

function VaultPageInner(props: VaultPageProps) {
  const vault = useVault();
  const tr = (key: string) => t(key, props.language);

  const [search, setSearch] = createSignal("");
  const [serverFilter, setServerFilter] = createSignal("all");
  const [sortCol, setSortCol] = createSignal<SortColumn>("updatedAt");
  const [sortDir, setSortDir] = createSignal<SortDir>("desc");
  const [bulkPasteOpen, setBulkPasteOpen] = createSignal(false);
  const [addRow, setAddRow] = createSignal(false);

  // Multi-select state for bulk rotate
  const [selectedIds, setSelectedIds] = createSignal<Set<string>>(new Set());
  const [rotateModalOpen, setRotateModalOpen] = createSignal(false);
  const [rotateTargets, setRotateTargets] = createSignal<RotateTarget[]>([]);

  // New row inline state
  const [newKeyName, setNewKeyName] = createSignal("");
  const [newValue, setNewValue] = createSignal("");
  const [newServer, setNewServer] = createSignal("");
  const [newType, setNewType] = createSignal<SecretType | "">("");
  const [newDesc, setNewDesc] = createSignal("");
  const [newExpiry, setNewExpiry] = createSignal("");
  const [saveError, setSaveError] = createSignal<string | null>(null);
  const [saving, setSaving] = createSignal(false);

  onMount(() => {
    void vault.fetchSecrets();
  });

  // Reset revealed values on page leave
  onCleanup(() => {
    // Individual SecretRow components reset their own revealed values via onCleanup
  });

  // All unique server names for filter dropdown
  const serverNames = createMemo(() => {
    const names = new Set<string>();
    for (const s of vault.state.secrets) names.add(s.mcpServerName);
    return Array.from(names).sort();
  });

  const filtered = createMemo(() => {
    const q = search().toLowerCase();
    const sf = serverFilter();
    return vault.state.secrets.filter((s) => {
      if (sf !== "all" && s.mcpServerName !== sf) return false;
      if (q && !s.keyName.toLowerCase().includes(q) && !s.mcpServerName.toLowerCase().includes(q)) return false;
      return true;
    });
  });

  const sorted = createMemo(() => {
    const col = sortCol();
    const dir = sortDir();
    return [...filtered()].sort((a, b) => {
      const av = a[col] ?? "";
      const bv = b[col] ?? "";
      const cmp = av < bv ? -1 : av > bv ? 1 : 0;
      return dir === "asc" ? cmp : -cmp;
    });
  });

  const handleSort = (col: SortColumn) => {
    if (sortCol() === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortCol(col);
      setSortDir("asc");
    }
  };

  const handleDelete = async (secretId: string) => {
    if (!confirm("Delete this secret?")) return;
    try {
      await vault.deleteSecret(secretId);
    } catch {
      // ignore
    }
  };

  const handleRotate = (secretId: string) => {
    const secret = vault.state.secrets.find((s) => s.id === secretId);
    if (!secret) return;
    setRotateTargets([{ secretId: secret.id, keyName: secret.keyName, mcpServerName: secret.mcpServerName }]);
    setRotateModalOpen(true);
  };

  const handleBulkRotate = () => {
    const ids = selectedIds();
    const targets: RotateTarget[] = vault.state.secrets
      .filter((s) => ids.has(s.id))
      .map((s) => ({ secretId: s.id, keyName: s.keyName, mcpServerName: s.mcpServerName }));
    if (targets.length === 0) return;
    setRotateTargets(targets);
    setRotateModalOpen(true);
  };

  const handleRotateComplete = () => {
    setRotateModalOpen(false);
    setRotateTargets([]);
    setSelectedIds(new Set<string>());
  };

  const handleSelectSecret = (secretId: string, checked: boolean) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (checked) next.add(secretId);
      else next.delete(secretId);
      return next;
    });
  };

  const handleSaveNewRow = async () => {
    const keyName = newKeyName().trim();
    const value = newValue().trim();
    const mcpServerName = newServer().trim();
    if (!keyName || !value || !mcpServerName) {
      setSaveError("Key name, value, and MCP server are required.");
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      await vault.createSecret({
        keyName,
        value,
        mcpServerName,
        ...(newType() ? { secretType: newType() as SecretType } : {}),
        ...(newDesc().trim() ? { description: newDesc().trim() } : {}),
        ...(newExpiry().trim() ? { expiresAt: new Date(newExpiry().trim()).getTime() } : {}),
      });
      // Reset
      setNewKeyName("");
      setNewValue("");
      setNewServer("");
      setNewType("");
      setNewDesc("");
      setNewExpiry("");
      setAddRow(false);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Failed to create secret");
    } finally {
      setSaving(false);
    }
  };

  const handleBulkConfirm = async (
    rows: Array<{ keyName: string; value: string; mcpServerName: string }>,
  ) => {
    for (const row of rows) {
      await vault.createSecret(row);
    }
  };

  const sortIcon = (col: SortColumn) => {
    if (sortCol() !== col) return null;
    return sortDir() === "asc" ? " ↑" : " ↓";
  };

  const thClass = "py-1 px-2 text-left text-xs font-medium text-gray-10 cursor-pointer select-none hover:text-gray-12";

  return (
    <div class="flex flex-col h-full">
      {/* Header */}
      <div class="flex items-center justify-between px-4 py-3 border-b border-gray-6">
        <div class="flex items-center gap-2">
          <Key size={16} class="text-gray-10" />
          <h1 class="text-sm font-semibold text-gray-12">{tr("vault.title")}</h1>
          <Show when={vault.state.expiringCount > 0}>
            <span class="px-1.5 py-0.5 rounded text-xs bg-yellow-3 text-yellow-11 font-medium">
              {vault.state.expiringCount} expiring
            </span>
          </Show>
        </div>
        <div class="flex items-center gap-2">
          <Show when={props.userScope === "owner"}>
            <Show when={selectedIds().size > 0}>
              <button
                class="flex items-center gap-1 px-2 py-1 text-xs rounded-lg bg-blue-9 text-white hover:bg-blue-10 transition-colors"
                onClick={handleBulkRotate}
              >
                <RotateCw size={12} />
                {tr("vault.rotation.rotate_selected")} ({selectedIds().size})
              </button>
            </Show>
            <button
              class="flex items-center gap-1 px-2 py-1 text-xs rounded-lg border border-gray-6 text-gray-11 hover:bg-gray-3 transition-colors"
              onClick={() => setBulkPasteOpen(true)}
            >
              <Upload size={12} />
              {tr("vault.bulk_paste")}
            </button>
            <button
              class="flex items-center gap-1 px-2 py-1 text-xs rounded-lg bg-dls-accent text-white hover:bg-[var(--dls-accent-hover)] transition-colors"
              onClick={() => { setAddRow(true); setNewServer(serverNames()[0] ?? ""); }}
            >
              <Plus size={12} />
              {tr("vault.add_secret")}
            </button>
          </Show>
          <button
            class="p-1.5 text-gray-9 hover:text-gray-12 hover:bg-gray-3 rounded-lg transition-colors"
            onClick={() => vault.fetchSecrets()}
            title={t("common.refresh", props.language)}
          >
            <Show when={vault.state.loading}>
              <Loader2 size={14} class="animate-spin" />
            </Show>
            <Show when={!vault.state.loading}>
              <Loader2 size={14} />
            </Show>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div class="flex items-center gap-2 px-4 py-2 border-b border-gray-6 bg-gray-1">
        <input
          type="text"
          class="flex-1 max-w-xs px-2 py-1 text-xs rounded-lg border border-gray-6 bg-gray-2 text-gray-12 placeholder:text-gray-9 focus:outline-none focus:ring-2 focus:ring-dls-accent/20"
          placeholder={tr("vault.search_placeholder")}
          value={search()}
          onInput={(e) => setSearch(e.currentTarget.value)}
        />
        <div class="relative">
          <select
            class="pl-2 pr-6 py-1 text-xs rounded-lg border border-gray-6 bg-gray-2 text-gray-11 focus:outline-none focus:ring-2 focus:ring-dls-accent/20 appearance-none"
            value={serverFilter()}
            onChange={(e) => setServerFilter(e.currentTarget.value)}
          >
            <option value="all">All servers</option>
            <For each={serverNames()}>
              {(name) => <option value={name}>{name}</option>}
            </For>
          </select>
          <ChevronDown size={10} class="absolute right-2 top-1/2 -translate-y-1/2 text-gray-9 pointer-events-none" />
        </div>
        <span class="text-xs text-gray-9">{sorted().length} secrets</span>
      </div>

      {/* Error state */}
      <Show when={vault.state.error}>
        <div class="px-4 py-2 text-xs text-red-11 bg-red-2 border-b border-red-6">
          {vault.state.error}
        </div>
      </Show>

      {/* Table */}
      <div class="flex-1 overflow-auto">
        <table class="w-full bg-gray-1">
          <thead class="sticky top-0 bg-gray-2 border-b border-gray-6 z-10">
            <tr>
              <th class="py-1 px-2 w-10" />
              <th class={thClass} onClick={() => handleSort("keyName")}>
                {tr("vault.columns.key_name")}{sortIcon("keyName")}
              </th>
              <th class={thClass} onClick={() => handleSort("mcpServerName")}>
                {tr("vault.columns.server")}{sortIcon("mcpServerName")}
              </th>
              <th class={thClass} onClick={() => handleSort("secretType")}>
                {tr("vault.columns.type")}{sortIcon("secretType")}
              </th>
              <th class={`${thClass} cursor-default`}>{tr("vault.columns.value")}</th>
              <th class={thClass} onClick={() => handleSort("updatedAt")}>
                {tr("vault.columns.modified")}{sortIcon("updatedAt")}
              </th>
              <th class={`${thClass} cursor-default`}>{tr("vault.columns.actions")}</th>
            </tr>
          </thead>
          <tbody>
            {/* Inline add row */}
            <Show when={addRow()}>
              <tr class="border-b border-gray-6 bg-blue-2/30">
                <td class="py-1 px-2 w-6" />
                <td class="py-1 px-1">
                  <input
                    autofocus
                    class="w-full px-1 py-0.5 text-xs font-mono border border-gray-6 rounded bg-gray-1 text-gray-12 focus:outline-none focus:ring-1 focus:ring-dls-accent/40"
                    placeholder="KEY_NAME"
                    value={newKeyName()}
                    onInput={(e) => setNewKeyName(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") { setAddRow(false); setSaveError(null); }
                      if (e.key === "Enter") void handleSaveNewRow();
                    }}
                  />
                </td>
                <td class="py-1 px-1">
                  <select
                    class="w-full px-1 py-0.5 text-xs border border-gray-6 rounded bg-gray-1 text-gray-11 focus:outline-none"
                    value={newServer()}
                    onChange={(e) => setNewServer(e.currentTarget.value)}
                  >
                    <option value="">— server —</option>
                    <For each={serverNames()}>
                      {(name) => <option value={name}>{name}</option>}
                    </For>
                  </select>
                </td>
                <td class="py-1 px-1">
                  <select
                    class="w-full px-1 py-0.5 text-xs border border-gray-6 rounded bg-gray-1 text-gray-11 focus:outline-none"
                    value={newType()}
                    onChange={(e) => setNewType(e.currentTarget.value as SecretType | "")}
                  >
                    <option value="">— type —</option>
                    <option value="api_key">{tr("vault.secret_types.api_key")}</option>
                    <option value="oauth_token">{tr("vault.secret_types.oauth_token")}</option>
                    <option value="password">{tr("vault.secret_types.password")}</option>
                    <option value="certificate">{tr("vault.secret_types.certificate")}</option>
                  </select>
                </td>
                <td class="py-1 px-1">
                  <input
                    type="password"
                    class="w-full px-1 py-0.5 text-xs font-mono border border-gray-6 rounded bg-gray-1 text-gray-12 focus:outline-none focus:ring-1 focus:ring-dls-accent/40"
                    placeholder="secret value"
                    value={newValue()}
                    onInput={(e) => setNewValue(e.currentTarget.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") { setAddRow(false); setSaveError(null); }
                      if (e.key === "Enter") void handleSaveNewRow();
                    }}
                  />
                </td>
                <td class="py-1 px-1" colSpan={2}>
                  <div class="flex items-center gap-1">
                    <button
                      class="px-2 py-0.5 text-xs rounded bg-dls-accent text-white hover:bg-[var(--dls-accent-hover)] disabled:opacity-50"
                      onClick={handleSaveNewRow}
                      disabled={saving()}
                    >
                      {saving() ? "Saving..." : "Save"}
                    </button>
                    <button
                      class="px-2 py-0.5 text-xs rounded border border-gray-6 text-gray-11 hover:bg-gray-3"
                      onClick={() => { setAddRow(false); setSaveError(null); }}
                    >
                      Cancel
                    </button>
                    <Show when={saveError()}>
                      <span class="text-xs text-red-11">{saveError()}</span>
                    </Show>
                  </div>
                </td>
              </tr>
            </Show>

            {/* Secrets rows */}
            <For each={sorted()}>
              {(secret) => (
                <SecretRow
                  secret={secret}
                  userTokenHash={props.userTokenHash}
                  userScope={props.userScope}
                  language={props.language}
                  selected={selectedIds().has(secret.id)}
                  onSelect={props.userScope === "owner" ? handleSelectSecret : undefined}
                  onDelete={handleDelete}
                  onRotate={handleRotate}
                />
              )}
            </For>

            {/* Empty state */}
            <Show when={!vault.state.loading && sorted().length === 0 && !addRow()}>
              <tr>
                <td colSpan={7} class="py-12 text-center">
                  <Key size={24} class="mx-auto mb-2 text-gray-8" />
                  <p class="text-sm text-gray-10">
                    {search() || serverFilter() !== "all"
                      ? "No secrets match your filters."
                      : "No secrets yet. Click + to add one."}
                  </p>
                </td>
              </tr>
            </Show>
          </tbody>
        </table>
      </div>

      {/* Bulk paste modal */}
      <BulkPasteModal
        open={bulkPasteOpen()}
        onClose={() => setBulkPasteOpen(false)}
        onConfirm={handleBulkConfirm}
        mcpServers={serverNames()}
        language={props.language}
      />

      {/* Rotate secret modal (single or bulk) */}
      <RotateSecretModal
        open={rotateModalOpen()}
        targets={rotateTargets()}
        onClose={() => { setRotateModalOpen(false); setRotateTargets([]); }}
        onComplete={handleRotateComplete}
        language={props.language}
      />
    </div>
  );
}

// ============================================================
// Exported page (wraps with VaultProvider)
// ============================================================

export default function VaultPage(props: VaultPageProps) {
  return (
    <VaultProvider workspaceId={props.workspaceId} client={props.client}>
      <VaultPageInner {...props} />
    </VaultProvider>
  );
}
