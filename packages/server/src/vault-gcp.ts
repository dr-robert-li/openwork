/**
 * GCP Secret Manager adapter for the vault backend.
 *
 * This file is ONLY loaded via dynamic import when VAULT_BACKEND=gcp.
 * The @google-cloud/secret-manager package is NOT installed by default —
 * users must run `pnpm add @google-cloud/secret-manager` in packages/server
 * before using this adapter.
 *
 * Usage: set VAULT_BACKEND=gcp and optionally GCP_PROJECT_ID.
 */

import type { EncryptedPayload, VaultAdapter } from "./vault.js";
import { ApiError } from "./errors.js";

// Minimal interface for the GCP Secret Manager client methods we use
interface SecretManagerClientLike {
  createSecret(req: {
    parent: string;
    secretId: string;
    secret: { replication: { automatic: Record<string, unknown> } };
  }): Promise<[{ name?: string }]>;
  getSecret(req: { name: string }): Promise<[{ name?: string }]>;
  addSecretVersion(req: {
    parent: string;
    payload: { data: Buffer };
  }): Promise<[{ name?: string }]>;
  accessSecretVersion(req: { name: string }): Promise<[{ payload?: { data?: Buffer } }]>;
}

type ClientFactory = () => SecretManagerClientLike;

function resolveProjectId(): string {
  const projectId = process.env.GCP_PROJECT_ID?.trim() ?? process.env.GOOGLE_CLOUD_PROJECT?.trim();
  if (!projectId) {
    throw new ApiError(
      500,
      "gcp_project_missing",
      "GCP_PROJECT_ID or GOOGLE_CLOUD_PROJECT environment variable is required for GCP vault backend",
    );
  }
  return projectId;
}

async function createDefaultClient(): Promise<SecretManagerClientLike> {
  try {
    // Dynamic import — only resolves when @google-cloud/secret-manager is installed
    const { SecretManagerServiceClient } = await import("@google-cloud/secret-manager" as string);
    return new (SecretManagerServiceClient as new () => SecretManagerClientLike)();
  } catch (err) {
    throw new ApiError(
      500,
      "gcp_client_unavailable",
      "Failed to load @google-cloud/secret-manager. Run: pnpm add @google-cloud/secret-manager",
    );
  }
}

export class GcpSecretManagerAdapter implements VaultAdapter {
  private clientFactory: ClientFactory | null;
  private _client: SecretManagerClientLike | null = null;

  /**
   * @param clientFactory Optional factory for testing — injects a mock client.
   *   In production, pass null (or omit) to use the real GCP client.
   */
  constructor(clientFactory?: ClientFactory | null) {
    this.clientFactory = clientFactory ?? null;
  }

  private async getClient(): Promise<SecretManagerClientLike> {
    if (this.clientFactory) {
      return this.clientFactory();
    }
    if (!this._client) {
      this._client = await createDefaultClient();
    }
    return this._client;
  }

  /**
   * Stores the plaintext as a new GCP Secret version.
   * Returns { encryptedValue: versionName, iv: "gcp", authTag: "gcp" }
   * GCP handles all encryption — iv and authTag are sentinel values.
   */
  async encrypt(plaintext: string): Promise<EncryptedPayload> {
    const client = await this.getClient();
    const projectId = resolveProjectId();
    const parent = `projects/${projectId}`;

    // Generate a unique secret ID for this value
    const secretId = `vault-openwork-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    const secretName = `${parent}/secrets/${secretId}`;

    // Create the secret resource
    try {
      await client.createSecret({
        parent,
        secretId,
        secret: { replication: { automatic: {} } },
      });
    } catch (err: unknown) {
      // If secret already exists (race condition), proceed to add version
      const msg = err instanceof Error ? err.message : String(err);
      if (!msg.includes("ALREADY_EXISTS")) {
        throw new ApiError(500, "gcp_create_secret_failed", "Failed to create GCP secret");
      }
    }

    // Add the secret version with the plaintext payload
    const [version] = await client.addSecretVersion({
      parent: secretName,
      payload: { data: Buffer.from(plaintext, "utf8") },
    });

    const versionName = version.name ?? `${secretName}/versions/latest`;

    return {
      encryptedValue: versionName,
      iv: "gcp",
      authTag: "gcp",
    };
  }

  /**
   * Accesses a GCP Secret version by name and returns the plaintext.
   * @param encryptedValue The GCP secret version name (e.g. projects/P/secrets/S/versions/V)
   * @param iv Ignored for GCP — should be "gcp"
   * @param authTag Ignored for GCP — should be "gcp"
   */
  async decrypt(encryptedValue: string, _iv: string, _authTag: string): Promise<string> {
    const client = await this.getClient();

    try {
      const [response] = await client.accessSecretVersion({ name: encryptedValue });
      const data = response.payload?.data;
      if (!data) {
        throw new ApiError(500, "gcp_empty_secret", "GCP secret version returned empty payload");
      }
      return Buffer.isBuffer(data) ? data.toString("utf8") : String(data);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      throw new ApiError(500, "gcp_access_failed", "Failed to access GCP secret version");
    }
  }
}
