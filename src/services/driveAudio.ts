import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import type { CatalogTrack, OfflineTrackRecord } from '../types/catalog';
import { getStoredDriveAccessToken, setStoredDriveAccessToken } from './firebase';

const OFFLINE_CACHE_NAME = 'mediation-space-audio-v1';
const OFFLINE_INDEX_KEY = 'mediation_space_offline_tracks';
const NATIVE_AUDIO_DIR = 'mediation-audio';

export type TrackForAudioResolution = Pick<
  CatalogTrack,
  'id' | 'name' | 'mimeType' | 'driveFileId'
> & {
  extension?: string;
};

export interface DownloadTrackOptions {
  onProgress?: (progressPercent: number) => void;
}

export interface NativePlaybackSource {
  url: string;
  fallbackUrl?: string;
  headers?: Record<string, string>;
  source: 'offline' | 'oauth' | 'public';
}

type OfflineIndexListener = (index: Record<string, OfflineTrackRecord>) => void;
const indexListeners = new Set<OfflineIndexListener>();
const inFlightDownloads = new Map<string, Promise<OfflineTrackRecord>>();
const progressCallbacks = new Map<string, Set<(progressPercent: number) => void>>();

export function subscribeOfflineIndex(listener: OfflineIndexListener): () => void {
  indexListeners.add(listener);
  return () => {
    indexListeners.delete(listener);
  };
}

function readOfflineIndex(): Record<string, OfflineTrackRecord> {
  try {
    const raw = localStorage.getItem(OFFLINE_INDEX_KEY);
    return raw ? (JSON.parse(raw) as Record<string, OfflineTrackRecord>) : {};
  } catch {
    return {};
  }
}

function writeOfflineIndex(index: Record<string, OfflineTrackRecord>): void {
  try {
    localStorage.setItem(OFFLINE_INDEX_KEY, JSON.stringify(index));
  } catch {
    // Ignore storage quota errors
  }
}

export function updateOfflineIndex(
  mutator: (
    current: Record<string, OfflineTrackRecord>,
  ) => Record<string, OfflineTrackRecord>,
): Record<string, OfflineTrackRecord> {
  const latest = readOfflineIndex();
  const next = mutator({ ...latest });
  writeOfflineIndex(next);
  indexListeners.forEach((listener) => listener(next));
  return next;
}

function getTrackExtension(
  track: Pick<TrackForAudioResolution, 'name' | 'mimeType' | 'extension'>,
): string {
  const fromProp = track.extension?.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  if (fromProp) return fromProp;

  const nameMatch = track.name.match(/\.([a-zA-Z0-9]{2,5})$/);
  if (nameMatch?.[1]) return nameMatch[1].toLowerCase();

  const mime = track.mimeType.toLowerCase();
  if (mime.includes('video/mp4')) return 'mp4';
  if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('flac')) return 'flac';
  return 'mp3';
}

export function getNativeTrackFileName(track: TrackForAudioResolution): string {
  const safeId = track.id.replace(/[^a-zA-Z0-9._-]/g, '_') || 'track';
  const ext = getTrackExtension(track);
  return `${safeId}.${ext}`;
}

function resolveStoredFileName(
  record: Pick<OfflineTrackRecord, 'fileName' | 'trackId' | 'mimeType'> | null | undefined,
  fallbackTrack?: TrackForAudioResolution,
): string {
  if (record?.fileName && record.fileName.trim().length > 0) {
    return record.fileName;
  }
  if (fallbackTrack) {
    return getNativeTrackFileName(fallbackTrack);
  }
  const safeId = (record?.trackId ?? 'track').replace(/[^a-zA-Z0-9._-]/g, '_');
  return `${safeId}.mp3`;
}

function buildDriveApiUrl(driveFileId: string, apiKey?: string): string {
  const base = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`;
  return apiKey ? `${base}&key=${encodeURIComponent(apiKey)}` : base;
}

const DEFAULT_DRIVE_PROXY_URL =
  'https://ca-study-drive-proxy.yogeshsivakumar3297.workers.dev';

function getDriveProxyBaseUrl(): string {
  const configured = import.meta.env.VITE_DRIVE_PROXY_URL?.trim();
  return (configured || DEFAULT_DRIVE_PROXY_URL).replace(/\/+$/, '');
}

function buildDriveProxyUrl(driveFileId: string): string {
  return `${getDriveProxyBaseUrl()}?id=${encodeURIComponent(driveFileId)}`;
}

function buildPublicShareFallbackUrl(driveFileId: string): string {
  return `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveFileId)}&export=download`;
}

export function getWebAudioFallbackUrls(driveFileId: string): string[] {
  const urls: string[] = [];
  const apiKey = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY?.trim();
  if (apiKey) {
    urls.push(buildDriveApiUrl(driveFileId, apiKey));
  }
  urls.push(buildPublicShareFallbackUrl(driveFileId));
  return Array.from(new Set(urls));
}

function buildPublicOrApiKeyUrl(driveFileId: string): string {
  const apiKey = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY?.trim();
  return apiKey
    ? buildDriveApiUrl(driveFileId, apiKey)
    : buildPublicShareFallbackUrl(driveFileId);
}

function isHtmlResponse(response: Response): boolean {
  const contentType = response.headers.get('content-type')?.toLowerCase() ?? '';
  return contentType.includes('text/html');
}

function isVideoLikeTrack(track: TrackForAudioResolution): boolean {
  const ext = track.extension?.toLowerCase();
  return ext === 'mp4' || track.mimeType.toLowerCase().startsWith('video/');
}

async function probeOAuthDriveUrl(
  url: string,
  token: string,
): Promise<'valid' | 'expired' | 'html' | 'unknown'> {
  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 3500);
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
    });
    if (response.status === 401 || response.status === 403) {
      return 'expired';
    }
    if (!response.ok) {
      return 'unknown';
    }
    if (isHtmlResponse(response)) {
      return 'html';
    }
    return 'valid';
  } catch {
    return 'unknown';
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

async function readResponseBlobWithProgress(
  response: Response,
  mimeType: string,
  onProgress: (percent: number) => void,
): Promise<Blob> {
  const contentLengthHeader = response.headers.get('content-length');
  const totalBytes = contentLengthHeader ? Number.parseInt(contentLengthHeader, 10) : 0;

  if (!response.body || typeof response.body.getReader !== 'function' || !Number.isFinite(totalBytes) || totalBytes <= 0) {
    const blob = await response.blob();
    onProgress(100);
    return blob;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let receivedBytes = 0;
  let lastReportedPercent = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      receivedBytes += value.byteLength;
      const percent = Math.min(99, Math.round((receivedBytes / totalBytes) * 100));
      if (percent > lastReportedPercent) {
        lastReportedPercent = percent;
        onProgress(percent);
      }
    }
  }

  const parts: BlobPart[] = chunks.map(
    (chunk) => chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength) as ArrayBuffer,
  );
  return new Blob(parts, { type: mimeType || 'audio/mpeg' });
}

async function fetchDriveAudioBlob(
  driveFileId: string,
  mimeType: string,
  oauthToken?: string | null,
  onProgress?: (percent: number) => void,
): Promise<Blob> {
  const token = oauthToken ?? getStoredDriveAccessToken();
  const apiKey = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY?.trim();
  const report = onProgress ?? (() => {});

  // 1. Prefer authenticated Drive v3 API when user has an OAuth token
  if (token) {
    try {
      const authedResponse = await fetch(buildDriveApiUrl(driveFileId), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      if (authedResponse.status === 401 || authedResponse.status === 403) {
        setStoredDriveAccessToken(null);
      } else if (authedResponse.ok && !isHtmlResponse(authedResponse)) {
        return await readResponseBlobWithProgress(authedResponse, mimeType, report);
      }
    } catch {
      // Fall through to API key / public fallback
    }
  }

  // 2. Try Drive v3 API with public API key if configured
  if (apiKey) {
    try {
      const keyResponse = await fetch(buildDriveApiUrl(driveFileId, apiKey));
      if (keyResponse.ok && !isHtmlResponse(keyResponse)) {
        return await readResponseBlobWithProgress(keyResponse, mimeType, report);
      }
    } catch {
      // Fall through to public/shared Drive download link
    }
  }

  // 2.5 Try Cloudflare Drive Proxy (same reliable CORS-free path as Study Audio Space)
  try {
    const proxyResponse = await fetch(buildDriveProxyUrl(driveFileId));
    if (proxyResponse.ok && !isHtmlResponse(proxyResponse)) {
      return await readResponseBlobWithProgress(proxyResponse, mimeType, report);
    }
  } catch {
    // Fall through to direct usercontent download link
  }

  // 3. Fallback to public/shared Drive usercontent download link
  const publicResponse = await fetch(buildPublicShareFallbackUrl(driveFileId));
  if (!publicResponse.ok || isHtmlResponse(publicResponse)) {
    throw new Error(
      `Unable to stream Google Drive file (${driveFileId}): ${
        publicResponse.ok ? 'unexpected HTML response' : `HTTP ${publicResponse.status}`
      }`,
    );
  }
  return await readResponseBlobWithProgress(publicResponse, mimeType, report);
}

export function getOfflineTrackRecord(trackId: string): OfflineTrackRecord | null {
  const index = readOfflineIndex();
  const record = index[trackId] ?? null;
  if (record && record.status === 'downloading' && !inFlightDownloads.has(trackId)) {
    const reconciled = updateOfflineIndex((current) => {
      const existing = current[trackId];
      if (!existing || existing.status !== 'downloading') return current;
      return {
        ...current,
        [trackId]: {
          ...existing,
          status: 'not_downloaded',
          progressPercent: undefined,
        },
      };
    });
    return reconciled[trackId] ?? null;
  }
  return record;
}

export function listOfflineTracks(): OfflineTrackRecord[] {
  const current = readOfflineIndex();
  const hasStaleDownloading = Object.values(current).some(
    (rec) => rec.status === 'downloading' && !inFlightDownloads.has(rec.trackId),
  );
  if (hasStaleDownloading) {
    const reconciled = updateOfflineIndex((latest) => {
      const next = { ...latest };
      for (const [id, rec] of Object.entries(next)) {
        if (rec.status === 'downloading' && !inFlightDownloads.has(id)) {
          next[id] = {
            ...rec,
            status: 'not_downloaded',
            progressPercent: undefined,
          };
        }
      }
      return next;
    });
    return Object.values(reconciled);
  }
  return Object.values(current);
}

export async function reconcileOfflineIndex(): Promise<Record<string, OfflineTrackRecord>> {
  const current = readOfflineIndex();
  const updates: Record<string, OfflineTrackRecord> = {};

  for (const [trackId, record] of Object.entries(current)) {
    if (record.status === 'downloading' && !inFlightDownloads.has(trackId)) {
      updates[trackId] = {
        ...record,
        status: 'not_downloaded',
        progressPercent: undefined,
      };
      continue;
    }

    if (record.status === 'downloaded') {
      const exists = await isTrackDownloaded(trackId);
      if (!exists) {
        updates[trackId] = {
          ...record,
          status: 'not_downloaded',
          localUri: undefined,
          progressPercent: undefined,
        };
      }
    }
  }

  if (Object.keys(updates).length === 0) {
    return current;
  }

  return updateOfflineIndex((latest) => ({
    ...latest,
    ...updates,
  }));
}

export async function isTrackDownloaded(trackId: string): Promise<boolean> {
  const record = getOfflineTrackRecord(trackId);
  if (!record || record.status !== 'downloaded') {
    return false;
  }

  if (Capacitor.isNativePlatform()) {
    try {
      const fileName = resolveStoredFileName(record);
      await Filesystem.stat({
        path: `${NATIVE_AUDIO_DIR}/${fileName}`,
        directory: Directory.Data,
      });
      return true;
    } catch {
      return false;
    }
  }

  if (typeof window !== 'undefined' && 'caches' in window) {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const match = await cache.match(buildDriveApiUrl(record.driveFileId));
    return Boolean(match);
  }

  return false;
}

async function resolveOfflineVideoBlobUrl(
  track: TrackForAudioResolution,
  record: OfflineTrackRecord | null,
): Promise<{ url: string; source: 'offline'; revoke: () => void } | null> {
  const mimeType = track.mimeType || 'video/mp4';

  if (Capacitor.isNativePlatform()) {
    const fileName = resolveStoredFileName(record, track);
    const uriResult = await Filesystem.getUri({
      path: `${NATIVE_AUDIO_DIR}/${fileName}`,
      directory: Directory.Data,
    });
    const response = await fetch(Capacitor.convertFileSrc(uriResult.uri));
    if (!response.ok) {
      throw new Error(`Unable to read offline video file (${track.id}): HTTP ${response.status}`);
    }
    const buffer = await response.arrayBuffer();
    const blob = new Blob([buffer], { type: mimeType });
    const objectUrl = URL.createObjectURL(blob);
    return {
      url: objectUrl,
      source: 'offline',
      revoke: () => URL.revokeObjectURL(objectUrl),
    };
  }

  if (typeof window !== 'undefined' && 'caches' in window) {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const cachedResponse = await cache.match(buildDriveApiUrl(track.driveFileId));
    if (cachedResponse) {
      const rawBlob = await cachedResponse.blob();
      const blob =
        rawBlob.type === mimeType ? rawBlob : new Blob([rawBlob], { type: mimeType });
      const objectUrl = URL.createObjectURL(blob);
      return {
        url: objectUrl,
        source: 'offline',
        revoke: () => URL.revokeObjectURL(objectUrl),
      };
    }
  }

  return null;
}

/**
 * Downloads a video track completely (if not already cached) and resolves a
 * `blob:` URL so HTML5 `<video>` plays reliably on both Web and Android WebView
 * without byte-range 206 streaming issues.
 */
export async function resolveVideoPlayableUrl(
  track: TrackForAudioResolution,
  oauthToken?: string | null,
  onProgress?: (progressPercent: number) => void,
): Promise<{ url: string; source: 'offline'; revoke: () => void }> {
  const downloaded = await isTrackDownloaded(track.id);
  if (!downloaded) {
    await downloadTrackForOffline(track, oauthToken, onProgress);
  } else {
    onProgress?.(100);
  }

  const record = getOfflineTrackRecord(track.id);
  const resolved = await resolveOfflineVideoBlobUrl(track, record);
  if (!resolved) {
    throw new Error(`Offline video cache unavailable for ${track.id}`);
  }
  return resolved;
}

/**
 * Resolves a native playback source for Android ExoPlayer without buffering
 * entire audio streams into JavaScript RAM.
 */
export async function resolveNativePlaybackSource(
  track: TrackForAudioResolution,
  driveAccessToken?: string | null,
): Promise<NativePlaybackSource> {
  const record = getOfflineTrackRecord(track.id);

  if (Capacitor.isNativePlatform() && record?.status === 'downloaded') {
    try {
      const fileName = resolveStoredFileName(record, track);
      await Filesystem.stat({
        path: `${NATIVE_AUDIO_DIR}/${fileName}`,
        directory: Directory.Data,
      });
      const uriResult = await Filesystem.getUri({
        path: `${NATIVE_AUDIO_DIR}/${fileName}`,
        directory: Directory.Data,
      });
      return {
        url: uriResult.uri,
        source: 'offline',
      };
    } catch {
      // Fall through to network streaming if native file is missing
    }
  }

  const apiOrPublicUrl = buildPublicOrApiKeyUrl(track.driveFileId);
  const proxyFallbackUrl = buildDriveProxyUrl(track.driveFileId);
  const token = driveAccessToken ?? getStoredDriveAccessToken();
  if (token) {
    const driveApiUrl = buildDriveApiUrl(track.driveFileId);
    const probe = await probeOAuthDriveUrl(driveApiUrl, token);
    if (probe === 'expired') {
      setStoredDriveAccessToken(null);
      return {
        url: apiOrPublicUrl,
        fallbackUrl: proxyFallbackUrl,
        source: 'public',
      };
    }
    if (probe === 'html') {
      return {
        url: apiOrPublicUrl,
        fallbackUrl: proxyFallbackUrl,
        source: 'public',
      };
    }
    return {
      url: driveApiUrl,
      fallbackUrl: proxyFallbackUrl,
      headers: { Authorization: `Bearer ${token}` },
      source: 'oauth',
    };
  }

  return {
    url: apiOrPublicUrl,
    fallbackUrl: proxyFallbackUrl,
    source: 'public',
  };
}

/**
 * Resolves a playable audio URL for WebView <audio>/<video> playback.
 * Checks offline cache (Capacitor Filesystem on Android, Cache API on Web)
 * before falling back to authenticated or public Google Drive streaming.
 */
export async function resolveTrackAudioUrl(
  track: TrackForAudioResolution,
  oauthToken?: string | null,
): Promise<{ url: string; source: 'offline' | 'oauth' | 'public'; revoke?: () => void }> {
  const record = getOfflineTrackRecord(track.id);

  // 1. Check native Capacitor Filesystem cache first on Android/iOS
  if (Capacitor.isNativePlatform() && record?.status === 'downloaded') {
    try {
      if (isVideoLikeTrack(track)) {
        const videoBlob = await resolveOfflineVideoBlobUrl(track, record);
        if (videoBlob) return videoBlob;
      } else {
        const fileName = resolveStoredFileName(record, track);
        const uriResult = await Filesystem.getUri({
          path: `${NATIVE_AUDIO_DIR}/${fileName}`,
          directory: Directory.Data,
        });
        return {
          url: Capacitor.convertFileSrc(uriResult.uri),
          source: 'offline',
        };
      }
    } catch {
      // Fall through to network if native file is missing
    }
  }

  // 2. Check Web Cache API before network
  if (!Capacitor.isNativePlatform() && typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open(OFFLINE_CACHE_NAME);
      const cachedResponse = await cache.match(buildDriveApiUrl(track.driveFileId));
      if (cachedResponse) {
        const blob = await cachedResponse.blob();
        const objectUrl = URL.createObjectURL(blob);
        return {
          url: objectUrl,
          source: 'offline',
          revoke: () => URL.revokeObjectURL(objectUrl),
        };
      }
    } catch {
      // Fall through to network
    }
  }

  // 3. Stream via OAuth token (blob URL so Authorization header can be sent)
  const token = oauthToken ?? getStoredDriveAccessToken();
  if (token) {
    try {
      const response = await fetch(buildDriveApiUrl(track.driveFileId), {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (response.status === 401 || response.status === 403) {
        setStoredDriveAccessToken(null);
      } else if (response.ok && !isHtmlResponse(response)) {
        const blob = await response.blob();
        const objectUrl = URL.createObjectURL(blob);
        return {
          url: objectUrl,
          source: 'oauth',
          revoke: () => URL.revokeObjectURL(objectUrl),
        };
      }
    } catch {
      // Fall through to public/shared URL
    }
  }

  // 4. Stream via Cloudflare Drive proxy on Web (CORS-safe) or API key/usercontent fallback
  return {
    url: Capacitor.isNativePlatform()
      ? buildPublicOrApiKeyUrl(track.driveFileId)
      : buildDriveProxyUrl(track.driveFileId),
    source: 'public',
  };
}

async function cleanupPartialFile(trackId: string, fileName: string, driveFileId: string): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Filesystem.deleteFile({
        path: `${NATIVE_AUDIO_DIR}/${fileName}`,
        directory: Directory.Data,
      });
    } catch {
      // Ignore missing partial file
    }
  } else if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open(OFFLINE_CACHE_NAME);
      await cache.delete(buildDriveApiUrl(driveFileId));
    } catch {
      // Ignore cache delete errors
    }
  }
  void trackId;
}

export async function downloadTrackForOffline(
  track: TrackForAudioResolution,
  oauthToken?: string | null,
  options?: DownloadTrackOptions | ((progressPercent: number) => void),
): Promise<OfflineTrackRecord> {
  const onProgress =
    typeof options === 'function' ? options : options?.onProgress;

  if (onProgress) {
    let listeners = progressCallbacks.get(track.id);
    if (!listeners) {
      listeners = new Set();
      progressCallbacks.set(track.id, listeners);
    }
    listeners.add(onProgress);
  }

  const existingInFlight = inFlightDownloads.get(track.id);
  if (existingInFlight) {
    return existingInFlight;
  }

  const fileName = getNativeTrackFileName(track);

  const emitProgress = (percent: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(percent)));
    progressCallbacks.get(track.id)?.forEach((cb) => cb(clamped));
    updateOfflineIndex((current) => {
      const rec = current[track.id];
      if (!rec || rec.status !== 'downloading') return current;
      return {
        ...current,
        [track.id]: {
          ...rec,
          progressPercent: clamped,
        },
      };
    });
  };

  const downloadPromise = (async (): Promise<OfflineTrackRecord> => {
    updateOfflineIndex((current) => ({
      ...current,
      [track.id]: {
        trackId: track.id,
        driveFileId: track.driveFileId,
        fileName,
        mimeType: track.mimeType,
        status: 'downloading',
        progressPercent: 0,
      },
    }));

    try {
      const blob = await fetchDriveAudioBlob(
        track.driveFileId,
        track.mimeType,
        oauthToken,
        emitProgress,
      );

      if (Capacitor.isNativePlatform()) {
        const base64Data = await blobToBase64(blob);
        const writeResult = await Filesystem.writeFile({
          path: `${NATIVE_AUDIO_DIR}/${fileName}`,
          data: base64Data,
          directory: Directory.Data,
          recursive: true,
        });

        const completedRecord: OfflineTrackRecord = {
          trackId: track.id,
          driveFileId: track.driveFileId,
          fileName,
          mimeType: track.mimeType,
          status: 'downloaded',
          sizeBytes: blob.size,
          localUri: writeResult.uri,
          downloadedAt: new Date().toISOString(),
          progressPercent: 100,
        };
        updateOfflineIndex((current) => ({
          ...current,
          [track.id]: completedRecord,
        }));
        progressCallbacks.get(track.id)?.forEach((cb) => cb(100));
        return completedRecord;
      }

      if (typeof window !== 'undefined' && 'caches' in window) {
        const cache = await caches.open(OFFLINE_CACHE_NAME);
        const response = new Response(blob, {
          headers: {
            'Content-Type': track.mimeType || 'audio/mpeg',
            'Content-Length': String(blob.size),
          },
        });
        await cache.put(buildDriveApiUrl(track.driveFileId), response);
      }

      const completedRecord: OfflineTrackRecord = {
        trackId: track.id,
        driveFileId: track.driveFileId,
        fileName,
        mimeType: track.mimeType,
        status: 'downloaded',
        sizeBytes: blob.size,
        downloadedAt: new Date().toISOString(),
        progressPercent: 100,
      };
      updateOfflineIndex((current) => ({
        ...current,
        [track.id]: completedRecord,
      }));
      progressCallbacks.get(track.id)?.forEach((cb) => cb(100));
      return completedRecord;
    } catch (error) {
      await cleanupPartialFile(track.id, fileName, track.driveFileId);
      const message = error instanceof Error ? error.message : 'Download failed';
      updateOfflineIndex((current) => ({
        ...current,
        [track.id]: {
          trackId: track.id,
          driveFileId: track.driveFileId,
          fileName,
          mimeType: track.mimeType,
          status: 'error',
          error: message,
          errorMessage: message,
        },
      }));
      throw error;
    } finally {
      inFlightDownloads.delete(track.id);
      progressCallbacks.delete(track.id);
    }
  })();

  inFlightDownloads.set(track.id, downloadPromise);
  return downloadPromise;
}

export async function removeOfflineTrack(trackId: string): Promise<void> {
  const existing = readOfflineIndex()[trackId];
  if (!existing) return;

  if (Capacitor.isNativePlatform()) {
    try {
      await Filesystem.deleteFile({
        path: `${NATIVE_AUDIO_DIR}/${resolveStoredFileName(existing)}`,
        directory: Directory.Data,
      });
    } catch {
      // File may already be deleted
    }
  } else if (typeof window !== 'undefined' && 'caches' in window) {
    try {
      const cache = await caches.open(OFFLINE_CACHE_NAME);
      await cache.delete(buildDriveApiUrl(existing.driveFileId));
    } catch {
      // Ignore cache delete errors
    }
  }

  updateOfflineIndex((current) => {
    const next = { ...current };
    delete next[trackId];
    return next;
  });
}

export interface MediaSessionHandlers {
  onPlay?: () => void;
  onPause?: () => void;
  onSeekBackward?: (details: MediaSessionActionDetails) => void;
  onSeekForward?: (details: MediaSessionActionDetails) => void;
  onPreviousTrack?: () => void;
  onNextTrack?: () => void;
  onStop?: () => void;
}

/**
 * Registers lock-screen / notification media controls via the Web Media Session API
 * so audio playback and metadata remain controllable when the screen is locked.
 */
export function updateMediaSession(
  meta: {
    title: string;
    artist?: string;
    album?: string;
    artworkUrl?: string;
  },
  handlers?: MediaSessionHandlers,
  playbackState: MediaSessionPlaybackState = 'playing',
): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
    return;
  }

  navigator.mediaSession.metadata = new MediaMetadata({
    title: meta.title,
    artist: meta.artist ?? 'Mediation Space',
    album: meta.album ?? 'Mindfulness',
    artwork: meta.artworkUrl
      ? [{ src: meta.artworkUrl, sizes: '512x512', type: 'image/png' }]
      : [],
  });

  navigator.mediaSession.playbackState = playbackState;

  if (!handlers) return;

  const actionMap: Array<[MediaSessionAction, MediaSessionActionHandler | null]> = [
    ['play', handlers.onPlay ?? null],
    ['pause', handlers.onPause ?? null],
    ['seekbackward', handlers.onSeekBackward ?? null],
    ['seekforward', handlers.onSeekForward ?? null],
    ['previoustrack', handlers.onPreviousTrack ?? null],
    ['nexttrack', handlers.onNextTrack ?? null],
    ['stop', handlers.onStop ?? null],
  ];

  for (const [action, handler] of actionMap) {
    try {
      navigator.mediaSession.setActionHandler(action, handler);
    } catch {
      // Unsupported MediaSession action in this browser/WebView
    }
  }
}

export function clearMediaSession(): void {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
    return;
  }
  navigator.mediaSession.metadata = null;
  navigator.mediaSession.playbackState = 'none';
}
