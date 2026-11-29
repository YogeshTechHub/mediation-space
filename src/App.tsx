import { useCallback, useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import type {
  CatalogItem,
  CatalogTrack,
  OfflineTrackRecord,
  SyncState,
  UserPreferences,
} from './types/catalog';
import {
  getDemoUser,
  isDemoMode,
  signInWithGoogle,
  signOutUser,
  subscribeToAuthChanges,
  type AuthSession,
} from './services/firebase';
import {
  checkForAndroidUpdate,
  openApkDownload,
  type UpdateCheckResult,
} from './services/appUpdater';
import {
  downloadTrackForOffline,
  listOfflineTracks,
  removeOfflineTrack,
} from './services/driveAudio';
import {
  loadLocalSyncState,
  markSessionCompleted,
  saveResumePosition,
  subscribeSyncState,
  syncWithFirestore,
  updatePreferences,
} from './services/syncStore';
import { Navigation, type NavTab } from './components/Navigation';
import { PackDetailModal } from './components/PackDetailModal';
import {
  AudioPlayer,
  type ActivePlayback,
  type PlayTrackOptions,
} from './components/AudioPlayer';
import { TodayPage } from './pages/TodayPage';
import { ExplorePage } from './pages/ExplorePage';
import { VethathiriPage } from './pages/VethathiriPage';
import { SleepPage } from './pages/SleepPage';
import { MusicPage } from './pages/MusicPage';
import { ProfilePage } from './pages/ProfilePage';

function buildOfflineMap(): Record<string, OfflineTrackRecord> {
  const map: Record<string, OfflineTrackRecord> = {};
  for (const rec of listOfflineTracks()) {
    map[rec.trackId] = rec;
  }
  return map;
}

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('today');
  const [syncState, setSyncState] = useState<SyncState>(() => loadLocalSyncState());
  const [authSession, setAuthSession] = useState<AuthSession>(() => ({
    user: getDemoUser(),
    isDemo: isDemoMode(),
    driveAccessToken: null,
  }));
  const [offlineMap, setOfflineMap] = useState<Record<string, OfflineTrackRecord>>(() =>
    buildOfflineMap(),
  );
  const [selectedPack, setSelectedPack] = useState<CatalogItem | null>(null);
  const [activePlayback, setActivePlayback] = useState<ActivePlayback | null>(null);
  const [isPlayerExpanded, setIsPlayerExpanded] = useState(false);
  const [autoPlayNext, setAutoPlayNext] = useState(false);
  const [isLooping, setIsLooping] = useState(false);
  const [sleepTimerMinutes, setSleepTimerMinutes] = useState<number | null>(null);
  const [updateInfo, setUpdateInfo] = useState<UpdateCheckResult | null>(null);
  const [updateDismissed, setUpdateDismissed] = useState(false);
  const [checkingUpdates, setCheckingUpdates] = useState(false);

  const uid = authSession.user?.uid ?? null;

  // Subscribe to local sync state changes
  useEffect(() => {
    return subscribeSyncState((next) => setSyncState(next));
  }, []);

  // Subscribe to Firebase auth changes and sync with Firestore when signed in
  useEffect(() => {
    return subscribeToAuthChanges((session) => {
      setAuthSession(session);
      if (session.user && !session.isDemo) {
        void syncWithFirestore(session.user.uid).catch(() => {
          // Offline or Firestore unavailable; localStorage state remains active
        });
      }
    });
  }, []);

  // Apply light/dark/system theme class to <html>
  useEffect(() => {
    const root = document.documentElement;
    const theme = syncState.preferences.theme;

    const applyTheme = () => {
      const prefersDark =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-color-scheme: dark)').matches;
      const shouldBeDark = theme === 'dark' || (theme === 'system' && prefersDark);
      root.classList.toggle('dark', shouldBeDark);
    };

    applyTheme();
    if (theme === 'system' && typeof window !== 'undefined') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      mq.addEventListener('change', applyTheme);
      return () => mq.removeEventListener('change', applyTheme);
    }
    return undefined;
  }, [syncState.preferences.theme]);

  // Silent startup update check on Android APK
  const handleCheckForUpdates = useCallback(async () => {
    setCheckingUpdates(true);
    try {
      const result = await checkForAndroidUpdate();
      setUpdateInfo(result);
      if (result.updateAvailable) {
        setUpdateDismissed(false);
      }
      return result;
    } finally {
      setCheckingUpdates(false);
    }
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    void handleCheckForUpdates().catch(() => {
      // Offline or GitHub unreachable on startup; ignore silently
    });
  }, [handleCheckForUpdates]);

  // Android hardware Back button handling
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    const listenerPromise = CapacitorApp.addListener('backButton', () => {
      if (isPlayerExpanded) {
        setIsPlayerExpanded(false);
        return;
      }
      if (selectedPack) {
        setSelectedPack(null);
        return;
      }
      if (activeTab !== 'today') {
        setActiveTab('today');
        return;
      }
      void CapacitorApp.exitApp();
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [isPlayerExpanded, selectedPack, activeTab]);

  const isSleepNightMode =
    activeTab === 'sleep' && syncState.preferences.autoSleepNightMode;

  const offlineCount = useMemo(
    () =>
      Object.values(offlineMap).filter((r) => r.status === 'downloaded').length,
    [offlineMap],
  );

  const handlePlayTrack = useCallback(
    (track: CatalogTrack, item: CatalogItem, options?: PlayTrackOptions) => {
      setActivePlayback({
        track,
        item,
        nightMode: options?.nightMode,
      });
      setIsLooping(Boolean(options?.loop));
      setAutoPlayNext(!options?.loop && !options?.nightMode && item.section !== 'sleep');
    },
    [],
  );

  const handlePlayLocalTrack = useCallback((playback: ActivePlayback) => {
    setActivePlayback(playback);
    setAutoPlayNext(true);
    setIsLooping(false);
  }, []);

  const handleDownloadTrack = useCallback(
    async (track: CatalogTrack) => {
      await downloadTrackForOffline(track, authSession.driveAccessToken);
      setOfflineMap(buildOfflineMap());
    },
    [authSession.driveAccessToken],
  );

  const handleRemoveTrackOffline = useCallback(async (trackId: string) => {
    await removeOfflineTrack(trackId);
    setOfflineMap(buildOfflineMap());
  }, []);

  const handleClearAllOffline = useCallback(async () => {
    const ids = Object.keys(offlineMap);
    for (const id of ids) {
      await removeOfflineTrack(id);
    }
    setOfflineMap(buildOfflineMap());
  }, [offlineMap]);

  const handleMarkComplete = useCallback(
    (trackId: string, packId: string, durationSeconds: number) => {
      markSessionCompleted(trackId, packId, durationSeconds, uid);
    },
    [uid],
  );

  const handleSaveResume = useCallback(
    (trackId: string, packId: string, positionSeconds: number, durationSeconds: number) => {
      saveResumePosition(
        {
          trackId,
          packId,
          positionSeconds,
          durationSeconds,
          completed: false,
        },
        uid,
      );
    },
    [uid],
  );

  const handleUpdatePreferences = useCallback(
    (partial: Partial<UserPreferences>) => {
      updatePreferences(partial, uid);
    },
    [uid],
  );

  const handleSignIn = useCallback(async () => {
    const session = await signInWithGoogle();
    setAuthSession(session);
    if (session.user && !session.isDemo) {
      await syncWithFirestore(session.user.uid).catch(() => {});
    }
  }, []);

  const handleSignOut = useCallback(async () => {
    await signOutUser();
    setAuthSession({
      user: isDemoMode() ? getDemoUser() : null,
      isDemo: isDemoMode(),
      driveAccessToken: null,
    });
  }, []);

  const resumeSeconds = activePlayback
    ? syncState.resumePositions[activePlayback.track.id]?.positionSeconds ?? 0
    : 0;

  return (
    <div
      className={`min-h-dvh transition-colors duration-300 ${
        isSleepNightMode
          ? 'bg-[#0F172A] text-slate-100'
          : 'bg-brand-sand dark:bg-brand-dusk text-brand-slate dark:text-slate-100'
      }`}
    >
      <Navigation
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        nightMode={isSleepNightMode}
        offlineCount={offlineCount}
      />

      <main
        className={`md:pl-64 pt-safe ${
          activePlayback ? 'pb-36 md:pb-24' : 'pb-20 md:pb-8'
        }`}
      >
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-6">
          {updateInfo?.updateAvailable && !updateDismissed && (
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm">
              <div className="min-w-0">
                <p className="font-semibold text-amber-900 dark:text-amber-200">
                  Update Available ({updateInfo.latestTag ?? `Build ${updateInfo.latestBuild}`})
                </p>
                <p className="text-xs text-amber-800/80 dark:text-amber-300/80">
                  Installed: v{updateInfo.installedVersion} (Build #{updateInfo.installedBuild}) • Latest: Build #{updateInfo.latestBuild}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openApkDownload(updateInfo.downloadUrl)}
                  className="px-3.5 py-1.5 rounded-xl bg-brand-orange text-white text-xs font-semibold shadow-sm"
                >
                  Update
                </button>
                <button
                  type="button"
                  onClick={() => setUpdateDismissed(true)}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-medium text-stone-600 dark:text-slate-300 hover:bg-black/5 dark:hover:bg-white/10"
                >
                  Later
                </button>
              </div>
            </div>
          )}

          {activeTab === 'today' && (
            <TodayPage
              syncState={syncState}
              userName={authSession.user?.displayName}
              onPlayTrack={handlePlayTrack}
              onOpenPack={setSelectedPack}
              onNavigateExplore={() => setActiveTab('meditate')}
            />
          )}

          {activeTab === 'meditate' && (
            <ExplorePage
              completedTrackIds={syncState.completedTrackIds}
              offlineMap={offlineMap}
              onOpenPack={setSelectedPack}
            />
          )}

          {activeTab === 'vethathiri' && (
            <VethathiriPage
              completedTrackIds={syncState.completedTrackIds}
              currentTrackId={activePlayback?.track.id}
              offlineMap={offlineMap}
              onPlayTrack={handlePlayTrack}
              onDownloadTrack={handleDownloadTrack}
              onRemoveTrackOffline={handleRemoveTrackOffline}
            />
          )}

          {activeTab === 'sleep' && (
            <SleepPage
              completedTrackIds={syncState.completedTrackIds}
              offlineMap={offlineMap}
              sleepTimerMinutes={sleepTimerMinutes}
              nightMode={isSleepNightMode}
              onSetSleepTimer={setSleepTimerMinutes}
              onPlayTrack={handlePlayTrack}
              onOpenPack={setSelectedPack}
              onNavigateVethathiri={() => setActiveTab('vethathiri')}
            />
          )}

          {activeTab === 'music' && (
            <MusicPage
              onPlayTrack={handlePlayTrack}
              onPlayLocalTrack={handlePlayLocalTrack}
              onOpenPack={setSelectedPack}
            />
          )}

          {activeTab === 'profile' && (
            <ProfilePage
              authSession={authSession}
              syncState={syncState}
              offlineMap={offlineMap}
              updateInfo={updateInfo}
              checkingUpdates={checkingUpdates}
              onCheckForUpdates={handleCheckForUpdates}
              onSignIn={handleSignIn}
              onSignOut={handleSignOut}
              onUpdatePreferences={handleUpdatePreferences}
              onRemoveTrackOffline={handleRemoveTrackOffline}
              onClearAllOffline={handleClearAllOffline}
            />
          )}
        </div>
      </main>

      {selectedPack && (
        <PackDetailModal
          item={selectedPack}
          completedTrackIds={syncState.completedTrackIds}
          currentTrackId={activePlayback?.track.id}
          offlineMap={offlineMap}
          nightMode={isSleepNightMode || selectedPack.section === 'sleep'}
          onClose={() => setSelectedPack(null)}
          onPlayTrack={handlePlayTrack}
          onDownloadTrack={handleDownloadTrack}
          onRemoveTrackOffline={handleRemoveTrackOffline}
        />
      )}

      <AudioPlayer
        playback={activePlayback}
        driveAccessToken={authSession.driveAccessToken}
        completedTrackIds={syncState.completedTrackIds}
        offlineMap={offlineMap}
        resumeSeconds={resumeSeconds}
        defaultNightMode={isSleepNightMode}
        reducedMotion={syncState.preferences.reducedMotion}
        sleepTimerMinutes={sleepTimerMinutes}
        isLooping={isLooping}
        onToggleLoop={() => setIsLooping((prev) => !prev)}
        isExpanded={isPlayerExpanded}
        onExpandedChange={setIsPlayerExpanded}
        onClose={() => {
          setIsPlayerExpanded(false);
          setActivePlayback(null);
          setIsLooping(false);
        }}
        autoPlayNext={autoPlayNext}
        onToggleAutoPlayNext={() => setAutoPlayNext((prev) => !prev)}
        onSelectTrack={(track, item) => {
          setActivePlayback((current) => current && ({
            ...current,
            track,
            item,
            localObjectUrl: current.localUrls?.[track.id],
          }));
        }}
        onMarkComplete={handleMarkComplete}
        onSaveResume={handleSaveResume}
        onDownloadTrack={handleDownloadTrack}
        onRemoveTrackOffline={handleRemoveTrackOffline}
        onClearSleepTimer={() => setSleepTimerMinutes(null)}
      />
    </div>
  );
}

export default App;
