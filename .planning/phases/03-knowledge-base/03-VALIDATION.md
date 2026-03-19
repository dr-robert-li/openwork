---
phase: 3
slug: knowledge-base
status: draft
nyquist_compliant: false
wave_0_complete: false
created: 2026-03-19
---

# Phase 3 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Bun test (`bun:test`) |
| **Config file** | none — `bun test` discovers `*.test.ts` by convention |
| **Quick run command** | `cd packages/server && bun test --testPathPattern kb` |
| **Full suite command** | `cd packages/server && bun test` |
| **Estimated runtime** | ~8 seconds (includes embedding model load) |

---

## Sampling Rate

- **After every task commit:** Run `cd packages/server && bun test --testPathPattern kb`
- **After every plan wave:** Run `cd packages/server && bun test`
- **Before `/gsd:verify-work`:** Full suite must be green
- **Max feedback latency:** 8 seconds

---

## Per-Task Verification Map

| Task ID | Plan | Wave | Requirement | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|-----------|-------------------|-------------|--------|
| 03-01-01 | 01 | 1 | KB-02, KB-09 | unit | `bun test --testPathPattern kb-ingest.test` | ❌ W0 | ⬜ pending |
| 03-01-02 | 01 | 1 | KB-03, KB-06 | unit | `bun test --testPathPattern kb-ingest.test` | ❌ W0 | ⬜ pending |
| 03-01-03 | 01 | 1 | KB-01, KB-04, KB-05, KB-07, KB-08 | unit | `bun test --testPathPattern kb.test` | ❌ W0 | ⬜ pending |
| 03-02-01 | 02 | 2 | KB-01 | smoke | `npx tsc --noEmit` | ❌ W0 | ⬜ pending |
| 03-02-02 | 02 | 2 | KB-04 | smoke | `npx tsc --noEmit` | ❌ W0 | ⬜ pending |
| 03-02-03 | 02 | 2 | KB-07 | smoke | `npx tsc --noEmit` | ❌ W0 | ⬜ pending |

*Status: ⬜ pending · ✅ green · ❌ red · ⚠️ flaky*

---

## Wave 0 Requirements

- [ ] `packages/server/src/kb.test.ts` — covers KB-01, KB-04, KB-05, KB-07, KB-08
- [ ] `packages/server/src/kb-ingest.test.ts` — covers KB-02, KB-03, KB-06, KB-09
- [ ] `packages/server/src/kb-embed.test.ts` — smoke test for EmbedService (Bun + LanceDB native binary validation)
- [ ] LanceDB + Bun binary smoke test must pass before any pipeline work begins

*Existing Bun test infrastructure covers framework needs — no new test tooling required.*

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| KB page split panel layout renders correctly | KB-01 | Visual layout verification | Open KB page, verify resizable split panels, docs table on left, search on right |
| Drag-and-drop upload works | KB-01 | Browser drag event interaction | Drag a PDF onto the upload zone, verify progress row appears |
| Inline progress row shows step indicators | KB-01 | Visual animation/state transitions | Upload a document, verify "Sanitizing → Chunking → Embedding" steps display |
| PII redaction badge and expandable report | KB-02 | Visual rendering of redaction details | Upload doc with emails/phones, verify badge count and expandable breakdown |
| Semantic search returns relevant ranked results | KB-04 | End-to-end relevance quality | Upload a doc, search for related topic, verify results are semantically relevant |
| Agent session note appears on push | KB-05 | Session UI integration | Have agent push content, verify inline note in chat |

---

## Validation Sign-Off

- [ ] All tasks have `<automated>` verify or Wave 0 dependencies
- [ ] Sampling continuity: no 3 consecutive tasks without automated verify
- [ ] Wave 0 covers all MISSING references
- [ ] No watch-mode flags
- [ ] Feedback latency < 8s
- [ ] `nyquist_compliant: true` set in frontmatter

**Approval:** pending
