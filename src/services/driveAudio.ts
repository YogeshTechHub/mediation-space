import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import type { CatalogTrack, OfflineTrackRecord } from '../types/catalog';
import { getStoredDriveAccessToken } from './firebase';

const OFFLINE_CACHE_NAME = 'mediation-space-audio-v1';
const OFFLINE_INDEX_KEY = 'mediation_space_offline_tracks';
const NATIVE_AUDIO_DIR = 'mediation-audio';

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

function sanitizeFileName(name: string, fallbackId: string): string {
  const cleaned = name.replace(/[^a-zA-Z0-9._-]/g, '_');
  return cleaned || `${fallbackId}.mp3`;
}

function buildDriveApiUrl(driveFileId: string, apiKey?: string): string {
  const base = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`;
  return apiKey ? `${base}&key=${encodeURIComponent(apiKey)}` : base;
}

function buildPublicShareFallbackUrl(driveFileId: string): string {
  return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveFileId)}`;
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

async function fetchDriveAudioBlob(
  driveFileId: string,
  oauthToken?: string | null,
): Promise<Blob> {
  const token = oauthToken ?? getStoredDriveAccessToken();
  const apiKey = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY?.trim();

  // 1. Prefer authenticated Drive v3 API when user has an OAuth token
  if (token) {
    const authedResponse = await fetch(buildDriveApiUrl(driveFileId), {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
    if (authedResponse.ok) {
      return await authedResponse.blob();
    }
  }

  // 2. Try Drive v3 API with public API key if configured
  if (apiKey) {
    const keyResponse = await fetch(buildDriveApiUrl(driveFileId, apiKey));
    if (keyResponse.ok) {
      return await keyResponse.blob();
    }
  }

  // 3. Fallback to public/shared Drive download link for multi-user access
  const publicResponse = await fetch(buildPublicShareFallbackUrl(driveFileId));
  if (!publicResponse.ok) {
    throw new Error(
      `Unable to stream Google Drive file (${driveFileId}): HTTP ${publicResponse.status}`,
    );
  }
  return await publicResponse.blob();
}

export function getOfflineTrackRecord(trackId: string): OfflineTrackRecord | null {
  const index = readOfflineIndex();
  return index[trackId] ?? null;
}

export function listOfflineTracks(): OfflineTrackRecord[] {
  return Object.values(readOfflineIndex());
}

export async function isTrackDownloaded(trackId: string): Promise<boolean> {
  const record = getOfflineTrackRecord(trackId);
  if (!record || record.status !== 'downloaded') {
    return false;
  }

  if (Capacitor.isNativePlatform()) {
    try {
      const fileName = sanitizeFileName(record.fileName, trackId);
      await Filesystem.stat({
        path: `${NATIVE_AUDIO_DIR}/${fileName}`,
        directory: Directory.Data,
      });
      return true;
    } catch {
      return false;
    }
  }

  if ('caches' in window) {
    const cache = await caches.open(OFFLINE_CACHE_NAME);
    const match = await cache.match(buildDriveApiUrl(record.driveFileId));
    return Boolean(match);
  }

  return false;
}

/**
 * Resolves a playable audio URL for a track.
 * Always checks offline cache (Capacitor Filesystem on Android, Cache API on Web)
 * before falling back to authenticated or public Google Drive streaming.
 */
export async function resolveTrackAudioUrl(
  track: Pick<CatalogTrack, 'id' | 'name' | 'mimeType' | 'driveFileId'>,
  oauthToken?: string | null,
): Promise<{ url: string; source: 'offline' | 'oauth' | 'public'; revoke?: () => void }> {
  const record = getOfflineTrackRecord(track.id);

  // 1. Check native Capacitor Filesystem cache first on Android/iOS
  if (Capacitor.isNativePlatform() && record?.status === 'downloaded') {
    try {
      const fileName = sanitizeFileName(record.fileName || track.name, track.id);
      const uriResult = await Filesystem.getUri({
        path: `${NATIVE_AUDIO_DIR}/${fileName}`,
        directory: Directory.Data,
      });
      return {
        url: Capacitor.convertFileSrc(uriResult.uri),
        source: 'offline',
      };
    } catch {
      // Fall through to network if native file is missing
    }
  }

  // 2. Check Web Cache API before network
  if (!Capacitor.isNativePlatform() && 'caches' in window) {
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
      if (response.ok) {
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

  // 4. Multi-user public/shared link fallback
  const apiKey = import.meta.env.VITE_GOOGLE_DRIVE_API_KEY?.trim();
  return {
    url: apiKey
      ? buildDriveApiUrl(track.driveFileId, apiKey)
      : buildPublicShareFallbackUrl(track.driveFileId),
    source: 'public',
  };
}

export async function downloadTrackForOffline(
  track: Pick<CatalogTrack, 'id' | 'name' | 'mimeType' | 'driveFileId'>,
  oauthToken?: string | null,
): Promise<OfflineTrackRecord> {
  const index = readOfflineIndex();
  const fileName = sanitizeFileName(track.name, track.id);

  index[track.id] = {
    trackId: track.id,
    driveFileId: track.driveFileId,
    fileName,
    mimeType: track.mimeType,
    status: 'downloading',
  };
  writeOfflineIndex(index);

  try {
    const blob = await fetchDriveAudioBlob(track.driveFileId, oauthToken);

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
      };
      index[track.id] = completedRecord;
      writeOfflineIndex(index);
      return completedRecord;
    }

    if ('caches' in window) {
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
    };
    index[track.id] = completedRecord;
    writeOfflineIndex(index);
    return completedRecord;
  } catch (error) {
    const failedRecord: OfflineTrackRecord = {
      trackId: track.id,
      driveFileId: track.driveFileId,
      fileName,
      mimeType: track.mimeType,
      status: 'error',
      error: error instanceof Error ? error.message : 'Download failed',
    };
    index[track.id] = failedRecord;
    writeOfflineIndex(index);
    throw error;
  }
}

export async function removeOfflineTrack(trackId: string): Promise<void> {
  const index = readOfflineIndex();
  const existing = index[trackId];
  if (!existing) return;

  if (Capacitor.isNativePlatform()) {
    try {
      await Filesystem.deleteFile({
        path: `${NATIVE_AUDIO_DIR}/${sanitizeFileName(existing.fileName, trackId)}`,
        directory: Directory.Data,
      });
    } catch {
      // File may already be deleted
    }
  } else if ('caches' in window) {
    try {
      const cache = await caches.open(OFFLINE_CACHE_NAME);
      await cache.delete(buildDriveApiUrl(existing.driveFileId));
    } catch {
      // Ignore cache delete errors
    }
  }

  delete index[trackId];
  writeOfflineIndex(index);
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

