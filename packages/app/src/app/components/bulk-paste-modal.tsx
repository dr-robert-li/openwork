import { For, Show, createMemo, createSignal } from "solid-js";
import { X } from "lucide-solid";
import type { SecretType } from "../lib/openwork-server";
import type { Language } from "../../i18n";
import { t } from "../../i18n";

// ============================================================
// Parsing
// ============================================================

type ParsedRow = {
  keyName: string;
  value: string;
};

function parseBulkPaste(text: string): ParsedRow[] {
  const trimmed = text.trim();
  if (!trimmed) return [];

  // Try JSON object first: { KEY: "value", ... }
  try {
    const json = JSON.parse(trimmed) as Record<string, unknown>;
    if (typeof json === "object" && json !== null && !Array.isArray(json)) {
      return Object.entries(json)
        .filter(([, v]) => typeof v === "string" || typeof v === "number")
        .map(([k, v]) => ({ keyName: k.trim(), value: String(v) }))
        .filter((r) => r.keyName);
    }
  } catch {
    // not JSON
  }

  // Try .env format: KEY=VALUE (lines starting with KEY=)
  if (/^[A-Z_][A-Z0-9_]*=/im.test(trimmed)) {
    const rows: ParsedRow[] = [];
    for (const line of trimmed.split(/\r?\n/)) {
      const stripped = line.trim();
      if (!stripped || stripped.startsWith("#")) continue;
      const eqIdx = stripped.indexOf("=");
      if (eqIdx <= 0) continue;
      const key = stripped.slice(0, eqIdx).trim();
      let val = stripped.slice(eqIdx + 1).trim();
      // Strip quotes
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key) rows.push({ keyName: key, value: val });
    }
    if (rows.length > 0) return rows;
  }

  // Try CSV/TSV: lines with tab or comma separators
  const rows: ParsedRow[] = [];
  for (const line of trimmed.split(/\r?\n/)) {
    const stripped = line.trim();
    if (!stripped) continue;
    const sep = stripped.includes("\t") ? "\t" : ",";
    const parts = stripped.split(sep).map((p) => p.trim().replace(/^["']|["']$/g, ""));
    if (parts.length >= 2 && parts[0] && parts[1] !== undefined) {
      rows.push({ keyName: parts[0], value: parts[1] });
    }
  }
  return rows;
}

// ============================================================
// Component
// ============================================================

type BulkPasteModalProps = {
  open: boolean;
  onClose: () => void;
  onConfirm: (rows: Array<{ keyName: string; value: string; mcpServerName: string }>) => Promise<void>;
  mcpServers: string[];
  language: Language;
};

export default function BulkPasteModal(props: BulkPasteModalProps) {
  const tr = (key: string) => t(key, props.language);

  const [pasteText, setPasteText] = createSignal("");
  const [selectedServer, setSelectedServer] = createSignal(props.mcpServers[0] ?? "");
  const [busy, setBusy] = createSignal(false);
  const [error, setError] = createSignal<string | null>(null);

  const parsedRows = createMemo(() => parseBulkPaste(pasteText()));

  const handleClose = () => {
    setPasteText("");
    setError(null);
    setBusy(false);
    props.onClose();
  };

  const handleConfirm = async () => {
    const server = selectedServer().trim();
    if (!server) {
      setError("Please select an MCP server.");
      return;
    }
    const rows = parsedRows();
    if (rows.length === 0) {
      setError("No secrets parsed from input.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await props.onConfirm(rows.map((r) => ({ ...r, mcpServerName: server })));
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create secrets");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Show when={props.open}>
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
        <div class="absolute inset-0 bg-gray-1/60 backdrop-blur-sm" onClick={handleClose} />

        <div class="relative w-full max-w-2xl bg-gray-2 border border-gray-6 rounded-2xl shadow-2xl overflow-hidden">
          {/* Header */}
          <div class="flex items-center justify-between px-6 py-4 border-b border-gray-6">
            <div>
              <h2 class="text-lg font-semibold text-gray-12">{tr("vault.bulk_paste")}</h2>
              <p class="text-sm text-gray-11">{tr("vault.bulk_paste_preview")}</p>
            </div>
            <button
              type="button"
              class="p-2 text-gray-11 hover:text-gray-12 hover:bg-gray-4 rounded-lg transition-colors"
              onClick={handleClose}
            >
              <X size={20} />
            </button>
          </div>

          {/* Content */}
          <div class="px-6 py-5 space-y-4">
            {/* MCP server selector */}
            <div>
              <label class="block text-xs font-medium text-gray-11 mb-1">MCP Server (required)</label>
              <select
                class="w-full rounded-lg border border-gray-6 bg-gray-1 px-3 py-2 text-sm text-gray-12 focus:outline-none focus:ring-2 focus:ring-dls-accent/20"
                value={selectedServer()}
                onChange={(e) => setSelectedServer(e.currentTarget.value)}
              >
                <option value="">— select server —</option>
                <For each={props.mcpServers}>
                  {(name) => <option value={name}>{name}</option>}
                </For>
              </select>
            </div>

            {/* Paste area */}
            <div>
              <label class="block text-xs font-medium text-gray-11 mb-1">
                Paste secrets (.env, CSV/TSV, or JSON)
              </label>
              <textarea
                class="w-full h-40 rounded-lg border border-gray-6 bg-gray-1 px-3 py-2 text-sm font-mono text-gray-12 focus:outline-none focus:ring-2 focus:ring-dls-accent/20 resize-none"
                placeholder={"KEY1=value1\nKEY2=value2\n# or JSON: {\"KEY1\": \"value1\"}"}
                value={pasteText()}
                onInput={(e) => setPasteText(e.currentTarget.value)}
              />
            </div>

            {/* Preview table */}
            <Show when={parsedRows().length > 0}>
              <div>
                <p class="text-xs font-medium text-gray-11 mb-1">
                  Preview ({parsedRows().length} secret{parsedRows().length !== 1 ? "s" : ""})
                </p>
                <div class="max-h-40 overflow-y-auto rounded-lg border border-gray-6">
                  <table class="w-full text-xs">
                    <thead class="bg-gray-3 sticky top-0">
                      <tr>
                        <th class="py-1 px-2 text-left text-gray-10 font-medium">{tr("vault.columns.key_name")}</th>
                        <th class="py-1 px-2 text-left text-gray-10 font-medium">Value (masked)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <For each={parsedRows()}>
                        {(row) => (
                          <tr class="border-t border-gray-6">
                            <td class="py-1 px-2 font-mono text-gray-12">{row.keyName}</td>
                            <td class="py-1 px-2 font-mono text-gray-10">**********</td>
                          </tr>
                        )}
                      </For>
                    </tbody>
                  </table>
                </div>
              </div>
            </Show>

            {/* Error */}
            <Show when={error()}>
              <p class="text-xs text-red-11">{error()}</p>
            </Show>
          </div>

          {/* Footer */}
          <div class="flex items-center justify-end gap-2 px-6 py-4 border-t border-gray-6">
            <button
              type="button"
              class="px-4 py-2 text-sm rounded-lg border border-gray-6 text-gray-11 hover:bg-gray-3 transition-colors"
              onClick={handleClose}
              disabled={busy()}
            >
              {tr("common.cancel")}
            </button>
            <button
              type="button"
              class="px-4 py-2 text-sm rounded-lg bg-dls-accent text-white hover:bg-[var(--dls-accent-hover)] transition-colors disabled:opacity-50"
              onClick={handleConfirm}
              disabled={busy() || parsedRows().length === 0 || !selectedServer()}
            >
              {busy() ? "Creating..." : `Import ${parsedRows().length} secret${parsedRows().length !== 1 ? "s" : ""}`}
            </button>
          </div>
        </div>
      </div>
    </Show>
  );
}
