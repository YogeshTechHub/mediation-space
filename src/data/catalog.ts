import rawCatalog from './catalog.json';
import type { CatalogData, CatalogItem, CatalogSection, CatalogTrack } from '../types/catalog';

export const catalog: CatalogData = rawCatalog as CatalogData;

export function getAllCatalogItems(): CatalogItem[] {
  const sections: CatalogSection[] = [
    'packs',
    'singles',
    'sleep',
    'kids',
    'minis',
    'animations',
    'vethathiri',
    'music',
  ];
  return sections.flatMap((section) => catalog.sections[section] ?? []);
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
