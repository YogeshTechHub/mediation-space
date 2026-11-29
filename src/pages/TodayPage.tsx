import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Clock,
  CloudRain,
  Flame,
  Heart,
  Play,
  Smile,
  Sparkles,
  Wind,
} from 'lucide-react';
import type { CatalogItem, CatalogTrack, SyncState } from '../types/catalog';
import {
  catalog,
  getAllCatalogItems,
  getNextUncompletedTrack,
  getPackProgress,
  getTrackDisplayTitle,
} from '../data/catalog';
import { BreathingOrb } from '../components/BreathingOrb';

interface TodayPageProps {
  syncState: SyncState;
  userName?: string | null;
  onPlayTrack: (track: CatalogTrack, item: CatalogItem) => void;
  onOpenPack: (item: CatalogItem) => void;
  onNavigateExplore: () => void;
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

function getTimeGreeting(hour: number): { greeting: string; subtitle: string; isEvening: boolean } {
  if (hour < 12) {
    return {
      greeting: 'Good morning',
      subtitle: 'Start your day with a calm, unhurried breath.',
      isEvening: false,
    };
  }
  if (hour < 17) {
    return {
      greeting: 'Good afternoon',
      subtitle: 'Take a quiet pause to reset your focus.',
      isEvening: false,
    };
  }
  if (hour < 21) {
    return {
      greeting: 'Good evening',
      subtitle: 'Gently set down the day and unwind.',
      isEvening: true,
    };
  }
  return {
    greeting: 'Winding down',
    subtitle: 'Soften into rest with a calming night session.',
    isEvening: true,
  };
}

export function TodayPage({
  syncState,
  userName,
  onPlayTrack,
  onOpenPack,
  onNavigateExplore,
}: TodayPageProps) {
  const [selectedMood, setSelectedMood] = useState<MoodId | null>(null);
  const [orbBreathing, setOrbBreathing] = useState(false);

  const hour = new Date().getHours();
  const { greeting, subtitle, isEvening } = getTimeGreeting(hour);
  const firstName = userName ? userName.split(' ')[0] : null;

  // Determine Hero Pack: latest in-progress pack, or evening sleepcast, or Basics
  const heroPack = useMemo<CatalogItem | undefined>(() => {
    const allItems = getAllCatalogItems();
    const resumeEntries = Object.values(syncState.resumePositions).sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );

    for (const entry of resumeEntries) {
      if (!entry.completed) {
        const found = allItems.find((item) => item.id === entry.packId);
        if (found) return found;
      }
    }

    // Check any partially completed pack
    const partialPack = catalog.sections.packs.find((pack) => {
      const prog = getPackProgress(pack, syncState.completedTrackIds);
      return prog.completed > 0 && prog.completed < prog.total;
    });
    if (partialPack) return partialPack;

    if (isEvening && catalog.sections.sleep.length > 0) {
      return catalog.sections.sleep[0];
    }
    return catalog.sections.packs[0] ?? allItems[0];
  }, [syncState.resumePositions, syncState.completedTrackIds, isEvening]);

  const heroTrack = heroPack
    ? getNextUncompletedTrack(heroPack, syncState.completedTrackIds)
    : undefined;
  const heroProgress = heroPack
    ? getPackProgress(heroPack, syncState.completedTrackIds)
    : { completed: 0, total: 0, percent: 0 };

  const moodRecommendation = useMemo(() => {
    if (!selectedMood) return null;
    const mood = MOODS.find((m) => m.id === selectedMood);
    if (!mood) return null;
    const allItems = getAllCatalogItems().filter((i) => i.tracks.length > 0);
    const match =
      allItems.find((item) =>
        mood.keywords.some(
          (kw) =>
            item.title.toLowerCase().includes(kw) ||
            item.category.toLowerCase().includes(kw) ||
            item.description.toLowerCase().includes(kw),
        ),
      ) ?? catalog.sections.minis[0] ?? catalog.sections.packs[0];
    return { mood, item: match };
  }, [selectedMood]);

  const sosMinis = useMemo(() => {
    const miniPack = catalog.sections.minis[0];
    if (!miniPack) return [];
    return miniPack.tracks.slice(0, 4).map((track) => ({ track, item: miniPack }));
  }, []);

  return (
    <div className="space-y-6 pb-8">
      {/* Greeting & Streak Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {greeting}
            {firstName ? `, ${firstName}` : ''}
          </h1>
          <p className="text-sm text-stone-600 dark:text-slate-400 mt-1">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 shadow-sm text-xs font-semibold">
            <Flame className="w-4 h-4 text-brand-orange" />
            <span>{syncState.streaks.currentStreak} day streak</span>
          </div>
          <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 shadow-sm text-xs font-semibold">
            <Clock className="w-4 h-4 text-brand-sage" />
            <span>{syncState.streaks.totalMinutesMeditated} mins</span>
          </div>
        </div>
      </header>

      {/* Hero Card: Continue Pack / Daily Pick */}
      {heroPack && heroTrack && (
        <section
          aria-label="Daily Pick"
          className="relative overflow-hidden rounded-3xl p-6 sm:p-7 text-white shadow-lg"
          style={{
            background: `linear-gradient(135deg, ${heroPack.colorPalette.primary} 0%, ${heroPack.colorPalette.accent || heroPack.colorPalette.secondary} 100%)`,
          }}
        >
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="space-y-3 max-w-xl">
              <span className="inline-block text-xs font-semibold uppercase tracking-wider px-3 py-1 rounded-full bg-white/20 backdrop-blur-sm">
                {heroProgress.completed > 0 ? 'Continue Pack' : isEvening ? 'Evening Pick' : 'Daily Pick'}
              </span>
              <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
                {heroPack.title}
              </h2>
              <p className="text-sm text-white/90 leading-relaxed">
                Up next: <span className="font-semibold">{getTrackDisplayTitle(heroTrack)}</span>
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

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onPlayTrack(heroTrack, heroPack)}
                className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-2xl bg-white text-brand-slate font-bold text-sm shadow-md hover:bg-stone-50 transition-transform active:scale-95"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Play Now</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenPack(heroPack)}
                className="inline-flex items-center gap-1.5 px-4 py-3.5 rounded-2xl bg-white/20 hover:bg-white/30 text-white font-semibold text-sm transition-colors"
              >
                <span>Sessions</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </section>
      )}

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
                  onClick={() => setSelectedMood(active ? null : id)}
                  className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-medium border transition-all ${
                    active
                      ? 'border-brand-orange bg-brand-orange/10 text-brand-orange dark:text-brand-amber'
                      : 'border-stone-200 dark:border-slate-700 bg-brand-sand/60 dark:bg-slate-900/50 hover:bg-stone-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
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
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-orange text-white text-xs font-semibold shrink-0 self-start sm:self-auto"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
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
            onClick={() => setOrbBreathing((prev) => !prev)}
            className="w-full py-2.5 rounded-2xl text-xs font-semibold bg-brand-orange/12 text-brand-orange hover:bg-brand-orange/20 transition-colors"
          >
            {orbBreathing ? 'Pause Breathing' : 'Begin Breathing'}
          </button>
        </section>
      </div>

      {/* Quick-Start Minis / SOS */}
      {sosMinis.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold">Quick-Start Minis &amp; SOS</h3>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Short 2–3 minute resets whenever you need grounding
              </p>
            </div>
            <button
              type="button"
              onClick={onNavigateExplore}
              className="text-xs font-semibold text-brand-orange hover:underline inline-flex items-center gap-1"
            >
              <span>Browse all 929 tracks</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {sosMinis.map(({ track, item }) => (
              <button
                key={track.id}
                type="button"
                onClick={() => onPlayTrack(track, item)}
                className="text-left p-4 rounded-2xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 shadow-sm hover:border-brand-orange/50 transition-all group"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-brand-orange">
                    SOS Mini
                  </span>
                  <span className="w-8 h-8 rounded-xl bg-brand-orange/12 text-brand-orange flex items-center justify-center group-hover:bg-brand-orange group-hover:text-white transition-colors">
                    <Play className="w-3.5 h-3.5 fill-current" />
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
