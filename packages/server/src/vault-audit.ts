import { randomUUID } from "node:crypto";
import type { Actor, AuditEntry } from "./types.js";
import { recordAudit } from "./audit.js";

export type VaultAuditAction =
  | "vault.create"
  | "vault.update"
  | "vault.delete"
  | "vault.reveal"
  | "vault.rotate.start"
  | "vault.rotate.complete"
  | "vault.rotate.fail";

export async function recordVaultAudit(
  workspaceRoot: string,
  workspaceId: string,
  actor: Actor,
  action: VaultAuditAction,
  secretId: string,
  summary: string,
): Promise<void> {
  const entry: AuditEntry = {
    id: randomUUID(),
    workspaceId,
    actor,
    action,
    target: `secret:${secretId}`,
    summary,
    timestamp: Date.now(),
  };
  await recordAudit(workspaceRoot, entry);
}
