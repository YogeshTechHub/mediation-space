import type { CatalogData, CatalogSection } from '../types/catalog';

const sections: CatalogSection[] = ['packs', 'singles', 'sleep', 'kids', 'minis', 'animations', 'vethathiri', 'music'];
const cacheKey = 'mediation-space.live-catalog.v1';
const catalogLimit = 4 * 1024 * 1024;
const record = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const text = (x: unknown): x is string => typeof x === 'string';
const strings = (x: unknown) => Array.isArray(x) && x.every(text);
const count = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
const id = (x: unknown): x is string => text(x) && /^[\w-]{1,256}$/.test(x) && !(x in Object.prototype) && x !== 'prototype';
const digest = (x: unknown): x is string => text(x) && /^[0-9a-f]{64}$/.test(x);
const optional = (x: unknown, valid: (v: unknown) => boolean) => x === undefined || valid(x);

/** Accept or reject an entire snapshot: never publish partially usable sections. */
export function isCatalogData(value: unknown): value is CatalogData {
  if (!record(value)) return false;
  const { stats, sections: data, musicMetadata: music } = value;
  if (!record(stats) || !count(stats.totalFolders) || !count(stats.totalFiles) || !record(data) || !record(stats.bySection) ||
      !optional(stats.generatedAt, text) || !optional(stats.targetRootId, text)) return false;
  if (music !== undefined && (!record(music) || typeof music.enabled !== 'boolean' || !text(music.description) || !strings(music.supportedFormats))) return false;
  const itemIds = new Set<string>();
  const trackIds = new Set<string>();
  for (const section of sections) {
    const totals = stats.bySection[section];
    const items = data[section];
    if (!record(totals) || !count(totals.folders) || !count(totals.files) || !Array.isArray(items)) return false;
    for (const item of items) {
      if (!record(item) || !id(item.id) || itemIds.has(item.id) || item.section !== section ||
          ![item.title, item.category, item.description].every(text) || !Array.isArray(item.tracks) ||
          !optional(item.tags, strings) || !optional(item.trackCount, count) ||
          !optional(item.coverImageUrl, v => text(v) && /^https:\/\//i.test(v))) return false;
      itemIds.add(item.id);
      const colors = item.colorPalette;
      if (!record(colors) || !['primary', 'secondary', 'accent', 'background', 'text'].every(k => text(colors[k]) && /^#[0-9a-f]{6}$/i.test(colors[k]))) return false;
      for (const track of item.tracks) {
        if (!record(track) || !id(track.id) || trackIds.has(track.id) || !id(track.driveFileId) ||
            !text(track.name) || !text(track.mimeType) || !/^(audio|video|application)\/[\w.+-]+$/i.test(track.mimeType) ||
            !text(track.extension) || !/^[a-z0-9]{1,10}$/i.test(track.extension) || !count(track.order) ||
            !['durationSeconds', 'sizeBytes'].every(k => optional(track[k], count)) ||
            !['preferredDays', 'benefits'].every(k => optional(track[k], strings)) ||
            !['title', 'tamilTitle', 'description', 'recommendedTiming', 'posture', 'level', 'lyrics'].every(k => optional(track[k], text)) ||
            !optional(track.isPriorityPick, v => typeof v === 'boolean')) return false;
        trackIds.add(track.id);
      }
    }
  }
  return true;
}

async function readJson(url: URL, limit: number, signal: AbortSignal, fetcher: typeof fetch): Promise<unknown> {
  const response = await fetcher(url, { signal, cache: 'no-store', credentials: 'omit', redirect: 'error' });
  if (!response.ok || Number(response.headers.get('content-length')) > limit) throw Error('Invalid live response');
  // Pages may serve compressed/chunked responses without a usable Content-Length.
  const reader = response.body?.getReader();
  if (!reader) throw Error('Missing live response');
  const decoder = new TextDecoder();
  let size = 0;
  let body = '';
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > limit) { await reader.cancel(); throw Error('Live response too large'); }
      body += decoder.decode(value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } finally { reader.releaseLock(); }
}

export function shouldOfferShellRefresh(current: string, remote: string | null, native: boolean): boolean {
  return !native && !!current && !!remote && remote !== current;
}

export function createLiveCatalog(bundled: CatalogData, bundledRevision: string) {
  let snapshot = bundled;
  let revision = bundledRevision;
  const listeners = new Set<() => void>();
  let pending: Promise<string | null> | undefined;
  try {
    const raw = localStorage.getItem(cacheKey);
    if (raw) {
      const entry: unknown = raw.length <= catalogLimit ? JSON.parse(raw) : null;
      if (record(entry) && entry.base === bundledRevision && digest(entry.revision) && entry.revision !== bundledRevision && isCatalogData(entry.data)) {
        snapshot = entry.data;
        revision = entry.revision;
      } else localStorage.removeItem(cacheKey);
    }
  } catch { /* Private mode, corrupt cache, or non-browser rendering: use the bundle. */ }

  async function refresh(base: string, fetcher: typeof fetch): Promise<string | null> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15_000);
    try {
      const meta = await readJson(new URL('live.json', base), 4096, controller.signal, fetcher);
      if (!record(meta) || meta.schema !== 1 || !text(meta.buildId) || !/^[\w.-]{1,128}$/.test(meta.buildId) || !digest(meta.catalogRevision)) return null;
      if (meta.catalogRevision !== revision) {
        // A shell update may be offered even when the catalog download fails; never activate it.
        let next: unknown;
        try {
          next = meta.catalogRevision === bundledRevision ? bundled : await readJson(new URL(`catalog-${meta.catalogRevision}.json`, base), catalogLimit, controller.signal, fetcher);
        } catch { return meta.buildId; }
        if (!isCatalogData(next)) return meta.buildId;
        try {
          if (next === bundled) localStorage.removeItem(cacheKey);
          else localStorage.setItem(cacheKey, JSON.stringify({ base: bundledRevision, revision: meta.catalogRevision, data: next }));
        } catch { /* A full storage quota must not prevent live in-memory updates. */ }
        snapshot = next;
        revision = meta.catalogRevision;
        for (const notify of listeners) notify();
      }
      return meta.buildId;
    } catch { return null; }
    finally { clearTimeout(timeout); }
  }
  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    check(base: string, fetcher: typeof fetch = fetch): Promise<string | null> {
      return pending ??= refresh(base, fetcher).finally(() => { pending = undefined; });
    },
  };
}
