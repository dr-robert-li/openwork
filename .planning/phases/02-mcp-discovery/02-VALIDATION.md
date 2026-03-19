---
phase: 2
slug: mcp-discovery
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-19
---

# Phase 2 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Bun test (`bun:test`) |
| **Config file** | none — `bun test` discovers `*.test.ts` by convention |
| **Quick run command** | `cd packages/server && bun test --pattern "registry"` |
| **Full suite command** | `cd packages/server && bun test` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd packages/server && bun test --pattern "registry"`
- **After every plan wave:** Run `cd packages/server && bun test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 02-01-01 | 01 | 1 | MCP-01 | unit | `bun test --pattern "registry-source"` | ❌ W0 | ⬜ pending |
| 02-01-02 | 01 | 1 | MCP-03, MCP-06 | unit | `bun test --pattern "registry-source"` | ❌ W0 | ⬜ pending |
| 02-01-03 | 01 | 1 | MCP-04 | integration | `bun test --pattern "mcp-discovery"` | ❌ W0 | ⬜ pending |
| 02-01-04 | 01 | 1 | MCP-07 | unit | `bun test --pattern "registry-source"` | ❌ W0 | ⬜ pending |
| 02-01-05 | 01 | 1 | MCP-08 | unit | `bun test --pattern "registry-source"` | ❌ W0 | ⬜ pending |
| 02-02-01 | 02 | 2 | MCP-02 | smoke | `npx tsc --noEmit` | ❌ W0 | ⬜ pending |
| 02-02-02 | 02 | 2 | MCP-05 | smoke | `npx tsc --noEmit` | ❌ W0 | ⬜ pending |
| 02-02-03 | 02 | 2 | MCP-06 | smoke | `npx tsc --noEmit` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/server/src/registry-source.test.ts` — covers MCP-01, MCP-03, MCP-06, MCP-07, MCP-08 (registry client unit tests with mocked HTTP)
- [ ] `packages/server/src/mcp-discovery.test.ts` — covers MCP-02, MCP-04 (unified /mcp/discover route integration tests)

*Existing bun:test infrastructure covers framework needs. Existing vault-api.test.ts partially covers MCP-02 via addMcp() path.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Card grid renders with correct layout and source filter | MCP-01, MCP-04 | Visual layout verification | Open discovery page, verify card grid, test source filter dropdown |
| Trust tier shield icons display correctly per source | MCP-06 | Visual icon rendering | Verify green/yellow/blue/purple shields on cards from each source |
| Preview modal shows full untruncated tool descriptions | MCP-07 | Interactive modal + content verification | Click install on a server, verify full tool descriptions in scrollable list |
| One-click install auto-wires opencode.json | MCP-02 | Config file write side-effect | Install a server, verify opencode.json updated on disk |
| Health status indicators update in real-time | MCP-03 | Runtime WebSocket/polling behavior | Connect a server, verify status dot appears within 3 seconds |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 5s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
