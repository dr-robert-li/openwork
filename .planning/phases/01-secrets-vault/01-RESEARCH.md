# Phase 1: Secrets Vault - Research

**Researched:** 2026-03-18
**Domain:** Encrypted secret storage, role-scoped vault CRUD, AES-256-GCM, pluggable backend adapters, $SECRET reference injection, audit log
**Confidence:** HIGH

---

<user_constraints>
## User Constraints (from CONTEXT.md)

### Locked Decisions

**Vault Page Layout**
- Flat searchable table view (not grouped by server, not sidebar+detail)
- Sortable columns: key name, server name, secret type, last modified, actions
- Search bar plus MCP server dropdown filter for narrowing results
- Secret values masked with asterisks — eye icon toggle to reveal/hide (resets when navigating away from page)
- Table should feel like a spreadsheet — dense, information-rich, scannable

**Secret Entry Flow**
- Inline add row: click '+' button, new editable row appears in table, tab through fields, press Enter to save
- Bulk paste support: accepts CSV/TSV (tab or comma separated), .env file format (KEY=VALUE lines), and JSON objects ({key: value})
- Bulk paste auto-creates multiple rows — user confirms before saving
- Click-cell-to-edit for existing secrets (spreadsheet-style double-click)
- Fields per secret: key name (required), value (required, masked), MCP server association (required, dropdown), description/notes (optional), expiry date (optional), secret type tag (optional: API Key, OAuth Token, Password, Certificate)
- Expiring secrets: row highlights yellow at 7 days before expiry, red when expired
- Badge count on Vault nav item showing number of expiring/expired secrets

**Rotation Experience**
- Both individual rotate button per row AND multi-select bulk rotate (checkboxes + "Rotate selected")
- During overlap: row expands to split display showing old credential (grayed) and new credential (highlighted)
- Connection test is mandatory: if test fails, new credential is NOT saved — error shown, old one stays active, user fixes and retries
- Overlap window is user-configurable per secret: default 1 hour, range 1 minute to 24 hours
- After overlap expires, old credential is automatically deactivated

**Vault Access Model**
- Tiered reveal by role:
  - Owner: full CRUD on all secrets, can reveal any value, access audit log
  - Collaborator: can see key names and metadata, can reveal values ONLY for secrets they created, read-only on others'
  - Viewer: vault page is hidden entirely (no nav entry)
- $SECRET:namespace/key reference syntax:
  - Auto-populated: when user adds a secret for an MCP server via GUI, the server's config automatically gets the $SECRET reference wired in
  - Manual references also supported: power users can type $SECRET:server/key in config fields, resolved at spawn time
  - Server proxy layer resolves all $SECRET: references before forwarding MCP configs to OpenCode
- Audit log surfaced two ways:
  - Per-secret inline history: expand a row to see its change log (who, when, action — never shows plaintext values)
  - Global audit log tab/section: all vault operations chronologically, filterable by user/server/action
- Tenant isolation: workspace-scoped — secrets belong to the current workspace, switching workspace shows different secrets. Tenant IDs are invisible in the UI, enforced at storage layer.

### Claude's Discretion
- Exact table column widths and responsive breakpoints
- Bulk paste parsing edge cases and error handling
- Audit log pagination strategy
- Loading states and skeleton patterns
- Exact animation for split row during rotation
- GCP Secret Manager adapter configuration UI (settings page section)

### Deferred Ideas (OUT OF SCOPE)
None — discussion stayed within phase scope
</user_constraints>

---

<phase_requirements>
## Phase Requirements

| ID | Description | Research Support |
|----|-------------|-----------------|
| VAULT-01 | User can add a secret (key/value pair) scoped to a specific MCP server via GUI | SecretsService.create() + inline add-row pattern + POST /workspace/:id/vault endpoint |
| VAULT-02 | User can edit and delete existing secrets via GUI | SecretsService.update()/delete() + spreadsheet cell-edit + DELETE/PATCH endpoints |
| VAULT-03 | All secrets are encrypted at rest using AES-256-GCM with master key separation (OS keychain or Cloud KMS) | Node.js crypto built-in AES-256-GCM; master key from OPENWORK_VAULT_KEY env var or Tauri secure storage; IV + authTag stored alongside ciphertext in JSONL store |
| VAULT-04 | Secret values are masked by default in all UI surfaces (show-on-click reveal) | Eye icon toggle pattern; value never included in list API response; separate reveal endpoint with scope check |
| VAULT-05 | User can test connection to an MCP server after entering or rotating credentials | POST /workspace/:id/vault/test endpoint; MCP client ping via existing mcp.ts; block rotation save if test fails |
| VAULT-06 | All vault operations (create, read, update, delete, rotate) are recorded in an append-only audit log | Extend existing audit.ts recordAudit() with new VaultAuditEntry type; never include plaintext values |
| VAULT-07 | Secrets respect existing role-based scopes (owner can CRUD, collaborator can read/use, viewer cannot access) | Reuse existing TokenScope + scopeRank(); tiered reveal: owner sees all, collaborator sees own, viewer blocked at route |
| VAULT-08 | Pluggable secrets backend interface with encrypted local storage as default adapter | VaultAdapter interface + LocalVaultAdapter (AES-256-GCM over JSONL file); factory selects adapter by VAULT_BACKEND env var |
| VAULT-09 | GCP Secret Manager adapter for production/cloud deployments | GcpSecretManagerAdapter implements VaultAdapter; uses @google-cloud/secret-manager ^6.1.1 |
| VAULT-10 | Key rotation with dual-credential window (old credential remains valid during configurable overlap period) | SecretRecord.rotation field: { pendingValue (encrypted), overlapUntil, status }; scheduler deactivates old after overlap |
| VAULT-11 | Secrets are injected as environment variables at MCP server spawn time — agents never see raw credential values | resolveSecretRefs() in mcp.ts before forwarding config to OpenCode; $SECRET:server/key syntax regex substitution |
| VAULT-12 | Per-tenant secret namespace isolation enforced at storage and query layer | workspaceId scoping on every vault query — same pattern as audit.ts auditLogPath(workspaceId) |
| PLAT-02 | All new pages follow existing SolidJS/Tailwind/Lucide design patterns | vault.tsx page + vault context; Lucide-solid Eye/EyeOff/Key/RotateCw icons; Radix color tokens |
| PLAT-03 | New features work in both Desktop (Tauri) and Web deployment modes | No Tauri-specific APIs needed for vault page; master key sourcing differs (env var vs Tauri secure storage) |
| PLAT-04 | opencode.json schema versioned with migration functions for backwards compatibility | vault.jsonl is separate from opencode.json; version field in VaultStoreFile; migration on load |
| PLAT-05 | Per-tenant isolation namespacing baked into data models from day one | workspaceId on SecretRecord; vault file path: $OPENWORK_DATA_DIR/vault/{workspaceId}.jsonl |
</phase_requirements>

---

## Summary

Phase 1 builds a secrets vault as a first-class subsystem of the OpenWork server. All the core patterns already exist in the codebase — TokenService (file-backed store with JSON schema versioning, hash-based lookup), audit.ts (append-only JSONL with workspace scoping), and server.ts addRoute() (scope-checked REST endpoints). The vault is modeled as a direct extension of these patterns: a SecretsService that stores AES-256-GCM-encrypted blobs in a per-workspace JSONL file, a VaultAdapter interface with a LocalVaultAdapter default, and a GcpSecretManagerAdapter for cloud use.

The UI is a single vault.tsx page with a dense spreadsheet-style table rendered via SolidJS signals. The design pattern — inline editable rows, eye-icon masking, Lucide icons, Tailwind/Radix colors, i18n via t() — is already established by the existing dashboard and MCP modal components. No new UI libraries are needed.

The most architecturally novel piece is $SECRET reference resolution: mcp.ts must intercept all MCP config forwarding to OpenCode and expand $SECRET:server/key references into live environment variable values before the config leaves the server. This prevents agents from ever seeing raw credential strings.

**Primary recommendation:** Build SecretsService modeled on TokenService, extend AuditEntry for vault operations, add six REST endpoints to server.ts, build the vault.tsx page with SolidJS createStore, and wire $SECRET resolution into mcp.ts — in that dependency order.

---

## Standard Stack

### Core

| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Node.js `crypto` (built-in) | Node 24 built-in | AES-256-GCM encryption/decryption for LocalVaultAdapter | Zero dependency; GCM provides authenticated encryption (tamper-detection via authTag). Already used indirectly via `createHash` in utils.ts |
| `@google-cloud/secret-manager` | ^6.1.1 | GcpSecretManagerAdapter | Official Google client, full TypeScript types. Matches GCP deployment target. v6 drops Node <18 — fine on Node 24 |
| `zod` | ^4.3.6 (already in repo) | VaultAdapter interface contracts, secret payload validation | Already in repo. Validates untrusted input at adapter boundaries |
| SolidJS primitives | 1.9 (already in repo) | vault.tsx state management via createSignal, createStore | Established pattern across all app pages |
| Lucide-solid | already in repo | Eye, EyeOff, Key, RotateCw, ShieldCheck icons for vault UI | Consistent icon library throughout the app |

### Supporting

| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| `drizzle-orm` + `better-sqlite3` | already in repo | Future: if vault needs relational queries (rotation history, cross-workspace index) | Not needed for v1 JSONL file approach; viable upgrade path |
| Bun `bun:test` | Bun 1.2 | Unit tests for SecretsService, vault validators | Same test framework used in tokens.test.ts |

### Alternatives Considered

| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| Node.js `crypto` (built-in) | `jose` (JWE) | JWE adds interoperable serialization format; not needed for vault-to-vault (same process reads and writes). Raw crypto keeps zero new dependencies |
| JSONL file (LocalVaultAdapter) | SQLite via drizzle | SQLite adds rotational query power but requires schema migration infrastructure. JSONL matches the existing tokens.json and audit.jsonl precedents; simpler for v1 |
| `@google-cloud/secret-manager` | `hashi-vault-js` | HashiCorp Vault is v2/enterprise scope (VAULT-V2-01). GCP Secret Manager is the v1 cloud adapter |

**Installation (net-new for this phase):**

```bash
# In packages/server
pnpm add @google-cloud/secret-manager
# Node crypto is built-in — no install needed
```

---

## Architecture Patterns

### Recommended Project Structure (net-new files)

```
packages/server/src/
├── vault.ts                  # SecretsService + VaultAdapter interface + LocalVaultAdapter
├── vault-gcp.ts              # GcpSecretManagerAdapter (import guarded — only loaded when VAULT_BACKEND=gcp)
├── vault-audit.ts            # Vault-specific audit helpers (extend recordAudit)
├── vault.test.ts             # Unit tests for SecretsService and LocalVaultAdapter

packages/app/src/app/
├── pages/vault.tsx           # Vault page (table, inline edit, bulk paste, rotation UI)
├── context/vault.tsx         # SolidJS vault store (createStore, fetch helpers)
├── components/
│   ├── secret-row.tsx        # Single editable table row (inline signals)
│   ├── bulk-paste-modal.tsx  # Bulk paste confirm dialog
│   └── rotate-secret-modal.tsx  # Rotation overlap config + connection test UX
```

### Pattern 1: SecretsService (mirrors TokenService)

**What:** A class wrapping a per-workspace encrypted JSONL file. Handles load-on-demand, in-memory cache, encrypt-on-write, and decrypt-on-read.

**When to use:** All server-side vault operations. Never access the JSONL file directly outside this class.

```typescript
// Source: modeled on packages/server/src/tokens.ts
export type SecretRecord = {
  id: string;
  workspaceId: string;
  keyName: string;
  encryptedValue: string;    // base64(AES-256-GCM ciphertext)
  iv: string;                // base64(12-byte IV)
  authTag: string;           // base64(16-byte GCM auth tag)
  mcpServerName: string;     // MCP server association
  secretType?: "api_key" | "oauth_token" | "password" | "certificate";
  description?: string;
  expiresAt?: number;        // unix ms, optional
  createdBy: string;         // actor tokenHash or "owner"
  createdAt: number;
  updatedAt: number;
  rotation?: {
    pendingEncryptedValue: string;
    pendingIv: string;
    pendingAuthTag: string;
    overlapUntil: number;    // unix ms
    status: "pending" | "active" | "expired";
  };
};

type VaultStoreFile = {
  schemaVersion: number;
  updatedAt: number;
  secrets: SecretRecord[];
};
```

### Pattern 2: VaultAdapter Interface

**What:** Pluggable backend selected at runtime. LocalVaultAdapter is the default; GcpSecretManagerAdapter is loaded only when `VAULT_BACKEND=gcp`.

**When to use:** All encryption/decryption operations go through this interface. SecretsService owns the metadata (id, mcpServerName, etc.); the adapter owns the ciphertext lifecycle.

```typescript
// Source: STACK.md recommendation + adapted to phase decisions
export interface VaultAdapter {
  encrypt(plaintext: string): Promise<{ encryptedValue: string; iv: string; authTag: string }>;
  decrypt(encryptedValue: string, iv: string, authTag: string): Promise<string>;
  // For GCP adapter: store/retrieve remotely; local adapter returns the blob directly
}
```

**LocalVaultAdapter AES-256-GCM pattern:**

```typescript
// Source: Node.js crypto docs + STACK.md HIGH confidence
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

function getMasterKey(): Buffer {
  const keyB64 = process.env.OPENWORK_VAULT_KEY?.trim();
  if (!keyB64) throw new Error("OPENWORK_VAULT_KEY not set");
  const buf = Buffer.from(keyB64, "base64");
  if (buf.length !== 32) throw new Error("OPENWORK_VAULT_KEY must be 32 bytes (base64-encoded)");
  return buf;
}

async function encrypt(plaintext: string): Promise<{ encryptedValue: string; iv: string; authTag: string }> {
  const key = getMasterKey();
  const iv = randomBytes(12);                          // 96-bit IV for GCM
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();                 // 16-byte GCM tag
  return {
    encryptedValue: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
  };
}

async function decrypt(encryptedValue: string, iv: string, authTag: string): Promise<string> {
  const key = getMasterKey();
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(iv, "base64"));
  decipher.setAuthTag(Buffer.from(authTag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}
```

**CRITICAL:** If authTag is missing, tampered, or decryption key is wrong, `decipher.final()` throws. Catch this and return a 500 with `vault_decrypt_error` — never log the attempted plaintext.

### Pattern 3: Vault REST Endpoints (addRoute pattern)

**What:** Six endpoints added to createRoutes() in server.ts. Scope requirements enforce the tiered access model.

**When to use:** The app calls these endpoints from vault context. Never expose plaintext values in list responses.

```typescript
// Source: packages/server/src/server.ts addRoute() pattern
// All under /workspace/:id/vault
addRoute(routes, "GET",    "/workspace/:id/vault",            "client", vaultListHandler);      // owner+collab: key names + metadata only
addRoute(routes, "POST",   "/workspace/:id/vault",            "client", vaultCreateHandler);    // owner only
addRoute(routes, "PATCH",  "/workspace/:id/vault/:secretId",  "client", vaultUpdateHandler);    // owner, or collab for own
addRoute(routes, "DELETE", "/workspace/:id/vault/:secretId",  "client", vaultDeleteHandler);    // owner only
addRoute(routes, "GET",    "/workspace/:id/vault/:secretId/reveal", "client", vaultRevealHandler);  // owner always; collab for own only
addRoute(routes, "POST",   "/workspace/:id/vault/:secretId/rotate", "client", vaultRotateHandler);  // owner only
addRoute(routes, "POST",   "/workspace/:id/vault/test",       "client", vaultTestHandler);      // owner+collab
addRoute(routes, "GET",    "/workspace/:id/vault/audit",      "client", vaultAuditHandler);     // owner only
```

**Scope check pattern (from server.ts scopeRank):**

```typescript
// Viewer: blocked at route level — return 403 before reaching handler
// Collaborator: can reveal own secrets only — check actor.tokenHash vs secret.createdBy
// Owner: full access
if (scopeRank(actor.scope ?? "viewer") < scopeRank("collaborator")) {
  throw new ApiError(403, "forbidden", "Vault requires collaborator or owner scope");
}
```

### Pattern 4: $SECRET Reference Resolution in mcp.ts

**What:** Before forwarding any MCP server config to OpenCode, scan all string values for `$SECRET:serverName/keyName` patterns and substitute the resolved plaintext. This is the injection point — agents never see `$SECRET:` strings.

**When to use:** In the MCP config proxy layer. Must happen server-side, never client-side.

```typescript
// Source: custom pattern informed by CONTEXT.md decisions
const SECRET_REF_REGEX = /\$SECRET:([A-Za-z0-9_-]+)\/([A-Za-z0-9_.-]+)/g;

async function resolveSecretRefs(
  config: Record<string, unknown>,
  workspaceId: string,
  secrets: SecretsService,
): Promise<Record<string, unknown>> {
  const resolved: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(config)) {
    if (typeof v === "string") {
      resolved[k] = await v.replace(SECRET_REF_REGEX, async (_match, serverName, keyName) => {
        const secret = await secrets.findByServerAndKey(workspaceId, serverName, keyName);
        if (!secret) return "";   // fail silently — MCP server will error naturally
        return await secrets.reveal(secret.id, workspaceId);
      });
    } else if (typeof v === "object" && v !== null) {
      resolved[k] = await resolveSecretRefs(v as Record<string, unknown>, workspaceId, secrets);
    } else {
      resolved[k] = v;
    }
  }
  return resolved;
}
```

**Note:** `String.replace()` is synchronous — use a manual regex loop with `matchAll()` instead for proper async resolution.

### Pattern 5: Vault Audit Log Extension

**What:** Extend existing AuditEntry type with a discriminated vault action union. Never include plaintext values in audit entries.

**When to use:** After every vault mutation — create, update, delete, rotate, reveal (reveal is audited for owner visibility).

```typescript
// Source: extends packages/server/src/types.ts AuditEntry pattern
export type VaultAuditAction =
  | "vault.create"
  | "vault.update"
  | "vault.delete"
  | "vault.reveal"
  | "vault.rotate.start"
  | "vault.rotate.complete"
  | "vault.rotate.fail";

// AuditEntry.action is already a string — use these as the action value
// AuditEntry.target = secretId (never the key name if it could be sensitive)
// AuditEntry.summary = human-readable, e.g. "Created secret 'MY_API_KEY' for server 'notion'"
```

### Pattern 6: Vault UI — SolidJS Store

**What:** A createStore-based vault context, mirroring how session.ts manages session state.

**When to use:** vault.tsx page consumes the vault context. Signals for per-row edit state, store for the full secrets list.

```typescript
// Source: packages/server/src/app/context/session.ts createStore pattern
import { createStore } from "solid-js/store";

type VaultState = {
  secrets: SecretMeta[];         // key names + metadata only, no values
  loading: boolean;
  error: string | null;
  expiringCount: number;         // for badge on nav
};

const [vaultStore, setVaultStore] = createStore<VaultState>({
  secrets: [],
  loading: false,
  error: null,
  expiringCount: 0,
});
```

### Anti-Patterns to Avoid

- **Returning plaintext in list API:** The GET /vault list endpoint returns metadata only — never the encrypted blob or decrypted value. A separate /reveal endpoint requires an explicit action and is audited.
- **Storing master key alongside ciphertext:** The encryption key must live separately (env var or OS keychain). Storing it in the same vault.jsonl file defeats authenticated encryption entirely.
- **Logging secret values in error paths:** Catch `vault_decrypt_error` without logging the input. The `safeStringify()` utility already redacts keys containing "secret" but defensive coding is required at the source.
- **Using a single shared `SecretRecord[]` for all workspaces:** Each workspace gets its own vault.jsonl under `$OPENWORK_DATA_DIR/vault/{workspaceId}.jsonl` — same isolation model as audit.ts.
- **Async regex replace with String.replace():** `String.prototype.replace()` with an async replacer does not await. Use `matchAll()` + sequential Promise resolution for $SECRET reference expansion.
- **Skipping connection test on rotation save:** The locked decision is "block and warn" — never commit the new credential to storage until the test passes.

---

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| Authenticated encryption | Custom XOR/CBC scheme | Node.js `crypto` AES-256-GCM | GCM provides authentication tag — detects tampering without a separate HMAC. CBC without MAC is vulnerable to padding oracle. |
| GCP Secret Manager client | Custom HTTP calls to GCP APIs | `@google-cloud/secret-manager` ^6.1.1 | GCP APIs require complex auth (Application Default Credentials, IAM), request signing, retry logic, and pagination — all built into the official client. |
| Role enforcement | Custom if/else chains per endpoint | Existing `scopeRank()` + `TokenScope` | Already tested infrastructure. Copy the pattern from resolveOpenCodeRouterProxyPolicy() — requiredScope on the route, scopeRank comparison in handler. |
| Append-only audit log | Custom log file management | Extend existing `recordAudit()` in audit.ts | JSONL + ensureDir + appendFile pattern is already battle-tested and workspace-scoped. |
| Key/value storage | Raw fs.writeFile calls | Follow TokenService JSONL pattern | Schema versioning, load-on-demand caching, atomic write, and error recovery are all handled in the TokenService template. |

**Key insight:** Every building block for this phase exists in the codebase. The vault is a data-security-hardened variant of the token service, using the same file patterns, the same route registration, and the same audit infrastructure.

---

## Common Pitfalls

### Pitfall 1: IV Reuse in AES-256-GCM

**What goes wrong:** Reusing the same IV with the same key for two encryptions reveals the XOR of plaintexts — catastrophic for AES-GCM.
**Why it happens:** Developers generate the IV once and hardcode it or derive it from a static value.
**How to avoid:** Always call `randomBytes(12)` fresh per encryption operation. Store the IV alongside the ciphertext in the record.
**Warning signs:** IV stored as a constant rather than generated; IV derived from timestamp (predictable).

### Pitfall 2: Plaintext Value Leaking Through Error Messages

**What goes wrong:** A decrypt error message includes the attempted input or intermediate buffer.
**Why it happens:** Node.js error objects sometimes include the Buffer content in their message string.
**How to avoid:** Wrap all decrypt calls in try/catch; throw `new ApiError(500, "vault_decrypt_error", "Decryption failed")` with no details. Never pass the error object's `.message` to the client.
**Warning signs:** Error responses containing base64-looking strings or hex dumps.

### Pitfall 3: Race Condition in Dual-Credential Rotation

**What goes wrong:** Two concurrent requests both test the new credential and both try to commit the rotation, resulting in double-audit entries or inconsistent rotation state.
**Why it happens:** JSONL file is not transactional.
**How to avoid:** Use an in-memory lock (simple `Map<secretId, Promise>`) inside SecretsService for rotation operations. The TokenService `loaded` flag is a simpler version of this pattern.
**Warning signs:** Audit log showing two `vault.rotate.complete` entries for the same secretId within milliseconds.

### Pitfall 4: $SECRET Reference Substitution Leaking Into Logs

**What goes wrong:** The MCP config with resolved plaintext values gets logged by the server request logger.
**Why it happens:** `logRequest()` logs the request/response; if the resolved config passes through a response body, it gets logged.
**How to avoid:** resolveSecretRefs() should only operate in the MCP spawn path, not in a response body. The MCP config forwarded to OpenCode should be treated as an opaque passthrough — log only that resolution occurred, not the config itself.
**Warning signs:** Plaintext API keys appearing in `--log-format json` output.

### Pitfall 5: Viewer Role Bypass via Direct API Call

**What goes wrong:** The vault page is hidden from viewers in the UI, but the API endpoint is still accessible if the viewer knows the URL.
**Why it happens:** UI hiding is not security — it is UX. The API must independently enforce scope.
**How to avoid:** Every vault endpoint checks `scopeRank(actor.scope) >= scopeRank("collaborator")` before proceeding. Use the existing ApiError(403, "forbidden") pattern, not a 404.
**Warning signs:** Endpoint accessible without scope check; only hidden at nav level.

### Pitfall 6: GCP Adapter Auth in Non-GCP Environments

**What goes wrong:** `@google-cloud/secret-manager` is imported unconditionally and throws at startup when ADC credentials are not present (local dev, desktop Tauri mode).
**Why it happens:** Static import causes the GCP client to initialize and look for credentials on module load.
**How to avoid:** Use dynamic `import()` inside GcpSecretManagerAdapter constructor, guarded by `VAULT_BACKEND === "gcp"` check. LocalVaultAdapter is the default and must never require any GCP setup.
**Warning signs:** Server fails to start on machines without `GOOGLE_APPLICATION_CREDENTIALS`.

---

## Code Examples

### AES-256-GCM Round-Trip Test

```typescript
// Source: Node.js crypto docs (HIGH confidence)
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

const key = randomBytes(32);       // 256-bit key
const iv = randomBytes(12);        // 96-bit IV for GCM
const plaintext = "sk-abc123";

const cipher = createCipheriv("aes-256-gcm", key, iv);
const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
const authTag = cipher.getAuthTag();

// Decrypt
const decipher = createDecipheriv("aes-256-gcm", key, iv);
decipher.setAuthTag(authTag);
const recovered = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
// recovered === "sk-abc123"
```

### Vault File Path (per-workspace)

```typescript
// Source: modeled on packages/server/src/audit.ts auditLogPath()
function vaultFilePath(workspaceId: string): string {
  const dataDir = process.env.OPENWORK_DATA_DIR?.trim()
    ?? join(homedir(), ".openwork", "openwork-server");
  return join(dataDir, "vault", `${workspaceId}.jsonl`);
}
```

### Scope Rank (existing pattern to reuse)

```typescript
// Source: packages/server/src/server.ts (existing, verified)
function scopeRank(scope: TokenScope): number {
  if (scope === "owner") return 2;
  if (scope === "collaborator") return 1;
  return 0; // viewer
}
```

### SolidJS Eye Toggle (masking pattern)

```typescript
// Source: adapted from packages/app/src/app/components/add-mcp-modal.tsx createSignal pattern
import { createSignal, Show } from "solid-js";
import { Eye, EyeOff } from "lucide-solid";

function SecretValueCell(props: { secretId: string; onReveal: (id: string) => Promise<string> }) {
  const [revealed, setRevealed] = createSignal<string | null>(null);
  const [loading, setLoading] = createSignal(false);

  const toggle = async () => {
    if (revealed()) {
      setRevealed(null);     // hide — reset on any navigation via onCleanup
      return;
    }
    setLoading(true);
    const value = await props.onReveal(props.secretId);
    setRevealed(value);
    setLoading(false);
  };

  return (
    <span class="flex items-center gap-1">
      <span class="font-mono text-sm">{revealed() ?? "••••••••"}</span>
      <button onClick={toggle} class="text-gray-9 hover:text-gray-12">
        <Show when={revealed()} fallback={<Eye size={14} />}>
          <EyeOff size={14} />
        </Show>
      </button>
    </span>
  );
}
```

### Bulk Paste Parser

```typescript
// Source: custom — guided by CONTEXT.md decisions
type ParsedSecret = { keyName: string; value: string };

function parseBulkPaste(raw: string): ParsedSecret[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];

  // JSON object: { KEY: "value", ... }
  if (trimmed.startsWith("{")) {
    try {
      const obj = JSON.parse(trimmed) as Record<string, unknown>;
      return Object.entries(obj)
        .filter(([, v]) => typeof v === "string")
        .map(([k, v]) => ({ keyName: k.trim(), value: (v as string).trim() }));
    } catch { /* fall through */ }
  }

  // .env format (KEY=VALUE) or CSV/TSV
  return trimmed
    .split(/\r?\n/)
    .map((line) => {
      const eqIdx = line.indexOf("=");
      if (eqIdx > 0) return { keyName: line.slice(0, eqIdx).trim(), value: line.slice(eqIdx + 1).trim() };
      const tabIdx = line.indexOf("\t");
      if (tabIdx > 0) return { keyName: line.slice(0, tabIdx).trim(), value: line.slice(tabIdx + 1).trim() };
      const commaIdx = line.indexOf(",");
      if (commaIdx > 0) return { keyName: line.slice(0, commaIdx).trim(), value: line.slice(commaIdx + 1).trim() };
      return null;
    })
    .filter((r): r is ParsedSecret => r !== null && Boolean(r.keyName) && Boolean(r.value));
}
```

### $SECRET Reference Expansion (async matchAll pattern)

```typescript
// Source: custom — avoids async String.replace() pitfall
async function expandSecretRefs(
  value: string,
  resolveRef: (serverName: string, keyName: string) => Promise<string | null>,
): Promise<string> {
  const regex = /\$SECRET:([A-Za-z0-9_-]+)\/([A-Za-z0-9_.-]+)/g;
  const matches = [...value.matchAll(regex)];
  if (matches.length === 0) return value;

  let result = value;
  for (const match of matches) {
    const [full, serverName, keyName] = match;
    const resolved = await resolveRef(serverName, keyName);
    if (resolved !== null) {
      result = result.replace(full, resolved);
    }
  }
  return result;
}
```

---

## State of the Art

| Old Approach | Current Approach | When Changed | Impact |
|--------------|------------------|--------------|--------|
| AES-256-CBC without MAC | AES-256-GCM (authenticated) | Node.js crypto has always supported GCM; GCM is now the consensus recommendation | Use GCM — CBC without authentication is vulnerable to padding oracle attacks |
| Storing secrets in opencode.json as plaintext | Encrypted vault with per-workspace isolation | This is net-new design for OpenWork | No migration needed; opencode.json stores $SECRET references, not values |
| `@xenova/transformers` | `@huggingface/transformers` v3 | Late 2024 | N/A for this phase — kept for completeness from STACK.md |

**Deprecated/outdated:**
- `node-vault`: abandoned 2021, replaced by `hashi-vault-js` for HashiCorp adapter (v2 scope)
- `keyv` with encrypted adapter: lacks versioning/rotation semantics needed for vault — ruled out in STACK.md

---

## Open Questions

1. **Tauri desktop master key source**
   - What we know: `OPENWORK_VAULT_KEY` env var works for server mode; Tauri has a secure storage plugin for desktop
   - What's unclear: Whether the Tauri secure storage plugin is already in the project's Cargo.toml dependencies, and whether its API surface requires a Rust command bridge or has a JS-side API
   - Recommendation: Check `packages/desktop/src-tauri/Cargo.toml` for `tauri-plugin-store` or `tauri-plugin-stronghold`. If not present, use the env var approach for v1 (acceptable for desktop local-only use case) and flag Tauri keychain as a PLAT-03 enhancement.

2. **Overlap window scheduler: Bun vs. setInterval**
   - What we know: `scheduler.ts` exists in packages/server for scheduled jobs; overlap window deactivation needs a timed callback
   - What's unclear: Whether the existing scheduler infrastructure can be reused for per-secret overlap timers, or whether a simpler approach (check-on-read: if overlapUntil < Date.now() and status === "pending", mark expired) is sufficient
   - Recommendation: Use check-on-read for v1 — when SecretsService.list() or reveal() is called, evaluate expired rotation states and write the update lazily. Avoids adding a persistent timer per secret.

3. **GCP Secret Manager adapter: version management**
   - What we know: GCP Secret Manager has native versioning (secret versions with ENABLED/DISABLED states); the `@google-cloud/secret-manager` ^6.1.1 client exposes this
   - What's unclear: Whether vault rotation should map to GCP secret versions (natural fit) or store both values independently under different names
   - Recommendation: Map rotation to GCP versions — create a new version, keep old version ENABLED during overlap window, then DISABLE old version after overlap expires. This is the GCP-idiomatic pattern.

---

## Validation Architecture

### Test Framework

| Property | Value |
|----------|-------|
| Framework | Bun test (`bun:test`) |
| Config file | none — `bun test` discovers `*.test.ts` by convention |
| Quick run command | `cd packages/server && bun test --testPathPattern vault` |
| Full suite command | `cd packages/server && bun test` |

### Phase Requirements to Test Map

| Req ID | Behavior | Test Type | Automated Command | File Exists? |
|--------|----------|-----------|-------------------|-------------|
| VAULT-01 | SecretsService.create() stores encrypted record with workspaceId scope | unit | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| VAULT-02 | SecretsService.update() re-encrypts value; delete() removes record | unit | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| VAULT-03 | AES-256-GCM round-trip: decrypt(encrypt(x)) === x; wrong authTag throws | unit | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| VAULT-04 | GET /vault list response never contains plaintext value field | unit | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| VAULT-05 | POST /vault/test returns {ok: false} when MCP ping fails | unit (mock MCP) | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| VAULT-06 | Every vault mutation appends a VaultAuditEntry to JSONL; entry has no plaintext | unit | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| VAULT-07 | viewer scope returns 403 on all vault endpoints; collaborator reveal blocked for others' secrets | unit | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| VAULT-08 | LocalVaultAdapter encrypts on write, decrypts on read, returns correct plaintext | unit | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| VAULT-09 | GcpSecretManagerAdapter.encrypt/decrypt delegates to GCP client (mock) | unit | `bun test --testPathPattern vault-gcp.test` | ❌ Wave 0 |
| VAULT-10 | Rotation: new credential not saved if test fails; overlap window tracked in SecretRecord | unit | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| VAULT-11 | resolveSecretRefs() substitutes $SECRET:server/key with plaintext; non-matching strings pass through | unit | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| VAULT-12 | Secrets for workspace-A not returned when querying workspace-B | unit | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| PLAT-02 | Vault page renders without errors in jsdom/browser (SolidJS render test) | smoke | manual / Playwright | ❌ Wave 0 |
| PLAT-03 | Server starts with VAULT_BACKEND=local without GCP credentials | smoke | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| PLAT-04 | VaultStoreFile with schemaVersion 0 migrates correctly on load | unit | `bun test --testPathPattern vault.test` | ❌ Wave 0 |
| PLAT-05 | vault.jsonl path includes workspaceId; secrets from different workspaces are isolated | unit | `bun test --testPathPattern vault.test` | ❌ Wave 0 |

### Sampling Rate

- **Per task commit:** `cd packages/server && bun test --testPathPattern vault`
- **Per wave merge:** `cd packages/server && bun test`
- **Phase gate:** Full suite green before `/gsd:verify-work`

### Wave 0 Gaps

- [ ] `packages/server/src/vault.test.ts` — covers VAULT-01 through VAULT-12, PLAT-03 through PLAT-05
- [ ] `packages/server/src/vault-gcp.test.ts` — covers VAULT-09 with mocked GCP client
- [ ] `packages/server/src/vault.ts` — the SecretsService itself (test target)
- [ ] Framework install: none needed — `bun:test` is built into Bun 1.2

*(No framework gaps — existing `bun test` infrastructure covers all server-side tests)*

---

## Sources

### Primary (HIGH confidence)

- Node.js crypto docs — `createCipheriv`, `createDecipheriv`, `randomBytes`, AES-256-GCM pattern — verified via `node -e` on Node 24.10.0 in this session
- `packages/server/src/tokens.ts` — TokenService file-backed store pattern (direct code read)
- `packages/server/src/audit.ts` — append-only JSONL + workspace scoping pattern (direct code read)
- `packages/server/src/server.ts` — addRoute, scopeRank, RequestContext, AuthMode patterns (direct code read)
- `packages/server/src/types.ts` — TokenScope, AuditEntry, Actor types (direct code read)
- `packages/server/src/validators.ts` — ApiError throw pattern (direct code read)
- `packages/server/src/mcp.ts` — MCP config structure and forwarding path (direct code read)
- `.planning/research/STACK.md` — @google-cloud/secret-manager ^6.1.1 recommendation (HIGH confidence, npm-verified 2026-03-18)
- `.planning/codebase/ARCHITECTURE.md` — Server layer patterns, auth model (project document)
- `.planning/codebase/CONVENTIONS.md` — Naming, error handling, import patterns (project document)

### Secondary (MEDIUM confidence)

- `@google-cloud/secret-manager` v6 versioning API — GCP version lifecycle (ENABLED/DISABLED states) from STACK.md secondary research; recommend verifying against official docs before GCP adapter implementation
- Bun test discovery pattern — `bun test` auto-discovers `*.test.ts`; confirmed by existence of tokens.test.ts in same dir

### Tertiary (LOW confidence)

- Tauri secure storage plugin availability in this project — not verified; flagged as Open Question

---

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — built-in Node.js crypto verified, existing patterns confirmed by direct code read
- Architecture: HIGH — all patterns directly traced to existing production code (TokenService, audit.ts, server.ts)
- Pitfalls: HIGH for crypto pitfalls (authoritative sources), MEDIUM for GCP adapter pitfall (not tested end-to-end)
- UI patterns: HIGH — SolidJS/Lucide/Tailwind patterns verified against existing components

**Research date:** 2026-03-18
**Valid until:** 2026-04-18 (stable stack; GCP client API surface may have minor updates)
