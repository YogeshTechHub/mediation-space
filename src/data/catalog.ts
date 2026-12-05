import { useSyncExternalStore } from 'react';
import { createLiveCatalog } from '../services/liveCatalog';
import rawCatalog from './catalog.json';
import type {
  CatalogData,
  CatalogItem,
  CatalogSection,
  CatalogTrack,
  TodayTimeGroup,
} from '../types/catalog';

const bundled = rawCatalog as CatalogData;
export const liveCatalog = createLiveCatalog(bundled, import.meta.env.VITE_CATALOG_REVISION);
// Non-React selectors and sync migrations consume this live ES module binding.
export let catalog = liveCatalog.getSnapshot();
export function useCatalog(): CatalogData {
  return useSyncExternalStore(liveCatalog.subscribe, liveCatalog.getSnapshot, liveCatalog.getSnapshot);
}

const GENERAL_SECTIONS: CatalogSection[] = [
  'packs',
  'singles',
  'sleep',
  'kids',
  'minis',
  'animations',
  'music',
];

const EXPLORE_SECTIONS: CatalogSection[] = [
  'packs',
  'singles',
  'kids',
  'minis',
  'animations',
];

const ENGLISH_SECTIONS = new Set<CatalogSection>([
  'packs',
  'singles',
  'sleep',
  'kids',
  'minis',
  'animations',
]);

const REDUNDANT_SECTION_TAGS = new Set<string>([
  'packs',
  'singles',
  'kids',
  'minis',
  'animations',
  'vethathiri',
  'music',
]);

const TAG_DISPLAY_LABELS: Record<string, string> = {
  'work-performance': 'Work & Performance',
  'sos-quick-resets': 'SOS & Quick Resets',
  sos: 'SOS',
  'on-the-go': 'On-the-go',
  'for-the-weekend': 'For The Weekend',
  'coping-with-cancer': 'Coping With Cancer',
  'ages-5-and-under': 'Ages 5 & Under',
  'ages-6-8': 'Ages 6–8',
  'ages-9-12': 'Ages 9–12',
};

function vethathiriIds(data: CatalogData) {
  return new Set(data.sections.vethathiri.flatMap(item => item.tracks.map(track => track.id)));
}
let vethathiriTrackIdSet = vethathiriIds(catalog);
liveCatalog.subscribe(() => {
  catalog = liveCatalog.getSnapshot();
  vethathiriTrackIdSet = vethathiriIds(catalog);
});

export function getAllCatalogItems(): CatalogItem[] {
  const sections: CatalogSection[] = [
    ...GENERAL_SECTIONS.slice(0, 6),
    'vethathiri',
    'music',
  ];
  return sections.flatMap((section) => catalog.sections[section] ?? []);
}

export function isVethathiriItem(
  item: Pick<CatalogItem, 'section'> | null | undefined,
): boolean {
  return Boolean(item && item.section === 'vethathiri');
}

export function isVethathiriTrackId(trackId: string): boolean {
  return vethathiriTrackIdSet.has(trackId);
}

export function getGeneralLibraryItems(): CatalogItem[] {
  return GENERAL_SECTIONS.flatMap((section) => catalog.sections[section] ?? []);
}

export function getExploreItems(): CatalogItem[] {
  return EXPLORE_SECTIONS.flatMap((section) => catalog.sections[section] ?? []);
}

export function getSessionTimeGroup(
  item: Pick<CatalogItem, 'section'> | null | undefined,
): TodayTimeGroup {
  return item?.section === 'sleep' ? 'night' : 'day';
}

export function normalizeExploreTag(tag: string): string {
  return tag
    .trim()
    .toLowerCase()
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function formatExploreTagLabel(normalizedTag: string): string {
  const mapped = TAG_DISPLAY_LABELS[normalizedTag];
  if (mapped) return mapped;
  return normalizedTag
    .split('-')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

export interface ExploreTagCount {
  tag: string;
  label: string;
  count: number;
}

export function getExploreTagCounts(
  items: CatalogItem[] = getExploreItems(),
): ExploreTagCount[] {
  const counts = new Map<string, Set<string>>();

  for (const item of items) {
    for (const rawTag of item.tags ?? []) {
      const normalized = normalizeExploreTag(rawTag);
      if (!normalized) continue;
      if (REDUNDANT_SECTION_TAGS.has(normalized) || normalized === item.section) {
        continue;
      }
      let itemIds = counts.get(normalized);
      if (!itemIds) {
        itemIds = new Set<string>();
        counts.set(normalized, itemIds);
      }
      itemIds.add(item.id);
    }
  }

  return Array.from(counts.entries())
    .map(([tag, itemIds]) => ({
      tag,
      label: formatExploreTagLabel(tag),
      count: itemIds.size,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function itemHasExploreTag(item: CatalogItem, selectedTag: string): boolean {
  const target = normalizeExploreTag(selectedTag);
  if (!target) return false;
  return (item.tags ?? []).some((rawTag) => normalizeExploreTag(rawTag) === target);
}

export function getReliableItemDurationMinutes(item: CatalogItem): number | null {
  if (!item.tracks || item.tracks.length === 0) return null;
  let totalSeconds = 0;
  for (const track of item.tracks) {
    if (
      typeof track.durationSeconds !== 'number' ||
      !Number.isFinite(track.durationSeconds) ||
      track.durationSeconds <= 0
    ) {
      return null;
    }
    totalSeconds += track.durationSeconds;
  }
  return Math.max(1, Math.round(totalSeconds / 60));
}

export function getReliableItemLanguage(
  item: CatalogItem,
): 'Tamil' | 'English' | null {
  if (
    item.section === 'vethathiri' ||
    (item.tags ?? []).some((t) => normalizeExploreTag(t) === 'tamil') ||
    item.tracks.some((t) => Boolean(t.tamilTitle && t.tamilTitle.trim().length > 0))
  ) {
    return 'Tamil';
  }
  if (ENGLISH_SECTIONS.has(item.section)) {
    return 'English';
  }
  return null;
}

export interface ExploreTrackMatch {
  track: CatalogTrack;
  item: CatalogItem;
}

export function searchExploreTracks(
  query: string,
  items: CatalogItem[] = getExploreItems(),
): ExploreTrackMatch[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  const matches: ExploreTrackMatch[] = [];
  for (const item of items) {
    for (const track of item.tracks) {
      const displayTitle = getTrackDisplayTitle(track).toLowerCase();
      const rawName = track.name.toLowerCase();
      const explicitTitle = track.title?.toLowerCase() ?? '';
      const tamilTitle = track.tamilTitle?.toLowerCase() ?? '';
      const description = track.description?.toLowerCase() ?? '';

      if (
        displayTitle.includes(q) ||
        rawName.includes(q) ||
        explicitTitle.includes(q) ||
        tamilTitle.includes(q) ||
        description.includes(q)
      ) {
        matches.push({ track, item });
      }
    }
  }
  return matches;
}

export function getTrackDisplayTitle(track: CatalogTrack): string {
  if (track.title && track.title.trim().length > 0) {
    return track.title.trim();
  }
  return track.name
    .replace(/\.(mp3|mp4|m4a|wav|flac|ogg)$/i, '')
    .replace(/^Headspace\s*-\s*/i, '')
    .trim();
}

export function isVideoTrack(track: CatalogTrack): boolean {
  return (
    track.extension.toLowerCase() === 'mp4' ||
    track.mimeType.toLowerCase().startsWith('video/')
  );
}

export function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(0)} KB`;
  const mb = kb / 1024;
  return `${mb.toFixed(1)} MB`;
}

export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const totalSec = Math.floor(seconds);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function getPackProgress(
  item: CatalogItem,
  completedTrackIds: string[],
): { completed: number; total: number; percent: number } {
  const total = item.tracks.length;
  if (total === 0) return { completed: 0, total: 0, percent: 0 };
  const completedSet = new Set(completedTrackIds);
  const completed = item.tracks.filter((t) => completedSet.has(t.id)).length;
  return {
    completed,
    total,
    percent: Math.round((completed / total) * 100),
  };
}

export function getNextUncompletedTrack(
  item: CatalogItem,
  completedTrackIds: string[],
): CatalogTrack | undefined {
  const completedSet = new Set(completedTrackIds);
  return item.tracks.find((t) => !completedSet.has(t.id)) ?? item.tracks[0];
}

export function findPackByTrackId(trackId: string): CatalogItem | undefined {
  return getAllCatalogItems().find((item) =>
    item.tracks.some((t) => t.id === trackId),
  );
}
