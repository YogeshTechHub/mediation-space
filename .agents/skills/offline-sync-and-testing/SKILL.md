---
name: offline-sync-and-testing
description: Project-specific discipline for Mediation Space offline downloads (concurrency & atomic index updates), Firestore + localStorage sync & migrations, vitest TDD, systematic root-cause debugging, and verification before completion.
---

# Offline Storage, Sync & Testing Discipline

Use this skill whenever modifying `src/services/driveAudio.ts`, `src/services/syncStore.ts`, `src/services/firebase.ts`, `src/data/catalog.ts`, `tests/`, or any playback/download/sync state.

## 1. Concurrent Offline Downloads & Atomic Index (`driveAudio.ts`)
- **Never hold a stale `localStorage` snapshot across an `await`:**
  - Reading `readOfflineIndex()` before `await fetchDriveAudioBlob(...)` and writing that same object back afterward causes concurrent downloads to overwrite each other's records.
  - Always use an atomic `updateOfflineIndex((current) => ...)` mutator that reads the latest index from `localStorage` immediately before applying the single track's update and writing back.
- **In-flight deduplication & recovery:**
  - Keep an in-memory `Map<string, Promise<OfflineTrackRecord>>` keyed by `trackId` so concurrent download triggers for the same track share one network fetch instead of racing.
  - On app boot (or when listing offline tracks), reconcile stale `'downloading'` records left behind by a killed process back to `'not_downloaded'` or `'error'`, and verify native `Filesystem.stat` / Web Cache matches `'downloaded'` status.
- **Cleanup & Collision-Free Filenames:** Key native offline filenames deterministically by `trackId` + extension (e.g., `${track.id}.${ext}`) rather than sanitized display names (non-ASCII/Tamil titles sanitize to underscores and risk collisions). On failed download or removal, clean up partial/cached files (`Directory.Data/mediation-audio/<file>` on Android, `CacheStorage` on Web) and notify React state listeners cleanly.

## 2. Offline-First Sync, Isolation & Migrations (`syncStore.ts`, `firebase.ts`)
- **Local-first + Firestore merge:**
  - Persist immediately to `localStorage` (`pendingSync: true`), then push asynchronously when `uid && uid !== 'demo-local-user'`.
  - In `syncWithFirestore(uid)`, never blindly overwrite collections with remote or local snapshots. Merge arrays by union/dedup (`completedTrackIds`, `completedDates`, `favorites`), merge timestamped maps by newest `updatedAt` (`resumePositions`, bookmarks, history), and bound ordered lists (e.g. `recentlyPlayed`) deterministically.
- **Section Isolation & Backward-Compatible Migrations:**
  - Keep isolated sections (e.g., Vethathiri bookmarks/progress/history vs general meditations, Favourites vs Recently Played) in distinct fields or scoped selectors rather than overloading one shared array.
  - When adding new fields or migrating legacy shared records in `loadLocalSyncState()` and `syncWithFirestore()`, write **idempotent migrations** with safe defaults and filter/partition legacy Vethathiri IDs during Firestore merge as well (so an un-migrated remote doc cannot re-inject them).
- **Session & Streak Counting:**
  - Distinguish intentional repeat plays from duplicate `onTimeUpdate`/`onEnded` callbacks within the same playback run (guard per playback-run ID, not permanently blocking legitimate replays).

## 3. Systematic Debugging (Root Cause First)
1. **Read full errors & trace data flow** across component boundaries (`AudioPlayer` <-> `App` <-> `syncStore` / `driveAudio` <-> Capacitor native plugin) before editing code.
2. **Reproduce reliably** (unit test or deterministic state setup) and inspect working sibling code for differences.
3. **One hypothesis, minimal fix:** Never stack multiple speculative changes at once. If 3 fixes fail, stop and question the architecture rather than adding Fix #4.

## 4. Test-Driven Development (`vitest`)
- Write or update a failing `vitest` test in `tests/` **before** writing production code for any new rule, migration, concurrency guard, or bug fix.
- Verify the test fails for the expected reason first (`npx vitest run tests/<file>.test.ts`), implement the minimal fix, then verify the **full** test suite passes.
- Keep pure domain logic (sync merging, migrations, catalog tag/count calculations, repeat counting, update version parsing, download index state transitions) decoupled from React DOM so it runs fast in `@vitest-environment node` with `vi.stubGlobal('localStorage', ...)` and `vi.useFakeTimers()`.
- Test real logic, not mock call counts; cover edge cases (concurrent updates, legacy data shapes, midnight/timezone boundaries, `null`/empty inputs).

## 5. Verification Before Completion
Never claim a task is fixed, passing, or complete without running fresh verification commands **after the final edit** and inspecting the full output:
1. `npm test` (`vitest run`) — confirm 0 failures and note exact test count.
2. `npm run typecheck` (`tsc --noEmit`) — confirm exit code 0.
3. `npm run build` (`tsc --noEmit && vite build`) — confirm exit code 0.
4. If `android/` native code or manifest changed: run `./gradlew testDebugUnitTest` / `./gradlew assembleDebug` (or explicitly report if Android SDK/Gradle could not be executed in the local environment).
