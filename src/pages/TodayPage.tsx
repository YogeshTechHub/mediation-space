import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  CloudRain,
  Flame,
  Heart,
  History,
  Moon,
  Play,
  Smile,
  Sparkles,
  Sun,
  Wind,
} from 'lucide-react';
import type {
  CatalogItem,
  CatalogTrack,
  RecentTrackRecord,
  SyncState,
  TodayTimeGroup,
} from '../types/catalog';
import {
  useCatalog,
  formatTime,
  getExploreItems,
  getGeneralLibraryItems,
  getNextUncompletedTrack,
  getPackProgress,
  getTrackDisplayTitle,
  isVethathiriItem,
  isVethathiriTrackId,
} from '../data/catalog';
import { getContinueOrRecommendedForWindow } from '../services/syncStore';
import { useTimeWindow } from '../hooks/useTimeWindow';
import { BreathingOrb } from '../components/BreathingOrb';

interface TodayPageProps {
  syncState: SyncState;
  userName?: string | null;
  onPlayTrack: (track: CatalogTrack, item: CatalogItem) => void;
  onOpenPack: (item: CatalogItem) => void;
  onNavigateExplore: () => void;
  favouriteTrackIds?: string[];
  recentTracks?: RecentTrackRecord[];
  onToggleFavourite?: (trackId: string) => void;
}

type MoodId = 'calm' | 'stressed' | 'tired' | 'grateful' | 'restless';

const MOODS: Array<{
  id: MoodId;
  label: string;
  icon: typeof Smile;
  keywords: string[];
  note: string;
}> = [
  {
    id: 'calm',
    label: 'Calm',
    icon: Smile,
    keywords: ['basics', 'focus', 'mindful'],
    note: 'Nurture your steady awareness with a foundational session.',
  },
  {
    id: 'stressed',
    label: 'Stressed',
    icon: Wind,
    keywords: ['stress', 'anxiety', 'letting go', 'sos'],
    note: 'Soften tension with a gentle breath-led release.',
  },
  {
    id: 'tired',
    label: 'Tired',
    icon: CloudRain,
    keywords: ['sleep', 'rest', 'good night', 'recharge'],
    note: 'Give yourself permission to slow down and rest deeply.',
  },
  {
    id: 'grateful',
    label: 'Grateful',
    icon: Heart,
    keywords: ['gratitude', 'kindness', 'compassion', 'happiness'],
    note: 'Expand warmth and appreciation for this moment.',
  },
  {
    id: 'restless',
    label: 'Restless',
    icon: Sparkles,
    keywords: ['balance', 'restlessness', 'walking', 'panicking'],
    note: 'Ground a busy mind with a short, steady anchor.',
  },
];

function getTimeGreeting(
  hour: number,
  timeWindow: TodayTimeGroup,
): { greeting: string; subtitle: string; isEvening: boolean; isNight: boolean } {
  if (timeWindow === 'night' || hour >= 21 || hour < 5) {
    return {
      greeting: hour < 5 ? 'Quiet night' : 'Winding down',
      subtitle:
        hour < 5
          ? 'Rest deeply with a calm, unhurried night session.'
          : 'Soften into rest with a calming night session.',
      isEvening: true,
      isNight: true,
    };
  }
  if (hour < 12) {
    return {
      greeting: 'Good morning',
      subtitle: 'Start your day with a calm, unhurried breath.',
      isEvening: false,
      isNight: false,
    };
  }
  if (hour < 17) {
    return {
      greeting: 'Good afternoon',
      subtitle: 'Take a quiet pause to reset your focus.',
      isEvening: false,
      isNight: false,
    };
  }
  return {
    greeting: 'Good evening',
    subtitle: 'Gently set down the day and unwind.',
    isEvening: true,
    isNight: false,
  };
}

export function TodayPage({
  syncState,
  userName,
  onPlayTrack,
  onOpenPack,
  onNavigateExplore,
  favouriteTrackIds,
  recentTracks,
  onToggleFavourite,
}: TodayPageProps) {
  const [selectedMood, setSelectedMood] = useState<MoodId | null>(null);
  const [orbBreathing, setOrbBreathing] = useState(false);

  const catalog = useCatalog();
  const { timeWindow, now } = useTimeWindow();
  const hour = now.getHours();
  const { greeting, subtitle, isEvening, isNight } = getTimeGreeting(
    hour,
    timeWindow,
  );
  const firstName = userName ? userName.split(' ')[0] : null;

  // Determine window-aware Hero Pick (day 05:00-20:59 vs night 21:00-04:59), excluding Vethathiri
  const heroPick = useMemo(
    () => getContinueOrRecommendedForWindow(syncState, timeWindow),
    [syncState, timeWindow, catalog],
  );

  const heroPack = heroPick?.item;
  const heroTrack = heroPick?.track;
  const heroProgress = heroPack
    ? getPackProgress(heroPack, syncState.completedTrackIds)
    : { completed: 0, total: 0, percent: 0 };

  const generalTrackLookup = useMemo(() => {
    const map = new Map<string, { track: CatalogTrack; item: CatalogItem }>();
    for (const item of getGeneralLibraryItems()) {
      if (isVethathiriItem(item)) continue;
      for (const track of item.tracks) {
        if (!isVethathiriTrackId(track.id) && !map.has(track.id)) {
          map.set(track.id, { track, item });
        }
      }
    }
    return map;
  }, [catalog]);

  const effectiveFavouriteIds = favouriteTrackIds ?? syncState.favouriteTrackIds ?? [];
  const effectiveRecentTracks = recentTracks ?? syncState.recentTracks ?? [];

  const favouriteSet = useMemo(
    () =>
      new Set(
        effectiveFavouriteIds.filter(
          (id) => !isVethathiriTrackId(id) && generalTrackLookup.has(id),
        ),
      ),
    [effectiveFavouriteIds, generalTrackLookup],
  );

  const favouriteEntries = useMemo(() => {
    const entries: Array<{ track: CatalogTrack; item: CatalogItem }> = [];
    for (const id of effectiveFavouriteIds) {
      if (isVethathiriTrackId(id)) continue;
      const found = generalTrackLookup.get(id);
      if (found) {
        entries.push(found);
      }
    }
    return entries;
  }, [effectiveFavouriteIds, generalTrackLookup]);

  const recentEntries = useMemo(() => {
    const seen = new Set<string>();
    const entries: Array<{ track: CatalogTrack; item: CatalogItem; playedAt: string }> = [];
    for (const rec of effectiveRecentTracks) {
      if (!rec?.trackId || seen.has(rec.trackId)) continue;
      if (isVethathiriTrackId(rec.trackId)) continue;
      const found = generalTrackLookup.get(rec.trackId);
      if (!found || isVethathiriItem(found.item)) continue;
      seen.add(rec.trackId);
      entries.push({ ...found, playedAt: rec.playedAt });
    }
    return entries;
  }, [effectiveRecentTracks, generalTrackLookup]);

  const exploreTrackCount = useMemo(
    () =>
      getExploreItems().reduce((sum, item) => sum + item.tracks.length, 0),
    [catalog],
  );

  const moodRecommendation = useMemo(() => {
    if (!selectedMood) return null;
    const mood = MOODS.find((m) => m.id === selectedMood);
    if (!mood) return null;
    const generalItems = getGeneralLibraryItems().filter(
      (item) => !isVethathiriItem(item) && item.tracks.length > 0,
    );
    const match =
      generalItems.find((item) =>
        mood.keywords.some(
          (kw) =>
            item.title.toLowerCase().includes(kw) ||
            item.category.toLowerCase().includes(kw) ||
            item.description.toLowerCase().includes(kw),
        ),
      ) ?? catalog.sections.minis[0] ?? catalog.sections.packs[0];
    return { mood, item: match };
  }, [selectedMood, catalog]);

  const sosMinis = useMemo(() => {
    const miniPack = catalog.sections.minis[0];
    if (!miniPack) return [];
    return miniPack.tracks.slice(0, 4).map((track) => ({ track, item: miniPack }));
  }, [catalog]);

  const heroBadgeLabel = useMemo(() => {
    if (!heroPick) return 'Daily Pick';
    if (heroPick.mode === 'continue') {
      return heroPick.resumePositionSeconds > 0
        ? `Continue · ${formatTime(heroPick.resumePositionSeconds)}`
        : 'Continue Pack';
    }
    if (isNight) return 'Night Pick';
    if (isEvening) return 'Evening Pick';
    return 'Daily Pick';
  }, [heroPick, isNight, isEvening]);

  return (
    <div className="space-y-6 pb-8">
      {/* Greeting, Time Window Badge & Streak Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider border ${
                isNight
                  ? 'bg-indigo-950/90 text-indigo-200 border-indigo-500/40'
                  : 'bg-amber-500/12 text-amber-800 dark:text-amber-300 border-amber-500/25'
              }`}
            >
              {isNight ? (
                <Moon className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <Sun className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span>{isNight ? 'Night Window' : 'Day Practice'}</span>
            </span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {greeting}
            {firstName ? `, ${firstName}` : ''}
          </h1>
          <p className="text-sm text-stone-600 dark:text-slate-400">{subtitle}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
          <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 shadow-sm text-xs font-semibold">
            <Flame className="w-4 h-4 text-brand-orange" aria-hidden="true" />
            <span>{syncState.streaks.currentStreak} day streak</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 shadow-sm text-xs font-semibold">
            <Clock className="w-4 h-4 text-brand-sage" aria-hidden="true" />
            <span>{syncState.streaks.totalMinutesMeditated} mins</span>
          </div>
        </div>
      </header>

      {/* Hero Card: Window-Aware Continue Session or Recommendation */}
      {heroPick && heroPack && heroTrack && (
        <section
          aria-label={isNight ? 'Night Pick' : 'Daily Pick'}
          className="relative overflow-hidden rounded-3xl p-6 sm:p-7 text-white shadow-lg"
          style={{
            background: isNight
              ? 'linear-gradient(135deg, #1E293B 0%, #0F172A 100%)'
              : `linear-gradient(135deg, ${heroPack.colorPalette.primary} 0%, ${heroPack.colorPalette.accent || heroPack.colorPalette.secondary} 100%)`,
          }}
        >
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-3 max-w-xl">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider px-3 py-1 rounded-full bg-white/20 backdrop-blur-sm">
                {isNight && <Moon className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>{heroBadgeLabel}</span>
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                {heroPack.title}
              </h2>
              <p className="text-sm text-white/90 leading-relaxed">
                {heroPick.mode === 'continue' && heroPick.resumePositionSeconds > 0
                  ? 'Resume: '
                  : 'Up next: '}
                <span className="font-semibold">
                  {getTrackDisplayTitle(heroTrack)}
                </span>
                {heroTrack.durationSeconds ? (
                  <span className="text-white/80">
                    {' '}
                    · {formatTime(heroTrack.durationSeconds)}
                  </span>
                ) : null}
              </p>

              {/* Progress bar */}
              <div className="pt-1 max-w-sm">
                <div className="flex justify-between text-xs text-white/85 mb-1">
                  <span>
                    {heroProgress.completed} of {heroProgress.total} sessions
                  </span>
                  <span>{heroProgress.percent}%</span>
                </div>
                <div className="h-2 rounded-full bg-white/25 overflow-hidden">
                  <div
                    className="h-full bg-white rounded-full transition-all duration-300"
                    style={{ width: `${heroProgress.percent}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onPlayTrack(heroTrack, heroPack)}
                className="min-h-[44px] inline-flex items-center gap-2.5 px-6 py-3 rounded-2xl bg-white text-brand-slate font-bold text-sm shadow-md hover:bg-stone-50 transition-colors"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>
                  {heroPick.mode === 'continue' && heroPick.resumePositionSeconds > 0
                    ? 'Resume'
                    : 'Play Now'}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenPack(heroPack)}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-3 rounded-2xl bg-white/20 hover:bg-white/30 text-white font-semibold text-sm transition-colors"
              >
                <span>Sessions</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>
      )}

      {/* General-Library Favourites & Recently Played Shortcut Sections */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section
          aria-label="Favourites"
          className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-5 shadow-sm space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold inline-flex items-center gap-2">
              <Heart className="w-4 h-4 text-rose-500" aria-hidden="true" />
              <span>Favourites</span>
            </h2>
            <span className="text-xs font-medium text-stone-500 dark:text-slate-400">
              {favouriteEntries.length}
            </span>
          </div>

          {favouriteEntries.length === 0 ? (
            <p className="text-xs text-stone-500 dark:text-slate-400">
              No favourite sessions yet. Tap the heart on any track to keep it close.
            </p>
          ) : (
            <div className="space-y-2">
              {favouriteEntries.slice(0, 4).map(({ track, item }) => (
                <div
                  key={track.id}
                  className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-brand-sand/60 dark:bg-slate-900/50 border border-stone-200/70 dark:border-slate-800"
                >
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track, item)}
                    className="min-h-[44px] flex-1 min-w-0 flex items-center gap-2.5 text-left group"
                  >
                    <span className="w-9 h-9 rounded-xl bg-brand-orange/12 text-brand-orange flex items-center justify-center shrink-0 group-hover:bg-brand-orange group-hover:text-white transition-colors">
                      <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold truncate">
                        {getTrackDisplayTitle(track)}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-slate-400 truncate">
                        {item.title}
                        {track.durationSeconds
                          ? ` · ${formatTime(track.durationSeconds)}`
                          : ''}
                      </p>
                    </div>
                  </button>

                  {onToggleFavourite && (
                    <button
                      type="button"
                      onClick={() => onToggleFavourite(track.id)}
                      aria-label={`Remove ${getTrackDisplayTitle(track)} from favourites`}
                      aria-pressed={true}
                      className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 shrink-0"
                    >
                      <Heart className="w-4 h-4 fill-current" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section
          aria-label="Recently Played"
          className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-5 shadow-sm space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold inline-flex items-center gap-2">
              <History className="w-4 h-4 text-brand-sage" aria-hidden="true" />
              <span>Recently Played</span>
            </h2>
            <span className="text-xs font-medium text-stone-500 dark:text-slate-400">
              {recentEntries.length}
            </span>
          </div>

          {recentEntries.length === 0 ? (
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Sessions you listen to will appear here for quick replay.
            </p>
          ) : (
            <div className="space-y-2">
              {recentEntries.slice(0, 4).map(({ track, item }) => {
                const isFav = favouriteSet.has(track.id);
                const resume = syncState.resumePositions[track.id];
                const hasUnfinishedResume =
                  Boolean(resume) && !resume.completed && resume.positionSeconds > 0;
                return (
                  <div
                    key={track.id}
                    className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-brand-sand/60 dark:bg-slate-900/50 border border-stone-200/70 dark:border-slate-800"
                  >
                    <button
                      type="button"
                      onClick={() => onPlayTrack(track, item)}
                      className="min-h-[44px] flex-1 min-w-0 flex items-center gap-2.5 text-left group"
                    >
                      <span className="w-9 h-9 rounded-xl bg-brand-sage/15 text-brand-sage flex items-center justify-center shrink-0 group-hover:bg-brand-sage group-hover:text-white transition-colors">
                        <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold truncate">
                          {getTrackDisplayTitle(track)}
                        </p>
                        <p className="text-xs text-stone-500 dark:text-slate-400 truncate">
                          {item.title}
                          {hasUnfinishedResume
                            ? ` · Paused at ${formatTime(resume.positionSeconds)}`
                            : track.durationSeconds
                              ? ` · ${formatTime(track.durationSeconds)}`
                              : ''}
                        </p>
                      </div>
                    </button>

                    {onToggleFavourite && (
                      <button
                        type="button"
                        onClick={() => onToggleFavourite(track.id)}
                        aria-label={
                          isFav
                            ? `Remove ${getTrackDisplayTitle(track)} from favourites`
                            : `Add ${getTrackDisplayTitle(track)} to favourites`
                        }
                        aria-pressed={isFav}
                        className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl shrink-0 transition-colors ${
                          isFav
                            ? 'text-rose-600 dark:text-rose-400 hover:bg-rose-500/10'
                            : 'text-stone-500 dark:text-slate-400 hover:bg-stone-200/60 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Heart
                          className={`w-4 h-4 ${isFav ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Gentle Mood Check-In + Quick Breath Orb */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <section className="lg:col-span-2 rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
          <h3 className="text-base font-bold">How are you arriving today?</h3>
          <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
            Tap a feeling for a gentle, pressure-free recommendation.
          </p>

          <div className="mt-4 flex flex-wrap gap-2.5">
            {MOODS.map(({ id, label, icon: Icon }) => {
              const active = selectedMood === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedMood(active ? null : id)}
                  className={`min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-2xl text-sm font-medium border transition-colors ${
                    active
                      ? 'border-brand-orange bg-brand-orange/10 text-brand-orange dark:text-brand-amber'
                      : 'border-stone-200 dark:border-slate-700 bg-brand-sand/60 dark:bg-slate-900/50 hover:bg-stone-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          {moodRecommendation && moodRecommendation.item && (
            <div className="mt-4 p-4 rounded-2xl bg-brand-sand dark:bg-slate-900/70 border border-stone-200/70 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold text-brand-orange uppercase tracking-wider">
                  Recommended for {moodRecommendation.mood.label}
                </p>
                <p className="font-bold text-sm mt-0.5">{moodRecommendation.item.title}</p>
                <p className="text-xs text-stone-600 dark:text-slate-400 mt-0.5">
                  {moodRecommendation.mood.note}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const track = getNextUncompletedTrack(
                    moodRecommendation.item,
                    syncState.completedTrackIds,
                  );
                  if (track) onPlayTrack(track, moodRecommendation.item);
                }}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-orange text-white text-xs font-semibold shrink-0 self-start sm:self-auto"
              >
                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                <span>Start</span>
              </button>
            </div>
          )}
        </section>

        {/* Quick 1-Minute Breathe Orb */}
        <section className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm flex flex-col items-center justify-between text-center">
          <div>
            <h3 className="text-base font-bold">Instant Pause</h3>
            <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
              Follow the orb for 3 slow breaths
            </p>
          </div>
          <div className="my-3">
            <BreathingOrb
              isPlaying={orbBreathing}
              reducedMotion={syncState.preferences.reducedMotion}
              size="md"
              label={orbBreathing ? undefined : 'Tap to Breathe'}
            />
          </div>
          <button
            type="button"
            aria-pressed={orbBreathing}
            onClick={() => setOrbBreathing((prev) => !prev)}
            className="min-h-[44px] w-full py-2.5 rounded-2xl text-xs font-semibold bg-brand-orange/12 text-brand-orange hover:bg-brand-orange/20 transition-colors"
          >
            {orbBreathing ? 'Pause Breathing' : 'Begin Breathing'}
          </button>
        </section>
      </div>

      {/* Quick-Start Minis / SOS */}
      {sosMinis.length > 0 && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-lg font-bold">Quick-Start Minis &amp; SOS</h3>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Short 2–3 minute resets whenever you need grounding
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateExplore}
              className="min-h-[44px] text-xs font-semibold text-brand-orange hover:underline inline-flex items-center gap-1"
            >
              <span>Browse all {exploreTrackCount} tracks</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {sosMinis.map(({ track, item }) => (
              <button
                key={track.id}
                type="button"
                onClick={() => onPlayTrack(track, item)}
                className="text-left p-4 rounded-2xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 shadow-sm hover:border-brand-orange/50 transition-colors group"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-orange">
                    SOS Mini
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-brand-orange/12 text-brand-orange flex items-center justify-center group-hover:bg-brand-orange group-hover:text-white transition-colors">
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                  </span>
                </div>
                <p className="font-semibold text-sm line-clamp-2">
                  {getTrackDisplayTitle(track)}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
