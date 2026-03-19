---
phase: 4
slug: api-explorer-agent-autonomy
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-19
---

# Phase 4 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Bun test (`bun:test`) |
| **Config file** | `packages/server/bunfig.toml` |
| **Quick run command** | `cd packages/server && bun test --testPathPattern "explorer\|static-analysis\|mcp-generator"` |
| **Full suite command** | `cd packages/server && bun test` |
| **Estimated runtime** | ~8 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd packages/server && bun test --testPathPattern "explorer|static-analysis|mcp-generator"`
- **After every plan wave:** Run `cd packages/server && bun test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 8 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 04-01-01 | 01 | 1 | API-01, API-02 | unit | `bun test explorer.test.ts` | ❌ W0 | ⬜ pending |
| 04-01-02 | 01 | 1 | API-03, API-07 | unit | `bun test mcp-generator.test.ts static-analysis.test.ts` | ❌ W0 | ⬜ pending |
| 04-01-03 | 01 | 1 | API-03, API-04, API-05 | integration | `bun test explorer.test.ts` | ❌ W0 | ⬜ pending |
| 04-02-01 | 02 | 2 | API-01, API-02 | smoke | `npx tsc --noEmit` | ❌ W0 | ⬜ pending |
| 04-02-02 | 02 | 2 | API-03, API-06, API-07 | smoke | `npx tsc --noEmit` | ❌ W0 | ⬜ pending |
| 04-02-03 | 02 | 2 | PLAT-01 | smoke | `npx tsc --noEmit` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/server/src/explorer.test.ts` — covers API-01, API-02, API-03, API-05
- [ ] `packages/server/src/mcp-generator.test.ts` — covers API-03 generation
- [ ] `packages/server/src/static-analysis.test.ts` — covers API-07 (dangerous patterns + clean code)
- [ ] Install: `cd packages/server && pnpm add openapi-typescript @modelcontextprotocol/sdk`

*Existing Bun test infrastructure covers framework needs.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| API Explorer page renders grouped-by-path endpoint tree | API-01, API-02 | Visual tree/accordion rendering | Paste an OpenAPI spec URL, verify path tree with expandable endpoints |
| Side-by-side approval modal maps spec to MCP tools | API-03 | Visual layout comparison | Trigger MCP generation, verify left=spec endpoints, right=generated tools |
| Static analysis red highlights in approval modal | API-07 | Visual rendering of dangerous code | Generate MCP with eval(), verify red highlighting + warning |
| Right-side panel shows session context | API-06 | Session state + panel toggle behavior | Start session, connect MCP server, verify panel shows it |
| All four nav pages accessible | PLAT-01 | Full navigation integration | Click each of: Vault, Discovery, Explorer, KB — verify all render |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 8s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
