---
phase: 1
slug: secrets-vault
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-18
---

# Phase 1 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Bun test (`bun:test`) |
| **Config file** | none — `bun test` discovers `*.test.ts` by convention |
| **Quick run command** | `cd packages/server && bun test --testPathPattern vault` |
| **Full suite command** | `cd packages/server && bun test` |
| **Estimated runtime** | ~5 seconds |

---

## Sampling Rate

- **After every task commit:** Run `cd packages/server && bun test --testPathPattern vault`
- **After every plan wave:** Run `cd packages/server && bun test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 5 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 01-01-01 | 01 | 1 | VAULT-03 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-01-02 | 01 | 1 | VAULT-08 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-01-03 | 01 | 1 | VAULT-01 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-01-04 | 01 | 1 | VAULT-02 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-01-05 | 01 | 1 | VAULT-06 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-01-06 | 01 | 1 | VAULT-09 | unit | `bun test --testPathPattern vault-gcp.test` | ❌ W0 | ⬜ pending |
| 01-01-07 | 01 | 1 | VAULT-10 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-01-08 | 01 | 1 | VAULT-11 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-01-09 | 01 | 1 | VAULT-12 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-02-01 | 02 | 2 | VAULT-04 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-02-02 | 02 | 2 | VAULT-05 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-02-03 | 02 | 2 | VAULT-07 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-02-04 | 02 | 2 | PLAT-02 | smoke | manual / Playwright | ❌ W0 | ⬜ pending |
| 01-02-05 | 02 | 2 | PLAT-03 | smoke | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-03-01 | 03 | 1 | PLAT-04 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |
| 01-03-02 | 03 | 1 | PLAT-05 | unit | `bun test --testPathPattern vault.test` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/server/src/vault.test.ts` — stubs for VAULT-01 through VAULT-12, PLAT-03, PLAT-04, PLAT-05
- [ ] `packages/server/src/vault-gcp.test.ts` — stubs for VAULT-09 (GCP Secret Manager adapter)

*Existing Bun test infrastructure covers framework needs — no new test tooling required.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Vault page renders correctly in Desktop and Web | PLAT-02 | Visual layout verification across platforms | Open vault page in Tauri desktop and web browser, verify table renders, icons display, masking works |
| Eye icon toggle reveals/hides and resets on navigate | VAULT-04 | Browser interaction + navigation state | Click eye icon, verify reveal. Navigate away and back, verify reset to masked |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 5s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
