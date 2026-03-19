import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { dirname } from "node:path";
import { readFile, writeFile } from "node:fs/promises";

import type { Actor } from "./types.js";
import { ApiError } from "./errors.js";
import { ensureDir, exists, shortId } from "./utils.js";
import { recordVaultAudit } from "./vault-audit.js";

// ============================================================
// Types
// ============================================================

export type SecretType = "api_key" | "oauth_token" | "password" | "certificate" | "other";

export type RotationState = {
  status: "pending";
  pendingEncryptedValue: string;
  pendingIv: string;
  pendingAuthTag: string;
  overlapUntil: number;
};

export type SecretRecord = {
  id: string;
  workspaceId: string;
  keyName: string;
  mcpServerName: string;
  encryptedValue: string;
  iv: string;
  authTag: string;
  createdAt: number;
  updatedAt: number;
  // Optional metadata
  secretType?: SecretType;
  description?: string;
  expiresAt?: number;
  createdBy?: string;
  rotation?: RotationState;
};

// SecretMeta: metadata-only projection (no encrypted fields)
export type SecretMeta = Omit<SecretRecord, "encryptedValue" | "iv" | "authTag" | "rotation"> & {
  rotation?: {
    status: "pending";
    overlapUntil: number;
  };
};

export type VaultStoreFile = {
  schemaVersion: number;
  updatedAt: number;
  secrets: SecretRecord[];
};

// ============================================================
// VaultAdapter interface
// ============================================================

export interface EncryptedPayload {
  encryptedValue: string;
  iv: string;
  authTag: string;
}

export interface VaultAdapter {
  encrypt(plaintext: string): Promise<EncryptedPayload>;
  decrypt(encryptedValue: string, iv: string, authTag: string): Promise<string>;
}

// ============================================================
// LocalVaultAdapter
// ============================================================

export class LocalVaultAdapter implements VaultAdapter {
  private getMasterKey(): Buffer {
    const keyB64 = process.env.OPENWORK_VAULT_KEY?.trim();
    if (!keyB64) {
      throw new ApiError(500, "vault_key_missing", "OPENWORK_VAULT_KEY environment variable is not set");
    }
    const keyBuf = Buffer.from(keyB64, "base64");
    if (keyBuf.length !== 32) {
      throw new ApiError(
        500,
        "vault_key_invalid",
        `OPENWORK_VAULT_KEY must decode to exactly 32 bytes (got ${keyBuf.length}). Generate with: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`,
      );
    }
    return keyBuf;
  }

  async encrypt(plaintext: string): Promise<EncryptedPayload> {
    const key = this.getMasterKey();
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return {
      encryptedValue: encrypted.toString("base64"),
      iv: iv.toString("base64"),
      authTag: authTag.toString("base64"),
    };
  }

  async decrypt(encryptedValue: string, iv: string, authTag: string): Promise<string> {
    const key = this.getMasterKey();
    try {
      const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
      decipher.setAuthTag(Buffer.from(authTag, "base64"));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(encryptedValue, "base64")),
        decipher.final(),
      ]);
      return decrypted.toString("utf8");
    } catch {
      throw new ApiError(500, "vault_decrypt_error", "Decryption failed");
    }
  }
}

// ============================================================
// GCP adapter factory (dynamic import)
// ============================================================

export async function createVaultAdapter(): Promise<VaultAdapter> {
  const backend = process.env.VAULT_BACKEND?.trim().toLowerCase();
  if (backend === "gcp") {
    const { GcpSecretManagerAdapter } = await import("./vault-gcp.js");
    return new GcpSecretManagerAdapter();
  }
  return new LocalVaultAdapter();
}

// ============================================================
// Vault file storage helpers
// ============================================================

function resolveOpenworkDataDir(): string {
  const override = process.env.OPENWORK_DATA_DIR?.trim();
  if (override) {
    if (override.startsWith("~/")) {
      return join(homedir(), override.slice(2));
    }
    return override;
  }
  return join(homedir(), ".openwork", "openwork-server");
}

function vaultFilePath(workspaceId: string): string {
  return join(resolveOpenworkDataDir(), "vault", `${workspaceId}.json`);
}

const CURRENT_SCHEMA_VERSION = 1;

function migrateStore(raw: Partial<VaultStoreFile>): VaultStoreFile {
  const version = typeof raw.schemaVersion === "number" ? raw.schemaVersion : 0;
  const secrets = Array.isArray(raw.secrets) ? (raw.secrets as SecretRecord[]) : [];

  if (version < 1) {
    // v0 -> v1: ensure all records have required fields
    const migrated = secrets.filter(
      (s): s is SecretRecord =>
        typeof s.id === "string" &&
        typeof s.workspaceId === "string" &&
        typeof s.keyName === "string" &&
        typeof s.mcpServerName === "string" &&
        typeof s.encryptedValue === "string" &&
        typeof s.iv === "string" &&
        typeof s.authTag === "string",
    );
    return {
      schemaVersion: CURRENT_SCHEMA_VERSION,
      updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now(),
      secrets: migrated,
    };
  }

  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: typeof raw.updatedAt === "number" ? raw.updatedAt : Date.now(),
    secrets,
  };
}

async function readVaultStore(path: string): Promise<VaultStoreFile> {
  if (!(await exists(path))) {
    return { schemaVersion: CURRENT_SCHEMA_VERSION, updatedAt: Date.now(), secrets: [] };
  }
  try {
    const raw = await readFile(path, "utf8");
    const parsed = JSON.parse(raw) as Partial<VaultStoreFile>;
    return migrateStore(parsed);
  } catch {
    return { schemaVersion: CURRENT_SCHEMA_VERSION, updatedAt: Date.now(), secrets: [] };
  }
}

async function writeVaultStore(path: string, secrets: SecretRecord[]): Promise<void> {
  await ensureDir(dirname(path));
  const payload: VaultStoreFile = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    updatedAt: Date.now(),
    secrets,
  };
  await writeFile(path, JSON.stringify(payload, null, 2) + "\n", "utf8");
}

// ============================================================
// SecretsService
// ============================================================

export class SecretsService {
  private workspaceId: string;
  private adapter: VaultAdapter;
  private path: string;
  private loaded = false;
  private secrets: SecretRecord[] = [];
  private locks = new Map<string, Promise<void>>();

  constructor(workspaceId: string, adapter: VaultAdapter) {
    this.workspaceId = workspaceId;
    this.adapter = adapter;
    this.path = vaultFilePath(workspaceId);
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    const store = await readVaultStore(this.path);
    // Filter to only this workspace's secrets (defensive)
    this.secrets = store.secrets.filter((s) => s.workspaceId === this.workspaceId);
    this.loaded = true;
  }

  private async save(): Promise<void> {
    await writeVaultStore(this.path, this.secrets);
  }

  private withLock<T>(secretId: string, fn: () => Promise<T>): Promise<T> {
    const existing = this.locks.get(secretId) ?? Promise.resolve();
    let resolve!: () => void;
    const next = new Promise<void>((r) => (resolve = r));
    this.locks.set(secretId, next);
    return existing.then(() => fn()).finally(() => {
      resolve();
      this.locks.delete(secretId);
    });
  }

  // Returns a SecretMeta projection (no encrypted fields)
  private toMeta(record: SecretRecord): SecretMeta {
    const {
      encryptedValue: _encryptedValue,
      iv: _iv,
      authTag: _authTag,
      rotation,
      ...rest
    } = record;

    const meta: SecretMeta = { ...rest };

    if (rotation) {
      meta.rotation = {
        status: rotation.status,
        overlapUntil: rotation.overlapUntil,
      };
    }

    return meta;
  }

  async create(
    actor: Actor,
    options: {
      keyName: string;
      mcpServerName: string;
      value: string;
      secretType?: SecretType;
      description?: string;
      expiresAt?: number;
      createdBy?: string;
    },
  ): Promise<SecretMeta> {
    await this.ensureLoaded();

    const { encryptedValue, iv, authTag } = await this.adapter.encrypt(options.value);
    const now = Date.now();
    const id = shortId();

    const record: SecretRecord = {
      id,
      workspaceId: this.workspaceId,
      keyName: options.keyName,
      mcpServerName: options.mcpServerName,
      encryptedValue,
      iv,
      authTag,
      createdAt: now,
      updatedAt: now,
      ...(options.secretType ? { secretType: options.secretType } : {}),
      ...(options.description ? { description: options.description } : {}),
      ...(options.expiresAt !== undefined ? { expiresAt: options.expiresAt } : {}),
      ...(options.createdBy ? { createdBy: options.createdBy } : {}),
    };

    this.secrets = [record, ...this.secrets];
    await this.save();

    await recordVaultAudit(
      resolveOpenworkDataDir(),
      this.workspaceId,
      actor,
      "vault.create",
      id,
      `Created secret "${options.keyName}" for server "${options.mcpServerName}"`,
    );

    return this.toMeta(record);
  }

  async list(): Promise<SecretMeta[]> {
    await this.ensureLoaded();

    // Check-on-read: lazily promote expired rotation
    const now = Date.now();
    const expired = this.secrets.filter(
      (s) => s.rotation && s.rotation.status === "pending" && s.rotation.overlapUntil <= now,
    );

    if (expired.length > 0) {
      // Promote expired rotations lazily (fire-and-forget style but we await here for correctness)
      for (const s of expired) {
        await this.withLock(s.id, async () => {
          // Re-find in case it changed
          const idx = this.secrets.findIndex((r) => r.id === s.id);
          if (idx === -1) return;
          const current = this.secrets[idx];
          if (!current.rotation || current.rotation.overlapUntil > Date.now()) return;
          // Promote pending to active
          this.secrets[idx] = {
            ...current,
            encryptedValue: current.rotation.pendingEncryptedValue,
            iv: current.rotation.pendingIv,
            authTag: current.rotation.pendingAuthTag,
            updatedAt: Date.now(),
          };
          delete this.secrets[idx].rotation;
          await this.save();
        });
      }
    }

    return this.secrets.map((s) => this.toMeta(s));
  }

  async reveal(secretId: string, workspaceId: string): Promise<string> {
    await this.ensureLoaded();

    // Check-on-read for rotation expiry
    const now = Date.now();
    const record = this.secrets.find((s) => s.id === secretId);

    if (!record) {
      throw new ApiError(404, "secret_not_found", `Secret "${secretId}" not found`);
    }

    if (record.workspaceId !== workspaceId) {
      throw new ApiError(403, "secret_forbidden", "Secret does not belong to this workspace");
    }

    // Lazy promote if rotation expired
    if (record.rotation && record.rotation.status === "pending" && record.rotation.overlapUntil <= now) {
      await this.withLock(secretId, async () => {
        const idx = this.secrets.findIndex((r) => r.id === secretId);
        if (idx === -1) return;
        const current = this.secrets[idx];
        if (!current.rotation || current.rotation.overlapUntil > Date.now()) return;
        this.secrets[idx] = {
          ...current,
          encryptedValue: current.rotation.pendingEncryptedValue,
          iv: current.rotation.pendingIv,
          authTag: current.rotation.pendingAuthTag,
          updatedAt: Date.now(),
        };
        delete this.secrets[idx].rotation;
        await this.save();
      });
    }

    // Re-fetch after potential mutation
    const updated = this.secrets.find((s) => s.id === secretId);
    if (!updated) {
      throw new ApiError(404, "secret_not_found", `Secret "${secretId}" not found`);
    }

    return this.adapter.decrypt(updated.encryptedValue, updated.iv, updated.authTag);
  }

  async update(secretId: string, workspaceId: string, actor: Actor, newValue: string): Promise<SecretMeta> {
    await this.ensureLoaded();

    return this.withLock(secretId, async () => {
      const idx = this.secrets.findIndex((s) => s.id === secretId);
      if (idx === -1) {
        throw new ApiError(404, "secret_not_found", `Secret "${secretId}" not found`);
      }

      const record = this.secrets[idx];
      if (record.workspaceId !== workspaceId) {
        throw new ApiError(403, "secret_forbidden", "Secret does not belong to this workspace");
      }

      const { encryptedValue, iv, authTag } = await this.adapter.encrypt(newValue);
      this.secrets[idx] = {
        ...record,
        encryptedValue,
        iv,
        authTag,
        updatedAt: Date.now(),
      };
      await this.save();

      await recordVaultAudit(
        resolveOpenworkDataDir(),
        this.workspaceId,
        actor,
        "vault.update",
        secretId,
        `Updated secret "${record.keyName}" for server "${record.mcpServerName}"`,
      );

      return this.toMeta(this.secrets[idx]);
    });
  }

  async delete(secretId: string, workspaceId: string, actor: Actor): Promise<boolean> {
    await this.ensureLoaded();

    return this.withLock(secretId, async () => {
      const idx = this.secrets.findIndex((s) => s.id === secretId);
      if (idx === -1) return false;

      const record = this.secrets[idx];
      if (record.workspaceId !== workspaceId) {
        throw new ApiError(403, "secret_forbidden", "Secret does not belong to this workspace");
      }

      this.secrets.splice(idx, 1);
      await this.save();

      await recordVaultAudit(
        resolveOpenworkDataDir(),
        this.workspaceId,
        actor,
        "vault.delete",
        secretId,
        `Deleted secret "${record.keyName}" for server "${record.mcpServerName}"`,
      );

      return true;
    });
  }

  async findByServerAndKey(mcpServerName: string, keyName: string): Promise<SecretMeta | null> {
    await this.ensureLoaded();
    const found = this.secrets.find(
      (s) => s.mcpServerName === mcpServerName && s.keyName === keyName,
    );
    return found ? this.toMeta(found) : null;
  }

  async startRotation(
    secretId: string,
    workspaceId: string,
    actor: Actor,
    newValue: string,
    overlapMinutes = 60,
  ): Promise<SecretMeta> {
    await this.ensureLoaded();

    return this.withLock(secretId, async () => {
      const idx = this.secrets.findIndex((s) => s.id === secretId);
      if (idx === -1) {
        throw new ApiError(404, "secret_not_found", `Secret "${secretId}" not found`);
      }

      const record = this.secrets[idx];
      if (record.workspaceId !== workspaceId) {
        throw new ApiError(403, "secret_forbidden", "Secret does not belong to this workspace");
      }

      // Clamp overlap window: 1 min to 1440 min (24 hours)
      const clampedMinutes = Math.max(0, Math.min(1440, overlapMinutes));
      const { encryptedValue, iv, authTag } = await this.adapter.encrypt(newValue);

      this.secrets[idx] = {
        ...record,
        rotation: {
          status: "pending",
          pendingEncryptedValue: encryptedValue,
          pendingIv: iv,
          pendingAuthTag: authTag,
          overlapUntil: Date.now() + clampedMinutes * 60_000,
        },
        updatedAt: Date.now(),
      };
      await this.save();

      await recordVaultAudit(
        resolveOpenworkDataDir(),
        this.workspaceId,
        actor,
        "vault.rotate.start",
        secretId,
        `Started rotation for secret "${record.keyName}" on server "${record.mcpServerName}"`,
      );

      return this.toMeta(this.secrets[idx]);
    });
  }

  async completeRotation(secretId: string, workspaceId: string, actor: Actor): Promise<SecretMeta> {
    await this.ensureLoaded();

    return this.withLock(secretId, async () => {
      const idx = this.secrets.findIndex((s) => s.id === secretId);
      if (idx === -1) {
        throw new ApiError(404, "secret_not_found", `Secret "${secretId}" not found`);
      }

      const record = this.secrets[idx];
      if (record.workspaceId !== workspaceId) {
        throw new ApiError(403, "secret_forbidden", "Secret does not belong to this workspace");
      }

      if (!record.rotation) {
        throw new ApiError(400, "no_pending_rotation", "No pending rotation for this secret");
      }

      this.secrets[idx] = {
        ...record,
        encryptedValue: record.rotation.pendingEncryptedValue,
        iv: record.rotation.pendingIv,
        authTag: record.rotation.pendingAuthTag,
        updatedAt: Date.now(),
      };
      delete this.secrets[idx].rotation;
      await this.save();

      await recordVaultAudit(
        resolveOpenworkDataDir(),
        this.workspaceId,
        actor,
        "vault.rotate.complete",
        secretId,
        `Completed rotation for secret "${record.keyName}" on server "${record.mcpServerName}"`,
      );

      return this.toMeta(this.secrets[idx]);
    });
  }

  async cancelRotation(secretId: string, workspaceId: string, actor: Actor): Promise<SecretMeta> {
    await this.ensureLoaded();

    return this.withLock(secretId, async () => {
      const idx = this.secrets.findIndex((s) => s.id === secretId);
      if (idx === -1) {
        throw new ApiError(404, "secret_not_found", `Secret "${secretId}" not found`);
      }

      const record = this.secrets[idx];
      if (record.workspaceId !== workspaceId) {
        throw new ApiError(403, "secret_forbidden", "Secret does not belong to this workspace");
      }

      this.secrets[idx] = {
        ...record,
        updatedAt: Date.now(),
      };
      delete this.secrets[idx].rotation;
      await this.save();

      await recordVaultAudit(
        resolveOpenworkDataDir(),
        this.workspaceId,
        actor,
        "vault.rotate.fail",
        secretId,
        `Cancelled rotation for secret "${record.keyName}" on server "${record.mcpServerName}"`,
      );

      return this.toMeta(this.secrets[idx]);
    });
  }
}

// ============================================================
// resolveSecretRefs
// ============================================================

const SECRET_REF_REGEX = /\$SECRET:([A-Za-z0-9_-]+)\/([A-Za-z0-9_.-]+)/g;

async function resolveString(
  value: string,
  workspaceId: string,
  secrets: SecretsService,
): Promise<string> {
  const matches = [...value.matchAll(SECRET_REF_REGEX)];
  if (matches.length === 0) return value;

  let result = value;
  for (const match of matches) {
    const [fullMatch, serverName, keyName] = match;
    let resolved = "";
    try {
      const meta = await secrets.findByServerAndKey(serverName, keyName);
      if (meta) {
        resolved = await secrets.reveal(meta.id, workspaceId);
      }
    } catch {
      resolved = "";
    }
    result = result.replace(fullMatch, resolved);
  }
  return result;
}

export async function resolveSecretRefs(
  config: Record<string, unknown>,
  workspaceId: string,
  secrets: SecretsService,
): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(config)) {
    if (typeof value === "string") {
      result[key] = await resolveString(value, workspaceId, secrets);
    } else if (value !== null && typeof value === "object" && !Array.isArray(value)) {
      result[key] = await resolveSecretRefs(value as Record<string, unknown>, workspaceId, secrets);
    } else {
      result[key] = value;
    }
  }

  return result;
}
