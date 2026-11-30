---
name: android-media-playback
description: Project-specific guide for Mediation Space Android background audio playback, foreground media service, MediaSession lock-screen/notification controls, audio focus (calls & ducking), Bluetooth/headphone disconnect handling, and native sleep timer fade-out on Capacitor 6 (minSdk 22, targetSdk 34).
---

# Android Media Playback & Foreground Service Guide

Use this skill when implementing or modifying background audio playback, media notifications, lock-screen controls, audio focus, Bluetooth/headphone disconnect handling, or sleep timers in `com.yogesh.mediationspace` (`minSdkVersion 22`, `compileSdkVersion 34`, `targetSdkVersion 34`, Capacitor 6).

## 1. Why Native Foreground Service Is Required
- WebView `<audio>` + `navigator.mediaSession` is throttled/suspended by Android Doze when the screen locks: JS `setTimeout` sleep timers drift or freeze, `ACTION_AUDIO_BECOMING_NOISY` (Bluetooth/headphone unplug) is unreliable, and swiping/stopping notifications cannot reliably close or sync the React player.
- **Architecture:** Use a native Android `Service` with `foregroundServiceType="mediaPlayback"` bridged to React via a custom Capacitor Plugin registered in `MainActivity.java` (`registerPlugin(...)`). Keep `<video>` playback in WebView/UI and ensure starting audio stops active video (and vice versa) so two tracks never play simultaneously.

## 2. Manifest, Permissions & API 22–34 Compatibility
- **`AndroidManifest.xml`:**
  - Keep `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PLAYBACK`, `WAKE_LOCK`, and `POST_NOTIFICATIONS`.
  - Declare the `<service android:name="..." android:exported="false" android:foregroundServiceType="mediaPlayback" />` inside `<application>`.
  - **Do NOT add `READ_PHONE_STATE`** — use `AudioManager` audio focus for incoming/outgoing call handling without invasive phone permissions.
- **API-level guards (`minSdk 22` -> `targetSdk 34`):**
  - `NotificationChannel`: create only when `Build.VERSION.SDK_INT >= Build.VERSION_CODES.O` (`IMPORTANCE_LOW` so media controls stay silent without notification chimes).
  - `AudioFocusRequest`: use `AudioFocusRequest.Builder` on API 26+ and legacy `audioManager.requestAudioFocus(...)` on API 22–25.
  - `startForeground(...)`: pass `ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK` on API 29+ (required at runtime on API 34 when targeting SDK 34).
  - `POST_NOTIFICATIONS` (API 33+): request permission cleanly once; if denied, still allow foreground audio playback without crashing.

## 3. Ongoing Notification, Lock Screen & Two-Way UI Sync
- Build a `MediaSessionCompat` + `NotificationCompat.MediaStyle` ongoing notification with:
  - Track title, pack/artist subtitle, album/category, and duration/position (`PlaybackStateCompat`).
  - Actions: **Play/Pause**, **Seek -15s / +15s** (or Prev/Next when pack has multiple tracks), and **Stop / Close**.
  - `contentIntent` targeting `MainActivity` with `FLAG_ACTIVITY_SINGLE_TOP | FLAG_ACTIVITY_CLEAR_TOP` so tapping the notification returns to the app without recreating it.
- **Two-way sync with `AudioPlayer.tsx`:**
  - Emit Capacitor plugin events (`playbackState`, `position`, `completed`, `closed`, `error`) to JS whenever native state changes from lock screen, notification buttons, focus loss, or sleep timer.
  - On **Stop / Close** from notification or lock screen: pause/release player, abandon audio focus, cancel sleep timer, call `stopForeground(STOP_FOREGROUND_REMOVE)` + `stopSelf()`, and emit `closed` so React closes/resets `AudioPlayer` and saves final resume position.
  - While paused (not stopped), keep notification dismissible or provide explicit Close action; never leave a dead notification stuck after `onClose()`.

## 4. Audio Focus, Incoming Calls & Bluetooth/Headphone Disconnect
- **Audio Focus (`AudioManager.OnAudioFocusChangeListener`):**
  - `AUDIOFOCUS_LOSS`: pause immediately, abandon focus, update notification to Paused, emit paused state to JS.
  - `AUDIOFOCUS_LOSS_TRANSIENT` (calls, voice assistants, alarms): pause immediately and track `resumeOnFocusGain = true`; clear that flag if the user manually taps Pause or Stop. Resume on `AUDIOFOCUS_GAIN` only if `resumeOnFocusGain` is still true.
  - `AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK`: duck volume (e.g. `0.25f`) or pause guided speech cleanly, then restore full volume (`1.0f`) on `AUDIOFOCUS_GAIN`.
- **Headphone / Bluetooth Disconnect (`ACTION_AUDIO_BECOMING_NOISY`):**
  - Register a `BroadcastReceiver` for `AudioManager.ACTION_AUDIO_BECOMING_NOISY` **only while actively playing**; unregister it on pause, stop, and `onDestroy` to prevent receiver leaks.
  - On receive: pause immediately, update `MediaSession` & notification to Paused, and notify JS so the UI stays in sync.

## 5. Native Sleep Timer & Smooth Fade-Out
- Do **not** rely on JS `setTimeout` for sleep timers on Android—it pauses under screen lock / Doze.
- Store `endAtElapsedMs` (`SystemClock.elapsedRealtime() + durationMs`) and `endAtWallClockMs` inside the native foreground service so the stop time stays fixed regardless of screen lock.
- Use a native `Handler(Looper.getMainLooper())` / monotonic scheduler (with partial `PowerManager.WakeLock` acquired only while actively playing/fading and always released in pause/stop/`onDestroy`).
- Over the final fade window (e.g., last 8–10 seconds, or shorter if remaining time < 10s), ramp player volume smoothly down to `0.0f`, then pause/stop, **restore volume to `1.0f`**, clear the timer state, and emit `sleepTimerEnded` to JS.

## 6. Media Sources & Offline Playback
- Offline tracks saved via `@capacitor/filesystem` in `Directory.Data/mediation-audio/` resolve to `file://` URIs for native playback (`MediaPlayer` / `ExoPlayer`) — note that `Capacitor.convertFileSrc(...)` (`https://localhost/_capacitor_file_...`) is for WebView only, whereas native players read `file://` directly.
- Authenticated Google Drive URLs require `Authorization: Bearer <token>` headers (`setDataSource(context, uri, headers)`). On source load error or expired OAuth token, surface structured error events back to JS for fallback/retry.
