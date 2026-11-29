# Mediation Space

A zero-cost, paywall-free Headspace/Mindspace-inspired meditation, sleep, and mindfulness app for **Android (Capacitor APK)** and **Web (GitHub Pages)**.

Built with React 18, TypeScript, Vite, Tailwind CSS, Capacitor 6, and Firebase Spark (`$0` free tier).

---

## Features

- **Full Guided Catalog**: 89 folders and 929 audio/video sessions organized into **Packs**, **Singles**, **Sleep**, **Kids**, **Minis**, and **Animations**, plus a future-ready **Music** section.
- **Zero Paywalls & Offline-First**: Download individual tracks or entire packs for offline playback (Capacitor Filesystem on Android, Cache/IndexedDB on Web).
- **Lock-Screen & Background Audio**: Media Session API integration + Android foreground media playback permissions so audio never stops when the screen locks.
- **Cross-Device Sync (`$0` Spark Plan)**: Optional Google Sign-In + Cloud Firestore sync for streaks, completed sessions, resume positions, and preferences — with seamless local Demo Mode when no keys are configured.
- **Sleep Night Mode & Breathing Orb**: Ultra-low-brightness `#0F172A` night theme and `prefers-reduced-motion` aware breathing animations.

---

## 1. Setup Firebase & Google Drive OAuth Keys (`$0` Spark Plan)

The app works out-of-the-box in **Local Demo Mode** without any API keys. To enable Google Sign-In, cloud streak sync, and authenticated Google Drive streaming:

1. **Create a Firebase Project (Free Spark Plan)**
   - Go to [Firebase Console](https://console.firebase.google.com/) and create a project.
   - Enable **Authentication** -> **Sign-in method** -> **Google**.
   - Enable **Cloud Firestore** (start in production mode, and allow authenticated users to read/write `users/{userId}`):
     ```js
     rules_version = '2';
     service cloud.firestore {
       match /databases/{database}/documents {
         match /users/{userId} {
           allow read, write: if request.auth != null && request.auth.uid == userId;
         }
       }
     }
     ```
   - Register a **Web App** in Project Settings and copy the `firebaseConfig` values.

2. **Enable Google Drive API (Optional for Private Drive Files)**
   - In [Google Cloud Console](https://console.cloud.google.com/) (same project), enable the **Google Drive API**.
   - Create an **API Key** (for shared/public fallback) and add `https://www.googleapis.com/auth/drive.readonly` to your OAuth consent screen if streaming private Drive files.

3. **Configure Environment Variables**
   - Copy `.env.example` to `.env.local` for local development:
     ```bash
     cp .env.example .env.local
     ```
   - Fill in:
     ```env
     VITE_FIREBASE_API_KEY=...
     VITE_FIREBASE_AUTH_DOMAIN=...
     VITE_FIREBASE_PROJECT_ID=...
     VITE_FIREBASE_STORAGE_BUCKET=...
     VITE_FIREBASE_MESSAGING_SENDER_ID=...
     VITE_FIREBASE_APP_ID=...
     VITE_GOOGLE_DRIVE_API_KEY=...
     ```
   - For CI/CD builds, add these same keys as **Repository Secrets** in GitHub (`Settings -> Secrets and variables -> Actions`).

---

## 2. Download the Android `.apk` from GitHub Actions

Every push to `main` (or manual workflow run) builds a fresh Android APK for free using GitHub Actions (`.github/workflows/build-apk.yml`):

1. Open your repository on GitHub and go to the **Actions** tab.
2. Click the latest **Build Android APK** workflow run.
3. Scroll down to **Artifacts** and download **`Mediation-Space-debug`**.
4. Unzip it to get `Mediation-Space-debug.apk`, transfer it to your Android phone, and install it (enable *Install unknown apps* if prompted).

*(Optional)* To build a signed release APK in CI, add `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, and `KEY_PASSWORD` to your GitHub Repository Secrets.

---

## 3. Access the Live GitHub Pages Web App

The web version is automatically deployed by `.github/workflows/deploy-web.yml` using `VITE_BASE_PATH=/mediation-space/`:

1. In your GitHub repository, go to **Settings -> Pages**.
2. Set **Source** to **GitHub Actions**.
3. Push to `main` (or trigger **Deploy Web App to GitHub Pages** manually from the **Actions** tab).
4. Once deployed, access the app at:
   `https://<your-github-username>.github.io/mediation-space/`

---

## 4. How to Add a Future Music Bunch

`src/data/catalog.json` includes a pre-wired `sections.music` array and `musicMetadata` schema:

1. Place your new music folder manifest or update `scripts/build_catalog.py` to include your music folder IDs from Google Drive.
2. Regenerate the catalog:
   ```bash
   python scripts/build_catalog.py
   ```
   Or append items directly to `sections.music` in `src/data/catalog.json` following the `CatalogItem` schema:
   ```json
   {
     "id": "drive-folder-id",
     "title": "Deep Focus Ambient",
     "section": "music",
     "category": "Focus",
     "description": "Instrumental soundscapes for deep work.",
     "colorPalette": {
       "primary": "#0D9488",
       "secondary": "#5EEAD4",
       "accent": "#0F766E",
       "background": "#F0FDFA",
       "text": "#134E4A"
     },
     "tracks": [
       {
         "id": "drive-file-id",
         "name": "01 - Morning Rain.mp3",
         "mimeType": "audio/mpeg",
         "extension": ".mp3",
         "driveFileId": "drive-file-id",
         "order": 1
       }
     ]
   }
   ```
3. Run `npm test` to verify catalog integrity, then commit and push — both the Web app and Android APK will automatically include the new Music bunch.

---

## Local Development & Testing

```bash
npm install
npm run dev        # Start local Vite dev server
npm test           # Run Vitest unit tests
npm run build      # Typecheck + production build
npx cap sync       # Sync web build to Android project
```
