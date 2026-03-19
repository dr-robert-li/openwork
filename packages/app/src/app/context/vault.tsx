import {
  createContext,
  createSignal,
  useContext,
  type ParentProps,
} from "solid-js";
import { createStore } from "solid-js/store";
import type {
  SecretMeta,
  SecretType,
  OpenworkAuditEntry,
  OpenworkServerClient,
} from "../lib/openwork-server";

// ============================================================
// Types
// ============================================================

export type VaultState = {
  secrets: SecretMeta[];
  loading: boolean;
  error: string | null;
  expiringCount: number;
};

const EXPIRY_WARNING_DAYS = 7;

function computeExpiringCount(secrets: SecretMeta[]): number {
  const warnThreshold = Date.now() + EXPIRY_WARNING_DAYS * 24 * 60 * 60 * 1000;
  return secrets.filter((s) => s.expiresAt !== undefined && s.expiresAt <= warnThreshold).length;
}

// ============================================================
// Context
// ============================================================

type VaultContextValue = {
  state: VaultState;
  fetchSecrets: () => Promise<void>;
  createSecret: (data: {
    keyName: string;
    value: string;
    mcpServerName: string;
    secretType?: SecretType;
    description?: string;
    expiresAt?: number;
  }) => Promise<SecretMeta>;
  updateSecret: (secretId: string, data: { value: string; description?: string; expiresAt?: number; secretType?: SecretType }) => Promise<SecretMeta>;
  deleteSecret: (secretId: string) => Promise<void>;
  revealSecret: (secretId: string) => Promise<string>;
  rotateSecret: (secretId: string, data: { newValue: string; overlapMinutes?: number }) => Promise<SecretMeta>;
  completeRotation: (secretId: string) => Promise<SecretMeta>;
  cancelRotation: (secretId: string) => Promise<SecretMeta>;
  testVaultConnection: (mcpServerName: string) => Promise<{ ok: boolean; error?: string }>;
  fetchSecretAudit: (secretId: string) => Promise<OpenworkAuditEntry[]>;
};

const VaultContext = createContext<VaultContextValue | undefined>(undefined);

// ============================================================
// Provider
// ============================================================

export function VaultProvider(
  props: ParentProps & {
    workspaceId: string;
    client: OpenworkServerClient;
  },
) {
  const [state, setState] = createStore<VaultState>({
    secrets: [],
    loading: false,
    error: null,
    expiringCount: 0,
  });

  const fetchSecrets = async () => {
    setState("loading", true);
    setState("error", null);
    try {
      const result = await props.client.listSecrets(props.workspaceId);
      const secrets = result.items ?? [];
      setState("secrets", secrets);
      setState("expiringCount", computeExpiringCount(secrets));
    } catch (err) {
      setState("error", err instanceof Error ? err.message : "Failed to load secrets");
    } finally {
      setState("loading", false);
    }
  };

  const createSecret = async (data: {
    keyName: string;
    value: string;
    mcpServerName: string;
    secretType?: SecretType;
    description?: string;
    expiresAt?: number;
  }) => {
    const meta = await props.client.createSecret(props.workspaceId, data);
    await fetchSecrets();
    return meta;
  };

  const updateSecret = async (
    secretId: string,
    data: { value: string; description?: string; expiresAt?: number; secretType?: SecretType },
  ) => {
    const meta = await props.client.updateSecret(props.workspaceId, secretId, data);
    await fetchSecrets();
    return meta;
  };

  const deleteSecret = async (secretId: string) => {
    await props.client.deleteSecret(props.workspaceId, secretId);
    await fetchSecrets();
  };

  const revealSecret = async (secretId: string): Promise<string> => {
    const result = await props.client.revealSecret(props.workspaceId, secretId);
    return result.value;
  };

  const rotateSecret = async (secretId: string, data: { newValue: string; overlapMinutes?: number }) => {
    const meta = await props.client.rotateSecret(props.workspaceId, secretId, data);
    await fetchSecrets();
    return meta;
  };

  const completeRotation = async (secretId: string) => {
    const meta = await props.client.completeRotation(props.workspaceId, secretId);
    await fetchSecrets();
    return meta;
  };

  const cancelRotation = async (secretId: string) => {
    const meta = await props.client.cancelRotation(props.workspaceId, secretId);
    await fetchSecrets();
    return meta;
  };

  const testVaultConnection = async (mcpServerName: string) => {
    return props.client.testVaultConnection(props.workspaceId, { mcpServerName });
  };

  const fetchSecretAudit = async (secretId: string): Promise<OpenworkAuditEntry[]> => {
    const result = await props.client.listVaultAudit(props.workspaceId, { secretId });
    return result.items;
  };

  const value: VaultContextValue = {
    get state() {
      return state;
    },
    fetchSecrets,
    createSecret,
    updateSecret,
    deleteSecret,
    revealSecret,
    rotateSecret,
    completeRotation,
    cancelRotation,
    testVaultConnection,
    fetchSecretAudit,
  };

  return <VaultContext.Provider value={value}>{props.children}</VaultContext.Provider>;
}

// ============================================================
// Hook
// ============================================================

export function useVault(): VaultContextValue {
  const ctx = useContext(VaultContext);
  if (!ctx) {
    throw new Error("useVault must be used inside a VaultProvider");
  }
  return ctx;
}
