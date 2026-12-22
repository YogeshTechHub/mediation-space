# Repository Rules

## Git & CI Rules

- Never poll, watch, or wait for GitHub Actions or CI/CD workflows to complete after pushing code.
- Once `git push` succeeds, report the commit hash and end the turn immediately.

## Project Intention & Goals
Meditation Space (`YogeshTechHub/mediation-space`) is a zero-paywall mindfulness and guided meditation web + Android app built with React, TypeScript, and Capacitor. It separates **Vethathiri Maharishi (SKY Yoga)** meditations, bookmarks, speed control, and background ambient mixing from the general meditation library (Today, Explore, Sleep, Ambient, Profile).

## Tech Stack & Architecture
- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Lucide icons (`src/pages/`, `src/components/`, `src/data/`, `src/services/`).
- **Android Native:** Capacitor 6 + Java Media3 ExoPlayer (`MediationMediaService.java`, `NativeAudioPlayerPlugin.java`) with ongoing media notification, audio focus handling, Bluetooth noisy-output pause, sleep timer fade-out, playback speed (`1.0×–3.0×`), and a multi-player `REPEAT_MODE_ONE` ambient loop pool with `setAmbientVolumes`.
- **Audio & Storage:** Google Drive on-demand streaming/downloads (`src/services/driveAudio.ts`) with OAuth, Drive API key, Cloudflare Worker proxy (`ca-study-drive-proxy.yogeshsivakumar3297.workers.dev`), and `drive.usercontent.google.com/download` fallback. Offline caching uses Capacitor `Filesystem` on Android and Cache API on Web.
- **Sync & Auth:** Firebase Auth + Firestore (`src/services/syncStore.ts`) syncing streaks, resume positions, Vethathiri bookmarks, `vethathiriPlaybackSpeed`, and ambient mixer preferences.

## Coding Conventions & Rules
- Keep all React hooks above any conditional early return (regression tested for `AudioPlayer` `null -> playback`).
- Keep Vethathiri progress, bookmarks, speed control (`1×–3×`, no `< 1×`), `SacredAuraMandala`, and ambient mixer bar isolated from the general library.
- Show the **Start from beginning** (`RotateCcw`) icon button in **all** sections (general meditations and Vethathiri).
- Zero pre-bundled ambient audio in the APK; all ambient tracks download on demand from Google Drive (`AMBIENT_DRIVE_FOLDER_ID`).
- Versioning: major changes round to whole numbers; minor changes use dotted versions (`2.7.0` -> `v2.7-<build>`).
- No `posture` sentences or `MB` file-size labels in app UI.

## Development Log & Chat Summary
- **v2.3 (`bf31297`):** Fixed blank-screen hook-order crash in `AudioPlayer.tsx` on Play/Resume and added null-to-playback regression test.
- **v2.5 (`9a19e07`):** Replaced Music tab with **Ambient** tab (`AmbientPage`, `AmbientIcon`, `ambientAudio`), prepared 6 gapless 48 kHz `.ogg` loops on Drive, added Vethathiri-only synced background ambient bar with inline volume + show/hide settings, native ExoPlayer loop pool, and Firebase preference sync.
- **v2.6 (`ab643d3`):** Applied Study Audio Space Google Drive playback fix (`drive.usercontent.google.com` + Cloudflare Drive proxy), redesigned Vethathiri expanded player (`SacredAuraMandala`, floating icon pills, speed control), added New Moon / Full Moon countdown + Panchabootha recommendation, removed SKY Favourites / SKY Recently Played boxes, posture sentences, and MB labels, and turned `ReleaseHistory` into a dropdown.
- **v2.7 (verified & pushed):**
  - Fixed Meander modulation & fade-out on Android native (`setAmbientVolumes` in `MediationMediaService.java`, `NativeAudioPlayerPlugin.java`, `nativeAudio.ts`, `ambientAudio.ts`).
  - Fixed Android native `playbackSpeed` persistence across `playTrack()`/`resumeFromUser()`, raised speed ceiling to `3.0×`, and reset to `1.0×` when leaving Vethathiri.
  - Added foreground service, audio focus, `ACTION_AUDIO_BECOMING_NOISY`, and `onTaskRemoved` awareness for standalone Ambient playback in `MediationMediaService.java`.
  - Lifted standalone Ambient play state & countdown timer into `App.tsx` with smooth 10-second fade-out and auto-pause when Vethathiri starts.
  - Fixed `resolveNativePlaybackSource` to use `buildPublicOrApiKeyUrl` on expired/HTML OAuth probe and added automatic Web `<audio>` fallback retry (`getWebAudioFallbackUrls`).
  - Added Vethathiri-only **Speed control** icon (`1×, 1.25×, 1.5×, 1.75×, 2×, 2.5×, 3×`) directly inside `VethathiriPage.tsx`, synced with `AudioPlayer.tsx` and Firebase via `UserPreferences.vethathiriPlaybackSpeed`.
  - Enabled **Start from beginning** (`RotateCcw`) icon button across **all** meditation sections as well as Vethathiri.
  - Updated `tests/regression.test.ts` assertions for all-section restart and `resolveNativePlaybackSource` API-key/proxy fallback (53/53 tests pass).
  - Prepared `brainwave` custom SVG icon (`AmbientIcon.tsx`) and `requiresHeadphones` badge (`AmbientPage.tsx`), with new low-frequency ambient audio inclusion **temporarily on hold** pending user-selected studio-recorded tracks.

## Current Status & Next Steps
- **Status:** `v2.7` is verified (53/53 Vitest tests pass; Vite build & `npx cap sync android` verified) and pushed to `origin/main` (triggering GitHub Pages and signed Android APK `v2.7-<build>` workflows; no polling per Git & CI Rules). Note: local `tsc --noEmit` reports errors only in untracked stray files (`src/App (2).tsx` and `src/components/today/*.tsx`), which are excluded from git.
- **Next Steps:**
  1. When ready to resume ambient track expansion, select preferred clean studio-recorded online tracks (e.g. Internet Archive / Freesound CC0 instead of the generated `ambient-preview/*.ogg` files), trim to seamless loops, upload to Google Drive (`1KjwGH16LRvswAauEerAND9cGo6j-o40d`), and register them in `src/data/ambientCatalog.ts`.
  2. Fix `inferAmbientIconFromName()` keyword order in `src/data/ambientCatalog.ts` so `'om'` maps as intended if new Om/drone tracks are added.
  3. Optionally clean up the local untracked `(2)` copy duplicates and old `src/components/today/` draft files so local `npm run typecheck` runs cleanly without exclusions.
