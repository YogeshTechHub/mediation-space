import { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Flower2,
  Heart,
  History,
  Loader2,
  MoonStar,
  Play,
  Repeat,
  RotateCcw,
  UserCheck,
} from 'lucide-react';
import vethathiriSketch from '../assets/vethathiri-sketch.png';
import type {
  CatalogItem,
  CatalogTrack,
  OfflineTrackRecord,
  SessionProgress,
  VethathiriSyncState,
} from '../types/catalog';
import type { PlayTrackOptions } from '../components/AudioPlayer';
import {
  useCatalog,
  formatBytes,
  formatTime,
  getTrackDisplayTitle,
} from '../data/catalog';
import { useTimeWindow } from '../hooks/useTimeWindow';

interface VethathiriPageProps {
  completedTrackIds: string[];
  currentTrackId?: string;
  offlineMap: Record<string, OfflineTrackRecord>;
  onPlayTrack: (
    track: CatalogTrack,
    item: CatalogItem,
    options?: PlayTrackOptions,
  ) => void;
  onDownloadTrack: (track: CatalogTrack) => Promise<void>;
  onRemoveTrackOffline: (trackId: string) => Promise<void>;
  vethathiriState?: VethathiriSyncState;
  onToggleFavourite?: (trackId: string) => void;
}

type VethathiriFilter =
  | 'all'
  | 'sleep_relax'
  | 'thavams'
  | 'exercises_prayer'
  | 'downloaded';

interface WeeklyScheduleEntry {
  dayIndex: number;
  shortDay: string;
  dayName: string;
  shortTrackName: string;
  trackOrder: number;
}

const WEEKLY_SKY_SCHEDULE: WeeklyScheduleEntry[] = [
  {
    dayIndex: 0,
    shortDay: 'Sun',
    dayName: 'Sunday',
    shortTrackName: 'Thuriyatheetha',
    trackOrder: 4,
  },
  {
    dayIndex: 1,
    shortDay: 'Mon',
    dayName: 'Monday',
    shortTrackName: 'Thuriya',
    trackOrder: 3,
  },
  {
    dayIndex: 2,
    shortDay: 'Tue',
    dayName: 'Tuesday',
    shortTrackName: 'Thuriyatheetha',
    trackOrder: 4,
  },
  {
    dayIndex: 3,
    shortDay: 'Wed',
    dayName: 'Wednesday',
    shortTrackName: 'Panchendriya',
    trackOrder: 5,
  },
  {
    dayIndex: 4,
    shortDay: 'Thu',
    dayName: 'Thursday',
    shortTrackName: 'Panchabootha',
    trackOrder: 7,
  },
  {
    dayIndex: 5,
    shortDay: 'Fri',
    dayName: 'Friday',
    shortTrackName: 'Shanthi',
    trackOrder: 9,
  },
  {
    dayIndex: 6,
    shortDay: 'Sat',
    dayName: 'Saturday',
    shortTrackName: 'Thuriyatheetha',
    trackOrder: 4,
  },
];

const SYNODIC_MONTH_MS = 29.53058867 * 24 * 60 * 60 * 1000;
const NEW_MOON_EPOCH_MS = Date.UTC(2000, 0, 6, 18, 14, 0);

interface LunarPhaseInfo {
  isPournami: boolean;
  isAmavasya: boolean;
  label: string | null;
}

function getLunarPhaseInfo(date: Date): LunarPhaseInfo {
  const diff = date.getTime() - NEW_MOON_EPOCH_MS;
  const phase =
    (((diff % SYNODIC_MONTH_MS) + SYNODIC_MONTH_MS) % SYNODIC_MONTH_MS) /
    SYNODIC_MONTH_MS;
  const dayThreshold = 1.2 / 29.53058867;

  if (Math.abs(phase - 0.5) <= dayThreshold) {
    return {
      isPournami: true,
      isAmavasya: false,
      label: 'Pournami (Full Moon)',
    };
  }
  if (phase <= dayThreshold || phase >= 1 - dayThreshold) {
    return {
      isPournami: false,
      isAmavasya: true,
      label: 'Amavasya (New Moon)',
    };
  }
  return { isPournami: false, isAmavasya: false, label: null };
}

function getTrackBadgeLabel(track: CatalogTrack): string {
  if (track.isPriorityPick || track.order === 1) return 'Body relaxation';
  if (track.order >= 2 && track.order <= 10) {
    return `Thavam 0${track.order - 1}`;
  }
  if (track.order === 11) return 'SKY Exercises';
  if (track.order === 12) return 'Prayer';
  return `Track ${track.order}`;
}

export function VethathiriPage({
  completedTrackIds: _completedTrackIds,
  currentTrackId,
  offlineMap,
  onPlayTrack,
  onDownloadTrack,
  onRemoveTrackOffline,
  vethathiriState,
  onToggleFavourite,
}: VethathiriPageProps) {
  const [activeFilter, setActiveFilter] = useState<VethathiriFilter>('all');
  const [downloadingIds, setDownloadingIds] = useState<Record<string, boolean>>({});
  const [expandedLyricsIds, setExpandedLyricsIds] = useState<Record<string, boolean>>({});
  const [highlightedTrackId, setHighlightedTrackId] = useState<string | null>(null);
  const { now } = useTimeWindow();

  const catalog = useCatalog();
  const vethathiriItem = catalog.sections.vethathiri?.[0];
  const tracks = useMemo(() => {
    const raw = vethathiriItem?.tracks ?? [];
    return [...raw].sort((a, b) => {
      if (a.isPriorityPick && !b.isPriorityPick) return -1;
      if (!a.isPriorityPick && b.isPriorityPick) return 1;
      return a.order - b.order;
    });
  }, [vethathiriItem]);

  const trackById = useMemo(() => {
    const map = new Map<string, CatalogTrack>();
    for (const track of tracks) {
      map.set(track.id, track);
    }
    return map;
  }, [tracks]);

  const resumePositions = vethathiriState?.resumePositions ?? {};

  const favouriteSet = useMemo(
    () => new Set(vethathiriState?.favouriteTrackIds ?? []),
    [vethathiriState?.favouriteTrackIds],
  );

  const favouriteTracks = useMemo(() => {
    return (vethathiriState?.favouriteTrackIds ?? [])
      .map((id) => trackById.get(id))
      .filter((t): t is CatalogTrack => Boolean(t));
  }, [vethathiriState?.favouriteTrackIds, trackById]);

  const recentTracksList = useMemo(() => {
    const seen = new Set<string>();
    const result: Array<{ track: CatalogTrack; playedAt: string }> = [];
    for (const rec of vethathiriState?.recentTracks ?? []) {
      if (seen.has(rec.trackId)) continue;
      const track = trackById.get(rec.trackId);
      if (!track) continue;
      seen.add(rec.trackId);
      result.push({ track, playedAt: rec.playedAt });
    }
    return result;
  }, [vethathiriState?.recentTracks, trackById]);

  const continueListening = useMemo<{
    track: CatalogTrack;
    progress: SessionProgress;
  } | null>(() => {
    const lastId = vethathiriState?.lastPlayedTrackId;
    if (lastId) {
      const lastTrack = trackById.get(lastId);
      const lastProgress = resumePositions[lastId];
      if (
        lastTrack &&
        lastProgress &&
        !lastProgress.completed &&
        lastProgress.positionSeconds > 0
      ) {
        return { track: lastTrack, progress: lastProgress };
      }
    }

    const latestUnfinished = Object.values(resumePositions)
      .filter((entry) => !entry.completed && entry.positionSeconds > 0 && trackById.has(entry.trackId))
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      )[0];

    if (!latestUnfinished) return null;
    const track = trackById.get(latestUnfinished.trackId);
    return track ? { track, progress: latestUnfinished } : null;
  }, [vethathiriState?.lastPlayedTrackId, resumePositions, trackById]);

  const priorityTrack = tracks.find((t) => t.isPriorityPick) ?? tracks[0];

  const downloadedCount = useMemo(
    () => tracks.filter((t) => offlineMap[t.id]?.status === 'downloaded').length,
    [tracks, offlineMap],
  );

  const nowContext = useMemo(() => {
    const dayIndex = now.getDay();
    const hour = now.getHours();
    const lunar = getLunarPhaseInfo(now);
    const scheduleEntry = WEEKLY_SKY_SCHEDULE[dayIndex];

    const findByOrder = (order: number) => tracks.find((t) => t.order === order);

    const dayTrack = findByOrder(scheduleEntry.trackOrder) ?? priorityTrack;
    const bodyRelaxTrack = findByOrder(1) ?? priorityTrack;
    const agnaTrack = findByOrder(2);
    const panchendriyaTrack = findByOrder(5);
    const panchaboothaTrack = findByOrder(7);
    const exercisesTrack = findByOrder(11);

    let recommendedTrack = dayTrack;
    let timeWindowLabel = `${scheduleEntry.dayName} WCSC Schedule`;
    let reason = `Today's scheduled SKY meditation is ${scheduleEntry.shortTrackName} Thavam.`;
    let secondaryTrack: CatalogTrack | undefined;
    let secondaryLabel: string | undefined;

    if (hour >= 21 || hour < 4) {
      recommendedTrack = bodyRelaxTrack;
      timeWindowLabel = 'Night & Bedtime';
      reason =
        'Deep parasympathetic body-scan in Shavasana for restful sleep and bio-magnetic balance.';
      secondaryTrack = dayTrack;
      secondaryLabel = `${scheduleEntry.shortDay}: ${scheduleEntry.shortTrackName}`;
    } else if (hour >= 4 && hour < 9) {
      if (hour < 6 && agnaTrack) {
        recommendedTrack = agnaTrack;
        timeWindowLabel = 'Early Morning (Brahma Muhurta)';
        reason =
          'Begin with foundational Agna (Third-Eye) meditation on an empty stomach, or start with SKY Physical Exercises.';
        secondaryTrack = exercisesTrack;
        secondaryLabel = 'SKY Exercises (45:00)';
      } else if (exercisesTrack) {
        recommendedTrack = exercisesTrack;
        timeWindowLabel = 'Morning Practice Window';
        reason =
          'Complete Simplified Physical Exercises first on an empty stomach, followed by Agna or today’s Thavam.';
        secondaryTrack = agnaTrack ?? dayTrack;
        secondaryLabel = agnaTrack
          ? '01 · Agna Thavam'
          : `${scheduleEntry.shortDay}: ${scheduleEntry.shortTrackName}`;
      }
    } else if (hour >= 11 && hour < 14 && panchendriyaTrack) {
      recommendedTrack = panchendriyaTrack;
      timeWindowLabel = 'Pre-Lunch Window';
      reason =
        'Panchendriya Thavam is traditionally practiced before lunch on an empty stomach to harmonize the five senses.';
      secondaryTrack =
        dayTrack?.id !== panchendriyaTrack.id ? dayTrack : undefined;
      secondaryLabel = secondaryTrack
        ? `${scheduleEntry.shortDay}: ${scheduleEntry.shortTrackName}`
        : undefined;
    } else if ((lunar.isPournami || lunar.isAmavasya) && panchaboothaTrack) {
      recommendedTrack = panchaboothaTrack;
      timeWindowLabel = `${lunar.label} • Cosmic Alignment`;
      reason =
        'Full & New Moon days are especially auspicious for Panchabootha Navagraha Thavam to harmonize elemental and lunar tides.';
      secondaryTrack =
        dayTrack?.id !== panchaboothaTrack.id ? dayTrack : undefined;
      secondaryLabel = secondaryTrack
        ? `${scheduleEntry.shortDay}: ${scheduleEntry.shortTrackName}`
        : undefined;
    }

    return {
      dayIndex,
      scheduleEntry,
      lunar,
      recommendedTrack,
      timeWindowLabel,
      reason,
      secondaryTrack,
      secondaryLabel,
    };
  }, [now, tracks, priorityTrack]);

  const filteredTracks = useMemo(() => {
    return tracks.filter((track) => {
      if (activeFilter === 'all') return true;
      if (activeFilter === 'sleep_relax') {
        return (
          track.isPriorityPick ||
          track.order === 1 ||
          track.order === 8 ||
          track.order === 9
        );
      }
      if (activeFilter === 'thavams') {
        return track.order >= 2 && track.order <= 10;
      }
      if (activeFilter === 'exercises_prayer') {
        return track.order === 11 || track.order === 12;
      }
      if (activeFilter === 'downloaded') {
        return offlineMap[track.id]?.status === 'downloaded';
      }
      return true;
    });
  }, [tracks, activeFilter, offlineMap]);

  const handleToggleDownload = async (track: CatalogTrack) => {
    const offlineRecord = offlineMap[track.id];
    if (downloadingIds[track.id] || offlineRecord?.status === 'downloading') {
      return;
    }
    const isDownloaded = offlineRecord?.status === 'downloaded';
    setDownloadingIds((prev) => ({ ...prev, [track.id]: true }));
    try {
      if (isDownloaded) {
        await onRemoveTrackOffline(track.id);
      } else {
        await onDownloadTrack(track);
      }
    } catch {
      // Failure state is persisted in offlineMap by driveAudio
    } finally {
      setDownloadingIds((prev) => ({ ...prev, [track.id]: false }));
    }
  };

  const handleSelectScheduleDay = (entry: WeeklyScheduleEntry) => {
    const target = tracks.find((t) => t.order === entry.trackOrder);
    if (!target) return;
    setActiveFilter('all');
    setHighlightedTrackId(target.id);
    window.setTimeout(() => {
      const el = document.getElementById(`vethathiri-track-${target.id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 50);
  };

  if (!vethathiriItem) {
    return (
      <div className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-8 text-center">
        <Flower2 className="w-8 h-8 text-amber-600 mx-auto mb-3" aria-hidden="true" />
        <h1 className="text-xl font-bold">Vethathiri Maharishi Meditation</h1>
        <p className="text-sm text-stone-500 dark:text-slate-400 mt-1">
          No SKY Yoga tracks found in the catalog yet.
        </p>
      </div>
    );
  }

  const filterChips: Array<{ id: VethathiriFilter; label: string; count?: number }> = [
    { id: 'all', label: 'All', count: tracks.length },
    { id: 'sleep_relax', label: 'Sleep & Relax' },
    { id: 'thavams', label: 'Thavams 01–09' },
    { id: 'exercises_prayer', label: 'Exercises & Prayer' },
    { id: 'downloaded', label: 'Downloaded', count: downloadedCount },
  ];

  const renderDownloadButton = (track: CatalogTrack) => {
    const offlineRecord = offlineMap[track.id];
    const isDownloaded = offlineRecord?.status === 'downloaded';
    const isError = offlineRecord?.status === 'error';
    const isBusy =
      Boolean(downloadingIds[track.id]) || offlineRecord?.status === 'downloading';
    const progressPercent = offlineRecord?.progressPercent;

    if (isError) {
      return (
        <button
          type="button"
          onClick={() => void handleToggleDownload(track)}
          aria-label={`Retry downloading ${getTrackDisplayTitle(track)}`}
          title={
            offlineRecord?.errorMessage ??
            offlineRecord?.error ??
            'Download failed. Tap to retry.'
          }
          className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 hover:bg-rose-500/20 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Retry</span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => void handleToggleDownload(track)}
        disabled={isBusy}
        aria-label={
          isBusy
            ? `Downloading ${getTrackDisplayTitle(track)}`
            : isDownloaded
              ? `Remove offline copy of ${getTrackDisplayTitle(track)}`
              : `Download ${getTrackDisplayTitle(track)} for offline`
        }
        title={isDownloaded ? 'Saved offline (tap to remove)' : 'Download for offline'}
        className={`min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
          isDownloaded
            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
            : 'border-stone-200 dark:border-slate-700 bg-brand-sand/60 dark:bg-slate-800/70 text-stone-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800'
        }`}
      >
        {isBusy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
        ) : isDownloaded ? (
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
        ) : (
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
        )}
        <span>
          {isBusy
            ? typeof progressPercent === 'number'
              ? `${Math.round(progressPercent)}%`
              : 'Saving'
            : isDownloaded
              ? 'Offline'
              : 'Download'}
        </span>
      </button>
    );
  };

  return (
    <div className="relative space-y-6 pb-10">
      {/* Subtle transparent Vethathiri sketch watermark (Vethathiri section only) */}
      <div
        aria-hidden="true"
        className="pointer-events-none select-none fixed inset-0 md:left-64 z-0 overflow-hidden flex items-center justify-center"
      >
        <img
          src={vethathiriSketch}
          alt=""
          className="w-[min(86vw,520px)] max-h-[75dvh] object-contain opacity-[0.18] brightness-75 contrast-125 dark:opacity-[0.22] dark:brightness-150 dark:contrast-125"
        />
      </div>

      <div className="relative z-10 space-y-6">
        {/* Page Header */}
        <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
              Vethathiri Maharishi Meditation
            </h1>
            <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
              Weekly SKY Yoga practice sanctuary · bookmarks &amp; progress stay separate
            </p>
          </div>
        </header>

        {/* Compact Continue Listening Card */}
        {continueListening && (
          <section
            aria-label="Continue Listening"
            className="rounded-2xl bg-white/90 dark:bg-brand-twilight/90 backdrop-blur-[1px] border border-amber-500/35 p-4 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3"
          >
            <div className="min-w-0 space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                  Continue Listening
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-stone-600 dark:text-slate-300">
                  <Clock className="w-3.5 h-3.5 text-amber-600" aria-hidden="true" />
                  {formatTime(continueListening.progress.positionSeconds)}
                  {continueListening.track.durationSeconds
                    ? ` / ${formatTime(continueListening.track.durationSeconds)}`
                    : ''}
                </span>
              </div>
              <p className="text-sm sm:text-base font-bold truncate">
                {getTrackDisplayTitle(continueListening.track)}
              </p>
              {continueListening.track.tamilTitle && (
                <p lang="ta" className="text-xs text-amber-700 dark:text-amber-300/90 truncate">
                  {continueListening.track.tamilTitle}
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => onPlayTrack(continueListening.track, vethathiriItem)}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold shadow-sm shrink-0 transition-colors"
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>Resume</span>
            </button>
          </section>
        )}

        {/* Top 3 SKY Boxes: SKY Favourites, SKY Recently Played & Weekly SKY Schedule */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <section
            aria-label="Vethathiri Favourites"
            className="rounded-2xl bg-white/90 dark:bg-brand-twilight/90 backdrop-blur-[1px] border border-stone-200/80 dark:border-slate-800 p-4 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold inline-flex items-center gap-1.5">
                <Heart className="w-4 h-4 text-rose-500" aria-hidden="true" />
                <span>SKY Favourites</span>
              </h2>
              <span className="text-xs text-stone-500 dark:text-slate-400">
                {favouriteTracks.length}
              </span>
            </div>

            {favouriteTracks.length === 0 ? (
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Tap the heart icon on any Vethathiri track to pin it here.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {favouriteTracks.map((track) => (
                  <div
                    key={track.id}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200/80 dark:border-slate-700 bg-brand-sand/70 dark:bg-slate-900/60 pl-3 pr-1.5 py-1"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track, vethathiriItem)}
                      className="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-semibold text-left hover:text-amber-700 dark:hover:text-amber-300"
                    >
                      <Play className="w-3.5 h-3.5 fill-current text-amber-600 shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-[180px]">
                        {getTrackDisplayTitle(track)}
                      </span>
                    </button>
                    {onToggleFavourite && (
                      <button
                        type="button"
                        onClick={() => onToggleFavourite(track.id)}
                        aria-label={`Remove ${getTrackDisplayTitle(track)} from Vethathiri favourites`}
                        aria-pressed={true}
                        className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                      >
                        <Heart className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>

          <section
            aria-label="Vethathiri Recently Played"
            className="rounded-2xl bg-white/90 dark:bg-brand-twilight/90 backdrop-blur-[1px] border border-stone-200/80 dark:border-slate-800 p-4 shadow-sm space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold inline-flex items-center gap-1.5">
                <History className="w-4 h-4 text-amber-600" aria-hidden="true" />
                <span>SKY Recently Played</span>
              </h2>
              <span className="text-xs text-stone-500 dark:text-slate-400">
                {recentTracksList.length}
              </span>
            </div>

            {recentTracksList.length === 0 ? (
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Your recent Vethathiri sessions will appear here for quick replay.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {recentTracksList.slice(0, 6).map(({ track }) => {
                  const pos = resumePositions[track.id];
                  const showResumeTime =
                    Boolean(pos) && !pos.completed && pos.positionSeconds > 0;
                  return (
                    <button
                      key={track.id}
                      type="button"
                      onClick={() => onPlayTrack(track, vethathiriItem)}
                      className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-stone-200/80 dark:border-slate-700 bg-brand-sand/70 dark:bg-slate-900/60 px-3 py-2 text-xs font-semibold hover:border-amber-500/50 transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 fill-current text-amber-600 shrink-0" aria-hidden="true" />
                      <span className="truncate max-w-[170px]">
                        {getTrackDisplayTitle(track)}
                      </span>
                      {showResumeTime && (
                        <span className="text-[11px] text-amber-700 dark:text-amber-300">
                          {formatTime(pos.positionSeconds)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Weekly SKY Schedule & Practice Guidance */}
        <section
          aria-label="Weekly SKY Schedule and Practice Guidance"
          className="rounded-3xl bg-white/90 dark:bg-brand-twilight/90 backdrop-blur-[1px] border border-stone-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-5"
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300">
                  <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                  {nowContext.timeWindowLabel}
                </span>
                {nowContext.lunar.label && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-violet-500/15 text-violet-700 dark:text-violet-300">
                    <MoonStar className="w-3.5 h-3.5" aria-hidden="true" />
                    {nowContext.lunar.label}
                  </span>
                )}
              </div>

              {nowContext.recommendedTrack && (
                <>
                  <h2 className="text-lg sm:text-xl font-bold tracking-tight">
                    {getTrackDisplayTitle(nowContext.recommendedTrack)}
                    {nowContext.recommendedTrack.tamilTitle ? (
                      <span className="ml-2 text-sm font-medium text-stone-500 dark:text-slate-400">
                        ({nowContext.recommendedTrack.tamilTitle})
                      </span>
                    ) : null}
                  </h2>
                  <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-400 max-w-2xl">
                    {nowContext.reason}
                  </p>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {nowContext.recommendedTrack && (
                <button
                  type="button"
                  onClick={() =>
                    onPlayTrack(nowContext.recommendedTrack!, vethathiriItem, {
                      nightMode: nowContext.recommendedTrack?.isPriorityPick,
                    })
                  }
                  className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold shadow-sm transition-colors"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>
                    Play{' '}
                    {nowContext.recommendedTrack.durationSeconds
                      ? `(${formatTime(nowContext.recommendedTrack.durationSeconds)})`
                      : 'Now'}
                  </span>
                </button>
              )}

              {nowContext.secondaryTrack && nowContext.secondaryLabel && (
                <button
                  type="button"
                  onClick={() => onPlayTrack(nowContext.secondaryTrack!, vethathiriItem)}
                  className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl bg-brand-sand dark:bg-slate-800 border border-stone-200/80 dark:border-slate-700 text-xs font-semibold text-stone-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-700 transition-colors"
                >
                  <Play className="w-3.5 h-3.5 fill-current text-amber-600" aria-hidden="true" />
                  <span>{nowContext.secondaryLabel}</span>
                </button>
              )}
            </div>
          </div>

          {/* Sun–Sat Weekly WCSC Schedule Strip */}
          <div className="border-t border-stone-200/70 pt-4 dark:border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-stone-600 dark:text-slate-300">
                Weekly SKY Schedule · Select a day
              </p>
              <span className="text-[11px] text-stone-500 dark:text-slate-400">
                Pournami &amp; Amavasya: Panchabootha Navagraha
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
              {WEEKLY_SKY_SCHEDULE.map((entry) => {
                const isToday = entry.dayIndex === nowContext.dayIndex;
                return (
                  <button
                    key={entry.shortDay}
                    type="button"
                    onClick={() => handleSelectScheduleDay(entry)}
                    className={`min-h-[44px] text-left p-2.5 rounded-2xl border transition-colors ${
                      isToday
                        ? 'border-amber-500 bg-amber-500/12 dark:bg-amber-500/20 shadow-sm'
                        : 'border-stone-200/80 dark:border-slate-800 bg-brand-sand/60 dark:bg-slate-900/50 hover:border-amber-400/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={`text-[11px] font-bold uppercase tracking-wider ${
                          isToday
                            ? 'text-amber-700 dark:text-amber-300'
                            : 'text-stone-500 dark:text-slate-400'
                        }`}
                      >
                        {entry.shortDay}
                      </span>
                      {isToday && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-600 text-white">
                          Today
                        </span>
                      )}
                    </div>
                    <p className="text-xs font-semibold mt-1 truncate">
                      {entry.shortTrackName}
                    </p>
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-stone-500 dark:text-slate-400">
              Practice guidance: Best practiced on an empty or light stomach (2–3 hrs after a heavy meal). Use timestamps in the player to bookmark meditation transitions.
            </p>
          </div>
        </section>

        {/* SKY Audio Library (Body Relaxation first) */}
        <section aria-label="SKY Audio Library" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight">
                SKY Audio Library ({filteredTracks.length})
              </h2>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Tap Play to begin, or open Practice details below each track
              </p>
            </div>

            {/* Filter Pills */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {filterChips.map((chip) => {
                const active = activeFilter === chip.id;
                return (
                  <button
                    key={chip.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setActiveFilter(chip.id)}
                    className={`min-h-[44px] px-3.5 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-amber-600 text-white shadow-sm'
                        : 'bg-white/90 dark:bg-brand-twilight/90 border border-stone-200/80 dark:border-slate-800 text-stone-600 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {chip.label}
                    {typeof chip.count === 'number' ? ` (${chip.count})` : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {filteredTracks.length === 0 ? (
            <div className="rounded-3xl bg-white/90 dark:bg-brand-twilight/90 border border-stone-200/80 dark:border-slate-800 p-8 text-center">
              <Download className="w-8 h-8 text-amber-600 mx-auto mb-2 opacity-80" aria-hidden="true" />
              <h3 className="text-base font-bold">No downloaded SKY tracks yet</h3>
              <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
                Tap Download on any meditation row to cache it for offline practice.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredTracks.map((track) => {
                const isCurrent = currentTrackId === track.id;
                const isHighlighted = highlightedTrackId === track.id;
                const isLyricsExpanded = Boolean(expandedLyricsIds[track.id]);
                const isPriority = Boolean(track.isPriorityPick || track.order === 1);
                const isFavourite = favouriteSet.has(track.id);
                const trackResume = resumePositions[track.id];
                const hasUnfinishedResume =
                  Boolean(trackResume) &&
                  !trackResume.completed &&
                  trackResume.positionSeconds > 0;

                return (
                  <article
                    key={track.id}
                    id={`vethathiri-track-${track.id}`}
                    className={`rounded-2xl p-4 border transition-colors backdrop-blur-[1px] ${
                      isCurrent
                        ? 'border-amber-500 bg-amber-500/10 dark:bg-amber-500/15 shadow-sm'
                        : isHighlighted
                          ? 'border-violet-500 bg-violet-500/5 dark:bg-violet-500/10 shadow-sm'
                          : isPriority
                            ? 'border-teal-500/50 bg-teal-50/85 dark:bg-teal-950/40 shadow-sm'
                            : 'border-stone-200/80 dark:border-slate-800 bg-white/90 dark:bg-brand-twilight/90 shadow-sm'
                    }`}
                  >
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5">
                      <div className="space-y-1.5 flex-1 min-w-0">
                        {/* Compact metadata row */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                              isPriority
                                ? 'bg-teal-600 text-white'
                                : 'bg-teal-500/10 text-teal-800 dark:text-teal-300'
                            }`}
                          >
                            {getTrackBadgeLabel(track)}
                          </span>

                          {track.level && (
                            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-stone-100 dark:bg-slate-800 text-stone-600 dark:text-slate-300">
                              {track.level}
                            </span>
                          )}

                          <span className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 dark:text-slate-400">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            {track.durationSeconds ? formatTime(track.durationSeconds) : '—'}
                            {track.sizeBytes ? ` · ${formatBytes(track.sizeBytes)}` : ''}
                          </span>

                          {hasUnfinishedResume && (
                            <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              Paused at {formatTime(trackResume.positionSeconds)}
                            </span>
                          )}
                        </div>

                      {/* English + Tamil Title */}
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <h3 className="text-base font-bold tracking-tight">
                          {getTrackDisplayTitle(track)}
                        </h3>
                        {track.tamilTitle && (
                          <p
                            lang="ta"
                            className="text-sm font-medium text-amber-800 dark:text-amber-300/90"
                          >
                            {track.tamilTitle}
                          </p>
                        )}
                      </div>

                      <details className="text-sm pt-0.5">
                        <summary className="cursor-pointer py-1 text-xs font-semibold text-stone-600 dark:text-slate-300">
                          Practice details
                        </summary>
                        <div className="mt-2 space-y-2.5">
                          {track.description && (
                            <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
                              {track.description}
                            </p>
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            {track.recommendedTiming && (
                              <div className="p-2.5 rounded-2xl bg-brand-sand/70 dark:bg-slate-900/60 border border-stone-200/60 dark:border-slate-800">
                                <span className="font-semibold text-stone-700 dark:text-slate-200">
                                  Best Time:{' '}
                                </span>
                                <span className="text-stone-600 dark:text-slate-400">
                                  {track.recommendedTiming}
                                </span>
                              </div>
                            )}

                            {track.preferredDays && track.preferredDays.length > 0 && (
                              <div className="p-2.5 rounded-2xl bg-brand-sand/70 dark:bg-slate-900/60 border border-stone-200/60 dark:border-slate-800">
                                <span className="font-semibold text-stone-700 dark:text-slate-200">
                                  Preferred Days:{' '}
                                </span>
                                <span className="text-stone-600 dark:text-slate-400">
                                  {track.preferredDays.join(' · ')}
                                </span>
                              </div>
                            )}
                          </div>

                          {track.posture && (
                            <div className="p-2.5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 text-xs flex items-start gap-2">
                              <UserCheck
                                className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5"
                                aria-hidden="true"
                              />
                              <span>
                                <strong className="text-stone-800 dark:text-slate-200">
                                  Posture:{' '}
                                </strong>
                                <span className="text-stone-700 dark:text-slate-300">
                                  {track.posture}
                                </span>
                              </span>
                            </div>
                          )}

                          {track.benefits && track.benefits.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {track.benefits.map((benefit) => (
                                <span
                                  key={benefit}
                                  className="text-[11px] px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/20"
                                >
                                  {benefit}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </details>

                      {track.lyrics && (
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedLyricsIds((prev) => ({
                                ...prev,
                                [track.id]: !prev[track.id],
                              }))
                            }
                            aria-expanded={isLyricsExpanded}
                            className="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline"
                          >
                            <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>Tamil Lyrics &amp; Meaning</span>
                            {isLyricsExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                            )}
                          </button>

                          {isLyricsExpanded && (
                            <div className="mt-2 p-4 rounded-2xl bg-brand-sand dark:bg-slate-900/80 border border-stone-200/80 dark:border-slate-800 text-xs sm:text-sm leading-relaxed whitespace-pre-line text-stone-700 dark:text-slate-200">
                              {track.lyrics}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPlayTrack(track, vethathiriItem)}
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                        <span>{hasUnfinishedResume ? 'Resume' : 'Play'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          onPlayTrack(track, vethathiriItem, {
                            loop: true,
                            nightMode: isPriority,
                          })
                        }
                        title="Play this track on repeat"
                        className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 text-xs font-semibold transition-colors"
                      >
                        <Repeat className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Loop</span>
                      </button>

                      {renderDownloadButton(track)}

                      <button
                        type="button"
                        onClick={() => onToggleFavourite?.(track.id)}
                        disabled={!onToggleFavourite}
                        aria-label={
                          isFavourite
                            ? `Remove ${getTrackDisplayTitle(track)} from Vethathiri favourites`
                            : `Add ${getTrackDisplayTitle(track)} to Vethathiri favourites`
                        }
                        aria-pressed={isFavourite}
                        className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl border transition-colors ${
                          isFavourite
                            ? 'border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                            : 'border-stone-200 dark:border-slate-700 bg-brand-sand/60 dark:bg-slate-800/70 text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                        } disabled:opacity-50`}
                      >
                        <Heart
                          className={`w-4 h-4 ${isFavourite ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      </div>
    </div>
  );
}
