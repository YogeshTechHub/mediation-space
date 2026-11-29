import { useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Download,
  Flower2,
  Loader2,
  MoonStar,
  Play,
  Repeat,
  Sparkles,
  UserCheck,
} from 'lucide-react';
import type {
  CatalogItem,
  CatalogTrack,
  OfflineTrackRecord,
} from '../types/catalog';
import type { PlayTrackOptions } from '../components/AudioPlayer';
import {
  catalog,
  formatBytes,
  formatTime,
  getPackProgress,
  getTrackDisplayTitle,
} from '../data/catalog';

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
  const phase = (((diff % SYNODIC_MONTH_MS) + SYNODIC_MONTH_MS) % SYNODIC_MONTH_MS) / SYNODIC_MONTH_MS;
  const dayThreshold = 1.2 / 29.53058867; // within ~1.2 days of peak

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
  if (track.isPriorityPick || track.order === 1) return '#1 Priority';
  if (track.order >= 2 && track.order <= 10) {
    return `Thavam 0${track.order - 1}`;
  }
  if (track.order === 11) return 'SKY Exercises';
  if (track.order === 12) return 'Prayer';
  return `Track ${track.order}`;
}

export function VethathiriPage({
  completedTrackIds,
  currentTrackId,
  offlineMap,
  onPlayTrack,
  onDownloadTrack,
  onRemoveTrackOffline,
}: VethathiriPageProps) {
  const [activeFilter, setActiveFilter] = useState<VethathiriFilter>('all');
  const [downloadingIds, setDownloadingIds] = useState<Record<string, boolean>>({});
  const [expandedLyricsIds, setExpandedLyricsIds] = useState<Record<string, boolean>>({});
  const [highlightedTrackId, setHighlightedTrackId] = useState<string | null>(null);

  const vethathiriItem = catalog.sections.vethathiri?.[0];
  const tracks = useMemo(() => {
    const raw = vethathiriItem?.tracks ?? [];
    return [...raw].sort((a, b) => {
      if (a.isPriorityPick && !b.isPriorityPick) return -1;
      if (!a.isPriorityPick && b.isPriorityPick) return 1;
      return a.order - b.order;
    });
  }, [vethathiriItem]);

  const priorityTrack =
    tracks.find((t) => t.isPriorityPick) ?? tracks[0];

  const completedSet = useMemo(
    () => new Set(completedTrackIds),
    [completedTrackIds],
  );

  const downloadedCount = useMemo(
    () => tracks.filter((t) => offlineMap[t.id]?.status === 'downloaded').length,
    [tracks, offlineMap],
  );

  const progress = vethathiriItem
    ? getPackProgress(vethathiriItem, completedTrackIds)
    : { completed: 0, total: 0, percent: 0 };

  const nowContext = useMemo(() => {
    const now = new Date();
    const dayIndex = now.getDay();
    const hour = now.getHours();
    const lunar = getLunarPhaseInfo(now);
    const scheduleEntry = WEEKLY_SKY_SCHEDULE[dayIndex];

    const findByOrder = (order: number) =>
      tracks.find((t) => t.order === order);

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
        secondaryLabel = agnaTrack ? '01 · Agna Thavam' : `${scheduleEntry.shortDay}: ${scheduleEntry.shortTrackName}`;
      }
    } else if (hour >= 11 && hour < 14 && panchendriyaTrack) {
      recommendedTrack = panchendriyaTrack;
      timeWindowLabel = 'Pre-Lunch Window';
      reason =
        'Panchendriya Thavam is traditionally practiced before lunch on an empty stomach to harmonize the five senses.';
      secondaryTrack = dayTrack?.id !== panchendriyaTrack.id ? dayTrack : undefined;
      secondaryLabel = secondaryTrack
        ? `${scheduleEntry.shortDay}: ${scheduleEntry.shortTrackName}`
        : undefined;
    } else if ((lunar.isPournami || lunar.isAmavasya) && panchaboothaTrack) {
      recommendedTrack = panchaboothaTrack;
      timeWindowLabel = `${lunar.label} • Cosmic Alignment`;
      reason =
        'Full & New Moon days are especially auspicious for Panchabootha Navagraha Thavam to harmonize elemental and lunar tides.';
      secondaryTrack = dayTrack?.id !== panchaboothaTrack.id ? dayTrack : undefined;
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
  }, [tracks, priorityTrack]);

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
    if (downloadingIds[track.id]) return;
    const isDownloaded = offlineMap[track.id]?.status === 'downloaded';
    setDownloadingIds((prev) => ({ ...prev, [track.id]: true }));
    try {
      if (isDownloaded) {
        await onRemoveTrackOffline(track.id);
      } else {
        await onDownloadTrack(track);
      }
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
        <Flower2 className="w-8 h-8 text-amber-600 mx-auto mb-3" />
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

  const renderDownloadButton = (track: CatalogTrack, variant: 'hero' | 'card') => {
    const isDownloaded = offlineMap[track.id]?.status === 'downloaded';
    const isBusy = Boolean(downloadingIds[track.id]);

    if (variant === 'hero') {
      return (
        <button
          type="button"
          onClick={() => void handleToggleDownload(track)}
          disabled={isBusy}
          className={`inline-flex items-center gap-2 px-4 py-3 rounded-2xl text-sm font-semibold border transition-colors ${
            isDownloaded
              ? 'bg-emerald-500/20 border-emerald-300/40 text-emerald-100 hover:bg-emerald-500/30'
              : 'bg-white/15 border-white/25 text-white hover:bg-white/25'
          }`}
        >
          {isBusy ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isDownloaded ? (
            <Check className="w-4 h-4" />
          ) : (
            <Download className="w-4 h-4" />
          )}
          <span>
            {isBusy
              ? 'Saving...'
              : isDownloaded
                ? 'Saved Offline'
                : 'Offline Download'}
          </span>
        </button>
      );
    }

    return (
      <button
        type="button"
        onClick={() => void handleToggleDownload(track)}
        disabled={isBusy}
        aria-label={isDownloaded ? 'Remove offline copy' : 'Download for offline'}
        title={isDownloaded ? 'Saved offline (tap to remove)' : 'Download for offline'}
        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border transition-colors ${
          isDownloaded
            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
            : 'border-stone-200 dark:border-slate-700 bg-brand-sand/60 dark:bg-slate-800/70 text-stone-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-800'
        }`}
      >
        {isBusy ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : isDownloaded ? (
          <Check className="w-3.5 h-3.5" />
        ) : (
          <Download className="w-3.5 h-3.5" />
        )}
        <span className="hidden sm:inline">
          {isBusy ? 'Saving' : isDownloaded ? 'Offline' : 'Download'}
        </span>
      </button>
    );
  };

  return (
    <div className="space-y-6 pb-10">
      {/* Page Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-400 mb-1">
            <Flower2 className="w-4 h-4" />
            <span>Simplified Kundalini Yoga (SKY)</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Vethathiri Maharishi Meditation
          </h1>
          <p className="text-sm text-stone-600 dark:text-slate-400 mt-1 max-w-2xl">
            {vethathiriItem.description}
          </p>
        </div>

        <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 shadow-sm text-xs font-semibold self-start sm:self-auto shrink-0">
          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          <span>
            {progress.completed}/{progress.total} completed ({progress.percent}%)
          </span>
        </div>
      </header>

      {/* Top #1 Priority Hero Card: Body Relaxation */}
      {priorityTrack && (
        <section
          aria-label="Priority Pick Body Relaxation"
          className="relative overflow-hidden rounded-3xl p-6 sm:p-7 text-white shadow-lg bg-gradient-to-br from-amber-700 via-amber-800 to-violet-900"
        >
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-gradient-to-r from-amber-400/25 to-violet-400/25 border border-amber-300/40 text-amber-100">
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                  #1 PRIORITY PICK · SLEEP &amp; BODY/MIND RELAXATION
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-white/15 text-amber-100">
                  <Clock className="w-3.5 h-3.5" />
                  {formatTime(priorityTrack.durationSeconds ?? 1110)}
                </span>
                {completedSet.has(priorityTrack.id) && (
                  <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-500/25 text-emerald-100">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Completed
                  </span>
                )}
              </div>

              <div>
                <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  {getTrackDisplayTitle(priorityTrack)}
                </h2>
                {priorityTrack.tamilTitle && (
                  <p className="text-sm sm:text-base font-medium text-amber-100/90 mt-0.5">
                    {priorityTrack.tamilTitle}
                  </p>
                )}
              </div>

              <p className="text-sm text-amber-50/90 leading-relaxed">
                {priorityTrack.description}
              </p>

              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-black/20 border border-white/15 text-amber-100">
                  <UserCheck className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                  <span>
                    <strong>Posture:</strong> Lie flat in Shavasana (arms &amp; legs slightly apart, palms up)
                  </span>
                </span>
              </div>
            </div>

            <div className="flex flex-wrap lg:flex-col items-stretch sm:items-center lg:items-stretch gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => onPlayTrack(priorityTrack, vethathiriItem)}
                className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-2xl bg-white text-amber-950 font-bold text-sm shadow-md hover:bg-amber-50 transition-transform active:scale-95"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Play Now</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onPlayTrack(priorityTrack, vethathiriItem, {
                    loop: true,
                    nightMode: true,
                  })
                }
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-2xl bg-violet-600/80 hover:bg-violet-500/90 border border-violet-300/30 text-white font-semibold text-sm shadow-sm transition-colors"
              >
                <Repeat className="w-4 h-4" />
                <span>Loop for Sleep</span>
              </button>

              {renderDownloadButton(priorityTrack, 'hero')}
            </div>
          </div>
        </section>
      )}

      {/* Smart "Recommended Right Now" & Weekly SKY Schedule Banner */}
      <section
        aria-label="Recommended Right Now and Weekly SKY Schedule"
        className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-5"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300">
                <Calendar className="w-3.5 h-3.5" />
                Recommended Right Now · {nowContext.timeWindowLabel}
              </span>
              {nowContext.lunar.label && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-violet-500/15 text-violet-700 dark:text-violet-300">
                  <MoonStar className="w-3.5 h-3.5" />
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
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold shadow-sm transition-transform active:scale-95"
              >
                <Play className="w-4 h-4 fill-current" />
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
                onClick={() =>
                  onPlayTrack(nowContext.secondaryTrack!, vethathiriItem)
                }
                className="inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl bg-brand-sand dark:bg-slate-800 border border-stone-200/80 dark:border-slate-700 text-xs font-semibold text-stone-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-slate-700 transition-colors"
              >
                <Play className="w-3.5 h-3.5 fill-current text-amber-600" />
                <span>{nowContext.secondaryLabel}</span>
              </button>
            )}
          </div>
        </div>

        {/* Sun–Sat Weekly WCSC Schedule Strip */}
        <div className="pt-3 border-t border-stone-200/70 dark:border-slate-800">
          <div className="flex items-center justify-between mb-2.5">
            <p className="text-xs font-semibold uppercase tracking-wider text-stone-500 dark:text-slate-400">
              Weekly WCSC / SKY Meditation Schedule (Tap a day to jump)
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
                  className={`text-left p-2.5 rounded-2xl border transition-all ${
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
        </div>
      </section>

      {/* Filterable 12-Track Library */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold tracking-tight">
              SKY Audio Library ({filteredTracks.length})
            </h2>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Best practiced on an empty or light stomach (2–3 hrs after a heavy meal)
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
                  onClick={() => setActiveFilter(chip.id)}
                  className={`px-3.5 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-amber-600 text-white shadow-sm'
                      : 'bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 text-stone-600 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800'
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
          <div className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-8 text-center">
            <Download className="w-8 h-8 text-amber-600 mx-auto mb-2 opacity-80" />
            <h3 className="text-base font-bold">No downloaded SKY tracks yet</h3>
            <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
              Tap Download on any meditation card to cache it for offline practice.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredTracks.map((track) => {
              const isCompleted = completedSet.has(track.id);
              const isCurrent = currentTrackId === track.id;
              const isHighlighted = highlightedTrackId === track.id;
              const isLyricsExpanded = Boolean(expandedLyricsIds[track.id]);
              const isPriority = Boolean(track.isPriorityPick || track.order === 1);

              return (
                <article
                  key={track.id}
                  id={`vethathiri-track-${track.id}`}
                  className={`rounded-3xl p-5 border transition-all ${
                    isCurrent
                      ? 'border-amber-500 bg-amber-500/8 dark:bg-amber-500/15 shadow-md'
                      : isHighlighted
                        ? 'border-violet-500 bg-violet-500/5 dark:bg-violet-500/10 shadow-md'
                        : isPriority
                          ? 'border-amber-400/70 dark:border-amber-500/40 bg-gradient-to-br from-amber-50/80 to-white dark:from-amber-950/25 dark:to-brand-twilight shadow-sm'
                          : 'border-stone-200/80 dark:border-slate-800 bg-white dark:bg-brand-twilight shadow-sm'
                  }`}
                >
                  <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                    <div className="space-y-2.5 flex-1 min-w-0">
                      {/* Top badges row */}
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full ${
                            isPriority
                              ? 'bg-gradient-to-r from-amber-500 to-violet-600 text-white'
                              : 'bg-amber-500/12 text-amber-800 dark:text-amber-300'
                          }`}
                        >
                          {getTrackBadgeLabel(track)}
                        </span>

                        {track.level && (
                          <span className="text-[11px] font-medium px-2.5 py-0.5 rounded-full bg-stone-100 dark:bg-slate-800 text-stone-600 dark:text-slate-300">
                            {track.level}
                          </span>
                        )}

                        <span className="inline-flex items-center gap-1 text-xs font-medium text-stone-500 dark:text-slate-400">
                          <Clock className="w-3.5 h-3.5" />
                          {track.durationSeconds ? formatTime(track.durationSeconds) : '—'}
                          {track.sizeBytes ? ` • ${formatBytes(track.sizeBytes)}` : ''}
                        </span>

                        {isCompleted && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                            <CheckCircle2 className="w-4 h-4" />
                            Completed
                          </span>
                        )}
                      </div>

                      {/* English + Tamil Title */}
                      <div>
                        <h3 className="text-base sm:text-lg font-bold tracking-tight">
                          {getTrackDisplayTitle(track)}
                        </h3>
                        {track.tamilTitle && (
                          <p className="text-sm font-medium text-amber-700 dark:text-amber-300/90 mt-0.5">
                            {track.tamilTitle}
                          </p>
                        )}
                      </div>

                      {track.description && (
                        <p className="text-xs sm:text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
                          {track.description}
                        </p>
                      )}

                      {/* Best Time, Preferred Days, Posture */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs">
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
                          <UserCheck className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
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

                      {/* Benefits Pills */}
                      {track.benefits && track.benefits.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-0.5">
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

                      {/* Expandable Tamil Lyrics & Meaning (e.g. Ellam Valla Deivam) */}
                      {track.lyrics && (
                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() =>
                              setExpandedLyricsIds((prev) => ({
                                ...prev,
                                [track.id]: !prev[track.id],
                              }))
                            }
                            aria-expanded={isLyricsExpanded}
                            className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline"
                          >
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>Tamil Lyrics &amp; Meaning</span>
                            {isLyricsExpanded ? (
                              <ChevronUp className="w-3.5 h-3.5" />
                            ) : (
                              <ChevronDown className="w-3.5 h-3.5" />
                            )}
                          </button>

                          {isLyricsExpanded && (
                            <div className="mt-2.5 p-4 rounded-2xl bg-brand-sand dark:bg-slate-900/80 border border-stone-200/80 dark:border-slate-800 text-xs sm:text-sm leading-relaxed whitespace-pre-line text-stone-700 dark:text-slate-200">
                              {track.lyrics}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Action Controls */}
                    <div className="flex flex-wrap lg:flex-col items-center lg:items-stretch gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onPlayTrack(track, vethathiriItem)}
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold shadow-sm transition-transform active:scale-95"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Play</span>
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
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300 hover:bg-violet-500/20 text-xs font-semibold transition-colors"
                      >
                        <Repeat className="w-3.5 h-3.5" />
                        <span>Loop</span>
                      </button>

                      {renderDownloadButton(track, 'card')}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
