import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Headphones,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type { CatalogItem, CatalogSection, OfflineTrackRecord } from '../types/catalog';
import { catalog, getPackProgress } from '../data/catalog';

interface ExplorePageProps {
  completedTrackIds: string[];
  offlineMap: Record<string, OfflineTrackRecord>;
  onOpenPack: (item: CatalogItem) => void;
}

const EXPLORE_TABS: Array<{ id: CatalogSection | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'packs', label: 'Packs' },
  { id: 'singles', label: 'Singles' },
  { id: 'kids', label: 'Kids' },
  { id: 'minis', label: 'Minis & SOS' },
  { id: 'animations', label: 'Animations' },
];

export function ExplorePage({
  completedTrackIds,
  offlineMap,
  onOpenPack,
}: ExplorePageProps) {
  const [activeSection, setActiveSection] = useState<CatalogSection | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [downloadedOnly, setDownloadedOnly] = useState(false);

  const downloadedTrackIds = useMemo(() => {
    const ids = new Set<string>();
    for (const [id, rec] of Object.entries(offlineMap)) {
      if (rec.status === 'downloaded') ids.add(id);
    }
    return ids;
  }, [offlineMap]);

  const items = useMemo(() => {
    const sectionsToInclude: CatalogSection[] =
      activeSection === 'all'
        ? ['packs', 'singles', 'kids', 'minis', 'animations']
        : [activeSection];

    let list = sectionsToInclude.flatMap((sec) => catalog.sections[sec] ?? []);

    if (downloadedOnly) {
      list = list.filter((item) =>
        item.tracks.some((track) => downloadedTrackIds.has(track.id)),
      );
    }

    const q = searchQuery.trim().toLowerCase();
    if (q) {
      list = list.filter(
        (item) =>
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.tags?.some((tag) => tag.toLowerCase().includes(q)) ||
          item.tracks.some((t) =>
            (t.title || t.name).toLowerCase().includes(q),
          ),
      );
    }

    return list;
  }, [activeSection, searchQuery, downloadedOnly, downloadedTrackIds]);

  return (
    <div className="space-y-5 pb-8">
      <header>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Meditate &amp; Explore</h1>
        <p className="text-sm text-stone-600 dark:text-slate-400 mt-1">
          {catalog.stats.totalFolders} collections • {catalog.stats.totalFiles} guided sessions &amp; animations
        </p>
      </header>

      {/* Search + Downloaded Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search packs, topics, singles, or animations..."
            aria-label="Search meditations"
            className="w-full pl-10 pr-9 py-2.5 rounded-2xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-brand-orange/40"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-stone-400 hover:text-stone-600"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setDownloadedOnly((prev) => !prev)}
          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl text-sm font-medium border transition-colors shrink-0 ${
            downloadedOnly
              ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'border-stone-200/80 dark:border-slate-800 bg-white dark:bg-brand-twilight text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800'
          }`}
        >
          <Download className="w-4 h-4" />
          <span>Downloaded Only ({downloadedTrackIds.size})</span>
        </button>
      </div>

      {/* Section Filter Chips */}
      <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
        {EXPLORE_TABS.map((tab) => {
          const isActive = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={`px-4 py-2 rounded-2xl text-xs font-semibold whitespace-nowrap transition-colors ${
                isActive
                  ? 'bg-brand-orange text-white shadow-sm'
                  : 'bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 text-stone-600 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Results Grid */}
      {items.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-8 text-center">
          <Sparkles className="w-8 h-8 text-brand-orange mx-auto mb-3 opacity-80" />
          <h2 className="text-base font-bold">No matching sessions found</h2>
          <p className="text-xs text-stone-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            {downloadedOnly
              ? 'No downloaded tracks match this filter yet. Turn off "Downloaded Only" to browse and cache tracks.'
              : 'Try a different keyword like "Basics", "Stress", "Focus", or "Sleep".'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((item) => {
            const progress = getPackProgress(item, completedTrackIds);
            const offlineInPack = item.tracks.filter((t) =>
              downloadedTrackIds.has(t.id),
            ).length;
            const isAnimation = item.section === 'animations';

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenPack(item)}
                className="text-left rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-5 shadow-sm hover:shadow-md hover:border-brand-orange/40 transition-all flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span
                      className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full"
                      style={{
                        backgroundColor: `${item.colorPalette.primary}1A`,
                        color: item.colorPalette.accent || item.colorPalette.primary,
                      }}
                    >
                      {item.category}
                    </span>

                    <div className="flex items-center gap-1.5 text-xs text-stone-500 dark:text-slate-400">
                      {offlineInPack > 0 && (
                        <span
                          className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400 font-medium"
                          title={`${offlineInPack} tracks downloaded`}
                        >
                          <Download className="w-3.5 h-3.5" />
                          {offlineInPack}
                        </span>
                      )}
                      {isAnimation ? (
                        <Film className="w-4 h-4" />
                      ) : (
                        <Headphones className="w-4 h-4" />
                      )}
                      <span>{item.tracks.length}</span>
                    </div>
                  </div>

                  <h3 className="text-base font-bold tracking-tight line-clamp-1">
                    {item.title}
                  </h3>
                  <p className="text-xs text-stone-600 dark:text-slate-400 mt-1 line-clamp-2 leading-relaxed">
                    {item.description}
                  </p>
                </div>

                {/* Progress Footer */}
                <div>
                  <div className="flex items-center justify-between text-[11px] font-medium text-stone-500 dark:text-slate-400 mb-1.5">
                    <span className="inline-flex items-center gap-1">
                      {progress.percent === 100 && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                      )}
                      {progress.completed}/{progress.total} completed
                    </span>
                    <span>{progress.percent}%</span>
                  </div>
                  <div className="h-1.5 rounded-full bg-stone-200/80 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full transition-all duration-300"
                      style={{
                        width: `${progress.percent}%`,
                        backgroundColor: item.colorPalette.primary,
                      }}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
