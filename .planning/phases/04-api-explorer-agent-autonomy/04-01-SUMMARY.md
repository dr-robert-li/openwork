---
phase: 04-api-explorer-agent-autonomy
plan: 01
subsystem: server
tags: [api-explorer, openapi, mcp-generation, static-analysis, tdd]
dependency_graph:
  requires: []
  provides: [explorer.ts, mcp-generator.ts, static-analysis.ts, explorer-routes]
  affects: [packages/server/src/server.ts]
tech_stack:
  added: []
  patterns: [TDD-red-green, dynamic-import-routes, typed-name-confirmation]
key_files:
  created:
    - packages/server/src/explorer.ts
    - packages/server/src/explorer.test.ts
    - packages/server/src/mcp-generator.ts
    - packages/server/src/mcp-generator.test.ts
    - packages/server/src/static-analysis.ts
    - packages/server/src/static-analysis.test.ts
  modified:
    - packages/server/src/server.ts
decisions:
  - "parseOpenApiSpec detects JSON vs YAML by leading brace rather than calling openapiTS — spec display only"
  - "analyzeGeneratedCode checks process.env[bracket] only (not dot access) — dot access is safe in generated code"
  - "generate-mcp concurrency guard inspects approvals.list() for action containing 'mcp.agent.generate'"
  - "register-agent-mcp uses dynamic import for vault.js to match existing lazy-load pattern in server.ts"
  - "approve-delete returns 400 for unsupported artifactType rather than silently no-oping"
metrics:
  duration: 5min
  completed: 2026-03-19
  tasks_completed: 3
  files_modified: 7
---

# Phase 4 Plan 1: API Explorer Backend Summary

**One-liner:** OpenAPI spec parsing pipeline, TypeScript MCP code generation, static analysis safety gate, and four explorer HTTP routes with approval concurrency guard.

## Tasks Completed

| Task | Name | Commit | Key Files |
|------|------|--------|-----------|
| 1 | OpenAPI spec parsing and static analysis modules | 540ad156 | explorer.ts, static-analysis.ts + tests |
| 2 | MCP code generation module | 1d402deb | mcp-generator.ts + tests |
| 3 | Explorer HTTP routes in server.ts | a9506fd0 | server.ts |

## What Was Built

### explorer.ts
- `parseOpenApiSpec({ url?, raw? })` — fetches or parses OpenAPI 3.x spec from URL, JSON string, or YAML string. Validates `paths` and `info` fields. Returns `ParsedSpec` with info, endpoints, rawSpec.
- `extractEndpoints(spec)` — iterates HTTP methods on each path, resolves `$ref` pointers in parameters and requestBody via `resolveRef()`. Returns `EndpointEntry[]`.
- `resolveRef(spec, ref)` — splits `#/a/b/c` ref string and walks spec object tree. Returns `undefined` for missing refs gracefully.

### static-analysis.ts
- `analyzeGeneratedCode(source)` — scans line-by-line against 9 dangerous patterns: `eval()`, `exec()`, `execSync()`, `spawn()`, `require(child_process)`, `shell: true`, `__proto__`, `process.env[bracket]`, `process.exit()`. Returns `{ safe, warnings }` with line number, pattern name, and trimmed snippet per warning. Static dot-access `process.env.FOO` is NOT flagged.

### mcp-generator.ts
- `generateMcpCode(spec, options?)` — generates TypeScript MCP server scaffold:
  - Imports McpServer, StdioServerTransport from `@modelcontextprotocol/sdk`
  - One `server.tool()` per endpoint with Zod schema derived from parameters
  - `fetch()` handler with correct method, URL template, and query param handling
  - Auth: adds `const API_KEY = process.env.API_KEY` when spec has securitySchemes
  - Tool names: `operationId` when available, else `{method}_{path}` sanitized
- Returns `{ code, toolMappings, serverName }`

### server.ts — Four New Routes
1. **POST /workspace/:id/explorer/parse-spec** — Returns `{ info, endpoints }` (not rawSpec). 400 on missing input, 422 on malformed spec.
2. **POST /workspace/:id/explorer/generate-mcp** — Concurrency guard (409 if `mcp.agent.generate` approval pending), parses spec, generates code, runs static analysis, returns all four fields.
3. **POST /workspace/:id/explorer/register-agent-mcp** — Writes `{dataDir}/agent-generated/{serverName}/index.ts`, updates `agent-mcp-servers.json` (read-append-write), calls `addMcp()`, wires envVars as vault secrets via `SecretsService.createSecret()`.
4. **POST /workspace/:id/explorer/approve-delete** — Typed name confirmation (`confirmName === artifactName`), removes from opencode.json via `removeMcp()`, removes from catalog, deletes file directory.

## Test Results

- 51 tests across 3 new test files: **51 pass, 0 fail**
- Full server suite: **217 pass, 0 fail** (no regressions)

## Deviations from Plan

### Auto-fixed Issues

None - plan executed exactly as written.

### Notes
- `openapi-typescript` dependency was not installed per the plan action; after reviewing that the plan's `explorer.ts` action explicitly notes "Do NOT call openapiTS() here", the module uses only `yaml` (already installed) for parsing — no new dependency needed.

## Self-Check: PASSED

- explorer.ts: FOUND
- mcp-generator.ts: FOUND
- static-analysis.ts: FOUND
- Commit 540ad156: FOUND
- Commit 1d402deb: FOUND
- Commit a9506fd0: FOUND
