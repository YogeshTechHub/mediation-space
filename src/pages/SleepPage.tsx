import {
  Clock,
  CloudMoon,
  Flower2,
  Moon,
  Play,
  Repeat,
  Timer,
  Volume2,
} from 'lucide-react';
import type { CatalogItem, CatalogTrack, OfflineTrackRecord } from '../types/catalog';
import type { PlayTrackOptions } from '../components/AudioPlayer';
import {
  catalog,
  formatTime,
  getNextUncompletedTrack,
  getTrackDisplayTitle,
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
  onNavigateVethathiri,
}: SleepPageProps) {
  const sleepItems = catalog.sections.sleep ?? [];
  const featured = sleepItems[0];
  const featuredTrack = featured
    ? getNextUncompletedTrack(featured, completedTrackIds)
    : undefined;
  const vethathiriItem = catalog.sections.vethathiri?.[0];
  const bodyRelaxationTrack =
    vethathiriItem?.tracks.find((t) => t.isPriorityPick) ??
    vethathiriItem?.tracks[0];

  return (
    <div className="space-y-6 pb-8">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400 mb-1">
            <Moon className="w-4 h-4" />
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
          className={`inline-flex items-center gap-1.5 p-1.5 rounded-2xl border self-start ${
            nightMode
              ? 'bg-slate-900/90 border-slate-800'
              : 'bg-white dark:bg-brand-twilight border-stone-200/80 dark:border-slate-800'
          }`}
        >
          <Timer className="w-4 h-4 text-indigo-400 ml-2 mr-1" />
          {TIMER_OPTIONS.map((opt) => {
            const active = sleepTimerMinutes === opt.value;
            return (
              <button
                key={opt.label}
                type="button"
                onClick={() => onSetSleepTimer(opt.value)}
                className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-indigo-500 text-white'
                    : nightMode
                      ? 'text-slate-400 hover:text-slate-200'
                      : 'text-stone-600 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-slate-800'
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
                <CloudMoon className="w-3.5 h-3.5" />
                Tonight&apos;s Wind-Down
              </span>
              <h2 className="text-2xl font-bold">{featured.title}</h2>
              <p className="text-sm text-slate-300 leading-relaxed">
                {featured.description}
              </p>
            </div>

            <div className="flex items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => onPlayTrack(featuredTrack, featured)}
                className="inline-flex items-center gap-2 px-6 py-3.5 rounded-2xl bg-indigo-500 hover:bg-indigo-400 text-white text-sm font-semibold shadow-lg transition-transform active:scale-95"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Listen Now</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenPack(featured)}
                className="px-4 py-3.5 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-sm font-semibold transition-colors"
              >
                All Tracks ({featured.tracks.length})
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Featured Vethathiri Maharishi Body Relaxation Pick */}
      {vethathiriItem && bodyRelaxationTrack && (
        <section
          aria-label="Featured Body Relaxation by Vethathiri Maharishi"
          className="rounded-3xl p-6 border border-amber-500/30 bg-gradient-to-br from-amber-950/90 via-slate-900 to-violet-950/90 text-slate-100 shadow-md"
        >
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div className="space-y-2 max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider px-3 py-1 rounded-full bg-amber-500/20 text-amber-200 border border-amber-400/30">
                  <Flower2 className="w-3.5 h-3.5 text-amber-300" />
                  Vethathiri Maharishi · Sleep &amp; Body/Mind Relaxation
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-slate-300 font-medium">
                  <Clock className="w-3.5 h-3.5 text-amber-300" />
                  {formatTime(bodyRelaxationTrack.durationSeconds ?? 1110)}
                </span>
              </div>

              <h2 className="text-xl sm:text-2xl font-bold">
                {getTrackDisplayTitle(bodyRelaxationTrack)}
                {bodyRelaxationTrack.tamilTitle ? (
                  <span className="ml-2 text-sm font-medium text-amber-200/90">
                    · {bodyRelaxationTrack.tamilTitle}
                  </span>
                ) : null}
              </h2>

              <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                {bodyRelaxationTrack.description}
              </p>
              {bodyRelaxationTrack.posture && (
                <p className="text-xs text-amber-200/90">
                  <strong>Posture:</strong> {bodyRelaxationTrack.posture}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() =>
                  onPlayTrack(bodyRelaxationTrack, vethathiriItem, {
                    nightMode: true,
                  })
                }
                className="inline-flex items-center gap-2 px-5 py-3 rounded-2xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-bold shadow-md transition-transform active:scale-95"
              >
                <Play className="w-4 h-4 fill-current" />
                <span>Play Now</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onPlayTrack(bodyRelaxationTrack, vethathiriItem, {
                    loop: true,
                    nightMode: true,
                  })
                }
                className="inline-flex items-center gap-2 px-4 py-3 rounded-2xl bg-violet-600/80 hover:bg-violet-500 text-white text-sm font-semibold transition-colors"
              >
                <Repeat className="w-4 h-4" />
                <span>Loop for Sleep</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onNavigateVethathiri
                    ? onNavigateVethathiri()
                    : onOpenPack(vethathiriItem)
                }
                className="px-4 py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs sm:text-sm font-semibold transition-colors"
              >
                SKY Sanctuary (12)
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
              className={`text-left rounded-3xl p-5 border transition-all flex flex-col justify-between gap-4 ${
                nightMode
                  ? 'bg-[#1E293B]/70 border-slate-800 hover:border-indigo-500/50 text-slate-100'
                  : 'bg-white dark:bg-brand-twilight border-stone-200/80 dark:border-slate-800 hover:border-indigo-400/50'
              }`}
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-indigo-500/15 text-indigo-400">
                    {item.category}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 text-xs ${
                      nightMode ? 'text-slate-400' : 'text-stone-500 dark:text-slate-400'
                    }`}
                  >
                    <Volume2 className="w-3.5 h-3.5" />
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
