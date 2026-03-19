import { For, Show, createSignal } from "solid-js";
import { CheckCircle2, Eye, EyeOff, Loader2, RotateCw, X, XCircle } from "lucide-solid";
import type { Language } from "../../i18n";
import { t } from "../../i18n";
import { useVault } from "../context/vault";

// ============================================================
// Types
// ============================================================

export type RotateTarget = {
  secretId: string;
  keyName: string;
  mcpServerName: string;
};

export type RotateSecretModalProps = {
  open: boolean;
  targets: RotateTarget[];
  onClose: () => void;
  onComplete: () => void;
  language: Language;
};

type TargetState = {
  newValue: string;
  showValue: boolean;
  testStatus: "idle" | "testing" | "passed" | "failed";
  testError: string | null;
};

// ============================================================
// Helpers
// ============================================================

const MIN_OVERLAP_MINUTES = 1;
const MAX_OVERLAP_MINUTES = 24 * 60; // 24 hours

function clampOverlap(val: number): number {
  if (isNaN(val) || val < MIN_OVERLAP_MINUTES) return MIN_OVERLAP_MINUTES;
  if (val > MAX_OVERLAP_MINUTES) return MAX_OVERLAP_MINUTES;
  return Math.floor(val);
}

// ============================================================
// RotateSecretModal component
// ============================================================

export default function RotateSecretModal(props: RotateSecretModalProps) {
  const vault = useVault();
  const tr = (key: string) => t(key, props.language);

  const isBulk = () => props.targets.length > 1;

  // Per-target state: keyed by secretId
  const makeInitialTargetStates = (): Record<string, TargetState> => {
    const states: Record<string, TargetState> = {};
    for (const target of props.targets) {
      states[target.secretId] = {
        newValue: "",
        showValue: false,
        testStatus: "idle",
        testError: null,
      };
    }
    return states;
  };

  const [targetStates, setTargetStates] = createSignal<Record<string, TargetState>>(
    makeInitialTargetStates(),
  );

  // Overlap window state
  const [overlapValue, setOverlapValue] = createSignal(60); // default 60 minutes
  const [overlapUnit, setOverlapUnit] = createSignal<"minutes" | "hours">("hours");

  // Global submission state
  const [submitting, setSubmitting] = createSignal(false);
  const [submitError, setSubmitError] = createSignal<string | null>(null);

  const overlapMinutes = () => {
    const v = overlapValue();
    const u = overlapUnit();
    return clampOverlap(u === "hours" ? v * 60 : v);
  };

  const updateTarget = (secretId: string, patch: Partial<TargetState>) => {
    setTargetStates((prev) => ({
      ...prev,
      [secretId]: { ...prev[secretId], ...patch },
    }));
  };

  const reset = () => {
    setTargetStates(makeInitialTargetStates());
    setOverlapValue(60);
    setOverlapUnit("hours");
    setSubmitting(false);
    setSubmitError(null);
  };

  const handleClose = () => {
    reset();
    props.onClose();
  };

  // Test connection for a single target using the new value
  const handleTestSingle = async (secretId: string, mcpServerName: string) => {
    const state = targetStates()[secretId];
    if (!state) return;

    const newValue = state.newValue.trim();
    if (!newValue) {
      updateTarget(secretId, { testStatus: "failed", testError: tr("vault.rotation.error_empty_value") });
      return;
    }

    updateTarget(secretId, { testStatus: "testing", testError: null });
    try {
      const result = await vault.testVaultConnection(mcpServerName);
      if (result.ok) {
        updateTarget(secretId, { testStatus: "passed", testError: null });
      } else {
        updateTarget(secretId, {
          testStatus: "failed",
          testError: result.error ?? tr("vault.rotation.test_failed"),
        });
      }
    } catch (err) {
      updateTarget(secretId, {
        testStatus: "failed",
        testError: err instanceof Error ? err.message : tr("vault.rotation.test_failed"),
      });
    }
  };

  // Test all targets and rotate on success
  const handleTestAndRotate = async () => {
    setSubmitError(null);

    const states = targetStates();
    // Validate all have new values
    for (const target of props.targets) {
      if (!states[target.secretId]?.newValue.trim()) {
        setSubmitError(tr("vault.rotation.error_empty_value"));
        return;
      }
    }

    setSubmitting(true);

    try {
      // Phase 1: test all connections
      const testResults = await Promise.all(
        props.targets.map(async (target) => {
          const newValue = states[target.secretId].newValue.trim();
          updateTarget(target.secretId, { testStatus: "testing", testError: null });
          try {
            const result = await vault.testVaultConnection(target.mcpServerName);
            if (result.ok) {
              updateTarget(target.secretId, { testStatus: "passed", testError: null });
              return { ok: true as const, secretId: target.secretId, newValue };
            } else {
              updateTarget(target.secretId, {
                testStatus: "failed",
                testError: result.error ?? tr("vault.rotation.test_failed"),
              });
              return { ok: false as const, secretId: target.secretId };
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : tr("vault.rotation.test_failed");
            updateTarget(target.secretId, { testStatus: "failed", testError: msg });
            return { ok: false as const, secretId: target.secretId };
          }
        }),
      );

      const failed = testResults.filter((r) => !r.ok);
      if (failed.length > 0) {
        setSubmitError(tr("vault.rotation.test_failed_block"));
        setSubmitting(false);
        return;
      }

      // Phase 2: rotate all (connection test passed)
      await Promise.all(
        testResults.map(async (r) => {
          if (!r.ok) return;
          await vault.rotateSecret(r.secretId, {
            newValue: r.newValue,
            overlapMinutes: overlapMinutes(),
          });
        }),
      );

      reset();
      props.onComplete();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : tr("vault.rotation.error_generic"));
    } finally {
      setSubmitting(false);
    }
  };

  const allPassed = () => {
    const states = targetStates();
    return props.targets.every((t) => states[t.secretId]?.testStatus === "passed");
  };

  return (
    <Show when={props.open}>
      <div class="fixed inset-0 z-50 flex items-center justify-center p-4">
        {/* Backdrop */}
        <div
          class="absolute inset-0 bg-gray-1/60 backdrop-blur-sm"
          onClick={handleClose}
        />

        {/* Modal card */}
        <div class="relative w-full max-w-lg bg-gray-2 border border-gray-6 rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col">
          {/* Header */}
          <div class="flex items-center justify-between px-6 py-4 border-b border-gray-6 flex-shrink-0">
            <div class="flex items-center gap-2">
              <RotateCw size={16} class="text-blue-11" />
              <h2 class="text-base font-semibold text-gray-12">
                {isBulk() ? tr("vault.rotation.bulk_title") : tr("vault.rotation.modal_title")}
              </h2>
            </div>
            <button
              type="button"
              class="p-2 text-gray-11 hover:text-gray-12 hover:bg-gray-4 rounded-lg transition-colors"
              onClick={handleClose}
            >
              <X size={18} />
            </button>
          </div>

          {/* Scrollable body */}
          <div class="flex-1 overflow-y-auto px-6 py-5 space-y-5">
            {/* Per-target new value inputs */}
            <For each={props.targets}>
              {(target) => {
                const state = () => targetStates()[target.secretId];
                return (
                  <div class="space-y-2">
                    {/* Label: key name + server (important for bulk) */}
                    <Show when={isBulk()}>
                      <p class="text-xs font-semibold text-gray-11">
                        <span class="font-mono text-gray-12">{target.keyName}</span>
                        {" "}
                        <span class="text-gray-9">({target.mcpServerName})</span>
                      </p>
                    </Show>
                    <Show when={!isBulk()}>
                      <p class="text-xs text-gray-10">
                        {tr("vault.rotation.rotating_key")}:{" "}
                        <span class="font-mono font-semibold text-gray-12">{target.keyName}</span>
                        {" "}<span class="text-gray-9">on {target.mcpServerName}</span>
                      </p>
                    </Show>

                    {/* New value input */}
                    <div>
                      <label class="block text-xs font-medium text-gray-10 mb-1">
                        {tr("vault.rotation.new_value")}
                      </label>
                      <div class="relative">
                        <input
                          type={state().showValue ? "text" : "password"}
                          class="w-full px-2 py-1.5 pr-8 text-xs font-mono border border-gray-6 rounded-lg bg-gray-1 text-gray-12 placeholder:text-gray-9 focus:outline-none focus:ring-2 focus:ring-dls-accent/20"
                          placeholder={tr("vault.rotation.new_value_placeholder")}
                          value={state().newValue}
                          onInput={(e) => updateTarget(target.secretId, { newValue: e.currentTarget.value, testStatus: "idle", testError: null })}
                          disabled={submitting()}
                        />
                        <button
                          type="button"
                          class="absolute right-2 top-1/2 -translate-y-1/2 text-gray-9 hover:text-gray-12 transition-colors"
                          onClick={() => updateTarget(target.secretId, { showValue: !state().showValue })}
                          tabIndex={-1}
                        >
                          <Show when={state().showValue} fallback={<Eye size={12} />}>
                            <EyeOff size={12} />
                          </Show>
                        </button>
                      </div>
                    </div>

                    {/* Individual test status indicator */}
                    <Show when={state().testStatus !== "idle"}>
                      <div class={`flex items-center gap-1.5 text-xs rounded-lg px-2 py-1 ${
                        state().testStatus === "testing" ? "bg-blue-2 text-blue-11" :
                        state().testStatus === "passed" ? "bg-green-2 text-green-11" :
                        "bg-red-2 text-red-11"
                      }`}>
                        <Show when={state().testStatus === "testing"}>
                          <Loader2 size={11} class="animate-spin flex-shrink-0" />
                          <span>{tr("vault.rotation.testing")}</span>
                        </Show>
                        <Show when={state().testStatus === "passed"}>
                          <CheckCircle2 size={11} class="flex-shrink-0" />
                          <span>{tr("vault.rotation.test_passed")}</span>
                        </Show>
                        <Show when={state().testStatus === "failed"}>
                          <XCircle size={11} class="flex-shrink-0" />
                          <span>{state().testError ?? tr("vault.rotation.test_failed")}</span>
                        </Show>
                      </div>
                    </Show>
                  </div>
                );
              }}
            </For>

            {/* Overlap window config */}
            <div class="border-t border-gray-6 pt-4">
              <label class="block text-xs font-medium text-gray-10 mb-2">
                {tr("vault.rotation.overlap_window")}
              </label>
              <div class="flex items-center gap-2">
                <input
                  type="number"
                  class="w-20 px-2 py-1.5 text-xs border border-gray-6 rounded-lg bg-gray-1 text-gray-12 focus:outline-none focus:ring-2 focus:ring-dls-accent/20"
                  min={overlapUnit() === "hours" ? 1 : MIN_OVERLAP_MINUTES}
                  max={overlapUnit() === "hours" ? 24 : MAX_OVERLAP_MINUTES}
                  value={overlapValue()}
                  onInput={(e) => {
                    const v = parseInt(e.currentTarget.value, 10);
                    setOverlapValue(isNaN(v) ? 1 : v);
                  }}
                  disabled={submitting()}
                />
                <select
                  class="px-2 py-1.5 text-xs border border-gray-6 rounded-lg bg-gray-1 text-gray-11 focus:outline-none focus:ring-2 focus:ring-dls-accent/20"
                  value={overlapUnit()}
                  onChange={(e) => {
                    const unit = e.currentTarget.value as "minutes" | "hours";
                    setOverlapUnit(unit);
                    // Convert current value to keep effective overlap the same
                    if (unit === "hours") {
                      setOverlapValue(Math.max(1, Math.min(24, Math.round(overlapValue() / 60))));
                    } else {
                      setOverlapValue(Math.max(1, Math.min(MAX_OVERLAP_MINUTES, overlapValue() * 60)));
                    }
                  }}
                  disabled={submitting()}
                >
                  <option value="minutes">{tr("vault.rotation.minutes")}</option>
                  <option value="hours">{tr("vault.rotation.hours")}</option>
                </select>
                <span class="text-xs text-gray-9">
                  ({overlapMinutes()} {tr("vault.rotation.min_overlap")} – {MAX_OVERLAP_MINUTES} {tr("vault.rotation.max_overlap")})
                </span>
              </div>
              <p class="mt-1 text-[11px] text-gray-9">
                {tr("vault.rotation.overlap_hint")}
              </p>
            </div>

            {/* Submit error */}
            <Show when={submitError()}>
              <div class="rounded-lg bg-red-2 border border-red-6 px-3 py-2 text-xs text-red-11">
                {submitError()}
              </div>
            </Show>
          </div>

          {/* Footer */}
          <div class="flex items-center justify-end gap-3 px-6 py-4 border-t border-gray-6 bg-gray-2/50 flex-shrink-0">
            <button
              type="button"
              class="px-3 py-1.5 text-xs rounded-lg border border-gray-6 text-gray-11 hover:bg-gray-3 transition-colors"
              onClick={handleClose}
              disabled={submitting()}
            >
              {tr("vault.rotation.cancel")}
            </button>
            <button
              type="button"
              class={`flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-lg font-medium transition-colors ${
                allPassed()
                  ? "bg-green-9 text-white hover:bg-green-10"
                  : "bg-dls-accent text-white hover:bg-[var(--dls-accent-hover)]"
              } disabled:opacity-50 disabled:cursor-not-allowed`}
              onClick={handleTestAndRotate}
              disabled={submitting()}
            >
              <Show when={submitting()}>
                <Loader2 size={13} class="animate-spin" />
              </Show>
              <Show when={!submitting()}>
                <RotateCw size={13} />
              </Show>
              {tr("vault.rotation.test_and_rotate")}
            </button>
          </div>
        </div>
      </div>
    </Show>
  );
}
