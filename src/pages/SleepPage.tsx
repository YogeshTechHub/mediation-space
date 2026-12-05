import {
  CloudMoon,
  Moon,
  Play,
  Timer,
  Volume2,
} from 'lucide-react';
import type { CatalogItem, CatalogTrack, OfflineTrackRecord } from '../types/catalog';
import type { PlayTrackOptions } from '../components/AudioPlayer';
import {
  useCatalog,
  getNextUncompletedTrack,
} from '../data/catalog';

interface SleepPageProps {
  completedTrackIds: string[];
  offlineMap: Record<string, OfflineTrackRecord>;
  sleepTimerMinutes: number | null;
  nightMode: boolean;
  onSetSleepTimer: (minutes: number | null) => void;
  onPlayTrack: (
    track: CatalogTrack,
    item: CatalogItem,
    options?: PlayTrackOptions,
  ) => void;
  onOpenPack: (item: CatalogItem) => void;
  onNavigateVethathiri?: () => void;
}

const TIMER_OPTIONS: Array<{ label: string; value: number | null }> = [
  { label: 'Off', value: null },
  { label: '15m', value: 15 },
  { label: '30m', value: 30 },
  { label: '45m', value: 45 },
  { label: '60m', value: 60 },
];

export function SleepPage({
  completedTrackIds,
  offlineMap,
  sleepTimerMinutes,
  nightMode,
  onSetSleepTimer,
  onPlayTrack,
  onOpenPack,
}: SleepPageProps) {
  const catalog = useCatalog();
  const sleepItems = catalog.sections.sleep ?? [];
  const featured = sleepItems[0];
  const featuredTrack = featured
    ? getNextUncompletedTrack(featured, completedTrackIds)
    : undefined;

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400 mb-1">
            <Moon className="w-4 h-4" aria-hidden="true" />
            <span>{nightMode ? 'Sleep Night Mode Active' : 'Sleep Sanctuary'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            Sleepcasts &amp; Night Sounds
          </h1>
          <p
            className={`text-sm mt-1 ${
              nightMode ? 'text-slate-400' : 'text-stone-600 dark:text-slate-400'
            }`}
          >
            Low-brightness audio crafted to help you drift off effortlessly.
          </p>
        </div>

        {/* Sleep Timer Selector */}
        <div
          role="group"
          aria-label="Sleep timer"
          className={`inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-2xl border self-start ${
            nightMode
              ? 'bg-slate-900/90 border-slate-800'
              : 'bg-white dark:bg-brand-twilight border-stone-200/80 dark:border-slate-800'
          }`}
        >
          <Timer className="w-4 h-4 text-indigo-400 ml-2 mr-1" aria-hidden="true" />
          {TIMER_OPTIONS.map((opt) => {
            const active = sleepTimerMinutes === opt.value;
            return (
              <button
                key={opt.label}
                type="button"
                aria-pressed={active}
                onClick={() => onSetSleepTimer(opt.value)}
                className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-indigo-500 text-white'
                    : nightMode
                      ? 'text-slate-300 hover:text-white'
                      : 'text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Featured Evening Sleepcast */}
      {featured && featuredTrack && (
        <section
          className={`rounded-3xl p-6 sm:p-7 border transition-colors ${
            nightMode
              ? 'bg-gradient-to-br from-[#1E293B] to-[#0F172A] border-slate-800 text-slate-100'
              : 'bg-gradient-to-br from-brand-dusk to-brand-twilight border-slate-800 text-slate-100'
          }`}
        >
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-5">
            <div className="space-y-2.5 max-w-xl">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider px-3 py-1 rounded-full bg-indigo-500/20 text-indigo-300">
                <CloudMoon className="w-3.5 h-3.5" aria-hidden="true" />
                Tonight&apos;s Wind-Down
              </span>
              <h2 className="text-2xl font-bold">{featured.title}</h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                {featured.description}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onPlayTrack(featuredTrack, featured)}
                className="min-h-[44px] inline-flex items-center gap-2 px-6 py-3 rounded-2xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold shadow-lg transition-colors"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Listen Now</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenPack(featured)}
                className="min-h-[44px] px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold transition-colors"
              >
                All Tracks ({featured.tracks.length})
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Sleep Collections Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {sleepItems.map((item) => {
          const offlineCount = item.tracks.filter(
            (t) => offlineMap[t.id]?.status === 'downloaded',
          ).length;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenPack(item)}
              className={`text-left rounded-3xl p-5 border transition-colors flex flex-col justify-between gap-4 ${
                nightMode
                  ? 'bg-[#1E293B]/70 border-slate-800 hover:border-indigo-500/50 text-slate-100'
                  : 'bg-white dark:bg-brand-twilight border-stone-200/80 dark:border-slate-800 hover:border-indigo-400/50'
              }`}
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-400">
                    {item.category}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-xs ${
                      nightMode ? 'text-slate-400' : 'text-stone-500 dark:text-slate-400'
                    }`}
                  >
                    <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {item.tracks.length} tracks
                  </span>
                </div>
                <h3 className="text-base font-bold">{item.title}</h3>
                <p
                  className={`text-xs mt-1 line-clamp-2 leading-relaxed ${
                    nightMode ? 'text-slate-400' : 'text-stone-600 dark:text-slate-400'
                  }`}
                >
                  {item.description}
                </p>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className="text-indigo-400 font-semibold">Open collection</span>
                {offlineCount > 0 && (
                  <span className="text-emerald-400 font-medium">
                    {offlineCount} offline
                  </span>
                )}
              </div>
            </button>
          );
        })}
      </section>
    </div>
  );
}
