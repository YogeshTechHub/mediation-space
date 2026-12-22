import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import type {
  CatalogItem,
  CatalogTrack,
  OfflineTrackRecord,
  PlaybackMode,
  SyncState,
  UserPreferences,
} from './types/catalog';
import {
  isVethathiriItem,
  isVethathiriTrackId,
  isVideoTrack,
} from './data/catalog';
import {
  getDemoUser,
  isDemoMode,
  signInWithGoogle,
  signOutUser,
  subscribeToAuthChanges,
  type AuthSession,
} from './services/firebase';
import { useAndroidUpdates } from './hooks/useAndroidUpdates';
import { useLiveUpdates } from './hooks/useLiveUpdates';
import {
  downloadTrackForOffline,
  listOfflineTracks,
  reconcileOfflineIndex,
  removeOfflineTrack,
  subscribeOfflineIndex,
} from './services/driveAudio';
import { NativeAudioPlayer } from './services/nativeAudio';
import {
  addVethathiriBookmark,
  createDefaultAmbientPreferences,
  deleteVethathiriBookmark,
  loadLocalSyncState,
  markSessionCompleted,
  recordRecentTrack,
  saveResumePosition,
  subscribeSyncState,
  syncWithFirestore,
  toggleFavouriteTrack,
  updateAmbientPreferences,
  updatePreferences,
  updateVethathiriBookmark,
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
import { AmbientPage } from './pages/AmbientPage';
import { ProfilePage } from './pages/ProfilePage';
import { AMBIENT_SOUNDS } from './data/ambientCatalog';
import { setAmbientFadeFactor, syncAmbientAudio } from './services/ambientAudio';
import type { AmbientPreferences } from './types/catalog';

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
  const [isPlaybackActive, setIsPlaybackActive] = useState(false);

  const [sleepTimerPresetMinutes, setSleepTimerPresetMinutes] = useState<number | null>(
    null,
  );
  const [sleepTimerStopAtMs, setSleepTimerStopAtMs] = useState<number | null>(null);
  const [sleepTimerRemainingSeconds, setSleepTimerRemainingSeconds] = useState<
    number | null
  >(null);

  const updates = useAndroidUpdates();
  const { webUpdateAvailable, refreshWebApp } = useLiveUpdates(Boolean(activePlayback));
  const [dismissedUpdate, setDismissedUpdate] = useState<string | null>(null);
  const readyTag = ['ready', 'permissionRequired', 'installerOpened'].includes(updates.stage.status) ? updates.stage.tag : webUpdateAvailable ? 'web' : null;

  const notificationPermRequestedRef = useRef(false);
  const uid = authSession.user?.uid ?? null;

  // Subscribe to local sync state changes
  useEffect(() => {
    return subscribeSyncState((next) => setSyncState(next));
  }, []);

  // Subscribe to live offline index updates (progress %, downloaded, errors) and reconcile on startup
  useEffect(() => {
    const unsubscribe = subscribeOfflineIndex((nextIndex) => {
      setOfflineMap({ ...nextIndex });
    });
    void reconcileOfflineIndex().catch(() => {});
    return unsubscribe;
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

  // Countdown tick for active sleep timer (both Web and Android)
  useEffect(() => {
    if (sleepTimerStopAtMs === null) {
      setSleepTimerRemainingSeconds(null);
      return undefined;
    }

    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((sleepTimerStopAtMs - Date.now()) / 1000));
      setSleepTimerRemainingSeconds(remaining);
      if (remaining <= 0 && !Capacitor.isNativePlatform()) {
        setSleepTimerPresetMinutes(null);
      }
    };

    updateRemaining();
    const intervalId = window.setInterval(updateRemaining, 1000);
    return () => window.clearInterval(intervalId);
  }, [sleepTimerStopAtMs]);

  // Sync native sleep timer events and foreground resume state on Android
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let disposed = false;
    const handles: Array<{ remove: () => Promise<void> }> = [];

    const setup = async () => {
      const hTick = await NativeAudioPlayer.addListener('sleepTimerTick', (event) => {
        setSleepTimerStopAtMs(event.stopAtEpochMs);
        setSleepTimerRemainingSeconds(Math.max(0, event.remainingSeconds));
      });
      const hEnd = await NativeAudioPlayer.addListener('sleepTimerEnded', () => {
        setSleepTimerStopAtMs(null);
        setSleepTimerRemainingSeconds(null);
        setSleepTimerPresetMinutes(null);
      });
      const hResume = await CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) return;
        void NativeAudioPlayer.getState()
          .then((state) => {
            if (state.stopAtEpochMs && state.stopAtEpochMs > Date.now()) {
              setSleepTimerStopAtMs(state.stopAtEpochMs);
              setSleepTimerRemainingSeconds(
                Math.max(0, Math.ceil((state.stopAtEpochMs - Date.now()) / 1000)),
              );
            } else if (state.stopAtEpochMs === null) {
              setSleepTimerStopAtMs((prev) => (prev !== null ? null : prev));
              setSleepTimerRemainingSeconds((prev) => (prev !== null ? null : prev));
            }
          })
          .catch(() => {});
      });

      if (disposed) {
        [hTick, hEnd, hResume].forEach((h) => void h.remove());
        return;
      }
      handles.push(hTick, hEnd, hResume);
    };

    void setup();
    return () => {
      disposed = true;
      handles.forEach((h) => void h.remove());
    };
  }, []);

  // Android hardware Back button handling: move to background while audio plays instead of killing playback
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
      if (isPlaybackActive) {
        void NativeAudioPlayer.moveToBackground().catch(() => {});
        return;
      }
      void CapacitorApp.exitApp();
    });

    return () => {
      void listenerPromise.then((handle) => handle.remove());
    };
  }, [isPlayerExpanded, selectedPack, activeTab, isPlaybackActive]);

  const isSleepNightMode =
    activeTab === 'sleep' && syncState.preferences.autoSleepNightMode;

  const offlineCount = useMemo(
    () =>
      Object.values(offlineMap).filter((r) => r.status === 'downloaded').length,
    [offlineMap],
  );

  const requestAndroidNotificationPermissionIfNeeded = useCallback(() => {
    if (!Capacitor.isNativePlatform() || notificationPermRequestedRef.current) {
      return;
    }
    notificationPermRequestedRef.current = true;
    void NativeAudioPlayer.requestNotificationPermission().catch(() => {});
  }, []);

  const handlePlayTrack = useCallback(
    (track: CatalogTrack, item: CatalogItem, options?: PlayTrackOptions) => {
      if (isVideoTrack(track)) {
        setIsPlayerExpanded(true);
      } else {
        requestAndroidNotificationPermissionIfNeeded();
      }
      if (options?.playbackMode) {
        updatePreferences({ playbackMode: options.playbackMode }, uid);
      } else if (options?.loop) {
        updatePreferences({ playbackMode: 'repeat_track' }, uid);
      }
      setActivePlayback({
        track,
        item,
        nightMode: options?.nightMode,
        startPositionSeconds: options?.startPositionSeconds,
        playSessionNonce: Date.now(),
      });
    },
    [uid, requestAndroidNotificationPermissionIfNeeded],
  );

  const handleChangePlaybackMode = useCallback(
    (mode: PlaybackMode) => {
      updatePreferences({ playbackMode: mode }, uid);
    },
    [uid],
  );

  const handleChangeVethathiriSpeed = useCallback(
    (speed: number) => {
      const clamped = Math.max(1, Math.min(3, speed));
      updatePreferences({ vethathiriPlaybackSpeed: clamped }, uid);
    },
    [uid],
  );

  const vethathiriPlaybackSpeed = syncState.preferences.vethathiriPlaybackSpeed ?? 1;

  const handleClearSleepTimer = useCallback(() => {
    setSleepTimerPresetMinutes(null);
    setSleepTimerStopAtMs(null);
    setSleepTimerRemainingSeconds(null);
    if (Capacitor.isNativePlatform()) {
      void NativeAudioPlayer.clearSleepTimer().catch(() => {});
    }
  }, []);

  const handleSetSleepTimer = useCallback(
    (minutes: number | null) => {
      if (!minutes || minutes <= 0) {
        handleClearSleepTimer();
        return;
      }
      setSleepTimerPresetMinutes(minutes);
      const isWebOnlyPlayback =
        !Capacitor.isNativePlatform() ||
        Boolean(
          activePlayback &&
            (isVideoTrack(activePlayback.track) || activePlayback.localObjectUrl),
        );

      if (!isWebOnlyPlayback) {
        void NativeAudioPlayer.setSleepTimer({ durationMinutes: minutes })
          .then(({ stopAtEpochMs }) => {
            const validStop =
              stopAtEpochMs > Date.now() ? stopAtEpochMs : Date.now() + minutes * 60_000;
            setSleepTimerStopAtMs(validStop);
            setSleepTimerRemainingSeconds(
              Math.max(0, Math.ceil((validStop - Date.now()) / 1000)),
            );
          })
          .catch(() => {
            const fallbackStop = Date.now() + minutes * 60_000;
            setSleepTimerStopAtMs(fallbackStop);
            setSleepTimerRemainingSeconds(Math.round(minutes * 60));
          });
        return;
      }

      const stopAt = Date.now() + minutes * 60_000;
      setSleepTimerStopAtMs(stopAt);
      setSleepTimerRemainingSeconds(Math.round(minutes * 60));
    },
    [activePlayback, handleClearSleepTimer],
  );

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
    await Promise.all(ids.map((id) => removeOfflineTrack(id)));
    setOfflineMap(buildOfflineMap());
  }, [offlineMap]);

  const handleMarkComplete = useCallback(
    (
      trackId: string,
      packId: string,
      durationSeconds: number,
      playSessionId?: string,
    ) => {
      markSessionCompleted(trackId, packId, durationSeconds, uid, playSessionId);
    },
    [uid],
  );

  const handleSaveResume = useCallback(
    (
      trackId: string,
      packId: string,
      positionSeconds: number,
      durationSeconds: number,
    ) => {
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

  const handleRecordRecent = useCallback(
    (trackId: string, packId: string) => {
      recordRecentTrack(trackId, packId, uid);
    },
    [uid],
  );

  const handleToggleFavourite = useCallback(
    (trackId: string) => {
      toggleFavouriteTrack(trackId, uid);
    },
    [uid],
  );

  const handleAddVethathiriBookmark = useCallback(
    (trackId: string, packId: string, positionSeconds: number, label?: string) => {
      addVethathiriBookmark(
        {
          trackId,
          packId,
          positionSeconds,
          label: label?.trim() || 'Bookmark',
        },
        uid,
      );
    },
    [uid],
  );

  const handleUpdateVethathiriBookmark = useCallback(
    (trackId: string, bookmarkId: string, label: string) => {
      updateVethathiriBookmark(trackId, bookmarkId, { label }, uid);
    },
    [uid],
  );

  const handleDeleteVethathiriBookmark = useCallback(
    (trackId: string, bookmarkId: string) => {
      deleteVethathiriBookmark(trackId, bookmarkId, uid);
    },
    [uid],
  );

  const handleUpdatePreferences = useCallback(
    (partial: Partial<UserPreferences>) => {
      updatePreferences(partial, uid);
    },
    [uid],
  );

  const handleUpdateAmbientPreferences = useCallback(
    (patch: Partial<AmbientPreferences>) => {
      updateAmbientPreferences(patch, uid);
    },
    [uid],
  );

  const ambientPrefs = useMemo(
    () => syncState.preferences.ambient ?? createDefaultAmbientPreferences(),
    [syncState.preferences.ambient],
  );

  const isMainVethathiriPlaying = Boolean(
    activePlayback && isVethathiriItem(activePlayback.item) && isPlaybackActive,
  );

  // Lifted standalone Ambient tab playback & timer state (survives tab switches)
  const [isAmbientPlaying, setIsAmbientPlaying] = useState(false);
  const [ambientTimerMinutes, setAmbientTimerMinutes] = useState(0);
  const [ambientTimerRemainingSec, setAmbientTimerRemainingSec] = useState<number | null>(null);

  const standaloneAmbientLayers = useMemo(() => {
    const activeSet = new Set(ambientPrefs.ambientActiveIds);
    return AMBIENT_SOUNDS.filter(
      (s) => activeSet.has(s.id) && offlineMap[s.id]?.status === 'downloaded',
    ).map((s) => ({
      track: s.track,
      volumePercent: ambientPrefs.volumes[s.id] ?? s.defaultVolume,
    }));
  }, [ambientPrefs.ambientActiveIds, ambientPrefs.volumes, offlineMap]);

  // Pause standalone ambient automatically when Vethathiri playback begins
  useEffect(() => {
    if (isMainVethathiriPlaying && isAmbientPlaying) {
      setIsAmbientPlaying(false);
    }
  }, [isMainVethathiriPlaying, isAmbientPlaying]);

  // Stop standalone ambient cleanly if all active layers are removed/deleted
  useEffect(() => {
    if (isAmbientPlaying && standaloneAmbientLayers.length === 0) {
      setIsAmbientPlaying(false);
    }
  }, [isAmbientPlaying, standaloneAmbientLayers.length]);

  // Countdown timer with smooth 10-second fade-out for standalone ambient playback
  useEffect(() => {
    if (!isAmbientPlaying || ambientTimerRemainingSec === null) return;
    if (ambientTimerRemainingSec <= 0) {
      setIsAmbientPlaying(false);
      setAmbientTimerRemainingSec(null);
      setAmbientTimerMinutes(0);
      setAmbientFadeFactor(1);
      return;
    }
    if (ambientTimerRemainingSec <= 10) {
      setAmbientFadeFactor(ambientTimerRemainingSec / 10);
    } else {
      setAmbientFadeFactor(1);
    }
    const id = setTimeout(() => {
      setAmbientTimerRemainingSec((prev) =>
        prev !== null ? Math.max(0, prev - 1) : null,
      );
    }, 1000);
    return () => clearTimeout(id);
  }, [isAmbientPlaying, ambientTimerRemainingSec]);

  // Sync standalone Ambient playback engine when Vethathiri is not playing
  const wasStandaloneAmbientActiveRef = useRef(false);
  useEffect(() => {
    if (isMainVethathiriPlaying) {
      wasStandaloneAmbientActiveRef.current = false;
      return;
    }
    if (isAmbientPlaying && standaloneAmbientLayers.length > 0) {
      wasStandaloneAmbientActiveRef.current = true;
      const fadeFactor =
        ambientTimerRemainingSec !== null && ambientTimerRemainingSec <= 10
          ? Math.max(0, ambientTimerRemainingSec / 10)
          : 1;
      void syncAmbientAudio({
        layers: standaloneAmbientLayers,
        playing: true,
        syncWithMain: false,
        meanderEnabled: ambientPrefs.meanderEnabled,
        fadeFactor,
        offlineMap,
      });
    } else if (wasStandaloneAmbientActiveRef.current) {
      wasStandaloneAmbientActiveRef.current = false;
      void syncAmbientAudio({
        layers: [],
        playing: false,
        syncWithMain: false,
        offlineMap,
      });
    }
  }, [
    isMainVethathiriPlaying,
    isAmbientPlaying,
    standaloneAmbientLayers,
    ambientPrefs.meanderEnabled,
    offlineMap,
  ]);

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

  const activeIsVethathiri = activePlayback
    ? isVethathiriItem(activePlayback.item) || isVethathiriTrackId(activePlayback.track.id)
    : false;

  const resumeSeconds = activePlayback
    ? activeIsVethathiri
      ? syncState.vethathiri.resumePositions[activePlayback.track.id]?.positionSeconds ?? 0
      : syncState.resumePositions[activePlayback.track.id]?.positionSeconds ?? 0
    : 0;

  const activeCompletedTrackIds = activeIsVethathiri
    ? syncState.vethathiri.completedTrackIds
    : syncState.completedTrackIds;

  const activeIsFavourite = activePlayback
    ? activeIsVethathiri
      ? syncState.vethathiri.favouriteTrackIds.includes(activePlayback.track.id)
      : syncState.favouriteTrackIds.includes(activePlayback.track.id)
    : false;

  const activeVethathiriBookmarks =
    activePlayback && activeIsVethathiri
      ? syncState.vethathiri.bookmarksByTrackId[activePlayback.track.id] ?? []
      : [];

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
          {readyTag && dismissedUpdate !== readyTag && activeTab !== 'profile' && (
            <aside className="mb-5 flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 text-sm">
              <strong>{readyTag === 'web' ? 'A web update is available.' : `Update ${readyTag} is ready to install.`}</strong>
              <button className="min-h-[48px] px-3 underline" onClick={() => {
                setActiveTab('profile');
                requestAnimationFrame(() => document.getElementById('app-updates')?.scrollIntoView());
              }}>View update</button>
              <button className="min-h-[48px] px-3" onClick={() => setDismissedUpdate(readyTag)}>Later</button>
            </aside>
          )}

          {activeTab === 'today' && (
            <TodayPage
              syncState={syncState}
              userName={authSession.user?.displayName}
              favouriteTrackIds={syncState.favouriteTrackIds}
              recentTracks={syncState.recentTracks}
              onToggleFavourite={handleToggleFavourite}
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
              onPlayTrack={handlePlayTrack}
            />
          )}

          {activeTab === 'vethathiri' && (
            <VethathiriPage
              completedTrackIds={syncState.vethathiri.completedTrackIds}
              vethathiriState={syncState.vethathiri}
              currentTrackId={activePlayback?.track.id}
              offlineMap={offlineMap}
              onPlayTrack={handlePlayTrack}
              onDownloadTrack={handleDownloadTrack}
              onRemoveTrackOffline={handleRemoveTrackOffline}
              onToggleFavourite={handleToggleFavourite}
              vethathiriPlaybackSpeed={vethathiriPlaybackSpeed}
              onChangeVethathiriSpeed={handleChangeVethathiriSpeed}
            />
          )}

          {activeTab === 'sleep' && (
            <SleepPage
              completedTrackIds={syncState.completedTrackIds}
              offlineMap={offlineMap}
              sleepTimerMinutes={sleepTimerPresetMinutes}
              nightMode={isSleepNightMode}
              onSetSleepTimer={handleSetSleepTimer}
              onPlayTrack={handlePlayTrack}
              onOpenPack={setSelectedPack}
            />
          )}

          {activeTab === 'ambient' && (
            <AmbientPage
              ambientPrefs={ambientPrefs}
              offlineMap={offlineMap}
              isMainVethathiriPlaying={isMainVethathiriPlaying}
              isPlaying={isAmbientPlaying}
              timerMinutes={ambientTimerMinutes}
              timerRemainingSec={ambientTimerRemainingSec}
              onSetPlaying={setIsAmbientPlaying}
              onSelectTimer={(minutes) => {
                setAmbientTimerMinutes(minutes);
                setAmbientTimerRemainingSec(minutes > 0 ? minutes * 60 : null);
                setAmbientFadeFactor(1);
              }}
              onUpdateAmbientPrefs={handleUpdateAmbientPreferences}
              onDownloadTrack={handleDownloadTrack}
              onRemoveTrackOffline={handleRemoveTrackOffline}
            />
          )}

          {activeTab === 'profile' && (
            <ProfilePage
              authSession={authSession}
              syncState={syncState}
              offlineMap={offlineMap}
              updates={updates}
              playing={updates.android ? isPlaybackActive : Boolean(activePlayback)}
              webUpdateAvailable={webUpdateAvailable}
              refreshWebApp={refreshWebApp}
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
          completedTrackIds={
            isVethathiriItem(selectedPack)
              ? syncState.vethathiri.completedTrackIds
              : syncState.completedTrackIds
          }
          currentTrackId={activePlayback?.track.id}
          offlineMap={offlineMap}
          nightMode={isSleepNightMode || selectedPack.section === 'sleep'}
          favouriteTrackIds={
            isVethathiriItem(selectedPack)
              ? syncState.vethathiri.favouriteTrackIds
              : syncState.favouriteTrackIds
          }
          onToggleFavourite={handleToggleFavourite}
          onClose={() => setSelectedPack(null)}
          onPlayTrack={handlePlayTrack}
          onDownloadTrack={handleDownloadTrack}
          onRemoveTrackOffline={handleRemoveTrackOffline}
        />
      )}

      <AudioPlayer
        playback={activePlayback}
        driveAccessToken={authSession.driveAccessToken}
        completedTrackIds={activeCompletedTrackIds}
        offlineMap={offlineMap}
        resumeSeconds={resumeSeconds}
        defaultNightMode={isSleepNightMode}
        reducedMotion={syncState.preferences.reducedMotion}
        playbackMode={syncState.preferences.playbackMode}
        onChangePlaybackMode={handleChangePlaybackMode}
        sleepTimerStopAtMs={sleepTimerStopAtMs}
        sleepTimerRemainingSeconds={sleepTimerRemainingSeconds}
        onSetSleepTimer={handleSetSleepTimer}
        onClearSleepTimer={handleClearSleepTimer}
        vethathiriBookmarks={activeVethathiriBookmarks}
        onAddBookmark={handleAddVethathiriBookmark}
        onUpdateBookmark={handleUpdateVethathiriBookmark}
        onDeleteBookmark={handleDeleteVethathiriBookmark}
        isFavourite={activeIsFavourite}
        onToggleFavourite={handleToggleFavourite}
        onSignIn={handleSignIn}
        isDemoAuth={authSession.isDemo}
        isExpanded={isPlayerExpanded}
        onExpandedChange={setIsPlayerExpanded}
        onClose={() => {
          setIsPlayerExpanded(false);
          setActivePlayback(null);
          setIsPlaybackActive(false);
        }}
        onSelectTrack={(track, item) => {
          if (isVideoTrack(track)) {
            setIsPlayerExpanded(true);
          }
          setActivePlayback((current) =>
            current
              ? {
                  ...current,
                  track,
                  item,
                  localObjectUrl: current.localUrls?.[track.id],
                  startPositionSeconds: undefined,
                  playSessionNonce: Date.now(),
                }
              : null,
          );
        }}
        onMarkComplete={handleMarkComplete}
        onSaveResume={handleSaveResume}
        onRecordRecent={handleRecordRecent}
        onDownloadTrack={handleDownloadTrack}
        onRemoveTrackOffline={handleRemoveTrackOffline}
        onPlaybackActiveChange={setIsPlaybackActive}
        ambientPrefs={ambientPrefs}
        onUpdateAmbientPrefs={handleUpdateAmbientPreferences}
        vethathiriPlaybackSpeed={vethathiriPlaybackSpeed}
        onChangeVethathiriSpeed={handleChangeVethathiriSpeed}
      />
    </div>
  );
}

export default App;
