---
phase: 03-knowledge-base
plan: "03"
subsystem: api
tags: [knowledge-base, file-upload, json-body, raw-content, reindex, typescript]

# Dependency graph
requires:
  - phase: 03-knowledge-base-01
    provides: KbService, KbIngestService, KbVectorStore, kb.ts CRUD layer
  - phase: 03-knowledge-base-02
    provides: KB UI components, kb.tsx context, openwork-server.ts KB client functions

provides:
  - "JSON body branch in POST /kb/upload endpoint for paste text and URL fetch uploads"
  - "Raw content persistence (kbDir/{workspaceId}/raw/{docId}) for all upload types"
  - "saveRawContent/getRawContent methods on KbService"
  - "Reindex endpoint re-runs kbIngest.ingest() from persisted raw content"
  - "Client uploadKbDocument/uploadKbText/fetchKbUrl return { documents: KbDocument[] }"
  - "Client reindexKbDocument returns { ok: boolean }"
  - "kb.tsx reads result.documents[0] for all upload paths with guard"
  - "kb.tsx reindexDocument uses optimistic state update + polling"

affects:
  - "04-openapi-integration"

# Tech tracking
tech-stack:
  added: []
  patterns:
    - "JSON body branch pattern: check Content-Type header before formData() to support multi-mode upload endpoints"
    - "Raw content sidecar: persist ingest input to raw/ directory alongside metadata for pipeline replay"
    - "Optimistic UI update + polling: reindex returns 202 immediately, client updates status locally and polls for completion"

key-files:
  created: []
  modified:
    - packages/server/src/kb.ts
    - packages/server/src/server.ts
    - packages/app/src/app/lib/openwork-server.ts
    - packages/app/src/app/context/kb.tsx

key-decisions:
  - "Client reads result.documents[0] (array index) not result.document — matches server's existing plural response shape to avoid changing server contract"
  - "Raw content persisted as raw bytes for file uploads, UTF-8 string for paste/URL — getRawContent always returns Uint8Array to unify ingest() call signature"
  - "reindex returns 422 kb_no_raw_content for legacy documents (no raw content) rather than silently no-oping"
  - "URL fetch uses AbortSignal.timeout(30000) for 30-second timeout — consistent with server-side fetch pattern elsewhere"

patterns-established:
  - "Content-Type branch: check application/json before formData() for multi-mode POST handlers"
  - "Raw content sidecar stored in kbDir(workspaceId)/raw/{docId} for pipeline replay"

requirements-completed: [KB-01, KB-06]

# Metrics
duration: 12min
completed: 2026-03-19
---

# Phase 3 Plan 03: KB Gap Closure Summary

**Four server-client interface mismatches fixed: JSON body upload branch, raw content persistence, reindex pipeline re-run, and plural response shape alignment — all KB upload and reindex UI flows now end-to-end functional**

## Performance

- **Duration:** 12 min
- **Started:** 2026-03-19T09:10:00Z
- **Completed:** 2026-03-19T09:22:51Z
- **Tasks:** 2
- **Files modified:** 4

## Accomplishments
- POST /kb/upload now handles JSON bodies for paste text ({ content, title, contentType }) and URL fetch ({ url, title }) in addition to formData file uploads
- Raw content is persisted to disk for all three upload paths so reindex can replay the pipeline
- POST /kb/:docId/reindex reads persisted raw content and calls kbIngest.ingest() fire-and-forget; returns 422 for legacy documents without raw content
- Client response types corrected: uploadKbDocument/uploadKbText/fetchKbUrl return { documents: KbDocument[] }; reindexKbDocument returns { ok: boolean }
- kb.tsx reads result.documents[0] with a null guard for all upload handlers
- kb.tsx reindexDocument uses optimistic state update (status → "pending", chunkCount → 0) then polling instead of reading result.document

## Task Commits

Each task was committed atomically:

1. **Task 1: Fix server upload and reindex endpoints** - `f4727ea9` (feat)
2. **Task 2: Fix client response type expectations** - `6bb5fe4f` (feat)

**Plan metadata:** (docs commit below)

## Files Created/Modified
- `packages/server/src/kb.ts` - Added kbDir/rawContentPath helpers; saveRawContent/getRawContent methods on KbService
- `packages/server/src/server.ts` - JSON body branch in upload endpoint; raw content save on all upload paths; reindex re-runs pipeline from raw content
- `packages/app/src/app/lib/openwork-server.ts` - Fixed return types: { documents: KbDocument[] } for uploads, { ok: boolean } for reindex
- `packages/app/src/app/context/kb.tsx` - Reads result.documents[0] with guard; reindexDocument uses optimistic update + polling

## Decisions Made
- Client reads result.documents[0] matching server's existing plural shape — no server contract change needed
- Raw content persisted as bytes/string, always returned as Uint8Array to unify ingest() call
- 422 kb_no_raw_content error for legacy documents rather than silent no-op
- URL fetch uses AbortSignal.timeout(30000) for 30-second timeout

## Deviations from Plan

None - plan executed exactly as written.

## Issues Encountered

None. All 32 KB backend tests pass. TypeScript compiles cleanly.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness
- All four VERIFICATION.md gaps are now closed
- Phase 3 knowledge base feature is complete end-to-end
- File upload, paste text, URL fetch, and reindex all functional through the UI
- Ready for Phase 4 OpenAPI integration

---
*Phase: 03-knowledge-base*
*Completed: 2026-03-19*

## Self-Check: PASSED

- FOUND: packages/server/src/kb.ts
- FOUND: packages/server/src/server.ts
- FOUND: packages/app/src/app/lib/openwork-server.ts
- FOUND: packages/app/src/app/context/kb.tsx
- FOUND: .planning/phases/03-knowledge-base/03-03-SUMMARY.md
- FOUND: commit f4727ea9 (Task 1)
- FOUND: commit 6bb5fe4f (Task 2)
