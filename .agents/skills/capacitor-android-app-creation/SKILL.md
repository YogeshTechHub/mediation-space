---
name: capacitor-android-app-creation
description: End-to-end checklist and implementation guide for first-time Capacitor Android + React/Vite app creators. Covers native Google Sign-In, Firebase SHA-1 & google-services.json, release keystore signing, hardware back button, external links, and offline/error handling.
---

# Capacitor Android App Creation Guide

Use this skill whenever building, debugging, or shipping a Capacitor Android APK alongside a React/Vite web app.

## 1. Google Sign-In & Firebase Auth on Android
- **Why `signInWithPopup` fails on Android:** Capacitor's `BridgeActivity` uses `android.webkit.WebView`, which lacks `window.opener` popup bridging and is blocked by Google OAuth (`403 disallowed_useragent`). `signInWithRedirect` is also fragile across `https://localhost` and Custom Tabs.
- **Correct pattern (Capacitor 6 + Firebase JS SDK):**
  1. Install `@capacitor-firebase/authentication@^6.3.1`.
  2. **CRITICAL:** Add `rgcfaIncludeGoogle = true` in `android/variables.gradle` inside `ext { ... }`. Without it, `@capacitor-firebase/authentication` marks `com.google.android.gms:play-services-auth` as `compileOnly`, causing a fatal `NoClassDefFoundError` (`GoogleSignIn`) crash immediately on Android launch!
  3. In `capacitor.config.ts`, configure:
     ```ts
     plugins: {
       FirebaseAuthentication: {
         skipNativeAuth: true,
         providers: ['google.com'],
       },
     }
     ```
  3. On native (`Capacitor.isNativePlatform()`), initialize Firebase Auth with `indexedDBLocalPersistence` (`initializeAuth(app, { persistence: indexedDBLocalPersistence })`) so sessions survive app restarts.
  4. Branch `signInWithGoogle()`:
     - Web: `signInWithPopup(auth, provider)`
     - Native: `FirebaseAuthentication.signInWithGoogle({ scopes: [...], skipNativeAuth: true })`, then `signInWithCredential(auth, GoogleAuthProvider.credential(idToken))`.
  5. On sign out, call both `FirebaseAuthentication.signOut()` (native) and `signOut(auth)` so the account picker resets.
- **Firebase Console & `google-services.json` requirements:**
  1. Register the Android app in Firebase Console with exact `applicationId` (e.g. `com.yogesh.mediationspace`).
  2. Add the **SHA-1** and **SHA-256** fingerprints of your release keystore (and local debug keystore if testing debug builds).
  3. Download `google-services.json` (must contain `"client_type": 3` Web OAuth client) and place it at `android/app/google-services.json` (or inject via CI secret before `npx cap sync android`).

## 2. Release Keystore & CI/CD Signing
- Always generate a private PKCS12 `.jks` keystore **outside** the Git repository (e.g. `~/.android/<app>-release.jks`). Never commit `.jks` files or passwords.
- Store `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, and `KEY_PASSWORD` as GitHub Actions secrets.
- Always keep using the **exact same keystore** for future updates; changing keys prevents users from upgrading over an installed APK.
- Assign a numeric `versionCode` in `android/app/build.gradle` before Gradle configuration and verify the final APK with `apksigner verify --verbose`.
- **App Versioning Convention (`package.json` is the single source of truth):**
  - **Major changes:** rounded off (`2.0.0` -> `v2.0`, `3.0.0` -> `v3.0`).
  - **Minor changes:** incremented with points (`1.1.0` -> `v1.1`, `1.2.0` -> `v1.2`, `1.2.1` -> `v1.2.1`).
  - Both Android `versionName` (`android/app/build.gradle`) and Web `VITE_APP_VERSION` read cleanly from `package.json`, while Android `versionCode` increments per CI build (`GITHUB_RUN_NUMBER`) and GitHub Releases are tagged as `v<version>-<build>` (e.g. `v2.2-15`).

## 3. Custom Native Plugins, Permissions & Foreground Services (minSdk 22 / targetSdk 34)
- **Register custom plugins in `MainActivity.java`:** Any local Capacitor Java plugin (e.g., native media playback service bridge) must be registered via `registerPlugin(MyPlugin.class);` in `MainActivity.onCreate` **before** `super.onCreate(savedInstanceState)` (or inside `init`).
- **Android 14 (`targetSdkVersion 34`) foreground service rule:** Declaring `<uses-permission android:name="android.permission.FOREGROUND_SERVICE_MEDIA_PLAYBACK" />` is not enough—every `<service>` in `AndroidManifest.xml` must also declare `android:foregroundServiceType="mediaPlayback"` and call `startForeground(id, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)` guarded for API 29+.
- **Android 13+ (`API 33+`) notifications:** Request `POST_NOTIFICATIONS` at runtime before showing ongoing media or reminder notifications, and handle denial gracefully.
- **Syncing changes:** Run `npm run cap:sync` (`npm run build && npx cap sync`) after web builds, plugin installs, or `capacitor.config.ts` edits; verify manual edits in `android/` remain intact.
- See the `android-media-playback` skill for `MediaSession`, audio focus, Bluetooth disconnect, and native sleep timer details.

## 4. Hardware Back Button & In-App APK Updates
- Install `@capacitor/app` and register `App.addListener('backButton', ...)` in `App.tsx`.
- Priority order on Back press:
  1. Minimize expanded player if open
  2. Close active modal/sheet if open
  3. Navigate back to the home tab (`today`) if on another tab
  4. Otherwise `App.exitApp()`
- **APK updates (`src/services/appUpdater.ts`):** Compare installed `App.getInfo().build` (`versionCode`) against GitHub `releases/latest` numeric tag suffix (`android-<run_number>`), link directly to `Meditation-Space.apk` (with `browser_download_url` asset fallback), and open via `_system` / external browser so Android's package installer handles the upgrade cleanly using the same release keystore.

## 5. External Links & Native Platform Awareness
- Never render raw `<a href="https://...">` without `target="_blank" rel="noopener noreferrer"` inside Capacitor WebView—tapping it navigates the WebView away from `https://localhost` with no back button.
- Hide "Download for Android" / APK download buttons when `Capacitor.isNativePlatform()` is `true` (except in-app update prompts when `updateAvailable` is `true`).

## 6. Offline & Error Handling
- Always wrap download, sign-in, and playback actions in `try / catch` and surface actionable error messages to the user.
- Attach `onError` handlers to both `<audio>` and `<video>` elements.
- See `offline-sync-and-testing` for atomic download index updates and Firestore sync rules.
