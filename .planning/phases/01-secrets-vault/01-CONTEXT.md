# Phase 1: Secrets Vault - Context

**Gathered:** 2026-03-18
**Status:** Ready for planning

<domain>
## Phase Boundary

Encrypted secret storage per MCP server with CRUD GUI, masking, audit log, pluggable backend interface (encrypted local default + GCP Secret Manager adapter), key rotation with dual-credential overlap, and multi-tenant namespace isolation. Secrets are injected as environment variables at MCP server spawn time — agents never see raw credential values.

</domain>

<decisions>
## Implementation Decisions

### Vault Page Layout
- Flat searchable table view (not grouped by server, not sidebar+detail)
- Sortable columns: key name, server name, secret type, last modified, actions
- Search bar plus MCP server dropdown filter for narrowing results
- Secret values masked with asterisks — eye icon toggle to reveal/hide (resets when navigating away from page)
- Table should feel like a spreadsheet — dense, information-rich, scannable

### Secret Entry Flow
- Inline add row: click '+' button, new editable row appears in table, tab through fields, press Enter to save
- Bulk paste support: accepts CSV/TSV (tab or comma separated), .env file format (KEY=VALUE lines), and JSON objects ({key: value})
- Bulk paste auto-creates multiple rows — user confirms before saving
- Click-cell-to-edit for existing secrets (spreadsheet-style double-click)
- Fields per secret:
  - Key name (required)
  - Value (required, masked)
  - MCP server association (required, dropdown)
  - Description/notes (optional, text)
  - Expiry date (optional, date picker)
  - Secret type tag (optional: API Key, OAuth Token, Password, Certificate)
- Expiring secrets: row highlights yellow at 7 days before expiry, red when expired
- Badge count on Vault nav item showing number of expiring/expired secrets

### Rotation Experience
- Both individual rotate button per row AND multi-select bulk rotate (checkboxes + "Rotate selected")
- During overlap: row expands to split display showing old credential (grayed) and new credential (highlighted)
- Connection test is mandatory: if test fails, new credential is NOT saved — error shown, old one stays active, user fixes and retries
- Overlap window is user-configurable per secret: default 1 hour, range 1 minute to 24 hours
- After overlap expires, old credential is automatically deactivated

### Vault Access Model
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

</decisions>

<specifics>
## Specific Ideas

- Table view should feel like a spreadsheet — dense and scannable, not card-based
- Eye icon toggle is the standard pattern (like 1Password or GitHub) — not copy-only, not modal-confirm
- Bulk paste is a key UX differentiator for non-technical users migrating from .env files or spreadsheets
- Split row display during rotation (old grayed, new highlighted) communicates dual-credential state clearly
- "Block and warn" on failed connection test prevents users from accidentally saving broken credentials

</specifics>

<code_context>
## Existing Code Insights

### Reusable Assets
- `packages/server/src/tokens.ts`: TokenService class with JSON file storage, hash-based lookup, schema versioning — pattern for SecretsService
- `packages/server/src/audit.ts`: Append-only JSONL audit log with workspace scoping — extend for vault operations
- `packages/app/src/app/components/add-mcp-modal.tsx`: Modal pattern with SolidJS signals, form validation, Tailwind styling — reference for inline form patterns
- `packages/app/src/app/components/button.tsx`: Button component with variant prop
- `packages/app/src/app/components/text-input.tsx`: TextInput component with label/placeholder/hint
- `packages/server/src/validators.ts`: Input validation patterns (sanitize names, paths)
- `packages/app/src/app/lib/safe-run.ts`: safeAsync/safeSync error handling wrappers

### Established Patterns
- SolidJS signals + stores for state management (createSignal, createStore)
- Tailwind CSS with Radix colors (gray-1 through gray-12, dls-* tokens)
- Lucide-solid icons (consistent icon library)
- i18n via t(key, language) pattern — all user-facing strings must be translatable
- Server endpoints: handler function in server.ts, route pattern matching, resolveApiPolicy() for auth
- Token scopes: owner/collaborator/viewer — reuse for vault access control
- File-based storage with JSON schema versioning (tokens.json pattern)

### Integration Points
- `packages/server/src/server.ts`: Add vault API endpoints (CRUD, rotate, test-connection, audit)
- `packages/server/src/mcp.ts`: Inject $SECRET: resolution before MCP config forwarding
- `packages/app/src/app/app.tsx`: Add Vault page route
- `packages/app/src/app/pages/`: New vault.tsx page
- `packages/app/src/app/constants.ts`: Add vault nav entry, default settings
- `packages/app/src/i18n/locales/en.ts`: Add vault translation keys
- `packages/server/src/types.ts`: Add SecretRecord, VaultAuditEntry types

</code_context>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope

</deferred>

---

*Phase: 01-secrets-vault*
*Context gathered: 2026-03-18*
