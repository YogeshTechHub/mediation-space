import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Film,
  Headphones,
  Play,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  CatalogItem,
  CatalogSection,
  CatalogTrack,
  OfflineTrackRecord,
} from '../types/catalog';
import {
  formatTime,
  getExploreItems,
  useCatalog,
  getExploreTagCounts,
  getPackProgress,
  getReliableItemDurationMinutes,
  getReliableItemLanguage,
  getTrackDisplayTitle,
  isVideoTrack,
  itemHasExploreTag,
  searchExploreTracks,
} from '../data/catalog';

interface ExplorePageProps {
  completedTrackIds: string[];
  offlineMap: Record<string, OfflineTrackRecord>;
  onOpenPack: (item: CatalogItem) => void;
  onPlayTrack?: (track: CatalogTrack, item: CatalogItem) => void;
}

type DurationFilter = 'all' | 'short' | 'medium' | 'long';
type LanguageFilter = 'all' | 'English' | 'Tamil';

const EXPLORE_TABS: Array<{ id: CatalogSection | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'packs', label: 'Packs' },
  { id: 'singles', label: 'Singles' },
  { id: 'kids', label: 'Kids' },
  { id: 'minis', label: 'Minis & SOS' },
  { id: 'animations', label: 'Animations' },
];

const DURATION_OPTIONS: Array<{ id: DurationFilter; label: string }> = [
  { id: 'all', label: 'All durations' },
  { id: 'short', label: '≤ 20 min' },
  { id: 'medium', label: '21–60 min' },
  { id: 'long', label: '60+ min' },
];

const LANGUAGE_OPTIONS: Array<{ id: LanguageFilter; label: string }> = [
  { id: 'all', label: 'All languages' },
  { id: 'English', label: 'English' },
  { id: 'Tamil', label: 'Tamil' },
];

function matchesDurationFilter(item: CatalogItem, filter: DurationFilter): boolean {
  if (filter === 'all') return true;
  const mins = getReliableItemDurationMinutes(item);
  if (mins === null) return false;
  if (filter === 'short') return mins <= 20;
  if (filter === 'medium') return mins > 20 && mins <= 60;
  return mins > 60;
}

function matchesLanguageFilter(item: CatalogItem, filter: LanguageFilter): boolean {
  if (filter === 'all') return true;
  return getReliableItemLanguage(item) === filter;
}

function matchesSearchQuery(item: CatalogItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return (
    item.title.toLowerCase().includes(q) ||
    item.category.toLowerCase().includes(q) ||
    item.description.toLowerCase().includes(q) ||
    Boolean(item.tags?.some((tag) => tag.toLowerCase().includes(q))) ||
    item.tracks.some(
      (t) =>
        getTrackDisplayTitle(t).toLowerCase().includes(q) ||
        t.name.toLowerCase().includes(q) ||
        Boolean(t.tamilTitle?.toLowerCase().includes(q)) ||
        Boolean(t.description?.toLowerCase().includes(q)),
    )
  );
}

export function ExplorePage({
  completedTrackIds,
  offlineMap,
  onOpenPack,
  onPlayTrack,
}: ExplorePageProps) {
  const [activeSection, setActiveSection] = useState<CatalogSection | 'all'>('all');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [downloadedOnly, setDownloadedOnly] = useState(false);
  const [durationFilter, setDurationFilter] = useState<DurationFilter>('all');
  const [languageFilter, setLanguageFilter] = useState<LanguageFilter>('all');
  const [showAllTracks, setShowAllTracks] = useState(false);

  const catalog = useCatalog();
  const exploreItems = useMemo(() => getExploreItems(), [catalog]);
  const totalCollections = exploreItems.length;
  const totalTracks = useMemo(
    () => exploreItems.reduce((sum, item) => sum + item.tracks.length, 0),
    [exploreItems],
  );

  const downloadedTrackIds = useMemo(() => {
    const ids = new Set<string>();
    for (const [id, rec] of Object.entries(offlineMap)) {
      if (rec.status === 'downloaded') ids.add(id);
    }
    return ids;
  }, [offlineMap]);

  const baseSectionItems = useMemo(() => {
    if (activeSection === 'all') return exploreItems;
    return exploreItems.filter((item) => item.section === activeSection);
  }, [activeSection, exploreItems]);

  // All filters except tag itself, so tag counts reflect the active section, search,
  // downloaded-only, duration, and language filters dynamically.
  const itemsBeforeTagFilter = useMemo(() => {
    return baseSectionItems.filter((item) => {
      if (downloadedOnly && !item.tracks.some((track) => downloadedTrackIds.has(track.id))) {
        return false;
      }
      if (!matchesDurationFilter(item, durationFilter)) return false;
      if (!matchesLanguageFilter(item, languageFilter)) return false;
      if (!matchesSearchQuery(item, searchQuery)) return false;
      return true;
    });
  }, [
    baseSectionItems,
    downloadedOnly,
    downloadedTrackIds,
    durationFilter,
    languageFilter,
    searchQuery,
  ]);

  const tagCounts = useMemo(
    () => getExploreTagCounts(itemsBeforeTagFilter),
    [itemsBeforeTagFilter],
  );

  const effectiveSelectedTag = useMemo(() => {
    if (selectedTag === 'all') return 'all';
    return tagCounts.some((t) => t.tag === selectedTag) ? selectedTag : 'all';
  }, [selectedTag, tagCounts]);

  useEffect(() => {
    if (selectedTag !== 'all' && !tagCounts.some((t) => t.tag === selectedTag)) {
      setSelectedTag('all');
    }
  }, [selectedTag, tagCounts]);

  useEffect(() => {
    setShowAllTracks(false);
  }, [searchQuery, activeSection, effectiveSelectedTag, downloadedOnly, durationFilter, languageFilter]);

  const items = useMemo(() => {
    if (effectiveSelectedTag === 'all') return itemsBeforeTagFilter;
    return itemsBeforeTagFilter.filter((item) =>
      itemHasExploreTag(item, effectiveSelectedTag),
    );
  }, [itemsBeforeTagFilter, effectiveSelectedTag]);

  const trimmedSearch = searchQuery.trim();
  const matchingTracks = useMemo(() => {
    if (!trimmedSearch) return [];
    const scopedItems = baseSectionItems.filter((item) => {
      if (downloadedOnly && !item.tracks.some((track) => downloadedTrackIds.has(track.id))) {
        return false;
      }
      if (!matchesDurationFilter(item, durationFilter)) return false;
      if (!matchesLanguageFilter(item, languageFilter)) return false;
      if (effectiveSelectedTag !== 'all' && !itemHasExploreTag(item, effectiveSelectedTag)) {
        return false;
      }
      return true;
    });

    const rawMatches = searchExploreTracks(trimmedSearch, scopedItems);
    if (!downloadedOnly) return rawMatches;
    return rawMatches.filter((m) => downloadedTrackIds.has(m.track.id));
  }, [
    trimmedSearch,
    baseSectionItems,
    downloadedOnly,
    downloadedTrackIds,
    durationFilter,
    languageFilter,
    effectiveSelectedTag,
  ]);

  const visibleTracks = showAllTracks ? matchingTracks : matchingTracks.slice(0, 24);
  const hasActiveFilters =
    activeSection !== 'all' ||
    effectiveSelectedTag !== 'all' ||
    downloadedOnly ||
    durationFilter !== 'all' ||
    languageFilter !== 'all' ||
    trimmedSearch.length > 0;

  const handleResetFilters = () => {
    setActiveSection('all');
    setSelectedTag('all');
    setSearchQuery('');
    setDownloadedOnly(false);
    setDurationFilter('all');
    setLanguageFilter('all');
  };

  return (
    <div className="space-y-4 pb-8">
      <header>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Meditate &amp; Explore</h1>
        <p className="text-sm text-stone-600 dark:text-slate-400 mt-1">
          {totalCollections} collections • {totalTracks} guided sessions &amp; animations
        </p>
      </header>

      {/* Search + Downloaded Filter */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search
            className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search packs, tracks, topics, or animations..."
            aria-label="Search meditations"
            className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-2xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-brand-orange/40"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Clear search"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] flex items-center justify-center rounded-xl text-stone-400 hover:text-stone-600 dark:hover:text-slate-200"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={() => setDownloadedOnly((prev) => !prev)}
          aria-pressed={downloadedOnly}
          className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-medium border transition-colors shrink-0 ${
            downloadedOnly
              ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
              : 'border-stone-200/80 dark:border-slate-800 bg-white dark:bg-brand-twilight text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800'
          }`}
        >
          <Download className="w-4 h-4" aria-hidden="true" />
          <span>Downloaded Only ({downloadedTrackIds.size})</span>
        </button>
      </div>

      {/* Section Filter Chips */}
      <div
        className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
        role="group"
        aria-label="Filter by section"
      >
        {EXPLORE_TABS.map((tab) => {
          const isActive = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              aria-pressed={isActive}
              className={`px-4 py-2 min-h-[36px] rounded-2xl text-xs font-semibold whitespace-nowrap transition-colors shrink-0 ${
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

      {/* Category Tag Filter Chips */}
      {tagCounts.length > 0 && (
        <div
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1"
          role="group"
          aria-label="Filter by topic tag"
        >
          <button
            type="button"
            onClick={() => setSelectedTag('all')}
            aria-pressed={effectiveSelectedTag === 'all'}
            className={`px-3.5 py-1.5 min-h-[36px] rounded-2xl text-xs font-semibold whitespace-nowrap transition-colors shrink-0 border ${
              effectiveSelectedTag === 'all'
                ? 'border-brand-orange bg-brand-orange/15 text-brand-orange'
                : 'bg-white dark:bg-brand-twilight border-stone-200/80 dark:border-slate-800 text-stone-600 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800'
            }`}
          >
            All tags ({itemsBeforeTagFilter.length})
          </button>

          {tagCounts.map((entry) => {
            const isActive = effectiveSelectedTag === entry.tag;
            return (
              <button
                key={entry.tag}
                type="button"
                onClick={() =>
                  setSelectedTag((prev) => (prev === entry.tag ? 'all' : entry.tag))
                }
                aria-pressed={isActive}
                className={`px-3.5 py-1.5 min-h-[36px] rounded-2xl text-xs font-semibold whitespace-nowrap transition-colors shrink-0 border ${
                  isActive
                    ? 'border-brand-orange bg-brand-orange/15 text-brand-orange'
                    : 'bg-white dark:bg-brand-twilight border-stone-200/80 dark:border-slate-800 text-stone-600 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-slate-800'
                }`}
              >
                {entry.label} ({entry.count})
              </button>
            );
          })}
        </div>
      )}

      {/* Duration & Language Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-slate-300">
          <span className="sr-only">Filter by duration</span>
          <select
            value={durationFilter}
            onChange={(e) => setDurationFilter(e.target.value as DurationFilter)}
            aria-label="Filter by duration"
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 text-xs font-medium text-stone-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-orange/40"
          >
            {DURATION_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="inline-flex items-center gap-1.5 text-xs text-stone-600 dark:text-slate-300">
          <span className="sr-only">Filter by language</span>
          <select
            value={languageFilter}
            onChange={(e) => setLanguageFilter(e.target.value as LanguageFilter)}
            aria-label="Filter by language"
            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 text-xs font-medium text-stone-700 dark:text-slate-200 focus:outline-none focus:ring-2 focus:ring-brand-orange/40"
          >
            {LANGUAGE_OPTIONS.map((opt) => (
              <option key={opt.id} value={opt.id}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        {hasActiveFilters && (
          <button
            type="button"
            onClick={handleResetFilters}
            className="min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold text-brand-orange hover:bg-brand-orange/10 transition-colors"
          >
            Reset filters
          </button>
        )}
      </div>

      {/* Track Search Results (shown alongside matching packs when search is non-empty) */}
      {trimmedSearch.length > 0 && matchingTracks.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
              Matching Tracks ({matchingTracks.length})
            </h2>
          </div>

          <div className="space-y-2">
            {visibleTracks.map(({ track, item }) => {
              const isDownloaded = downloadedTrackIds.has(track.id);
              const isVideo = isVideoTrack(track);
              return (
                <div
                  key={`${item.id}-${track.id}`}
                  className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 shadow-sm"
                >
                  <button
                    type="button"
                    onClick={() => onOpenPack(item)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <div className="w-10 h-10 rounded-xl bg-brand-sand dark:bg-slate-800 text-stone-600 dark:text-slate-300 flex items-center justify-center shrink-0">
                      {isVideo ? (
                        <Film className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Headphones className="w-4 h-4" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">
                        {getTrackDisplayTitle(track)}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-slate-400 truncate">
                        {item.title}
                        {track.durationSeconds ? ` • ${formatTime(track.durationSeconds)}` : ''}
                        {isDownloaded ? ' • Offline' : ''}
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      onPlayTrack ? onPlayTrack(track, item) : onOpenPack(item)
                    }
                    aria-label={`Play ${getTrackDisplayTitle(track)}`}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-brand-orange text-white text-xs font-semibold shadow-sm hover:opacity-95 transition-opacity shrink-0"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                    <span>Play</span>
                  </button>
                </div>
              );
            })}
          </div>

          {matchingTracks.length > 24 && (
            <button
              type="button"
              onClick={() => setShowAllTracks((prev) => !prev)}
              className="text-xs font-semibold text-brand-orange hover:underline min-h-[36px] px-2"
            >
              {showAllTracks
                ? 'Show fewer tracks'
                : `Show all ${matchingTracks.length} matching tracks`}
            </button>
          )}
        </section>
      )}

      {/* Results Grid */}
      {items.length === 0 && matchingTracks.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-8 text-center">
          <Sparkles className="w-8 h-8 text-brand-orange mx-auto mb-3 opacity-80" aria-hidden="true" />
          <h2 className="text-base font-bold">No matching sessions found</h2>
          <p className="text-xs text-stone-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
            {downloadedOnly
              ? 'No downloaded tracks match this filter yet. Turn off "Downloaded Only" to browse and cache tracks.'
              : 'Try a different keyword like "Basics", "Stress", "Focus", or "Sleep".'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-4 inline-flex items-center justify-center px-4 py-2 min-h-[40px] rounded-xl bg-brand-orange/15 text-brand-orange text-xs font-semibold"
            >
              Reset all filters
            </button>
          )}
        </div>
      ) : items.length > 0 ? (
        <section className="space-y-3">
          {trimmedSearch.length > 0 && (
            <h2 className="text-sm font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
              Matching Collections ({items.length})
            </h2>
          )}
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
                            <Download className="w-3.5 h-3.5" aria-hidden="true" />
                            {offlineInPack}
                          </span>
                        )}
                        {isAnimation ? (
                          <Film className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Headphones className="w-4 h-4" aria-hidden="true" />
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
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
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
        </section>
      ) : null}
    </div>
  );
}
