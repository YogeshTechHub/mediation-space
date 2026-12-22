import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import {
  Bookmark,
  BookmarkPlus,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Eye,
  EyeOff,
  Gauge,
  Heart,
  ListOrdered,
  Loader2,
  LogIn,
  Maximize2,
  Minimize2,
  Moon,
  Pause,
  Pencil,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sun,
  Timer,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import type {
  AmbientPreferences,
  CatalogItem,
  CatalogTrack,
  OfflineTrackRecord,
  PlaybackMode,
  TrackBookmark,
} from '../types/catalog';
import {
  clearMediaSession,
  getWebAudioFallbackUrls,
  resolveNativePlaybackSource,
  resolveTrackAudioUrl,
  resolveVideoPlayableUrl,
  updateMediaSession,
} from '../services/driveAudio';
import { NativeAudioPlayer, type NativePauseReason } from '../services/nativeAudio';
import {
  formatTime,
  getTrackDisplayTitle,
  isVethathiriItem,
  isVideoTrack,
} from '../data/catalog';
import { BreathingOrb } from './BreathingOrb';
import { SacredAuraMandala } from './SacredAuraMandala';
import { PlaybackVolume } from './PlaybackVolume';
import { AmbientIcon } from './AmbientIcon';
import { AMBIENT_SOUNDS } from '../data/ambientCatalog';
import { syncAmbientAudio } from '../services/ambientAudio';
import vethathiriSketch from '../assets/vethathiri-sketch.png';

export interface PlayTrackOptions {
  loop?: boolean;
  nightMode?: boolean;
  playbackMode?: PlaybackMode;
  startPositionSeconds?: number;
}

export interface ActivePlayback {
  track: CatalogTrack;
  item: CatalogItem;
  localObjectUrl?: string;
  localUrls?: Record<string, string>;
  nightMode?: boolean;
  startPositionSeconds?: number;
  playSessionNonce?: number;
}

export interface AudioPlayerProps {
  playback: ActivePlayback | null;
  driveAccessToken: string | null;
  completedTrackIds: string[];
  offlineMap: Record<string, OfflineTrackRecord>;
  resumeSeconds?: number;
  defaultNightMode: boolean;
  reducedMotion: boolean;
  playbackMode: PlaybackMode;
  onChangePlaybackMode: (mode: PlaybackMode) => void;
  sleepTimerStopAtMs: number | null;
  sleepTimerRemainingSeconds: number | null;
  onSetSleepTimer?: (minutes: number | null) => void;
  onClearSleepTimer: () => void;
  vethathiriBookmarks?: TrackBookmark[];
  onAddBookmark?: (
    trackId: string,
    packId: string,
    positionSeconds: number,
    label?: string,
  ) => void;
  onUpdateBookmark?: (
    trackId: string,
    bookmarkId: string,
    label: string,
  ) => void;
  onDeleteBookmark?: (trackId: string, bookmarkId: string) => void;
  isFavourite?: boolean;
  onToggleFavourite?: (trackId: string) => void;
  onSignIn?: () => Promise<void>;
  isDemoAuth?: boolean;
  isExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  onClose: () => void;
  onSelectTrack: (track: CatalogTrack, item: CatalogItem) => void;
  onMarkComplete: (
    trackId: string,
    packId: string,
    durationSeconds: number,
    playSessionId?: string,
  ) => void;
  onSaveResume: (
    trackId: string,
    packId: string,
    positionSeconds: number,
    durationSeconds: number,
  ) => void;
  onRecordRecent?: (trackId: string, packId: string) => void;
  onDownloadTrack: (track: CatalogTrack) => Promise<void>;
  onRemoveTrackOffline: (trackId: string) => Promise<void>;
  onPlaybackActiveChange?: (isPlaying: boolean) => void;
  ambientPrefs?: AmbientPreferences;
  onUpdateAmbientPrefs?: (patch: Partial<AmbientPreferences>) => void;
  vethathiriPlaybackSpeed?: number;
  onChangeVethathiriSpeed?: (speed: number) => void;
}

const PLAYBACK_MODE_OPTIONS: Array<{
  mode: PlaybackMode;
  label: string;
  shortLabel: string;
}> = [
  { mode: 'off', label: 'Off', shortLabel: 'Off' },
  { mode: 'play_next', label: 'Play next', shortLabel: 'Next' },
  { mode: 'repeat_track', label: 'Repeat track', shortLabel: '1×' },
  { mode: 'repeat_queue', label: 'Repeat queue', shortLabel: 'Queue' },
];

const SLEEP_TIMER_PRESETS: Array<{ label: string; minutes: number | null }> = [
  { label: 'Off', minutes: null },
  { label: '15m', minutes: 15 },
  { label: '30m', minutes: 30 },
  { label: '45m', minutes: 45 },
  { label: '60m', minutes: 60 },
];

const PLAYBACK_VOLUME_KEY = 'mediation-space:playback-volume';

function readPlaybackVolume(): number {
  try {
    const saved = localStorage.getItem(PLAYBACK_VOLUME_KEY);
    const level = saved === null ? 100 : Number(saved);
    return Number.isInteger(level) && level >= 0 && level <= 100 ? level : 100;
  } catch {
    return 100;
  }
}

function supportsMediaVolume(): boolean {
  if (typeof document === 'undefined') return false;
  const probe = document.createElement('audio');
  probe.volume = 0.5;
  return probe.volume === 0.5;
}

function createPlaySessionId(trackId: string): string {
  return `ps_${trackId}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

function getNextPlaybackMode(
  current: PlaybackMode,
  excludeRepeatQueue = false,
): PlaybackMode {
  const options = excludeRepeatQueue
    ? PLAYBACK_MODE_OPTIONS.filter((opt) => opt.mode !== 'repeat_queue')
    : PLAYBACK_MODE_OPTIONS;
  const idx = options.findIndex((opt) => opt.mode === current);
  const nextIdx = idx >= 0 ? (idx + 1) % options.length : 0;
  return options[nextIdx].mode;
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = clamped % 60;
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs
      .toString()
      .padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatStopClockTime(epochMs: number): string {
  try {
    return new Date(epochMs).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function looksLikeAuthOrDriveError(message: string | null): boolean {
  if (!message) return false;
  return /401|403|auth|sign.?in|permission|token|drive|unauthorized|forbidden|unavailable/i.test(
    message,
  );
}

function isAbortError(err: unknown): boolean {
  if (err instanceof DOMException) {
    return err.name === 'AbortError';
  }
  return (
    typeof err === 'object' &&
    err !== null &&
    'name' in err &&
    (err as { name?: unknown }).name === 'AbortError'
  );
}

function PlaybackModeIcon({
  mode,
  className = 'w-4 h-4',
}: {
  mode: PlaybackMode;
  className?: string;
}) {
  if (mode === 'repeat_track') {
    return <Repeat1 className={className} aria-hidden="true" />;
  }
  if (mode === 'play_next') {
    return <ListOrdered className={className} aria-hidden="true" />;
  }
  return <Repeat className={className} aria-hidden="true" />;
}

export function AudioPlayer({
  playback,
  driveAccessToken,
  completedTrackIds,
  offlineMap,
  resumeSeconds = 0,
  defaultNightMode,
  reducedMotion,
  playbackMode,
  onChangePlaybackMode,
  sleepTimerStopAtMs,
  sleepTimerRemainingSeconds,
  onSetSleepTimer,
  onClearSleepTimer,
  vethathiriBookmarks = [],
  onAddBookmark,
  onUpdateBookmark,
  onDeleteBookmark,
  isFavourite = false,
  onToggleFavourite,
  onSignIn,
  isDemoAuth = false,
  isExpanded: controlledExpanded,
  onExpandedChange,
  onClose,
  onSelectTrack,
  onMarkComplete,
  onSaveResume,
  onRecordRecent,
  onDownloadTrack,
  onRemoveTrackOffline,
  onPlaybackActiveChange,
  ambientPrefs,
  onUpdateAmbientPrefs,
  vethathiriPlaybackSpeed,
  onChangeVethathiriSpeed,
}: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoContainerRef = useRef<HTMLDivElement | null>(null);
  const revokeRef = useRef<(() => void) | undefined>(undefined);

  const playSessionIdRef = useRef<string>('');
  const autoCompletedSessionRef = useRef<string | null>(null);
  const recordedRecentSessionRef = useRef<string | null>(null);
  const lastResumeSavedRef = useRef<number>(0);
  const lastPosRef = useRef<number>(0);
  const lastDurRef = useRef<number>(0);
  const initialResumeRef = useRef<number>(0);
  const loadedSignatureRef = useRef<string | null>(null);
  const isSwitchingNativeRef = useRef<boolean>(false);
  const isClosingRef = useRef<boolean>(false);
  const loadTokenRef = useRef<number>(0);
  const hasEndedRef = useRef<boolean>(false);
  const mediaUrlRef = useRef<string | null>(null);
  const initialAutoPlayedKeyRef = useRef<string | null>(null);
  const playOnVideoExpandRef = useRef<boolean>(false);
  const nativeReadyRef = useRef<boolean>(false);
  const webSleepFadeFactorRef = useRef(1);

  const [internalExpanded, setInternalExpanded] = useState(false);
  const isExpanded = controlledExpanded ?? internalExpanded;
  const setIsExpanded = useCallback(
    (next: boolean) => {
      if (onExpandedChange) {
        onExpandedChange(next);
      } else {
        setInternalExpanded(next);
      }
    },
    [onExpandedChange],
  );

  const [playerNightMode, setPlayerNightMode] = useState(defaultNightMode);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [sourceType, setSourceType] = useState<'offline' | 'oauth' | 'public' | 'local'>(
    'public',
  );
  const [isLoading, setIsLoading] = useState(false);
  const [videoDownloadPercent, setVideoDownloadPercent] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasEnded, setHasEnded] = useState(false);
  const [volumeLevel, setVolumeLevel] = useState(readPlaybackVolume);
  const [isMuted, setIsMuted] = useState(false);
  const [canSetWebVolume] = useState(supportsMediaVolume);
  const playbackVolumeRef = useRef({ level: volumeLevel, muted: isMuted });
  playbackVolumeRef.current = { level: volumeLevel, muted: isMuted };
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [nativePauseReason, setNativePauseReason] = useState<NativePauseReason>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadErrorMsg, setDownloadErrorMsg] = useState<string | null>(null);
  const [completedThisPlaythrough, setCompletedThisPlaythrough] = useState(false);
  const [retryCounter, setRetryCounter] = useState(0);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [showSleepPicker, setShowSleepPicker] = useState(false);

  // Vethathiri-only bookmark & ambient UI state
  const [bookmarkLabelInput, setBookmarkLabelInput] = useState('');
  const [editingBookmarkId, setEditingBookmarkId] = useState<string | null>(null);
  const [editingBookmarkLabel, setEditingBookmarkLabel] = useState('');
  const [showAmbientSettings, setShowAmbientSettings] = useState(false);
  const [internalPlaybackSpeed, setInternalPlaybackSpeed] = useState<number>(1);
  const playbackSpeed = vethathiriPlaybackSpeed ?? internalPlaybackSpeed;
  const setPlaybackSpeed = (rate: number) => {
    const clamped = Math.max(1, Math.min(3, rate));
    if (onChangeVethathiriSpeed) {
      onChangeVethathiriSpeed(clamped);
    } else {
      setInternalPlaybackSpeed(clamped);
    }
  };
  const [showSpeedPicker, setShowSpeedPicker] = useState(false);
  const wasVethathiriAmbientPlayingRef = useRef(false);
  const webFallbackAttemptsRef = useRef<{ trackId: string; index: number }>({
    trackId: '',
    index: 0,
  });

  const isVethathiriPlayback = Boolean(playback && isVethathiriItem(playback.item));
  const vethathiriAmbientLayers = useMemo(() => {
    if (!isVethathiriPlayback || !ambientPrefs) return [];
    const activeSet = new Set(ambientPrefs.vethathiriActiveIds);
    return AMBIENT_SOUNDS.filter(
      (s) => activeSet.has(s.id) && offlineMap[s.id]?.status === 'downloaded',
    ).map((s) => ({
      track: s.track,
      volumePercent: ambientPrefs.volumes[s.id] ?? s.defaultVolume,
    }));
  }, [isVethathiriPlayback, ambientPrefs, offlineMap]);

  // Sync Vethathiri-only playback speed to web <audio> and Android NativeAudioPlayer
  useEffect(() => {
    webFallbackAttemptsRef.current = {
      trackId: playback?.track.id ?? '',
      index: 0,
    };
  }, [playback?.track.id]);

  useEffect(() => {
    const effectiveRate = isVethathiriPlayback ? playbackSpeed : 1;
    if (audioRef.current) {
      audioRef.current.playbackRate = effectiveRate;
    }
    if (Capacitor.isNativePlatform()) {
      void NativeAudioPlayer.setPlaybackSpeed({ rate: effectiveRate }).catch(() => {});
    }
  }, [isVethathiriPlayback, playbackSpeed, mediaUrl]);

  useEffect(() => {
    const shouldPlay = Boolean(
      isVethathiriPlayback && isPlaying && vethathiriAmbientLayers.length > 0,
    );
    if (shouldPlay) {
      wasVethathiriAmbientPlayingRef.current = true;
      void syncAmbientAudio({
        layers: vethathiriAmbientLayers,
        playing: true,
        syncWithMain: true,
        meanderEnabled: ambientPrefs?.meanderEnabled,
        offlineMap,
      });
    } else if (wasVethathiriAmbientPlayingRef.current) {
      wasVethathiriAmbientPlayingRef.current = false;
      void syncAmbientAudio({
        layers: [],
        playing: false,
        syncWithMain: true,
        offlineMap,
      });
    }
  }, [
    isVethathiriPlayback,
    isPlaying,
    vethathiriAmbientLayers,
    ambientPrefs?.meanderEnabled,
    offlineMap,
  ]);

  const track = playback?.track ?? null;
  const item = playback?.item ?? null;
  const isVideo = track ? isVideoTrack(track) : false;
  const isVethathiri = isVethathiriItem(item);
  const isNativePlatform = Capacitor.isNativePlatform();
  const isNativeAudio = Boolean(
    isNativePlatform && playback && track && !isVideo && !playback.localObjectUrl,
  );

  const trackIndex =
    track && item ? item.tracks.findIndex((t) => t.id === track.id) : -1;
  const prevTrack = item && trackIndex > 0 ? item.tracks[trackIndex - 1] : null;
  const nextTrack =
    item && trackIndex >= 0 && trackIndex < item.tracks.length - 1
      ? item.tracks[trackIndex + 1]
      : null;

  const isCompletedBefore = track ? completedTrackIds.includes(track.id) : false;
  const offlineRecord = track ? offlineMap[track.id] : undefined;
  const offlineStatus = offlineRecord?.status ?? 'not_downloaded';
  const isDownloaded = offlineStatus === 'downloaded';
  const isOfflineSaving = offlineStatus === 'downloading' || isDownloading;
  const offlineProgressPercent = offlineRecord?.progressPercent;
  const effectiveDownloadError =
    offlineStatus === 'error'
      ? offlineRecord?.errorMessage || offlineRecord?.error || 'Offline download failed.'
      : downloadErrorMsg;

  // Keep latest callbacks/values in refs for native plugin event listeners
  const playbackRef = useRef(playback);
  playbackRef.current = playback;
  const trackRef = useRef(track);
  trackRef.current = track;
  const itemRef = useRef(item);
  itemRef.current = item;
  const isNativeAudioRef = useRef(isNativeAudio);
  isNativeAudioRef.current = isNativeAudio;
  const playbackModeRef = useRef(playbackMode);
  playbackModeRef.current = playbackMode;
  const prevTrackRef = useRef(prevTrack);
  prevTrackRef.current = prevTrack;
  const nextTrackRef = useRef(nextTrack);
  nextTrackRef.current = nextTrack;
  const onMarkCompleteRef = useRef(onMarkComplete);
  onMarkCompleteRef.current = onMarkComplete;
  const onSaveResumeRef = useRef(onSaveResume);
  onSaveResumeRef.current = onSaveResume;
  const onSelectTrackRef = useRef(onSelectTrack);
  onSelectTrackRef.current = onSelectTrack;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const onRecordRecentRef = useRef(onRecordRecent);
  onRecordRecentRef.current = onRecordRecent;
  const onClearSleepTimerRef = useRef(onClearSleepTimer);
  onClearSleepTimerRef.current = onClearSleepTimer;
  const resumeSecondsRef = useRef(resumeSeconds);
  resumeSecondsRef.current = resumeSeconds;

  useEffect(() => {
    setPlayerNightMode(
      Boolean(playback?.nightMode) || defaultNightMode || item?.section === 'sleep',
    );
  }, [playback?.nightMode, defaultNightMode, item?.section]);

  useEffect(() => {
    onPlaybackActiveChange?.(Boolean(playback && isPlaying));
  }, [playback, isPlaying, onPlaybackActiveChange]);

  const safePlayElement = useCallback(
    (el: HTMLMediaElement | null, onStarted?: () => void) => {
      if (!el || isClosingRef.current) return;
      void el
        .play()
        .then(() => {
          if (isClosingRef.current) return;
          hasEndedRef.current = false;
          setHasEnded(false);
          onStarted?.();
        })
        .catch((err: unknown) => {
          if (isAbortError(err) || isClosingRef.current) {
            return;
          }
          setIsPlaying(false);
        });
    },
    [],
  );

  useEffect(() => {
    if (typeof document === 'undefined') return undefined;
    const handleFullscreenChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const getActiveMediaElement = useCallback((): HTMLMediaElement | null => {
    return isVideo ? videoRef.current : audioRef.current;
  }, [isVideo]);

  const applyWebVolume = useCallback((el: HTMLMediaElement | null) => {
    if (!el) return;
    const { level, muted } = playbackVolumeRef.current;
    el.muted = muted || (canSetWebVolume && level === 0);
    if (canSetWebVolume) {
      el.volume = (level / 100) * webSleepFadeFactorRef.current;
    }
  }, [canSetWebVolume]);

  const setAudioElement = useCallback((el: HTMLAudioElement | null) => {
    audioRef.current = el;
    applyWebVolume(el);
  }, [applyWebVolume]);

  const setVideoElement = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    applyWebVolume(el);
  }, [applyWebVolume]);

  useEffect(() => {
    if (isNativeAudio) {
      void NativeAudioPlayer.setVolume({ volume: isMuted ? 0 : volumeLevel / 100 }).catch(() => {});
    } else {
      applyWebVolume(getActiveMediaElement());
    }
  }, [isNativeAudio, volumeLevel, isMuted, applyWebVolume, getActiveMediaElement]);

  const changeVolumeLevel = (level: number) => {
    setVolumeLevel(level);
    setIsMuted(false);
    try {
      localStorage.setItem(PLAYBACK_VOLUME_KEY, String(level));
    } catch {
      // Volume can still be adjusted if storage is unavailable.
    }
  };

  const resetPlaythroughSession = useCallback((trackId: string) => {
    playSessionIdRef.current = createPlaySessionId(trackId);
    autoCompletedSessionRef.current = null;
    recordedRecentSessionRef.current = null;
    setCompletedThisPlaythrough(false);
  }, []);

  const recordRecentOnceForSession = useCallback((trackId: string, packId: string) => {
    if (recordedRecentSessionRef.current === playSessionIdRef.current) return;
    recordedRecentSessionRef.current = playSessionIdRef.current;
    onRecordRecentRef.current?.(trackId, packId);
  }, []);

  const handleProgressTick = useCallback((pos: number, dur: number) => {
    const activeTrack = trackRef.current;
    const activeItem = itemRef.current;
    if (!activeTrack || !activeItem) return;

    // Save resume position every 10 seconds
    if (dur > 0 && Math.abs(pos - lastResumeSavedRef.current) >= 10) {
      lastResumeSavedRef.current = pos;
      onSaveResumeRef.current(activeTrack.id, activeItem.id, pos, dur);
    }

    // Auto-mark complete at >= 90% once per playthrough session (general library only; Vethathiri is an ongoing weekly practice)
    const sessionId = playSessionIdRef.current;
    if (
      !isVethathiriItem(activeItem) &&
      dur > 0 &&
      pos / dur >= 0.9 &&
      sessionId &&
      autoCompletedSessionRef.current !== sessionId
    ) {
      autoCompletedSessionRef.current = sessionId;
      setCompletedThisPlaythrough(true);
      onMarkCompleteRef.current(activeTrack.id, activeItem.id, dur, sessionId);
    }
  }, []);

  const handleTrackEnded = useCallback(() => {
    const activeTrack = trackRef.current;
    const activeItem = itemRef.current;
    if (!activeTrack || !activeItem) return;

    const isVethathiriTrack = isVethathiriItem(activeItem);
    const dur = lastDurRef.current || activeTrack.durationSeconds || 60;
    const sessionId = playSessionIdRef.current;
    if (!isVethathiriTrack && sessionId && autoCompletedSessionRef.current !== sessionId) {
      autoCompletedSessionRef.current = sessionId;
      setCompletedThisPlaythrough(true);
      onMarkCompleteRef.current(activeTrack.id, activeItem.id, dur, sessionId);
    }

    const rawMode = playbackModeRef.current;
    const mode: PlaybackMode =
      isVethathiriTrack && rawMode === 'repeat_queue' ? 'off' : rawMode;

    if (
      mode === 'repeat_track' ||
      (mode === 'repeat_queue' && activeItem.tracks.length <= 1)
    ) {
      resetPlaythroughSession(activeTrack.id);
      lastResumeSavedRef.current = 0;
      lastPosRef.current = 0;
      setCurrentTime(0);

      if (isNativeAudioRef.current) {
        hasEndedRef.current = false;
        setHasEnded(false);
        setIsPlaying(true);
        void NativeAudioPlayer.seekTo({ positionSeconds: 0 })
          .then(() => NativeAudioPlayer.resume())
          .then(() => recordRecentOnceForSession(activeTrack.id, activeItem.id))
          .catch(() => setIsPlaying(false));
      } else {
        const el = videoRef.current ?? audioRef.current;
        if (el) {
          el.currentTime = 0;
          safePlayElement(el, () =>
            recordRecentOnceForSession(activeTrack.id, activeItem.id),
          );
        }
      }
      return;
    }

    if (mode === 'play_next') {
      setIsPlaying(false);
      if (nextTrackRef.current) {
        onSelectTrackRef.current(nextTrackRef.current, activeItem);
      } else {
        hasEndedRef.current = true;
        setHasEnded(true);
      }
      return;
    }

    if (mode === 'repeat_queue') {
      setIsPlaying(false);
      const followingTrack = nextTrackRef.current ?? activeItem.tracks[0];
      if (followingTrack) {
        onSelectTrackRef.current(followingTrack, activeItem);
      } else {
        hasEndedRef.current = true;
        setHasEnded(true);
      }
      return;
    }

    // mode === 'off'
    setIsPlaying(false);
    hasEndedRef.current = true;
    setHasEnded(true);
  }, [recordRecentOnceForSession, resetPlaythroughSession, safePlayElement]);

  // Subscribe to NativeAudioPlayer events while native audio is active
  useEffect(() => {
    if (!isNativePlatform) return undefined;

    let disposed = false;
    const handles: Array<{ remove: () => Promise<void> }> = [];

    const setup = async () => {
      const h1 = await NativeAudioPlayer.addListener('stateChange', (event) => {
        if (!isNativeAudioRef.current) return;

        if (event.trackId === null && !event.isPlaying) {
          if (!isSwitchingNativeRef.current && playbackRef.current) {
            const activeTrack = trackRef.current;
            const activeItem = itemRef.current;
            if (activeTrack && activeItem && lastPosRef.current > 0) {
              onSaveResumeRef.current(
                activeTrack.id,
                activeItem.id,
                lastPosRef.current,
                lastDurRef.current || activeTrack.durationSeconds || 0,
              );
            }
            nativeReadyRef.current = false;
            setIsPlaying(false);
            setIsLoading(false);
            onCloseRef.current();
          }
          return;
        }

        if (event.trackId !== trackRef.current?.id) return;
        setIsPlaying(event.isPlaying);
        setNativePauseReason(event.pauseReason ?? null);
        if (event.isPlaying) {
          nativeReadyRef.current = true;
          setIsLoading(false);
          setErrorMsg(null);
          if (trackRef.current && itemRef.current) {
            recordRecentOnceForSession(trackRef.current.id, itemRef.current.id);
          }
        }
      });

      const h2 = await NativeAudioPlayer.addListener('timeUpdate', (event) => {
        if (!isNativeAudioRef.current || event.trackId !== trackRef.current?.id) return;
        const pos = Math.max(0, event.positionSeconds);
        const dur = event.durationSeconds > 0 ? event.durationSeconds : lastDurRef.current;
        lastPosRef.current = pos;
        if (dur > 0) {
          lastDurRef.current = dur;
          setDuration(dur);
        }
        setCurrentTime(pos);
        handleProgressTick(pos, dur);
      });

      const h3 = await NativeAudioPlayer.addListener('ended', (event) => {
        if (!isNativeAudioRef.current || event.trackId !== trackRef.current?.id) return;
        handleTrackEnded();
      });

      const h4 = await NativeAudioPlayer.addListener('error', (event) => {
        if (!isNativeAudioRef.current) return;
        if (event.trackId && event.trackId !== trackRef.current?.id) return;
        setIsPlaying(false);
        setIsLoading(false);
        setErrorMsg(event.message || 'Unable to stream audio. Try downloading offline.');
      });

      const h5 = await NativeAudioPlayer.addListener('sleepTimerEnded', () => {
        if (!isNativeAudioRef.current) return;
        setIsPlaying(false);
        setNativePauseReason('timer');
        onClearSleepTimerRef.current();
      });

      const h6 = await CapacitorApp.addListener('appStateChange', ({ isActive }) => {
        if (!isActive || !isNativeAudioRef.current || !trackRef.current) return;
        void NativeAudioPlayer.getState()
          .then((state) => {
            if (!isNativeAudioRef.current) return;
            if (state.trackId === null && !state.isPlaying && playbackRef.current) {
              nativeReadyRef.current = false;
              setIsPlaying(false);
              onCloseRef.current();
              return;
            }
            if (state.trackId === trackRef.current?.id) {
              setIsPlaying(state.isPlaying);
              setNativePauseReason(state.pauseReason ?? null);
              lastPosRef.current = Math.max(0, state.positionSeconds);
              if (state.durationSeconds > 0) {
                lastDurRef.current = state.durationSeconds;
                setDuration(state.durationSeconds);
              }
              setCurrentTime(Math.max(0, state.positionSeconds));
              if (state.durationSeconds > 0) {
                handleProgressTick(state.positionSeconds, state.durationSeconds);
              }
            }
          })
          .catch(() => {});
      });

      if (disposed) {
        [h1, h2, h3, h4, h5, h6].forEach((h) => void h.remove());
        return;
      }
      handles.push(h1, h2, h3, h4, h5, h6);
    };

    void setup();

    return () => {
      disposed = true;
      handles.forEach((h) => void h.remove());
    };
  }, [
    isNativePlatform,
    handleProgressTick,
    handleTrackEnded,
    recordRecentOnceForSession,
  ]);

  // Resolve and start playback whenever active track/session changes
  const playbackSignature =
    playback && track && item
      ? `${item.id}:${track.id}:${playback.localObjectUrl ?? ''}:${
          playback.startPositionSeconds ?? ''
        }:${playback.playSessionNonce ?? 0}:${retryCounter}`
      : null;

  useEffect(() => {
    if (!playback || !track || !item || !playbackSignature) {
      isClosingRef.current = true;
      loadTokenRef.current += 1;
      loadedSignatureRef.current = null;
      nativeReadyRef.current = false;
      hasEndedRef.current = false;
      setHasEnded(false);
      initialAutoPlayedKeyRef.current = null;
      playOnVideoExpandRef.current = false;
      mediaUrlRef.current = null;
      setMediaUrl(null);
      setIsPlaying(false);
      setIsLoading(false);
      setVideoDownloadPercent(0);
      setNativePauseReason(null);
      setErrorMsg(null);
      clearMediaSession();
      return;
    }

    // Avoid re-starting an already-loaded track if only unrelated props changed
    if (loadedSignatureRef.current === playbackSignature) {
      return;
    }
    loadedSignatureRef.current = playbackSignature;

    let cancelled = false;
    const loadToken = ++loadTokenRef.current;
    isClosingRef.current = false;
    hasEndedRef.current = false;
    setHasEnded(false);
    initialAutoPlayedKeyRef.current = null;
    playOnVideoExpandRef.current = false;
    resetPlaythroughSession(track.id);
    lastResumeSavedRef.current = 0;
    lastPosRef.current = 0;
    lastDurRef.current = track.durationSeconds ?? 0;
    setErrorMsg(null);
    setDownloadErrorMsg(null);
    setNativePauseReason(null);
    setBookmarkLabelInput('');
    setEditingBookmarkId(null);
    setVideoDownloadPercent(0);
    setCurrentTime(0);
    setDuration(track.durationSeconds ?? 0);

    const savedResume = resumeSecondsRef.current;
    const knownDuration = track.durationSeconds ?? 0;
    const computedStartPos =
      playback.startPositionSeconds !== undefined
        ? Math.max(0, playback.startPositionSeconds)
        : savedResume > 5 && (knownDuration <= 0 || savedResume < knownDuration * 0.9)
          ? savedResume
          : 0;
    initialResumeRef.current = computedStartPos;

    if (revokeRef.current) {
      revokeRef.current();
      revokeRef.current = undefined;
    }

    // Native Android audio path (Media3 foreground service)
    if (isNativeAudio) {
      // Ensure WebView elements are paused before native playback
      audioRef.current?.pause();
      videoRef.current?.pause();
      mediaUrlRef.current = null;
      setMediaUrl(null);
      setIsLoading(true);
      nativeReadyRef.current = false;
      isSwitchingNativeRef.current = true;

      void resolveNativePlaybackSource(track, driveAccessToken)
        .then(async (resolved) => {
          if (cancelled || loadTokenRef.current !== loadToken || isClosingRef.current) {
            return;
          }
          setSourceType(resolved.source);
          const { level, muted } = playbackVolumeRef.current;
          await NativeAudioPlayer.playTrack({
            url: resolved.url,
            fallbackUrl: resolved.fallbackUrl,
            headers: resolved.headers,
            title: getTrackDisplayTitle(track),
            artist: item.title,
            album: `Mediation Space • ${item.category}`,
            trackId: track.id,
            startPositionSeconds: computedStartPos,
            volume: muted ? 0 : level / 100,
          });
          if (cancelled || loadTokenRef.current !== loadToken || isClosingRef.current) {
            return;
          }
          nativeReadyRef.current = true;
          isSwitchingNativeRef.current = false;
          setIsLoading(false);
          setCurrentTime(computedStartPos);
          lastPosRef.current = computedStartPos;
          recordRecentOnceForSession(track.id, item.id);
        })
        .catch((err: unknown) => {
          if (cancelled || loadTokenRef.current !== loadToken || isClosingRef.current) {
            return;
          }
          isSwitchingNativeRef.current = false;
          nativeReadyRef.current = false;
          setIsLoading(false);
          setIsPlaying(false);
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to load native audio stream.',
          );
        });

      return () => {
        cancelled = true;
        isClosingRef.current = true;
      };
    }

    // WebView path (Web, localObjectUrl, or video/animations)
    if (isNativePlatform) {
      // Pause active native audio before starting WebView video or local file playback
      void NativeAudioPlayer.pause().catch(() => {});
      nativeReadyRef.current = false;
    }

    if (playback.localObjectUrl) {
      mediaUrlRef.current = playback.localObjectUrl;
      setMediaUrl(playback.localObjectUrl);
      setSourceType('local');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);

    if (isVideo) {
      void resolveVideoPlayableUrl(track, driveAccessToken, (pct) => {
        if (!cancelled && loadTokenRef.current === loadToken && !isClosingRef.current) {
          setVideoDownloadPercent(pct);
        }
      })
        .then((resolved) => {
          if (cancelled || loadTokenRef.current !== loadToken || isClosingRef.current) {
            resolved.revoke();
            return;
          }
          revokeRef.current = resolved.revoke;
          mediaUrlRef.current = resolved.url;
          setMediaUrl(resolved.url);
          setSourceType(resolved.source);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled || loadTokenRef.current !== loadToken || isClosingRef.current) {
            return;
          }
          setIsLoading(false);
          setIsPlaying(false);
          setErrorMsg(
            err instanceof Error ? err.message : 'Unable to download video for playback.',
          );
        });

      return () => {
        cancelled = true;
        isClosingRef.current = true;
        mediaUrlRef.current = null;
        videoRef.current?.pause();
        setMediaUrl(null);
        if (revokeRef.current) {
          revokeRef.current();
          revokeRef.current = undefined;
        }
      };
    }

    void resolveTrackAudioUrl(track, driveAccessToken)
      .then((resolved) => {
        if (cancelled || loadTokenRef.current !== loadToken || isClosingRef.current) {
          resolved.revoke?.();
          return;
        }
        revokeRef.current = resolved.revoke;
        mediaUrlRef.current = resolved.url;
        setMediaUrl(resolved.url);
        setSourceType(resolved.source);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled || loadTokenRef.current !== loadToken || isClosingRef.current) {
          return;
        }
        setIsLoading(false);
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load audio stream.',
        );
      });

    return () => {
      cancelled = true;
      isClosingRef.current = true;
      mediaUrlRef.current = null;
      audioRef.current?.pause();
      setMediaUrl(null);
      if (revokeRef.current) {
        revokeRef.current();
        revokeRef.current = undefined;
      }
    };
  }, [
    playback,
    track,
    item,
    isVideo,
    playbackSignature,
    isNativeAudio,
    isNativePlatform,
    driveAccessToken,
    resetPlaythroughSession,
    recordRecentOnceForSession,
  ]);

  // Auto-play WebView <audio> / <video> when mediaUrl is ready
  useEffect(() => {
    if (isNativeAudio) return;
    const el = getActiveMediaElement();
    if (!el || !mediaUrl || !track || !item) return;

    const mediaKey = `${playbackSignature ?? ''}:${mediaUrl}`;
    let handled = false;
    const handleLoadedMetadata = () => {
      if (handled || isClosingRef.current) return;
      handled = true;
      const dur = Number.isFinite(el.duration) ? el.duration : 0;
      setDuration(dur);
      lastDurRef.current = dur;

      const isInitialPlay = initialAutoPlayedKeyRef.current !== mediaKey;
      if (isInitialPlay) {
        initialAutoPlayedKeyRef.current = mediaKey;
        const targetStart = initialResumeRef.current;
        if (targetStart > 0 && (dur <= 0 || targetStart < dur * 0.9 || playback?.startPositionSeconds !== undefined)) {
          const clamped = dur > 0 ? Math.min(targetStart, Math.max(0, dur - 0.5)) : targetStart;
          el.currentTime = clamped;
          setCurrentTime(clamped);
          lastPosRef.current = clamped;
        }
        safePlayElement(el, () => recordRecentOnceForSession(track.id, item.id));
        return;
      }

      // Video re-expanded after being minimized: restore position without forcing play unless requested
      if (lastPosRef.current > 0) {
        const clamped = dur > 0 ? Math.min(lastPosRef.current, Math.max(0, dur - 0.5)) : lastPosRef.current;
        el.currentTime = clamped;
      }
      if (playOnVideoExpandRef.current) {
        playOnVideoExpandRef.current = false;
        safePlayElement(el, () => recordRecentOnceForSession(track.id, item.id));
      }
    };

    if (el.readyState >= 1) {
      handleLoadedMetadata();
      return undefined;
    }

    el.addEventListener('loadedmetadata', handleLoadedMetadata);
    return () => {
      el.removeEventListener('loadedmetadata', handleLoadedMetadata);
    };
  }, [
    isNativeAudio,
    isExpanded,
    mediaUrl,
    playbackSignature,
    track,
    item,
    playback?.startPositionSeconds,
    getActiveMediaElement,
    recordRecentOnceForSession,
    safePlayElement,
  ]);

  const seekToPosition = useCallback(
    (targetSeconds: number, resumeIfPaused: boolean = false) => {
      const maxDur = duration || track?.durationSeconds || 0;
      const clamped =
        maxDur > 0
          ? Math.max(0, Math.min(maxDur, targetSeconds))
          : Math.max(0, targetSeconds);
      setCurrentTime(clamped);
      lastPosRef.current = clamped;
      if (maxDur <= 0 || clamped < maxDur - 0.5) {
        hasEndedRef.current = false;
        setHasEnded(false);
      }

      if (isNativeAudio) {
        void NativeAudioPlayer.seekTo({ positionSeconds: clamped })
          .then(() => {
            if (resumeIfPaused) {
              return NativeAudioPlayer.resume();
            }
            return undefined;
          })
          .catch(() => {});
        return;
      }

      const el = getActiveMediaElement();
      if (!el) return;
      el.currentTime = clamped;
      if (resumeIfPaused && el.paused) {
        safePlayElement(el);
      }
    },
    [duration, track?.durationSeconds, isNativeAudio, getActiveMediaElement, safePlayElement],
  );

  const retryPlayback = useCallback(() => {
    isClosingRef.current = false;
    hasEndedRef.current = false;
    setHasEnded(false);
    initialAutoPlayedKeyRef.current = null;
    playOnVideoExpandRef.current = false;
    setErrorMsg(null);
    loadedSignatureRef.current = null;
    setRetryCounter((c) => c + 1);
  }, []);

  const handleReplay = useCallback(() => {
    if (!track || !item) return;
    resetPlaythroughSession(track.id);
    lastResumeSavedRef.current = 0;
    lastPosRef.current = 0;
    hasEndedRef.current = false;
    setHasEnded(false);
    seekToPosition(0, true);
    recordRecentOnceForSession(track.id, item.id);
  }, [track, item, resetPlaythroughSession, seekToPosition, recordRecentOnceForSession]);

  const togglePlayPause = useCallback(() => {
    if (isNativeAudio) {
      if (isLoading) {
        if (isPlaying) {
          void NativeAudioPlayer.pause().catch(() => {});
        }
        return;
      }
      if (isPlaying) {
        void NativeAudioPlayer.pause().catch(() => {});
      } else if (errorMsg || !nativeReadyRef.current) {
        retryPlayback();
      } else {
        void NativeAudioPlayer.resume().catch(() => {
          retryPlayback();
        });
      }
      return;
    }

    if (isLoading) return;
    if (isVideo && !isExpanded) {
      playOnVideoExpandRef.current = true;
      setIsExpanded(true);
      return;
    }
    if (hasEndedRef.current) {
      handleReplay();
      return;
    }
    const el = getActiveMediaElement();
    if (!el) return;
    if (el.paused) {
      safePlayElement(el);
    } else {
      el.pause();
    }
  }, [
    isNativeAudio,
    isVideo,
    isExpanded,
    setIsExpanded,
    isLoading,
    isPlaying,
    errorMsg,
    retryPlayback,
    handleReplay,
    getActiveMediaElement,
    safePlayElement,
  ]);

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const basePos = isNativeAudio
        ? lastPosRef.current
        : getActiveMediaElement()?.currentTime ?? currentTime;
      seekToPosition(basePos + deltaSeconds, false);
    },
    [isNativeAudio, getActiveMediaElement, currentTime, seekToPosition],
  );

  const handleClosePlayer = useCallback(() => {
    isClosingRef.current = true;
    loadTokenRef.current += 1;
    mediaUrlRef.current = null;

    if (track && item && lastPosRef.current > 0) {
      onSaveResume(
        track.id,
        item.id,
        lastPosRef.current,
        lastDurRef.current || track.durationSeconds || 0,
      );
    }

    if (isNativeAudio) {
      isSwitchingNativeRef.current = true;
      void NativeAudioPlayer.stop()
        .catch(() => {})
        .finally(() => {
          isSwitchingNativeRef.current = false;
        });
    } else {
      getActiveMediaElement()?.pause();
      setMediaUrl(null);
    }

    setIsPlaying(false);
    setIsLoading(false);
    onClose();
  }, [track, item, isNativeAudio, getActiveMediaElement, onSaveResume, onClose]);

  // Sync Web MediaSession controls on Web (skip on Native audio since MediationMediaService owns MediaSession)
  useEffect(() => {
    if (isNativeAudio || !track || !item || isVideo) return;

    updateMediaSession(
      {
        title: getTrackDisplayTitle(track),
        artist: item.title,
        album: `Mediation Space • ${item.category}`,
      },
      {
        onPlay: () => {
          safePlayElement(audioRef.current);
        },
        onPause: () => {
          audioRef.current?.pause();
        },
        onSeekBackward: (details) => seekBy(-(details.seekOffset ?? 15)),
        onSeekForward: (details) => seekBy(details.seekOffset ?? 15),
        onPreviousTrack: prevTrack ? () => onSelectTrack(prevTrack, item) : undefined,
        onNextTrack: nextTrack ? () => onSelectTrack(nextTrack, item) : undefined,
        onStop: handleClosePlayer,
      },
      isPlaying ? 'playing' : 'paused',
    );
  }, [
    isNativeAudio,
    track,
    item,
    isVideo,
    isPlaying,
    prevTrack,
    nextTrack,
    seekBy,
    onSelectTrack,
    handleClosePlayer,
    safePlayElement,
  ]);

  // Web sleep timer fades the selected volume and restores it once paused.
  useEffect(() => {
    if (isNativeAudio || sleepTimerStopAtMs === null) return undefined;

    const fadeWindowMs = Math.min(10_000, Math.max(1000, sleepTimerStopAtMs - Date.now()));
    const tick = () => {
      const remainingMs = sleepTimerStopAtMs - Date.now();
      const el = getActiveMediaElement();

      if (remainingMs <= 0) {
        el?.pause();
        webSleepFadeFactorRef.current = 1;
        applyWebVolume(el);
        setIsPlaying(false);
        onClearSleepTimerRef.current();
        return;
      }

      webSleepFadeFactorRef.current = Math.min(1, remainingMs / fadeWindowMs);
      applyWebVolume(el);
    };

    tick();
    const intervalId = window.setInterval(tick, 100);
    return () => {
      window.clearInterval(intervalId);
      webSleepFadeFactorRef.current = 1;
      applyWebVolume(getActiveMediaElement());
    };
  }, [isNativeAudio, sleepTimerStopAtMs, getActiveMediaElement, applyWebVolume]);

  const sortedBookmarks = useMemo(
    () =>
      [...vethathiriBookmarks].sort((a, b) => a.positionSeconds - b.positionSeconds),
    [vethathiriBookmarks],
  );

  if (!playback || !track || !item) {
    return null;
  }

  const handleWebTimeUpdate = (el: HTMLMediaElement) => {
    const pos = el.currentTime;
    const dur = Number.isFinite(el.duration) ? el.duration : duration;
    lastPosRef.current = pos;
    setCurrentTime(pos);
    if (dur > 0 && dur !== duration) {
      lastDurRef.current = dur;
      setDuration(dur);
    }
    handleProgressTick(pos, dur);
  };

  const handleDownloadToggle = async () => {
    if (isOfflineSaving || playback.localObjectUrl) return;
    setIsDownloading(true);
    setDownloadErrorMsg(null);
    try {
      if (isDownloaded) {
        await onRemoveTrackOffline(track.id);
      } else {
        await onDownloadTrack(track);
      }
    } catch (err: unknown) {
      setDownloadErrorMsg(
        err instanceof Error
          ? err.message
          : 'Offline download failed. Check your connection and try again.',
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const handleStartFromBeginning = () => {
    if (!isVethathiri) return;
    resetPlaythroughSession(track.id);
    lastResumeSavedRef.current = 0;
    onSaveResume(
      track.id,
      item.id,
      0,
      duration || track.durationSeconds || 0,
    );
    seekToPosition(0, true);
    recordRecentOnceForSession(track.id, item.id);
  };

  const handleAddBookmark = () => {
    if (!isVethathiri || !onAddBookmark) return;
    const pos = Math.max(0, Math.floor(lastPosRef.current || currentTime));
    const trimmed = bookmarkLabelInput.trim();
    onAddBookmark(track.id, item.id, pos, trimmed || undefined);
    setBookmarkLabelInput('');
  };

  const handleSaveBookmarkEdit = (bookmarkId: string) => {
    if (!isVethathiri || !onUpdateBookmark) return;
    const trimmed = editingBookmarkLabel.trim();
    if (trimmed) {
      onUpdateBookmark(track.id, bookmarkId, trimmed);
    }
    setEditingBookmarkId(null);
    setEditingBookmarkLabel('');
  };

  const handleSignInAndRetry = async () => {
    if (!onSignIn || isSigningIn) return;
    setIsSigningIn(true);
    try {
      await onSignIn();
      retryPlayback();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setIsSigningIn(false);
    }
  };

  const handleToggleFullscreen = async () => {
    const container = videoContainerRef.current;
    const videoEl = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    if (!container && !videoEl) return;

    try {
      if (typeof document !== 'undefined' && document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
        return;
      }
      if (container && typeof container.requestFullscreen === 'function') {
        await container.requestFullscreen();
        setIsFullscreen(true);
        return;
      }
      if (videoEl && typeof videoEl.requestFullscreen === 'function') {
        await videoEl.requestFullscreen();
        setIsFullscreen(true);
        return;
      }
      if (videoEl && typeof videoEl.webkitEnterFullscreen === 'function') {
        videoEl.webkitEnterFullscreen();
      }
    } catch {
      // Fullscreen unavailable in this WebView; ignore safely
    }
  };

  const progressPercent =
    duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;
  const visiblePlaybackModes = isVethathiri
    ? PLAYBACK_MODE_OPTIONS.filter((opt) => opt.mode !== 'repeat_queue')
    : PLAYBACK_MODE_OPTIONS;
  const effectivePlaybackMode: PlaybackMode =
    isVethathiri && playbackMode === 'repeat_queue' ? 'off' : playbackMode;
  const activeModeMeta =
    visiblePlaybackModes.find((opt) => opt.mode === effectivePlaybackMode) ??
    visiblePlaybackModes[0];
  const hasSleepTimer =
    sleepTimerStopAtMs !== null && sleepTimerRemainingSeconds !== null;
  const stopClockLabel =
    sleepTimerStopAtMs !== null ? formatStopClockTime(sleepTimerStopAtMs) : '';

  const showSignInRecovery = Boolean(
    onSignIn &&
      errorMsg &&
      (isDemoAuth || !driveAccessToken || looksLikeAuthOrDriveError(errorMsg)),
  );

  const pauseReasonLabel =
    !isPlaying && nativePauseReason === 'focus'
      ? 'Paused for audio focus / call'
      : !isPlaying && nativePauseReason === 'noisy'
        ? 'Paused on audio output disconnect'
        : !isPlaying && nativePauseReason === 'timer'
          ? 'Sleep timer ended'
          : null;

  const volumeControl = (
    <PlaybackVolume
      level={volumeLevel}
      muted={isMuted}
      canSetLevel={isNativeAudio || canSetWebVolume}
      nightMode={playerNightMode}
      onLevelChange={changeVolumeLevel}
      onMuteChange={setIsMuted}
    />
  );

  return (
    <>
      {/* WebView <audio> element when not using NativeAudioPlayer */}
      {!isVideo && !isNativeAudio && (
        <audio
          ref={setAudioElement}
          src={mediaUrl ?? undefined}
          onPlay={() => {
            hasEndedRef.current = false;
            setHasEnded(false);
            setIsPlaying(true);
            setErrorMsg(null);
            recordRecentOnceForSession(track.id, item.id);
          }}
          onPause={() => setIsPlaying(false)}
          onTimeUpdate={(e) => handleWebTimeUpdate(e.currentTarget)}
          onEnded={handleTrackEnded}
          onError={() => {
            if (!mediaUrl || !mediaUrlRef.current || isClosingRef.current) return;
            if (sourceType === 'public' && track.driveFileId) {
              const fallbacks = getWebAudioFallbackUrls(track.driveFileId).filter(
                (u) => u !== mediaUrl,
              );
              const attempt =
                webFallbackAttemptsRef.current.trackId === track.id
                  ? webFallbackAttemptsRef.current.index
                  : 0;
              const nextUrl = fallbacks[attempt];
              if (nextUrl) {
                webFallbackAttemptsRef.current = {
                  trackId: track.id,
                  index: attempt + 1,
                };
                setMediaUrl(nextUrl);
                mediaUrlRef.current = nextUrl;
                return;
              }
            }
            setIsPlaying(false);
            setErrorMsg(
              'Stream unavailable. Try signing in with Google or playing an offline copy.',
            );
          }}
        />
      )}

      {/* Persistent Mini-Player Bar */}
      {!isExpanded && (
        <div
          className={`fixed bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] md:bottom-4 left-2 right-2 md:left-72 md:right-6 z-30 rounded-2xl shadow-lg border transition-colors ${
            playerNightMode
              ? 'bg-[#0F172A]/95 border-slate-800 text-slate-100 backdrop-blur-md'
              : 'bg-white/95 dark:bg-brand-twilight/95 border-stone-200/80 dark:border-slate-700 text-brand-slate dark:text-slate-100 backdrop-blur-md'
          }`}
        >
          {/* Thin top progress line */}
          <div className="h-1 w-full bg-stone-200/60 dark:bg-slate-800 rounded-t-2xl overflow-hidden">
            <div
              className="h-full transition-all duration-200"
              style={{
                width: `${progressPercent}%`,
                backgroundColor: playerNightMode ? '#818CF8' : item.colorPalette.primary,
              }}
            />
          </div>

          <div className="flex items-center justify-between gap-2 px-3 py-2">
            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              aria-label="Expand player"
              className="flex items-center gap-3 flex-1 min-w-0 min-h-[44px] text-left"
            >
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white font-semibold text-xs shadow-sm"
                style={{
                  background: `linear-gradient(135deg, ${item.colorPalette.primary}, ${item.colorPalette.secondary})`,
                }}
              >
                <ChevronUp className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">
                  {getTrackDisplayTitle(track)}
                  {track.tamilTitle ? ` • ${track.tamilTitle}` : ''}
                </p>
                <p
                  className={`text-xs truncate ${
                    errorMsg
                      ? 'text-rose-500 dark:text-rose-400'
                      : playerNightMode
                        ? 'text-slate-300'
                        : 'text-stone-600 dark:text-slate-300'
                  }`}
                >
                  {errorMsg
                    ? errorMsg
                    : `${item.title} • ${formatTime(currentTime)} / ${formatTime(duration)}${
                        hasSleepTimer && sleepTimerRemainingSeconds !== null
                          ? ` • Timer ${formatCountdown(sleepTimerRemainingSeconds)}`
                          : ''
                      }`}
                </p>
              </div>
            </button>

            <div className="flex items-center gap-1 shrink-0">
              {volumeControl}
              <button
                type="button"
                onClick={() =>
                  onChangePlaybackMode(
                    getNextPlaybackMode(effectivePlaybackMode, isVethathiri),
                  )
                }
                aria-label={`Playback mode: ${activeModeMeta.label}. Tap to switch.`}
                aria-pressed={effectivePlaybackMode !== 'off'}
                title={`Playback mode: ${activeModeMeta.label}`}
                className={`min-w-[44px] min-h-[44px] px-2 rounded-xl flex items-center justify-center gap-1 text-xs font-semibold transition-colors ${
                  effectivePlaybackMode !== 'off'
                    ? playerNightMode
                      ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/40'
                      : 'bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30'
                    : playerNightMode
                      ? 'text-slate-300 hover:bg-slate-800'
                      : 'text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                }`}
              >
                <PlaybackModeIcon mode={effectivePlaybackMode} className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                disabled={isLoading}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-11 h-11 rounded-xl flex items-center justify-center text-white shadow-sm"
                style={{
                  backgroundColor: playerNightMode ? '#6366F1' : item.colorPalette.primary,
                }}
              >
                {isLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                ) : isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" aria-hidden="true" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={handleClosePlayer}
                aria-label="Close player"
                className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl ${
                  playerNightMode
                    ? 'text-slate-300 hover:bg-slate-800'
                    : 'text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                }`}
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Expanded Full-Screen Player */}
      {isExpanded && (
        <div
          className={`fixed inset-0 z-50 flex flex-col justify-between h-dvh overflow-hidden px-4 sm:px-8 transition-colors duration-300 ${
            playerNightMode
              ? 'bg-[#0F172A] text-slate-100'
              : 'bg-brand-sand dark:bg-brand-dusk text-brand-slate dark:text-slate-100'
          }`}
          style={{
            paddingTop: 'calc(1rem + env(safe-area-inset-top, 0px))',
            paddingBottom: 'calc(1rem + env(safe-area-inset-bottom, 0px))',
          }}
        >
          {isVethathiri && !isVideo && (
            <div
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 -z-10 overflow-hidden flex items-center justify-center"
            >
              <img
                src={vethathiriSketch}
                alt=""
                className={`w-[min(86vw,520px)] max-h-[75dvh] object-contain ${
                  playerNightMode
                    ? 'opacity-[0.20] brightness-150 contrast-125'
                    : 'opacity-[0.18] brightness-75 contrast-125 dark:opacity-[0.22] dark:brightness-150 dark:contrast-125'
                }`}
              />
            </div>
          )}

          {/* Top Bar */}
          <div className="flex items-center justify-between gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (isVideo) {
                  videoRef.current?.pause();
                  setIsPlaying(false);
                }
                setIsExpanded(false);
              }}
              aria-label="Minimize player"
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-2xl ${
                playerNightMode
                  ? 'bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                  : 'bg-white/85 dark:bg-slate-800/80 text-stone-700 dark:text-slate-200 shadow-sm'
              }`}
            >
              <ChevronDown className="w-5 h-5" aria-hidden="true" />
            </button>

            <div className="text-center px-2 min-w-0 flex-1">
              <p
                className={`text-xs uppercase tracking-wider font-semibold truncate ${
                  playerNightMode ? 'text-indigo-300' : 'text-brand-orange'
                }`}
              >
                {item.category}
              </p>
              <p className="text-sm font-medium truncate opacity-85">{item.title}</p>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {onToggleFavourite && !playback.localObjectUrl && (
                <button
                  type="button"
                  onClick={() => onToggleFavourite(track.id)}
                  aria-label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
                  aria-pressed={isFavourite}
                  className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-2xl ${
                    isFavourite
                      ? 'bg-rose-500/15 text-rose-500'
                      : playerNightMode
                        ? 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                        : 'bg-white/85 dark:bg-slate-800/80 text-stone-700 dark:text-slate-200 shadow-sm'
                  }`}
                >
                  <Heart
                    className={`w-5 h-5 ${isFavourite ? 'fill-current' : ''}`}
                    aria-hidden="true"
                  />
                </button>
              )}

              <button
                type="button"
                onClick={() => setPlayerNightMode((prev) => !prev)}
                aria-label={playerNightMode ? 'Switch to standard theme' : 'Enable Sleep Night Mode'}
                aria-pressed={playerNightMode}
                title="Toggle Sleep Night Mode"
                className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-2xl ${
                  playerNightMode
                    ? 'bg-indigo-500/20 text-indigo-300'
                    : 'bg-white/85 dark:bg-slate-800/80 text-stone-700 dark:text-slate-200 shadow-sm'
                }`}
              >
                {playerNightMode ? (
                  <Sun className="w-5 h-5" aria-hidden="true" />
                ) : (
                  <Moon className="w-5 h-5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          {/* Centerpiece: Scrollable cleanly without overlapping headers or controls */}
          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar my-2 flex flex-col">
            <div className="flex flex-col items-center pt-1 pb-4 w-full max-w-2xl mx-auto">
              {isVideo ? (
                isLoading ? (
                  <div className="w-full max-w-2xl aspect-video max-h-[46dvh] rounded-3xl overflow-hidden bg-slate-900/95 border border-slate-700/80 shadow-xl flex flex-col items-center justify-center p-6 text-center text-slate-100">
                    <Loader2
                      className="w-8 h-8 animate-spin text-brand-orange mb-3"
                      aria-hidden="true"
                    />
                    <p className="text-sm font-semibold">
                      Downloading video... {videoDownloadPercent}%
                    </p>
                    <div className="mt-3 w-full max-w-xs h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full bg-brand-orange transition-all duration-200"
                        style={{ width: `${Math.max(4, videoDownloadPercent)}%` }}
                      />
                    </div>
                    <p className="mt-2 text-xs text-slate-400">
                      Caching full video for smooth offline-ready playback
                    </p>
                  </div>
                ) : (
                  <div
                    ref={videoContainerRef}
                    className={`overflow-hidden bg-black shadow-xl relative flex items-center justify-center ${
                      isFullscreen
                        ? 'w-screen h-screen max-w-none max-h-none rounded-none'
                        : 'w-full max-w-2xl aspect-video max-h-[46dvh] rounded-3xl'
                    }`}
                  >
                    <video
                      ref={setVideoElement}
                      src={mediaUrl ?? undefined}
                      playsInline
                      onClick={() => {
                        if (hasEnded) {
                          handleReplay();
                        } else {
                          togglePlayPause();
                        }
                      }}
                      className="w-full h-full object-contain cursor-pointer"
                      onPlay={() => {
                        hasEndedRef.current = false;
                        setHasEnded(false);
                        setIsPlaying(true);
                        setErrorMsg(null);
                        recordRecentOnceForSession(track.id, item.id);
                      }}
                      onPause={() => setIsPlaying(false)}
                      onTimeUpdate={(e) => handleWebTimeUpdate(e.currentTarget)}
                      onEnded={handleTrackEnded}
                      onError={() => {
                        if (!mediaUrl || !mediaUrlRef.current || isClosingRef.current) return;
                        setIsPlaying(false);
                        setErrorMsg(
                          'Video playback failed. Try saving offline or check your connection.',
                        );
                      }}
                    />
                    {!isPlaying && mediaUrl && !errorMsg && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/25">
                        <div className="w-14 h-14 rounded-full bg-black/65 text-white flex items-center justify-center shadow-lg backdrop-blur-sm">
                          {hasEnded ? (
                            <RotateCcw className="w-6 h-6" aria-hidden="true" />
                          ) : (
                            <Play className="w-6 h-6 fill-current ml-0.5" aria-hidden="true" />
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                )
              ) : isVethathiri ? (
                <SacredAuraMandala
                  isPlaying={isPlaying}
                  nightMode={playerNightMode}
                  reducedMotion={reducedMotion}
                  accentColor={item.colorPalette.primary}
                />
              ) : (
                <BreathingOrb
                  isPlaying={isPlaying}
                  primaryColor={item.colorPalette.primary}
                  secondaryColor={item.colorPalette.secondary}
                  nightMode={playerNightMode}
                  reducedMotion={reducedMotion}
                  size="lg"
                />
              )}

              <div className="mt-4 text-center w-full px-2">
                <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                  {getTrackDisplayTitle(track)}
                </h2>
                {track.tamilTitle && (
                  <p
                    className={`mt-1 text-sm font-medium ${
                      playerNightMode
                        ? 'text-amber-300'
                        : 'text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {track.tamilTitle}
                  </p>
                )}

                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2 text-xs">
                  <span
                    className={`px-2.5 py-1 rounded-full font-medium ${
                      sourceType === 'offline'
                        ? playerNightMode
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : playerNightMode
                          ? 'bg-slate-800 text-slate-200 border border-slate-700'
                          : 'bg-stone-200/80 dark:bg-slate-800 text-stone-700 dark:text-slate-200'
                    }`}
                  >
                    {sourceType === 'offline'
                      ? 'Playing Offline'
                      : sourceType === 'local'
                        ? 'Local Audio'
                        : sourceType === 'oauth'
                          ? 'Google Drive'
                          : 'Streaming'}
                  </span>

                  {!isVethathiri && isCompletedBefore && !completedThisPlaythrough && (
                    <span
                      className={`px-2.5 py-1 rounded-full font-medium ${
                        playerNightMode
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      Completed previously
                    </span>
                  )}

                  {isVethathiri && track.recommendedTiming && (
                    <span
                      title={`Best time: ${track.recommendedTiming}`}
                      aria-label={`Best time: ${track.recommendedTiming}`}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium ${
                        playerNightMode
                          ? 'bg-amber-500/20 text-amber-200 border border-amber-400/30'
                          : 'bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/25'
                      }`}
                    >
                      <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{track.recommendedTiming}</span>
                    </span>
                  )}

                  {effectivePlaybackMode !== 'off' && (
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full font-medium ${
                        playerNightMode
                          ? 'bg-indigo-500/20 text-indigo-200'
                          : 'bg-violet-500/15 text-violet-700 dark:text-violet-300'
                      }`}
                    >
                      <PlaybackModeIcon mode={effectivePlaybackMode} className="w-3.5 h-3.5" />
                      {activeModeMeta.label}
                    </span>
                  )}

                  {hasSleepTimer && sleepTimerRemainingSeconds !== null && (
                    <span
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-medium ${
                        playerNightMode
                          ? 'bg-indigo-500/25 text-indigo-200 border border-indigo-400/30'
                          : 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-200 border border-indigo-500/25'
                      }`}
                    >
                      <Timer className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {stopClockLabel ? `Stops at ${stopClockLabel} • ` : ''}
                        {formatCountdown(sleepTimerRemainingSeconds)}
                      </span>
                    </span>
                  )}
                </div>

                {pauseReasonLabel && (
                  <p
                    className={`mt-2 text-xs font-medium ${
                      playerNightMode
                        ? 'text-amber-300'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {pauseReasonLabel}
                  </p>
                )}

                {/* Playback Error Recovery Banner */}
                {errorMsg && (
                  <div
                    role="alert"
                    className={`mt-3 rounded-2xl border p-3 text-left text-xs space-y-2 ${
                      playerNightMode
                        ? 'border-rose-500/40 bg-rose-950/60 text-rose-200'
                        : 'border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 text-rose-800 dark:text-rose-200'
                    }`}
                  >
                    <p className="font-medium">{errorMsg}</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={retryPlayback}
                        className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl bg-rose-600 text-white font-semibold shadow-sm"
                      >
                        <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Retry</span>
                      </button>

                      {isDownloaded && (
                        <button
                          type="button"
                          onClick={retryPlayback}
                          className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl font-semibold border ${
                            playerNightMode
                              ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-200'
                              : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                          }`}
                        >
                          <Play className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Play downloaded copy</span>
                        </button>
                      )}

                      {showSignInRecovery && (
                        <button
                          type="button"
                          onClick={() => void handleSignInAndRetry()}
                          disabled={isSigningIn}
                          className={`inline-flex items-center gap-1.5 min-h-[44px] px-3 py-2 rounded-xl font-semibold border ${
                            playerNightMode
                              ? 'border-slate-600 bg-slate-800 text-slate-100'
                              : 'border-stone-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-stone-800 dark:text-slate-100'
                          }`}
                        >
                          {isSigningIn ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                          )}
                          <span>Sign in</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {/* Download Error Banner */}
                {effectiveDownloadError && (
                  <div
                    role="alert"
                    className={`mt-2 rounded-2xl border p-2.5 text-left text-xs flex flex-wrap items-center justify-between gap-2 ${
                      playerNightMode
                        ? 'border-amber-500/40 bg-amber-950/50 text-amber-200'
                        : 'border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200'
                    }`}
                  >
                    <span className="min-w-0 flex-1">{effectiveDownloadError}</span>
                    <button
                      type="button"
                      onClick={() => void handleDownloadToggle()}
                      className="inline-flex items-center gap-1 min-h-[44px] px-3 py-1.5 rounded-xl bg-amber-600 text-white font-semibold shrink-0"
                    >
                      <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Vethathiri-ONLY Timestamp Bookmarks */}
              {isVethathiri && (
                <div
                  className={`mt-4 w-full rounded-2xl border p-3.5 text-left space-y-3 ${
                    playerNightMode
                      ? 'bg-slate-900/80 border-slate-700 text-slate-100'
                      : 'bg-white/85 dark:bg-slate-900/70 border-stone-200 dark:border-slate-700 text-brand-slate dark:text-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bookmark
                        className="w-4 h-4 text-amber-500"
                        aria-hidden="true"
                      />
                      <h3 className="text-xs font-bold uppercase tracking-wider">
                        Timestamp Bookmarks
                      </h3>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        playerNightMode
                          ? 'text-slate-300'
                          : 'text-stone-500 dark:text-slate-400'
                      }`}
                    >
                      {sortedBookmarks.length}
                    </span>
                  </div>

                  {onAddBookmark && (
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="text"
                        value={bookmarkLabelInput}
                        onChange={(e) => setBookmarkLabelInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddBookmark();
                          }
                        }}
                        placeholder="Optional label (e.g. Start of practice)"
                        aria-label="Bookmark label"
                        className={`flex-1 min-w-[160px] min-h-[44px] px-3 py-2 rounded-xl text-xs border outline-none ${
                          playerNightMode
                            ? 'bg-slate-800 border-slate-700 text-slate-100 placeholder:text-slate-400 focus:border-indigo-400'
                            : 'bg-stone-50 dark:bg-slate-800 border-stone-300 dark:border-slate-700 text-stone-900 dark:text-slate-100 placeholder:text-stone-400 focus:border-amber-500'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={handleAddBookmark}
                        className="inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold text-white shadow-sm shrink-0"
                        style={{
                          backgroundColor: playerNightMode
                            ? '#6366F1'
                            : item.colorPalette.primary,
                        }}
                      >
                        <BookmarkPlus className="w-4 h-4" aria-hidden="true" />
                        <span>Bookmark {formatTime(currentTime)}</span>
                      </button>
                    </div>
                  )}

                  {sortedBookmarks.length > 0 ? (
                    <ul className="space-y-2">
                      {sortedBookmarks.map((bm) => (
                        <li
                          key={bm.id}
                          className={`rounded-xl border p-2 flex flex-wrap items-center gap-2 ${
                            playerNightMode
                              ? 'bg-slate-800/70 border-slate-700'
                              : 'bg-stone-50/90 dark:bg-slate-800/70 border-stone-200 dark:border-slate-700'
                          }`}
                        >
                          {editingBookmarkId === bm.id ? (
                            <>
                              <input
                                type="text"
                                value={editingBookmarkLabel}
                                onChange={(e) => setEditingBookmarkLabel(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter') {
                                    e.preventDefault();
                                    handleSaveBookmarkEdit(bm.id);
                                  }
                                }}
                                aria-label="Edit bookmark label"
                                className={`flex-1 min-w-[140px] min-h-[44px] px-2.5 py-1.5 rounded-lg text-xs border outline-none ${
                                  playerNightMode
                                    ? 'bg-slate-900 border-slate-600 text-slate-100'
                                    : 'bg-white dark:bg-slate-900 border-stone-300 dark:border-slate-600 text-stone-900 dark:text-slate-100'
                                }`}
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveBookmarkEdit(bm.id)}
                                aria-label="Save bookmark label"
                                className="min-w-[44px] min-h-[44px] px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center justify-center"
                              >
                                <Check className="w-4 h-4" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingBookmarkId(null);
                                  setEditingBookmarkLabel('');
                                }}
                                aria-label="Cancel editing bookmark"
                                className={`min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center ${
                                  playerNightMode
                                    ? 'bg-slate-700 text-slate-200'
                                    : 'bg-stone-200 dark:bg-slate-700 text-stone-700 dark:text-slate-200'
                                }`}
                              >
                                <X className="w-4 h-4" aria-hidden="true" />
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => seekToPosition(bm.positionSeconds, true)}
                                className="flex-1 min-w-0 min-h-[44px] px-2 py-1 rounded-lg flex items-center gap-2 text-left hover:bg-black/5 dark:hover:bg-white/5"
                              >
                                <span
                                  className={`px-2 py-0.5 rounded-md text-xs font-bold tabular-nums shrink-0 ${
                                    playerNightMode
                                      ? 'bg-indigo-500/25 text-indigo-200'
                                      : 'bg-amber-500/15 text-amber-800 dark:text-amber-300'
                                  }`}
                                >
                                  {formatTime(bm.positionSeconds)}
                                </span>
                                <span className="text-xs font-medium truncate">
                                  {bm.label}
                                </span>
                              </button>

                              {onUpdateBookmark && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingBookmarkId(bm.id);
                                    setEditingBookmarkLabel(bm.label);
                                  }}
                                  aria-label={`Edit label for ${bm.label}`}
                                  className={`min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center ${
                                    playerNightMode
                                      ? 'text-slate-300 hover:bg-slate-700'
                                      : 'text-stone-600 dark:text-slate-300 hover:bg-stone-200/70 dark:hover:bg-slate-700'
                                  }`}
                                >
                                  <Pencil className="w-4 h-4" aria-hidden="true" />
                                </button>
                              )}

                              {onDeleteBookmark && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteBookmark(track.id, bm.id)}
                                  aria-label={`Delete bookmark ${bm.label}`}
                                  className={`min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center ${
                                    playerNightMode
                                      ? 'text-rose-300 hover:bg-rose-950/60'
                                      : 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50'
                                  }`}
                                >
                                  <Trash2 className="w-4 h-4" aria-hidden="true" />
                                </button>
                              )}
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p
                      className={`text-xs ${
                        playerNightMode
                          ? 'text-slate-400'
                          : 'text-stone-500 dark:text-slate-400'
                      }`}
                    >
                      Save timestamps for key segments to jump right back to them later.
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Controls */}
          <div className="w-full max-w-lg mx-auto space-y-3 shrink-0">
            {/* Timeline */}
            <div className="relative flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  value={Math.min(currentTime, duration || 100)}
                  aria-label="Seek timeline"
                  onChange={(e) => seekToPosition(Number(e.target.value), false)}
                  className="w-full meditation-slider"
                  style={{
                    background: `linear-gradient(to right, ${
                      playerNightMode ? '#818CF8' : item.colorPalette.primary
                    } ${progressPercent}%, ${
                      playerNightMode ? '#334155' : '#D6D3D1'
                    } ${progressPercent}%)`,
                    borderRadius: '9999px',
                    height: '6px',
                  }}
                />
                <div
                  className={`flex justify-between text-xs mt-1.5 font-medium tabular-nums ${
                    playerNightMode
                      ? 'text-slate-300'
                      : 'text-stone-600 dark:text-slate-300'
                  }`}
                >
                  <span>{formatTime(currentTime)}</span>
                  <span>{formatTime(duration)}</span>
                </div>
              </div>
              {volumeControl}
            </div>

            {/* Transport Buttons */}
            {isVideo ? (
              <div className="flex flex-wrap items-center justify-center gap-2 sm:gap-3">
                {prevTrack && (
                  <button
                    type="button"
                    onClick={() => onSelectTrack(prevTrack, item)}
                    aria-label="Previous video"
                    className="min-w-[44px] min-h-[44px] p-2.5 rounded-2xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors flex items-center justify-center"
                  >
                    <SkipBack className="w-5 h-5" aria-hidden="true" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (hasEnded && !isPlaying) {
                      handleReplay();
                    } else {
                      togglePlayPause();
                    }
                  }}
                  disabled={isLoading}
                  aria-label={
                    isPlaying ? 'Pause' : hasEnded ? 'Replay' : 'Continue'
                  }
                  className="min-h-[44px] px-5 py-2.5 rounded-full flex items-center justify-center gap-2 text-white text-sm font-semibold shadow-lg transition-opacity disabled:opacity-60"
                  style={{
                    backgroundColor: playerNightMode ? '#6366F1' : item.colorPalette.primary,
                  }}
                >
                  {isLoading ? (
                    <>
                      <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
                      <span>Loading...</span>
                    </>
                  ) : isPlaying ? (
                    <>
                      <Pause className="w-5 h-5 fill-current" aria-hidden="true" />
                      <span>Pause</span>
                    </>
                  ) : hasEnded ? (
                    <>
                      <RotateCcw className="w-5 h-5" aria-hidden="true" />
                      <span>Replay</span>
                    </>
                  ) : (
                    <>
                      <Play className="w-5 h-5 fill-current" aria-hidden="true" />
                      <span>Continue</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleReplay}
                  disabled={isLoading}
                  aria-label="Replay video from beginning"
                  className={`min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-semibold border flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 ${
                    playerNightMode
                      ? 'border-slate-700 bg-slate-800/80 text-slate-100 hover:bg-slate-800'
                      : 'border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-stone-800 dark:text-slate-100 hover:bg-stone-50'
                  }`}
                >
                  <RotateCcw className="w-4 h-4" aria-hidden="true" />
                  <span>Replay</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleToggleFullscreen()}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                  aria-pressed={isFullscreen}
                  className={`min-w-[44px] min-h-[44px] p-2.5 rounded-2xl border flex items-center justify-center transition-colors ${
                    playerNightMode
                      ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                      : 'border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-stone-700 dark:text-slate-200 hover:bg-stone-50'
                  }`}
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-5 h-5" aria-hidden="true" />
                  ) : (
                    <Maximize2 className="w-5 h-5" aria-hidden="true" />
                  )}
                </button>

                {nextTrack && (
                  <button
                    type="button"
                    onClick={() => onSelectTrack(nextTrack, item)}
                    aria-label="Next video"
                    className="min-w-[44px] min-h-[44px] p-2.5 rounded-2xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors flex items-center justify-center"
                  >
                    <SkipForward className="w-5 h-5" aria-hidden="true" />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center justify-center gap-3 sm:gap-5">
                <button
                  type="button"
                  disabled={!prevTrack}
                  onClick={() => prevTrack && onSelectTrack(prevTrack, item)}
                  aria-label="Previous track"
                  className="min-w-[44px] min-h-[44px] p-2.5 rounded-2xl disabled:opacity-30 hover:bg-black/5 dark:hover:bg-white/10 transition-colors flex items-center justify-center"
                >
                  <SkipBack className="w-5 h-5" aria-hidden="true" />
                </button>

                <button
                  type="button"
                  onClick={() => seekBy(-15)}
                  aria-label="Skip back 15 seconds"
                  className="min-w-[44px] min-h-[44px] p-2 rounded-2xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors flex flex-col items-center justify-center"
                >
                  <RotateCcw className="w-5 h-5" aria-hidden="true" />
                  <span className="text-[10px] font-semibold mt-0.5">15s</span>
                </button>

                <button
                  type="button"
                  onClick={togglePlayPause}
                  disabled={isLoading}
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  className="w-16 h-16 rounded-full flex items-center justify-center text-white shadow-lg transition-opacity"
                  style={{
                    backgroundColor: playerNightMode ? '#6366F1' : item.colorPalette.primary,
                  }}
                >
                  {isLoading ? (
                    <Loader2 className="w-7 h-7 animate-spin" aria-hidden="true" />
                  ) : isPlaying ? (
                    <Pause className="w-7 h-7 fill-current" aria-hidden="true" />
                  ) : (
                    <Play className="w-7 h-7 fill-current ml-1" aria-hidden="true" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => seekBy(15)}
                  aria-label="Skip forward 15 seconds"
                  className="min-w-[44px] min-h-[44px] p-2 rounded-2xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors flex flex-col items-center justify-center"
                >
                  <RotateCw className="w-5 h-5" aria-hidden="true" />
                  <span className="text-[10px] font-semibold mt-0.5">15s</span>
                </button>

                <button
                  type="button"
                  disabled={!nextTrack}
                  onClick={() => nextTrack && onSelectTrack(nextTrack, item)}
                  aria-label="Next track"
                  className="min-w-[44px] min-h-[44px] p-2.5 rounded-2xl disabled:opacity-30 hover:bg-black/5 dark:hover:bg-white/10 transition-colors flex items-center justify-center"
                >
                  <SkipForward className="w-5 h-5" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Vethathiri-only Background Ambient Mixer */}
            {isVethathiri && !isVideo && (
              <div
                data-vethathiri-ambient-bar="true"
                className={`rounded-2xl border p-2.5 space-y-2.5 ${
                  playerNightMode
                    ? 'bg-slate-900/85 border-slate-700 text-slate-100'
                    : 'bg-white/85 dark:bg-slate-900/75 border-stone-200 dark:border-slate-700 text-brand-slate dark:text-slate-100'
                }`}
              >
                {(() => {
                  const downloadedAmbient = AMBIENT_SOUNDS.filter(
                    (s) => offlineMap[s.id]?.status === 'downloaded',
                  );
                  const hiddenSet = new Set(ambientPrefs?.vethathiriHiddenIds ?? []);
                  const activeSet = new Set(ambientPrefs?.vethathiriActiveIds ?? []);
                  const visibleAmbient = downloadedAmbient.filter(
                    (s) => !hiddenSet.has(s.id),
                  );

                  if (downloadedAmbient.length === 0) {
                    return (
                      <p className="text-[11px] text-center text-stone-500 dark:text-slate-400 py-1">
                        Download sounds in the Ambient tab to layer background audio here.
                      </p>
                    );
                  }

                  return (
                    <>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5 flex-1">
                          {visibleAmbient.length === 0 ? (
                            <span className="text-[11px] text-stone-500 dark:text-slate-400 px-1">
                              All ambient icons hidden — open Settings to show.
                            </span>
                          ) : (
                            visibleAmbient.map((sound) => {
                              const isOn = activeSet.has(sound.id);
                              return (
                                <button
                                  key={sound.id}
                                  type="button"
                                  onClick={() => {
                                    if (!onUpdateAmbientPrefs || !ambientPrefs) return;
                                    const nextIds = isOn
                                      ? ambientPrefs.vethathiriActiveIds.filter(
                                          (id) => id !== sound.id,
                                        )
                                      : [...ambientPrefs.vethathiriActiveIds, sound.id];
                                    onUpdateAmbientPrefs({
                                      vethathiriActiveIds: nextIds,
                                    });
                                  }}
                                  aria-pressed={isOn}
                                  aria-label={`${isOn ? 'Mute' : 'Enable'} ${sound.title} background`}
                                  title={sound.title}
                                  className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold border transition-all ${
                                    isOn
                                      ? playerNightMode
                                        ? 'bg-indigo-500/30 border-indigo-400 text-indigo-100 shadow-sm'
                                        : 'bg-brand-orange text-white border-brand-orange shadow-sm'
                                      : playerNightMode
                                        ? 'bg-slate-800/80 border-slate-700 text-slate-300 hover:bg-slate-800'
                                        : 'bg-stone-100 dark:bg-slate-800 border-stone-200 dark:border-slate-700 text-stone-600 dark:text-slate-300 hover:bg-stone-200/70'
                                  }`}
                                >
                                  <AmbientIcon kind={sound.icon} className="w-4 h-4 shrink-0" />
                                </button>
                              );
                            })
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setShowAmbientSettings((v) => !v)}
                          aria-expanded={showAmbientSettings}
                          aria-label="Ambient sound settings"
                          title="Ambient volume & visibility settings"
                          className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl border flex items-center justify-center transition-colors shrink-0 ${
                            showAmbientSettings
                              ? playerNightMode
                                ? 'bg-indigo-500/25 border-indigo-400 text-indigo-200'
                                : 'bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300'
                              : playerNightMode
                                ? 'bg-slate-800 border-slate-700 text-slate-300'
                                : 'bg-stone-100 dark:bg-slate-800 border-stone-200 dark:border-slate-700 text-stone-600 dark:text-slate-300'
                          }`}
                        >
                          <SlidersHorizontal className="w-4 h-4" />
                        </button>
                      </div>

                      {showAmbientSettings && ambientPrefs && onUpdateAmbientPrefs && (
                        <div className="pt-2 border-t border-stone-200/80 dark:border-slate-700/80 space-y-2.5">
                          {downloadedAmbient.map((sound) => {
                            const vol =
                              ambientPrefs.volumes[sound.id] ?? sound.defaultVolume;
                            const isHidden = hiddenSet.has(sound.id);
                            return (
                              <div
                                key={sound.id}
                                className="flex items-center gap-2 text-xs"
                              >
                                <AmbientIcon
                                  kind={sound.icon}
                                  className="w-4 h-4 shrink-0 text-amber-600 dark:text-amber-300"
                                />
                                <span className="w-24 truncate font-medium">
                                  {sound.title}
                                </span>
                                <Volume2 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                                <input
                                  type="range"
                                  min={0}
                                  max={100}
                                  value={vol}
                                  onChange={(e) =>
                                    onUpdateAmbientPrefs({
                                      volumes: {
                                        ...ambientPrefs.volumes,
                                        [sound.id]: Number(e.target.value),
                                      },
                                    })
                                  }
                                  aria-label={`${sound.title} background volume`}
                                  className="flex-1 accent-brand-orange h-1.5 cursor-pointer"
                                />
                                <span className="w-8 text-right tabular-nums text-[11px] opacity-75">
                                  {vol}%
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    const nextHidden = isHidden
                                      ? ambientPrefs.vethathiriHiddenIds.filter(
                                          (id) => id !== sound.id,
                                        )
                                      : [...ambientPrefs.vethathiriHiddenIds, sound.id];
                                    const nextActive = !isHidden
                                      ? ambientPrefs.vethathiriActiveIds.filter(
                                          (id) => id !== sound.id,
                                        )
                                      : ambientPrefs.vethathiriActiveIds;
                                    onUpdateAmbientPrefs({
                                      vethathiriHiddenIds: nextHidden,
                                      vethathiriActiveIds: nextActive,
                                    });
                                  }}
                                  aria-label={
                                    isHidden
                                      ? `Show ${sound.title} in Vethathiri`
                                      : `Hide ${sound.title} in Vethathiri`
                                  }
                                  title={isHidden ? 'Show icon' : 'Hide icon'}
                                  className="p-1.5 rounded-lg hover:bg-stone-200/70 dark:hover:bg-slate-800 text-stone-500 dark:text-slate-300"
                                >
                                  {isHidden ? (
                                    <EyeOff className="w-4 h-4 opacity-50" />
                                  ) : (
                                    <Eye className="w-4 h-4" />
                                  )}
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            )}

            {/* Playback Mode Selector (excludes Repeat queue for Vethathiri) */}
            <div
              role="group"
              aria-label="Playback mode"
              className={`grid ${isVethathiri ? 'grid-cols-3' : 'grid-cols-4'} gap-1 p-1 rounded-2xl border ${
                playerNightMode
                  ? 'bg-slate-900/90 border-slate-700'
                  : 'bg-white/80 dark:bg-slate-900/70 border-stone-200 dark:border-slate-700'
              }`}
            >
              {visiblePlaybackModes.map((opt) => {
                const selected = effectivePlaybackMode === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    onClick={() => onChangePlaybackMode(opt.mode)}
                    aria-pressed={selected}
                    aria-label={opt.label}
                    title={opt.label}
                    className={`min-h-[44px] px-2 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1 transition-colors ${
                      selected
                        ? playerNightMode
                          ? 'bg-indigo-500 text-white shadow-sm'
                          : 'bg-brand-orange text-white shadow-sm'
                        : playerNightMode
                          ? 'text-slate-300 hover:bg-slate-800'
                          : 'text-stone-700 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <PlaybackModeIcon mode={opt.mode} className="w-4 h-4 shrink-0" />
                    {!isVethathiri && <span className="truncate">{opt.label}</span>}
                  </button>
                );
              })}
            </div>

            {/* Sleep Timer Quick Picker (when opened) */}
            {showSleepPicker && onSetSleepTimer && (
              <div
                className={`flex flex-wrap items-center justify-between gap-1.5 p-2 rounded-2xl border ${
                  playerNightMode
                    ? 'bg-slate-900/90 border-slate-700'
                    : 'bg-white/85 dark:bg-slate-900/75 border-stone-200 dark:border-slate-700'
                }`}
              >
                {SLEEP_TIMER_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      if (preset.minutes === null) {
                        onClearSleepTimer();
                      } else {
                        onSetSleepTimer(preset.minutes);
                      }
                      setShowSleepPicker(false);
                    }}
                    className={`flex-1 min-w-[52px] min-h-[44px] px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      preset.minutes === null && !hasSleepTimer
                        ? playerNightMode
                          ? 'bg-slate-700 text-white'
                          : 'bg-stone-200 dark:bg-slate-700 text-stone-900 dark:text-white'
                        : playerNightMode
                          ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                          : 'bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-200 hover:bg-stone-200'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}

            {/* Vethathiri Playback Speed Quick Picker */}
            {isVethathiri && showSpeedPicker && (
              <div
                className={`flex flex-wrap items-center justify-between gap-1.5 p-2 rounded-2xl border ${
                  playerNightMode
                    ? 'bg-slate-900/90 border-slate-700'
                    : 'bg-white/85 dark:bg-slate-900/75 border-stone-200 dark:border-slate-700'
                }`}
              >
                {[1, 1.25, 1.5, 1.75, 2, 2.5, 3].map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    onClick={() => {
                      setPlaybackSpeed(rate);
                      setShowSpeedPicker(false);
                    }}
                    className={`flex-1 min-w-[48px] min-h-[44px] px-2 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                      playbackSpeed === rate
                        ? playerNightMode
                          ? 'bg-indigo-500 text-white'
                          : 'bg-brand-orange text-white'
                        : playerNightMode
                          ? 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                          : 'bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-200 hover:bg-stone-200'
                    }`}
                  >
                    {rate}×
                  </button>
                ))}
              </div>
            )}

            {/* Bottom Actions: Floating icon pills for Vethathiri, labelled pills for general */}
            <div
              className={`flex flex-wrap items-center ${
                isVethathiri ? 'justify-center gap-3' : 'gap-2'
              } pt-1`}
            >
              <button
                type="button"
                onClick={handleStartFromBeginning}
                aria-label="Start from beginning"
                title="Start from beginning"
                className={`flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] py-2 px-3 rounded-full text-xs font-semibold border shadow-sm transition-transform active:scale-95 ${
                  playerNightMode
                    ? 'border-slate-700 bg-slate-800/80 text-slate-100 hover:bg-slate-800'
                    : 'border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-stone-800 dark:text-slate-100 hover:bg-stone-50'
                }`}
              >
                <RotateCcw className="w-4 h-4" aria-hidden="true" />
              </button>

              {isVethathiri && (
                <button
                  type="button"
                  onClick={() => setShowSpeedPicker((prev) => !prev)}
                  aria-expanded={showSpeedPicker}
                  aria-label={`Playback speed ${playbackSpeed}x`}
                  title={`Playback speed (${playbackSpeed}×)`}
                  className={`flex items-center justify-center gap-1 min-w-[44px] min-h-[44px] py-2 px-3 rounded-full text-xs font-semibold border shadow-sm transition-transform active:scale-95 ${
                    playbackSpeed !== 1
                      ? playerNightMode
                        ? 'border-indigo-400/50 bg-indigo-500/20 text-indigo-200'
                        : 'border-brand-orange/50 bg-brand-orange/15 text-brand-orange'
                      : playerNightMode
                        ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                        : 'border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-stone-800 dark:text-slate-100 hover:bg-stone-50'
                  }`}
                >
                  <Gauge className="w-4 h-4" aria-hidden="true" />
                  <span>{playbackSpeed}×</span>
                </button>
              )}

              {(onSetSleepTimer || hasSleepTimer) && (
                <button
                  type="button"
                  onClick={() => {
                    if (onSetSleepTimer) {
                      setShowSleepPicker((prev) => !prev);
                    } else if (hasSleepTimer) {
                      onClearSleepTimer();
                    }
                  }}
                  aria-expanded={onSetSleepTimer ? showSleepPicker : undefined}
                  aria-label={
                    hasSleepTimer && sleepTimerRemainingSeconds !== null
                      ? `Sleep timer: ${formatCountdown(sleepTimerRemainingSeconds)} remaining`
                      : 'Set sleep timer'
                  }
                  title="Sleep Timer"
                  className={`flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] py-2 px-3.5 ${
                    isVethathiri ? 'rounded-full' : 'rounded-2xl'
                  } text-xs font-semibold border shadow-sm transition-colors ${
                    hasSleepTimer
                      ? playerNightMode
                        ? 'border-indigo-400/50 bg-indigo-500/20 text-indigo-200'
                        : 'border-indigo-500/40 bg-indigo-500/15 text-indigo-700 dark:text-indigo-200'
                      : playerNightMode
                        ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                        : 'border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-stone-800 dark:text-slate-100 hover:bg-stone-50'
                  }`}
                >
                  <Timer className="w-4 h-4" aria-hidden="true" />
                  {(!isVethathiri || (hasSleepTimer && sleepTimerRemainingSeconds !== null)) && (
                    <span>
                      {hasSleepTimer && sleepTimerRemainingSeconds !== null
                        ? formatCountdown(sleepTimerRemainingSeconds)
                        : 'Sleep Timer'}
                    </span>
                  )}
                </button>
              )}

              {!isVethathiri && (
                <button
                  type="button"
                  onClick={() => {
                    const sessionId =
                      playSessionIdRef.current || createPlaySessionId(track.id);
                    playSessionIdRef.current = sessionId;
                    autoCompletedSessionRef.current = sessionId;
                    setCompletedThisPlaythrough(true);
                    onMarkComplete(
                      track.id,
                      item.id,
                      duration || track.durationSeconds || 300,
                      sessionId,
                    );
                  }}
                  disabled={completedThisPlaythrough}
                  className={`flex-1 min-w-[130px] flex items-center justify-center gap-1.5 min-h-[44px] py-2 px-3.5 rounded-2xl text-xs font-semibold border transition-colors ${
                    completedThisPlaythrough
                      ? playerNightMode
                        ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                        : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : playerNightMode
                        ? 'border-slate-700 bg-slate-800/80 text-slate-100 hover:bg-slate-800'
                        : 'border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-stone-800 dark:text-slate-100 hover:bg-stone-50'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>
                    {completedThisPlaythrough ? 'Completed Session' : 'Mark Complete'}
                  </span>
                </button>
              )}

              {!playback.localObjectUrl && (
                <button
                  type="button"
                  onClick={() => void handleDownloadToggle()}
                  disabled={isOfflineSaving}
                  aria-label={
                    isDownloaded
                      ? 'Saved Offline'
                      : offlineStatus === 'error'
                        ? 'Retry Save'
                        : 'Save Offline'
                  }
                  title={isDownloaded ? 'Saved Offline' : 'Save Offline'}
                  className={`${
                    isVethathiri ? 'min-w-[44px] rounded-full px-3.5' : 'flex-1 min-w-[130px] rounded-2xl px-3.5'
                  } flex items-center justify-center gap-1.5 min-h-[44px] py-2 text-xs font-semibold border shadow-sm transition-colors ${
                    isDownloaded
                      ? playerNightMode
                        ? 'border-emerald-400/40 bg-emerald-500/20 text-emerald-300'
                        : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : offlineStatus === 'error'
                        ? playerNightMode
                          ? 'border-amber-400/40 bg-amber-500/20 text-amber-200'
                          : 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-200'
                        : playerNightMode
                          ? 'border-slate-700 bg-slate-800/80 text-slate-100 hover:bg-slate-800'
                          : 'border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 text-stone-800 dark:text-slate-100 hover:bg-stone-50'
                  }`}
                >
                  {isOfflineSaving ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : isDownloaded ? (
                    <Check className="w-4 h-4" aria-hidden="true" />
                  ) : offlineStatus === 'error' ? (
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Download className="w-4 h-4" aria-hidden="true" />
                  )}
                  {!isVethathiri && (
                    <span>
                      {isOfflineSaving
                        ? offlineProgressPercent !== undefined
                          ? `Saving ${offlineProgressPercent}%`
                          : 'Saving...'
                        : isDownloaded
                          ? 'Saved Offline'
                          : offlineStatus === 'error'
                            ? 'Retry Save'
                            : 'Save Offline'}
                    </span>
                  )}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
