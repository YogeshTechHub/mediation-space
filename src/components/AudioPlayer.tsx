import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Loader2,
  Moon,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  RotateCw,
  SkipBack,
  SkipForward,
  Sun,
  Timer,
  UserCheck,
  X,
} from 'lucide-react';
import type { CatalogItem, CatalogTrack, OfflineTrackRecord } from '../types/catalog';
import {
  clearMediaSession,
  resolveTrackAudioUrl,
  updateMediaSession,
} from '../services/driveAudio';
import { formatTime, getTrackDisplayTitle, isVideoTrack } from '../data/catalog';
import { BreathingOrb } from './BreathingOrb';

export interface PlayTrackOptions {
  loop?: boolean;
  nightMode?: boolean;
}

export interface ActivePlayback {
  track: CatalogTrack;
  item: CatalogItem;
  localObjectUrl?: string;
  localUrls?: Record<string, string>;
  nightMode?: boolean;
}

interface AudioPlayerProps {
  playback: ActivePlayback | null;
  driveAccessToken: string | null;
  completedTrackIds: string[];
  offlineMap: Record<string, OfflineTrackRecord>;
  resumeSeconds?: number;
  defaultNightMode: boolean;
  reducedMotion: boolean;
  sleepTimerMinutes: number | null;
  autoPlayNext: boolean;
  onToggleAutoPlayNext: () => void;
  isLooping: boolean;
  onToggleLoop: () => void;
  isExpanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  onClose: () => void;
  onSelectTrack: (track: CatalogTrack, item: CatalogItem) => void;
  onMarkComplete: (trackId: string, packId: string, durationSeconds: number) => void;
  onSaveResume: (trackId: string, packId: string, positionSeconds: number, durationSeconds: number) => void;
  onDownloadTrack: (track: CatalogTrack) => Promise<void>;
  onRemoveTrackOffline: (trackId: string) => Promise<void>;
  onClearSleepTimer: () => void;
}

export function AudioPlayer({
  playback,
  driveAccessToken,
  completedTrackIds,
  offlineMap,
  resumeSeconds = 0,
  defaultNightMode,
  reducedMotion,
  sleepTimerMinutes,
  isLooping,
  onToggleLoop,
  autoPlayNext,
  onToggleAutoPlayNext,
  isExpanded: controlledExpanded,
  onExpandedChange,
  onClose,
  onSelectTrack,
  onMarkComplete,
  onSaveResume,
  onDownloadTrack,
  onRemoveTrackOffline,
  onClearSleepTimer,
}: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const revokeRef = useRef<(() => void) | undefined>(undefined);
  const autoCompletedRef = useRef<string | null>(null);
  const lastResumeSavedRef = useRef<number>(0);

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
  const [sourceType, setSourceType] = useState<'offline' | 'oauth' | 'public' | 'local'>('public');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isDownloading, setIsDownloading] = useState(false);

  const track = playback?.track ?? null;
  const item = playback?.item ?? null;
  const isVideo = track ? isVideoTrack(track) : false;

  const trackIndex =
    track && item ? item.tracks.findIndex((t) => t.id === track.id) : -1;
  const prevTrack =
    item && trackIndex > 0 ? item.tracks[trackIndex - 1] : null;
  const nextTrack =
    item && trackIndex >= 0 && trackIndex < item.tracks.length - 1
      ? item.tracks[trackIndex + 1]
      : null;

  const repeatOne = isLooping && (!autoPlayNext || item?.tracks.length === 1);
  const isCompleted = track ? completedTrackIds.includes(track.id) : false;
  const isDownloaded = track ? offlineMap[track.id]?.status === 'downloaded' : false;

  useEffect(() => {
    setPlayerNightMode(
      Boolean(playback?.nightMode) || defaultNightMode || item?.section === 'sleep',
    );
  }, [playback?.nightMode, defaultNightMode, item?.section]);

  const getActiveMediaElement = useCallback((): HTMLMediaElement | null => {
    return isVideo ? videoRef.current : audioRef.current;
  }, [isVideo]);

  useEffect(() => {
    const el = getActiveMediaElement();
    if (el) {
      el.loop = repeatOne;
    }
  }, [repeatOne, mediaUrl, getActiveMediaElement]);

  // Resolve URL whenever track changes
  useEffect(() => {
    if (!playback || !track || !item) {
      setMediaUrl(null);
      setIsPlaying(false);
      clearMediaSession();
      return;
    }

    let cancelled = false;
    autoCompletedRef.current = null;
    lastResumeSavedRef.current = 0;
    setErrorMsg(null);
    setCurrentTime(0);
    setDuration(track.durationSeconds ?? 0);

    if (revokeRef.current) {
      revokeRef.current();
      revokeRef.current = undefined;
    }

    if (playback.localObjectUrl) {
      setMediaUrl(playback.localObjectUrl);
      setSourceType('local');
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    void resolveTrackAudioUrl(track, driveAccessToken)
      .then((resolved) => {
        if (cancelled) {
          resolved.revoke?.();
          return;
        }
        revokeRef.current = resolved.revoke;
        setMediaUrl(resolved.url);
        setSourceType(resolved.source);
        setIsLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setIsLoading(false);
        setErrorMsg(
          err instanceof Error ? err.message : 'Unable to load audio stream.',
        );
      });

    return () => {
      cancelled = true;
      if (revokeRef.current) {
        revokeRef.current();
        revokeRef.current = undefined;
      }
    };
  }, [playback, track, item, driveAccessToken]);

  // Auto-play when mediaUrl is ready
  useEffect(() => {
    const el = getActiveMediaElement();
    if (!el || !mediaUrl || !track) return;

    const handleLoadedMetadata = () => {
      const dur = Number.isFinite(el.duration) ? el.duration : 0;
      setDuration(dur);
      if (resumeSeconds > 5 && dur > 0 && resumeSeconds < dur * 0.9) {
        el.currentTime = resumeSeconds;
        setCurrentTime(resumeSeconds);
      }
      void el.play().catch(() => {
        setIsPlaying(false);
      });
    };

    el.addEventListener('loadedmetadata', handleLoadedMetadata);
    return () => {
      el.removeEventListener('loadedmetadata', handleLoadedMetadata);
    };
  }, [mediaUrl, track, getActiveMediaElement, resumeSeconds]);

  const togglePlayPause = useCallback(() => {
    const el = getActiveMediaElement();
    if (!el) return;
    if (el.paused) {
      void el.play().catch(() => setIsPlaying(false));
    } else {
      el.pause();
    }
  }, [getActiveMediaElement]);

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      const el = getActiveMediaElement();
      if (!el) return;
      const maxDur = Number.isFinite(el.duration) ? el.duration : duration;
      const next = Math.max(0, Math.min(maxDur || 0, el.currentTime + deltaSeconds));
      el.currentTime = next;
      setCurrentTime(next);
    },
    [getActiveMediaElement, duration],
  );

  // Sync MediaSession controls for lock screen
  useEffect(() => {
    if (!track || !item || isVideo) return;

    updateMediaSession(
      {
        title: getTrackDisplayTitle(track),
        artist: item.title,
        album: `Mediation Space • ${item.category}`,
      },
      {
        onPlay: () => {
          void audioRef.current?.play();
        },
        onPause: () => {
          audioRef.current?.pause();
        },
        onSeekBackward: (details) => seekBy(-(details.seekOffset ?? 15)),
        onSeekForward: (details) => seekBy(details.seekOffset ?? 15),
        onPreviousTrack: prevTrack ? () => onSelectTrack(prevTrack, item) : undefined,
        onNextTrack: nextTrack ? () => onSelectTrack(nextTrack, item) : undefined,
        onStop: () => {
          audioRef.current?.pause();
          onClose();
        },
      },
      isPlaying ? 'playing' : 'paused',
    );
  }, [
    track,
    item,
    isVideo,
    isPlaying,
    prevTrack,
    nextTrack,
    seekBy,
    onSelectTrack,
    onClose,
  ]);

  // Sleep timer countdown
  useEffect(() => {
    if (!sleepTimerMinutes || sleepTimerMinutes <= 0 || !isPlaying) return;
    const timeoutId = window.setTimeout(() => {
      const el = getActiveMediaElement();
      el?.pause();
      setIsPlaying(false);
      onClearSleepTimer();
    }, sleepTimerMinutes * 60 * 1000);
    return () => window.clearTimeout(timeoutId);
  }, [sleepTimerMinutes, isPlaying, getActiveMediaElement, onClearSleepTimer]);

  if (!playback || !track || !item) {
    return null;
  }

  const handleTimeUpdate = (el: HTMLMediaElement) => {
    const pos = el.currentTime;
    const dur = Number.isFinite(el.duration) ? el.duration : duration;
    setCurrentTime(pos);
    if (dur > 0 && dur !== duration) {
      setDuration(dur);
    }

    // Save resume position every 10 seconds
    if (dur > 0 && Math.abs(pos - lastResumeSavedRef.current) >= 10) {
      lastResumeSavedRef.current = pos;
      onSaveResume(track.id, item.id, pos, dur);
    }

    // Auto-mark complete at >= 90%
    if (
      dur > 0 &&
      pos / dur >= 0.9 &&
      autoCompletedRef.current !== track.id &&
      !isCompleted
    ) {
      autoCompletedRef.current = track.id;
      onMarkComplete(track.id, item.id, dur);
    }
  };

  const handleEnded = () => {
    if (repeatOne) {
      const dur = duration || track.durationSeconds || 60;
      if (autoCompletedRef.current !== track.id && !isCompleted) {
        autoCompletedRef.current = track.id;
        onMarkComplete(track.id, item.id, dur);
      }
      return;
    }
    setIsPlaying(false);
    const dur = duration || track.durationSeconds || 60;
    if (autoCompletedRef.current !== track.id && !isCompleted) {
      autoCompletedRef.current = track.id;
      onMarkComplete(track.id, item.id, dur);
    }
    const followingTrack = nextTrack ?? (isLooping ? item.tracks[0] : undefined);
    if (autoPlayNext && followingTrack) {
      onSelectTrack(followingTrack, item);
    }
  };

  const handleDownloadToggle = async () => {
    if (isDownloading || playback.localObjectUrl) return;
    setIsDownloading(true);
    setErrorMsg(null);
    try {
      if (isDownloaded) {
        await onRemoveTrackOffline(track.id);
      } else {
        await onDownloadTrack(track);
      }
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Offline download failed. Check your connection and try again.',
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const progressPercent = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <>
      {/* Hidden Audio Element for MP3/Audio */}
      {!isVideo && (
        <audio
          ref={audioRef}
          src={mediaUrl ?? undefined}
          loop={repeatOne}
          onPlay={() => setIsPlaying(true)}
          onPause={() => setIsPlaying(false)}
          onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
          onEnded={handleEnded}
          onError={() =>
            setErrorMsg('Stream unavailable. Try signing in with Google or downloading offline.')
          }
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

          <div className="flex items-center justify-between gap-3 px-3.5 py-2.5">
            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              className="flex items-center gap-3 flex-1 min-w-0 text-left"
            >
              <div
                className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 text-white font-semibold text-xs shadow-sm"
                style={{
                  background: `linear-gradient(135deg, ${item.colorPalette.primary}, ${item.colorPalette.secondary})`,
                }}
              >
                <ChevronUp className="w-5 h-5" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">
                  {getTrackDisplayTitle(track)}
                  {track.tamilTitle ? ` • ${track.tamilTitle}` : ''}
                </p>
                <p
                  className={`text-xs truncate ${
                    errorMsg
                      ? 'text-rose-500'
                      : playerNightMode
                        ? 'text-slate-400'
                        : 'text-stone-500 dark:text-slate-400'
                  }`}
                >
                  {errorMsg
                    ? errorMsg
                    : `${item.title} • ${formatTime(currentTime)} / ${formatTime(duration)}`}
                </p>
              </div>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={onToggleLoop}
                aria-label={isLooping ? 'Disable repeat loop' : 'Enable repeat loop'}
                aria-pressed={isLooping}
                title={isLooping ? (repeatOne ? 'Repeat this track' : 'Repeat this collection') : 'Enable repeat'}
                className={`p-2 rounded-xl transition-colors ${
                  isLooping
                    ? 'bg-violet-500/20 text-violet-500 dark:text-violet-300'
                    : playerNightMode
                      ? 'text-slate-400 hover:bg-slate-800'
                      : 'text-stone-500 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-slate-800'
                }`}
              >
                <Repeat className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                disabled={isLoading}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-10 h-10 rounded-xl flex items-center justify-center text-white shadow-sm transition-transform active:scale-95"
                style={{
                  backgroundColor: playerNightMode ? '#6366F1' : item.colorPalette.primary,
                }}
              >
                {isLoading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-5 h-5 fill-current" />
                ) : (
                  <Play className="w-5 h-5 fill-current ml-0.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  getActiveMediaElement()?.pause();
                  onClose();
                }}
                aria-label="Close player"
                className={`p-2 rounded-xl ${
                  playerNightMode
                    ? 'text-slate-400 hover:bg-slate-800'
                    : 'text-stone-500 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-slate-800'
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Expanded Full-Screen Player */}
      {isExpanded && (
        <div
          className={`fixed inset-0 z-50 flex flex-col justify-between h-dvh overflow-hidden px-5 sm:px-8 transition-colors duration-300 ${
            playerNightMode
              ? 'bg-[#0F172A] text-slate-100'
              : 'bg-brand-sand dark:bg-brand-dusk text-brand-slate dark:text-slate-100'
          }`}
          style={{
            paddingTop: 'calc(1.25rem + env(safe-area-inset-top, 0px))',
            paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))',
          }}
        >
          {/* Top Bar */}
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => setIsExpanded(false)}
              aria-label="Minimize player"
              className={`p-2.5 rounded-2xl ${
                playerNightMode
                  ? 'bg-slate-800/80 text-slate-300 hover:bg-slate-800'
                  : 'bg-white/80 dark:bg-slate-800/80 text-stone-700 dark:text-slate-200 shadow-sm'
              }`}
            >
              <ChevronDown className="w-5 h-5" />
            </button>

            <div className="text-center px-3 min-w-0">
              <p
                className={`text-xs uppercase tracking-wider font-semibold ${
                  playerNightMode ? 'text-indigo-300' : 'text-brand-orange'
                }`}
              >
                {item.category}
              </p>
              <p className="text-sm font-medium truncate opacity-80">{item.title}</p>
            </div>

            <button
              type="button"
              onClick={() => setPlayerNightMode((prev) => !prev)}
              aria-label="Toggle Sleep Night Mode"
              title="Toggle Sleep Night Mode"
              className={`p-2.5 rounded-2xl ${
                playerNightMode
                  ? 'bg-indigo-500/20 text-indigo-300'
                  : 'bg-white/80 dark:bg-slate-800/80 text-stone-700 dark:text-slate-200 shadow-sm'
              }`}
            >
              {playerNightMode ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
            </button>
          </div>

          {/* Centerpiece: Video or Breathing Orb (scrolls cleanly on short viewports without overlapping controls) */}
          <div className="flex-1 min-h-0 overflow-y-auto no-scrollbar my-3">
            <div className="min-h-full flex flex-col items-center justify-center py-2">
              {isVideo ? (
                <div className="w-full max-w-2xl rounded-3xl overflow-hidden bg-black shadow-xl">
                  <video
                    ref={videoRef}
                    src={mediaUrl ?? undefined}
                    controls
                    playsInline
                    loop={repeatOne}
                    className="w-full max-h-[38dvh] object-contain"
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onTimeUpdate={(e) => handleTimeUpdate(e.currentTarget)}
                    onEnded={handleEnded}
                    onError={() => {
                      setIsPlaying(false);
                      setErrorMsg(
                        'Playback failed. Try saving offline or check your connection.',
                      );
                    }}
                  />
                </div>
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

            <div className="mt-5 text-center max-w-md px-4">
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                {getTrackDisplayTitle(track)}
              </h2>
              {track.tamilTitle && (
                <p
                  className={`mt-1 text-sm font-medium ${
                    playerNightMode ? 'text-amber-300/90' : 'text-amber-700 dark:text-amber-300'
                  }`}
                >
                  {track.tamilTitle}
                </p>
              )}
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2 text-xs">
                <span
                  className={`px-2.5 py-0.5 rounded-full font-medium ${
                    sourceType === 'offline'
                      ? 'bg-emerald-500/15 text-emerald-500'
                      : playerNightMode
                        ? 'bg-slate-800 text-slate-300'
                        : 'bg-stone-200/70 dark:bg-slate-800 text-stone-600 dark:text-slate-300'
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
                {isLooping ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-violet-500/20 text-violet-300 font-medium">
                    <Repeat className="w-3.5 h-3.5" />
                    {repeatOne ? 'Repeat one' : 'Repeat all'}
                  </span>
                ) : null}
                {sleepTimerMinutes ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-400 font-medium">
                    <Timer className="w-3.5 h-3.5" />
                    {sleepTimerMinutes}m timer
                  </span>
                ) : null}
              </div>

              {(track.recommendedTiming || track.posture) && (
                <div
                  className={`mt-3 text-left rounded-2xl p-3 text-xs space-y-1.5 border ${
                    playerNightMode
                      ? 'bg-slate-900/75 border-slate-800 text-slate-300'
                      : 'bg-white/75 dark:bg-slate-900/60 border-stone-200/80 dark:border-slate-800 text-stone-700 dark:text-slate-300'
                  }`}
                >
                  {track.recommendedTiming && (
                    <p className="flex items-start gap-1.5">
                      <Clock className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-500" />
                      <span>
                        <strong>Best Time:</strong> {track.recommendedTiming}
                      </span>
                    </p>
                  )}
                  {track.posture && (
                    <p className="flex items-start gap-1.5">
                      <UserCheck className="w-3.5 h-3.5 shrink-0 mt-0.5 text-emerald-500" />
                      <span>
                        <strong>Posture:</strong> {track.posture}
                      </span>
                    </p>
                  )}
                </div>
              )}

              {errorMsg && (
                <p className="mt-3 text-xs text-rose-500 bg-rose-500/10 px-3 py-2 rounded-xl">
                  {errorMsg}
                </p>
              )}
            </div>
            </div>
          </div>

          {/* Controls */}
          <div className="w-full max-w-lg mx-auto space-y-5">
            {/* Timeline */}
            <div>
              <input
                type="range"
                min={0}
                max={duration || 100}
                value={currentTime}
                aria-label="Seek timeline"
                onChange={(e) => {
                  const val = Number(e.target.value);
                  const el = getActiveMediaElement();
                  if (el) el.currentTime = val;
                  setCurrentTime(val);
                }}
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
                className={`flex justify-between text-xs mt-1.5 font-medium ${
                  playerNightMode ? 'text-slate-400' : 'text-stone-500 dark:text-slate-400'
                }`}
              >
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>

            {/* Transport Buttons */}
            <div className="flex items-center justify-center gap-4 sm:gap-6">
              <button
                type="button"
                disabled={!prevTrack}
                onClick={() => prevTrack && onSelectTrack(prevTrack, item)}
                aria-label="Previous track"
                className="p-2.5 rounded-2xl disabled:opacity-30 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <SkipBack className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => seekBy(-15)}
                aria-label="Skip back 15 seconds"
                className="p-2.5 rounded-2xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors flex flex-col items-center"
              >
                <RotateCcw className="w-5 h-5" />
                <span className="text-[10px] font-semibold mt-0.5">15s</span>
              </button>

              <button
                type="button"
                onClick={togglePlayPause}
                disabled={isLoading}
                aria-label={isPlaying ? 'Pause' : 'Play'}
                className="w-16 h-16 rounded-full flex items-center justify-center text-white shadow-lg transition-transform active:scale-95"
                style={{
                  backgroundColor: playerNightMode ? '#6366F1' : item.colorPalette.primary,
                }}
              >
                {isLoading ? (
                  <Loader2 className="w-7 h-7 animate-spin" />
                ) : isPlaying ? (
                  <Pause className="w-7 h-7 fill-current" />
                ) : (
                  <Play className="w-7 h-7 fill-current ml-1" />
                )}
              </button>

              <button
                type="button"
                onClick={() => seekBy(15)}
                aria-label="Skip forward 15 seconds"
                className="p-2.5 rounded-2xl hover:bg-black/5 dark:hover:bg-white/10 transition-colors flex flex-col items-center"
              >
                <RotateCw className="w-5 h-5" />
                <span className="text-[10px] font-semibold mt-0.5">15s</span>
              </button>

              <button
                type="button"
                disabled={!nextTrack}
                onClick={() => nextTrack && onSelectTrack(nextTrack, item)}
                aria-label="Next track"
                className="p-2.5 rounded-2xl disabled:opacity-30 hover:bg-black/5 dark:hover:bg-white/10 transition-colors"
              >
                <SkipForward className="w-5 h-5" />
              </button>
            </div>

            {/* Bottom Actions: Repeat/Loop, Mark Complete & Offline Download */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-2">
              <button
                type="button"
                onClick={onToggleLoop}
                aria-pressed={isLooping}
                aria-label={isLooping ? 'Disable repeat loop' : 'Enable repeat loop'}
                className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl text-xs font-semibold border transition-colors ${
                  isLooping
                    ? 'border-violet-500/50 bg-violet-500/20 text-violet-300'
                    : playerNightMode
                      ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                      : 'border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-stone-50'
                }`}
              >
                <Repeat className="w-4 h-4" />
                <span>{isLooping ? (repeatOne ? 'Repeat one' : 'Repeat all') : 'Repeat'}</span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={autoPlayNext}
                aria-label="Auto-play next"
                onClick={onToggleAutoPlayNext}
                className="rounded-2xl border border-current/30 px-4 py-2.5 text-xs font-semibold"
              >
                Auto-play next · {autoPlayNext ? 'On' : 'Off'}
              </button>

              <button
                type="button"
                onClick={() =>
                  onMarkComplete(
                    track.id,
                    item.id,
                    duration || track.durationSeconds || 300,
                  )
                }
                disabled={isCompleted}
                className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl text-xs font-semibold border transition-colors ${
                  isCompleted
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500'
                    : playerNightMode
                      ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                      : 'border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-stone-50'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{isCompleted ? 'Completed' : 'Mark Complete'}</span>
              </button>

              {!playback.localObjectUrl && (
                <button
                  type="button"
                  onClick={() => void handleDownloadToggle()}
                  disabled={isDownloading}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl text-xs font-semibold border transition-colors ${
                    isDownloaded
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-500'
                      : playerNightMode
                        ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                        : 'border-stone-300 dark:border-slate-700 bg-white dark:bg-slate-800/80 hover:bg-stone-50'
                  }`}
                >
                  {isDownloading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : isDownloaded ? (
                    <Check className="w-4 h-4" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>
                    {isDownloading
                      ? 'Saving...'
                      : isDownloaded
                        ? 'Saved Offline'
                        : 'Save Offline'}
                  </span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
