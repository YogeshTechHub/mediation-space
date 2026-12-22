import { doc, getDoc, setDoc } from 'firebase/firestore';
import type {
  AmbientPreferences,
  CatalogItem,
  CatalogTrack,
  PlaybackMode,
  RecentTrackRecord,
  SessionProgress,
  StreakData,
  SyncState,
  TodayTimeGroup,
  TrackBookmark,
  UserPreferences,
  VethathiriSyncState,
} from '../types/catalog';
import { getAmbientDefaultVolumes } from '../data/ambientCatalog';
import {
  catalog,
  findPackByTrackId,
  getGeneralLibraryItems,
  getNextUncompletedTrack,
  getPackProgress,
  getSessionTimeGroup,
  isVethathiriItem,
  isVethathiriTrackId,
} from '../data/catalog';
import { getFirestoreDb } from './firebase';

const SYNC_STATE_STORAGE_KEY = 'mediation_space_sync_state_v1';
const PROCESSED_PLAY_SESSIONS_KEY = 'mediation_space_play_sessions_v1';
export const SYNC_MIGRATION_VERSION = 2;
const MAX_RECENT_TRACKS = 20;
const MAX_PROCESSED_PLAY_SESSIONS = 100;

const VALID_PLAYBACK_MODES = new Set<PlaybackMode>([
  'off',
  'play_next',
  'repeat_track',
  'repeat_queue',
]);

export function createDefaultAmbientPreferences(): AmbientPreferences {
  return {
    volumes: getAmbientDefaultVolumes(),
    ambientActiveIds: [],
    vethathiriActiveIds: [],
    vethathiriHiddenIds: [],
    meanderEnabled: false,
    savedMixes: [],
  };
}

function normalizeAmbientPreferences(
  raw?: Partial<AmbientPreferences> | null,
): AmbientPreferences {
  const defaults = createDefaultAmbientPreferences();
  if (!raw || typeof raw !== 'object') return defaults;

  const volumes: Record<string, number> = { ...defaults.volumes };
  if (raw.volumes && typeof raw.volumes === 'object') {
    for (const [id, val] of Object.entries(raw.volumes)) {
      if (typeof val === 'number' && Number.isFinite(val)) {
        volumes[id] = Math.max(0, Math.min(100, Math.round(val)));
      }
    }
  }

  return {
    volumes,
    ambientActiveIds: Array.isArray(raw.ambientActiveIds)
      ? Array.from(new Set(raw.ambientActiveIds.filter((id) => typeof id === 'string' && id)))
      : defaults.ambientActiveIds,
    vethathiriActiveIds: Array.isArray(raw.vethathiriActiveIds)
      ? Array.from(new Set(raw.vethathiriActiveIds.filter((id) => typeof id === 'string' && id)))
      : defaults.vethathiriActiveIds,
    vethathiriHiddenIds: Array.isArray(raw.vethathiriHiddenIds)
      ? Array.from(new Set(raw.vethathiriHiddenIds.filter((id) => typeof id === 'string' && id)))
      : defaults.vethathiriHiddenIds,
    meanderEnabled: Boolean(raw.meanderEnabled),
    savedMixes: Array.isArray(raw.savedMixes)
      ? raw.savedMixes.filter(
          (m) => m && typeof m.id === 'string' && typeof m.name === 'string' && m.volumes,
        )
      : [],
  };
}

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'light',
  reminderEnabled: false,
  reminderTime: '08:00',
  defaultDurationMinutes: 10,
  autoSleepNightMode: true,
  reducedMotion: false,
  playbackMode: 'off',
  vethathiriPlaybackSpeed: 1,
  ambient: createDefaultAmbientPreferences(),
};

export const DEFAULT_STREAKS: StreakData = {
  currentStreak: 0,
  longestStreak: 0,
  totalSessionsCompleted: 0,
  totalMinutesMeditated: 0,
  lastCompletedDate: null,
  completedDates: [],
};

export function createDefaultVethathiriState(): VethathiriSyncState {
  return {
    completedTrackIds: [],
    resumePositions: {},
    bookmarksByTrackId: {},
    favouriteTrackIds: [],
    recentTracks: [],
    lastPlayedTrackId: null,
  };
}

export function createDefaultSyncState(): SyncState {
  return {
    preferences: { ...DEFAULT_PREFERENCES },
    streaks: { ...DEFAULT_STREAKS },
    completedTrackIds: [],
    resumePositions: {},
    dayResumePositions: {},
    nightResumePositions: {},
    favouriteTrackIds: [],
    recentTracks: [],
    vethathiri: createDefaultVethathiriState(),
    migrationVersion: SYNC_MIGRATION_VERSION,
    lastSyncedAt: null,
    pendingSync: false,
  };
}

function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function getYesterdayDateKey(from: Date = new Date()): string {
  const yesterday = new Date(from);
  yesterday.setDate(yesterday.getDate() - 1);
  return getLocalDateKey(yesterday);
}

function toTimestampMs(iso: string | undefined): number {
  if (!iso) return 0;
  const ms = new Date(iso).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function isVethathiriTrackOrPack(trackId: string, packId?: string): boolean {
  if (isVethathiriTrackId(trackId)) return true;
  if (!packId) return false;
  return (catalog.sections.vethathiri ?? []).some((item) => item.id === packId);
}

function resolveGeneralTimeGroup(trackId: string, packId?: string): TodayTimeGroup {
  const generalItems = getGeneralLibraryItems();
  const byPackId = packId ? generalItems.find((item) => item.id === packId) : undefined;
  if (byPackId) {
    return getSessionTimeGroup(byPackId);
  }
  const byTrack = findPackByTrackId(trackId);
  if (byTrack && !isVethathiriItem(byTrack)) {
    return getSessionTimeGroup(byTrack);
  }
  return 'day';
}

function mergeProgressMaps(
  base: Record<string, SessionProgress>,
  incoming: Record<string, SessionProgress> | undefined,
): Record<string, SessionProgress> {
  const result: Record<string, SessionProgress> = { ...base };
  if (!incoming) return result;
  for (const [trackId, progress] of Object.entries(incoming)) {
    if (!progress || typeof progress !== 'object') continue;
    const existing = result[trackId];
    if (!existing || toTimestampMs(progress.updatedAt) >= toTimestampMs(existing.updatedAt)) {
      result[trackId] = progress;
    }
  }
  return result;
}

function mergeRecentTrackLists(
  ...lists: Array<RecentTrackRecord[] | undefined>
): RecentTrackRecord[] {
  const byTrackId = new Map<string, RecentTrackRecord>();
  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const entry of list) {
      if (!entry || typeof entry.trackId !== 'string' || !entry.trackId) continue;
      const existing = byTrackId.get(entry.trackId);
      if (!existing || toTimestampMs(entry.playedAt) >= toTimestampMs(existing.playedAt)) {
        byTrackId.set(entry.trackId, entry);
      }
    }
  }
  return Array.from(byTrackId.values())
    .sort((a, b) => toTimestampMs(b.playedAt) - toTimestampMs(a.playedAt))
    .slice(0, MAX_RECENT_TRACKS);
}

function mergeBookmarksByTrackId(
  ...maps: Array<Record<string, TrackBookmark[]> | undefined>
): Record<string, TrackBookmark[]> {
  const result: Record<string, TrackBookmark[]> = {};
  for (const map of maps) {
    if (!map || typeof map !== 'object') continue;
    for (const [trackId, list] of Object.entries(map)) {
      if (!isVethathiriTrackId(trackId) || !Array.isArray(list)) continue;
      const byId = new Map<string, TrackBookmark>();
      for (const existing of result[trackId] ?? []) {
        byId.set(existing.id, existing);
      }
      for (const bm of list) {
        if (!bm || typeof bm.id !== 'string' || !bm.id) continue;
        if (!isVethathiriTrackId(bm.trackId || trackId)) continue;
        const normalized: TrackBookmark = {
          ...bm,
          trackId,
          positionSeconds: Math.max(0, Number(bm.positionSeconds) || 0),
          label: String(bm.label ?? '').trim() || 'Bookmark',
        };
        const prev = byId.get(normalized.id);
        if (!prev || toTimestampMs(normalized.updatedAt) >= toTimestampMs(prev.updatedAt)) {
          byId.set(normalized.id, normalized);
        }
      }
      const mergedList = Array.from(byId.values()).sort(
        (a, b) => a.positionSeconds - b.positionSeconds,
      );
      if (mergedList.length > 0) {
        result[trackId] = mergedList;
      }
    }
  }
  return result;
}

function normalizeAndMigrateSyncState(raw: Partial<SyncState> | null | undefined): SyncState {
  const defaults = createDefaultSyncState();
  if (!raw || typeof raw !== 'object') {
    return defaults;
  }

  const rawPrefs = raw.preferences ?? ({} as Partial<UserPreferences>);
  const playbackMode: PlaybackMode =
    rawPrefs.playbackMode && VALID_PLAYBACK_MODES.has(rawPrefs.playbackMode)
      ? rawPrefs.playbackMode
      : 'off';

  const rawSpeed = rawPrefs.vethathiriPlaybackSpeed;
  const vethathiriPlaybackSpeed =
    typeof rawSpeed === 'number' && Number.isFinite(rawSpeed)
      ? Math.max(1, Math.min(3, rawSpeed))
      : 1;

  const preferences: UserPreferences = {
    ...defaults.preferences,
    ...rawPrefs,
    playbackMode,
    vethathiriPlaybackSpeed,
    ambient: normalizeAmbientPreferences(rawPrefs.ambient),
  };

  const rawCompleted = Array.isArray(raw.completedTrackIds) ? raw.completedTrackIds : [];
  const rawVethCompleted = Array.isArray(raw.vethathiri?.completedTrackIds)
    ? raw.vethathiri.completedTrackIds
    : [];

  const generalCompletedSet = new Set<string>();
  const vethathiriCompletedSet = new Set<string>(rawVethCompleted.filter(Boolean));
  for (const id of rawCompleted) {
    if (!id) continue;
    if (isVethathiriTrackId(id)) {
      vethathiriCompletedSet.add(id);
    } else {
      generalCompletedSet.add(id);
    }
  }

  const generalResumePositions: Record<string, SessionProgress> = {};
  const dayResumePositions: Record<string, SessionProgress> = {};
  const nightResumePositions: Record<string, SessionProgress> = {};
  let vethathiriResumePositions: Record<string, SessionProgress> = {};

  if (raw.vethathiri?.resumePositions) {
    for (const [key, entry] of Object.entries(raw.vethathiri.resumePositions)) {
      if (!entry) continue;
      const trackId = entry.trackId || key;
      if (isVethathiriTrackOrPack(trackId, entry.packId)) {
        vethathiriResumePositions = mergeProgressMaps(vethathiriResumePositions, {
          [trackId]: { ...entry, trackId },
        });
      }
    }
  }

  const combinedGeneralSources = mergeProgressMaps(
    mergeProgressMaps(raw.resumePositions ?? {}, raw.dayResumePositions),
    raw.nightResumePositions,
  );

  for (const [key, entry] of Object.entries(combinedGeneralSources)) {
    if (!entry) continue;
    const trackId = entry.trackId || key;
    if (isVethathiriTrackOrPack(trackId, entry.packId)) {
      vethathiriResumePositions = mergeProgressMaps(vethathiriResumePositions, {
        [trackId]: { ...entry, trackId },
      });
      continue;
    }

    generalResumePositions[trackId] = { ...entry, trackId };
    const group = resolveGeneralTimeGroup(trackId, entry.packId);
    if (group === 'night') {
      nightResumePositions[trackId] = { ...entry, trackId };
    } else {
      dayResumePositions[trackId] = { ...entry, trackId };
    }
  }

  const rawFavs = Array.isArray(raw.favouriteTrackIds) ? raw.favouriteTrackIds : [];
  const rawVethFavs = Array.isArray(raw.vethathiri?.favouriteTrackIds)
    ? raw.vethathiri.favouriteTrackIds
    : [];
  const generalFavSet = new Set<string>();
  const vethathiriFavSet = new Set<string>(rawVethFavs.filter(Boolean));
  for (const id of rawFavs) {
    if (!id) continue;
    if (isVethathiriTrackId(id)) {
      vethathiriFavSet.add(id);
    } else {
      generalFavSet.add(id);
    }
  }

  const rawRecents = Array.isArray(raw.recentTracks) ? raw.recentTracks : [];
  const rawVethRecents = Array.isArray(raw.vethathiri?.recentTracks)
    ? raw.vethathiri.recentTracks
    : [];
  const generalRecentsInput: RecentTrackRecord[] = [];
  const vethathiriRecentsInput: RecentTrackRecord[] = [...rawVethRecents];
  for (const rec of rawRecents) {
    if (!rec || typeof rec.trackId !== 'string' || !rec.trackId) continue;
    if (isVethathiriTrackOrPack(rec.trackId, rec.packId)) {
      vethathiriRecentsInput.push(rec);
    } else {
      generalRecentsInput.push(rec);
    }
  }

  const generalRecents = mergeRecentTrackLists(generalRecentsInput);
  const vethathiriRecents = mergeRecentTrackLists(vethathiriRecentsInput);

  const bookmarksByTrackId = mergeBookmarksByTrackId(raw.vethathiri?.bookmarksByTrackId);

  let lastPlayedTrackId: string | null =
    raw.vethathiri?.lastPlayedTrackId && isVethathiriTrackId(raw.vethathiri.lastPlayedTrackId)
      ? raw.vethathiri.lastPlayedTrackId
      : null;
  if (!lastPlayedTrackId && vethathiriRecents.length > 0) {
    lastPlayedTrackId = vethathiriRecents[0].trackId;
  }
  if (!lastPlayedTrackId) {
    const latestResume = Object.values(vethathiriResumePositions).sort(
      (a, b) => toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt),
    )[0];
    lastPlayedTrackId = latestResume?.trackId ?? null;
  }

  return {
    preferences,
    streaks: {
      ...defaults.streaks,
      ...(raw.streaks ?? {}),
      completedDates: Array.isArray(raw.streaks?.completedDates)
        ? Array.from(new Set(raw.streaks.completedDates)).sort()
        : [],
    },
    completedTrackIds: Array.from(generalCompletedSet),
    resumePositions: generalResumePositions,
    dayResumePositions,
    nightResumePositions,
    favouriteTrackIds: Array.from(generalFavSet),
    recentTracks: generalRecents,
    vethathiri: {
      completedTrackIds: Array.from(vethathiriCompletedSet),
      resumePositions: vethathiriResumePositions,
      bookmarksByTrackId,
      favouriteTrackIds: Array.from(vethathiriFavSet),
      recentTracks: vethathiriRecents,
      lastPlayedTrackId,
    },
    migrationVersion: SYNC_MIGRATION_VERSION,
    lastSyncedAt: raw.lastSyncedAt ?? null,
    pendingSync: Boolean(raw.pendingSync),
  };
}

function readProcessedPlaySessions(): string[] {
  try {
    const raw = localStorage.getItem(PROCESSED_PLAY_SESSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function recordProcessedPlaySession(playSessionId: string): void {
  try {
    const current = readProcessedPlaySessions();
    if (current.includes(playSessionId)) return;
    const next = [...current, playSessionId].slice(-MAX_PROCESSED_PLAY_SESSIONS);
    localStorage.setItem(PROCESSED_PLAY_SESSIONS_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

type SyncListener = (state: SyncState) => void;
const listeners = new Set<SyncListener>();

function notifyListeners(state: SyncState): void {
  listeners.forEach((listener) => listener(state));
}

export function subscribeSyncState(listener: SyncListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function loadLocalSyncState(): SyncState {
  try {
    const raw = localStorage.getItem(SYNC_STATE_STORAGE_KEY);
    if (!raw) {
      return createDefaultSyncState();
    }
    const parsed = JSON.parse(raw) as Partial<SyncState>;
    const migrated = normalizeAndMigrateSyncState(parsed);

    const hadLegacyVethathiriInGeneral =
      (parsed.completedTrackIds ?? []).some((id) => isVethathiriTrackId(id)) ||
      Object.keys(parsed.resumePositions ?? {}).some((id) => isVethathiriTrackId(id)) ||
      Object.keys(parsed.dayResumePositions ?? {}).some((id) => isVethathiriTrackId(id)) ||
      Object.keys(parsed.nightResumePositions ?? {}).some((id) => isVethathiriTrackId(id)) ||
      (parsed.favouriteTrackIds ?? []).some((id) => isVethathiriTrackId(id)) ||
      (parsed.recentTracks ?? []).some((r) => isVethathiriTrackId(r.trackId));

    if (parsed.migrationVersion !== SYNC_MIGRATION_VERSION || hadLegacyVethathiriInGeneral) {
      try {
        localStorage.setItem(SYNC_STATE_STORAGE_KEY, JSON.stringify(migrated));
      } catch {
        // Ignore storage quota errors
      }
    }

    return migrated;
  } catch {
    return createDefaultSyncState();
  }
}

export function saveLocalSyncState(state: SyncState): SyncState {
  const normalized = normalizeAndMigrateSyncState(state);
  try {
    localStorage.setItem(SYNC_STATE_STORAGE_KEY, JSON.stringify(normalized));
  } catch {
    // Ignore storage quota errors
  }
  notifyListeners(normalized);
  return normalized;
}

function scheduleRemoteSync(uid: string | null | undefined, state: SyncState): void {
  if (!uid || uid === 'demo-local-user') return;
  void pushSyncStateToFirestore(uid, state).catch(() => {
    // Offline: persistentLocalCache or pendingSync flag will retry later
  });
}

export async function pushSyncStateToFirestore(
  uid: string,
  state: SyncState,
): Promise<SyncState> {
  const db = getFirestoreDb();
  if (!db || !uid || uid === 'demo-local-user') {
    return state;
  }

  const syncedState: SyncState = normalizeAndMigrateSyncState({
    ...state,
    lastSyncedAt: new Date().toISOString(),
    pendingSync: false,
  });

  await setDoc(doc(db, 'users', uid), syncedState, { merge: true });
  return saveLocalSyncState(syncedState);
}

export async function syncWithFirestore(uid: string): Promise<SyncState> {
  const local = loadLocalSyncState();
  const db = getFirestoreDb();
  if (!db || !uid || uid === 'demo-local-user') {
    return local;
  }

  const userDocRef = doc(db, 'users', uid);
  const snapshot = await getDoc(userDocRef);

  if (!snapshot.exists()) {
    return pushSyncStateToFirestore(uid, local);
  }

  // Normalize remote first so legacy v1 remote docs cannot re-inject Vethathiri IDs into general fields
  const remote = normalizeAndMigrateSyncState(snapshot.data() as Partial<SyncState>);

  const mergedCompletedIds = Array.from(
    new Set([...remote.completedTrackIds, ...local.completedTrackIds]),
  ).filter((id) => !isVethathiriTrackId(id));

  const mergedResumePositions = mergeProgressMaps(
    remote.resumePositions,
    local.resumePositions,
  );
  const mergedDayResumePositions = mergeProgressMaps(
    remote.dayResumePositions,
    local.dayResumePositions,
  );
  const mergedNightResumePositions = mergeProgressMaps(
    remote.nightResumePositions,
    local.nightResumePositions,
  );

  const mergedFavouriteIds = Array.from(
    new Set([...remote.favouriteTrackIds, ...local.favouriteTrackIds]),
  ).filter((id) => !isVethathiriTrackId(id));

  const mergedRecentTracks = mergeRecentTrackLists(
    remote.recentTracks,
    local.recentTracks,
  );

  const mergedVethathiriCompleted = Array.from(
    new Set([
      ...remote.vethathiri.completedTrackIds,
      ...local.vethathiri.completedTrackIds,
    ]),
  );

  const mergedVethathiriResume = mergeProgressMaps(
    remote.vethathiri.resumePositions,
    local.vethathiri.resumePositions,
  );

  const mergedVethathiriBookmarks = mergeBookmarksByTrackId(
    remote.vethathiri.bookmarksByTrackId,
    local.vethathiri.bookmarksByTrackId,
  );

  const mergedVethathiriFavourites = Array.from(
    new Set([
      ...remote.vethathiri.favouriteTrackIds,
      ...local.vethathiri.favouriteTrackIds,
    ]),
  );

  const mergedVethathiriRecents = mergeRecentTrackLists(
    remote.vethathiri.recentTracks,
    local.vethathiri.recentTracks,
  );

  const localLastVeth = local.vethathiri.lastPlayedTrackId;
  const remoteLastVeth = remote.vethathiri.lastPlayedTrackId;
  const localLastMs = localLastVeth
    ? toTimestampMs(local.vethathiri.resumePositions[localLastVeth]?.updatedAt)
    : 0;
  const remoteLastMs = remoteLastVeth
    ? toTimestampMs(remote.vethathiri.resumePositions[remoteLastVeth]?.updatedAt)
    : 0;
  const mergedVethLastPlayed =
    localLastMs >= remoteLastMs
      ? localLastVeth ?? remoteLastVeth
      : remoteLastVeth ?? localLastVeth;

  const mergedDates = Array.from(
    new Set([
      ...remote.streaks.completedDates,
      ...local.streaks.completedDates,
    ]),
  ).sort();

  const mergedStreaks: StreakData = {
    currentStreak: Math.max(
      remote.streaks.currentStreak,
      local.streaks.currentStreak,
    ),
    longestStreak: Math.max(
      remote.streaks.longestStreak,
      local.streaks.longestStreak,
    ),
    totalSessionsCompleted: Math.max(
      remote.streaks.totalSessionsCompleted,
      local.streaks.totalSessionsCompleted,
    ),
    totalMinutesMeditated: Math.max(
      remote.streaks.totalMinutesMeditated,
      local.streaks.totalMinutesMeditated,
    ),
    lastCompletedDate:
      mergedDates.length > 0
        ? mergedDates[mergedDates.length - 1]
        : local.streaks.lastCompletedDate ?? remote.streaks.lastCompletedDate ?? null,
    completedDates: mergedDates,
  };

  const mergedAmbient = local.pendingSync
    ? normalizeAmbientPreferences(local.preferences.ambient)
    : normalizeAmbientPreferences(
        remote.preferences.ambient ?? local.preferences.ambient,
      );

  const merged = normalizeAndMigrateSyncState({
    preferences: local.pendingSync
      ? { ...local.preferences, ambient: mergedAmbient }
      : {
          ...DEFAULT_PREFERENCES,
          ...remote.preferences,
          ...local.preferences,
          ambient: mergedAmbient,
        },
    streaks: mergedStreaks,
    completedTrackIds: mergedCompletedIds,
    resumePositions: mergedResumePositions,
    dayResumePositions: mergedDayResumePositions,
    nightResumePositions: mergedNightResumePositions,
    favouriteTrackIds: mergedFavouriteIds,
    recentTracks: mergedRecentTracks,
    vethathiri: {
      completedTrackIds: mergedVethathiriCompleted,
      resumePositions: mergedVethathiriResume,
      bookmarksByTrackId: mergedVethathiriBookmarks,
      favouriteTrackIds: mergedVethathiriFavourites,
      recentTracks: mergedVethathiriRecents,
      lastPlayedTrackId: mergedVethLastPlayed ?? null,
    },
    migrationVersion: SYNC_MIGRATION_VERSION,
    lastSyncedAt: new Date().toISOString(),
    pendingSync: false,
  });

  await setDoc(userDocRef, merged, { merge: true });
  return saveLocalSyncState(merged);
}

export function updatePreferences(
  partial: Partial<UserPreferences>,
  uid?: string | null,
): SyncState {
  const current = loadLocalSyncState();
  const next: SyncState = {
    ...current,
    preferences: {
      ...current.preferences,
      ...partial,
    },
    pendingSync: true,
  };
  const saved = saveLocalSyncState(next);
  scheduleRemoteSync(uid, saved);
  return saved;
}

export function updateAmbientPreferences(
  partial: Partial<AmbientPreferences>,
  uid?: string | null,
): SyncState {
  const current = loadLocalSyncState();
  const prevAmbient = normalizeAmbientPreferences(current.preferences.ambient);
  const nextAmbient = normalizeAmbientPreferences({
    ...prevAmbient,
    ...partial,
  });
  return updatePreferences({ ambient: nextAmbient }, uid);
}

export function saveResumePosition(
  progress: Omit<SessionProgress, 'updatedAt'>,
  uid?: string | null,
): SyncState {
  const current = loadLocalSyncState();
  const nextProgress: SessionProgress = {
    ...progress,
    updatedAt: new Date().toISOString(),
  };

  let next: SyncState;
  if (isVethathiriTrackOrPack(progress.trackId, progress.packId)) {
    next = {
      ...current,
      vethathiri: {
        ...current.vethathiri,
        resumePositions: {
          ...current.vethathiri.resumePositions,
          [progress.trackId]: nextProgress,
        },
        lastPlayedTrackId: progress.trackId,
      },
      pendingSync: true,
    };
  } else {
    const group = resolveGeneralTimeGroup(progress.trackId, progress.packId);
    const nextDay = { ...current.dayResumePositions };
    const nextNight = { ...current.nightResumePositions };
    if (group === 'night') {
      nextNight[progress.trackId] = nextProgress;
      delete nextDay[progress.trackId];
    } else {
      nextDay[progress.trackId] = nextProgress;
      delete nextNight[progress.trackId];
    }

    next = {
      ...current,
      resumePositions: {
        ...current.resumePositions,
        [progress.trackId]: nextProgress,
      },
      dayResumePositions: nextDay,
      nightResumePositions: nextNight,
      pendingSync: true,
    };
  }

  const saved = saveLocalSyncState(next);
  scheduleRemoteSync(uid, saved);
  return saved;
}

export function getTimeWindow(date: Date = new Date()): TodayTimeGroup {
  const hour = date.getHours();
  return hour >= 5 && hour < 21 ? 'day' : 'night';
}

export interface WindowContinueOrRecommendation {
  mode: 'continue' | 'recommended';
  item: CatalogItem;
  track: CatalogTrack;
  resumePositionSeconds: number;
}

export function getContinueOrRecommendedForWindow(
  state: SyncState,
  window: TodayTimeGroup,
): WindowContinueOrRecommendation | null {
  const generalItems = getGeneralLibraryItems().filter(
    (item) => !isVethathiriItem(item) && item.tracks.length > 0,
  );
  if (generalItems.length === 0) return null;

  const itemById = new Map<string, CatalogItem>();
  for (const item of generalItems) {
    itemById.set(item.id, item);
  }

  const windowMap =
    window === 'night' ? state.nightResumePositions : state.dayResumePositions;
  const combinedCandidates = mergeProgressMaps(state.resumePositions, windowMap);

  const sortedResume = Object.values(combinedCandidates).sort(
    (a, b) => toTimestampMs(b.updatedAt) - toTimestampMs(a.updatedAt),
  );

  for (const entry of sortedResume) {
    if (entry.completed) continue;
    if (isVethathiriTrackOrPack(entry.trackId, entry.packId)) continue;
    const item = itemById.get(entry.packId) ?? findPackByTrackId(entry.trackId);
    if (!item || isVethathiriItem(item) || getSessionTimeGroup(item) !== window) {
      continue;
    }
    const track = item.tracks.find((t) => t.id === entry.trackId);
    if (!track) continue;
    return {
      mode: 'continue',
      item,
      track,
      resumePositionSeconds: Math.max(0, entry.positionSeconds),
    };
  }

  const windowItems = generalItems.filter(
    (item) => getSessionTimeGroup(item) === window,
  );

  if (window === 'day') {
    const partialPack = windowItems.find((item) => {
      const prog = getPackProgress(item, state.completedTrackIds);
      return prog.completed > 0 && prog.completed < prog.total;
    });
    if (partialPack) {
      const track =
        getNextUncompletedTrack(partialPack, state.completedTrackIds) ??
        partialPack.tracks[0];
      return {
        mode: 'continue',
        item: partialPack,
        track,
        resumePositionSeconds: 0,
      };
    }
  }

  const recommendedItem =
    window === 'night'
      ? windowItems.find((item) => item.section === 'sleep') ?? generalItems[0]
      : windowItems.find((item) => item.section === 'packs') ??
        windowItems[0] ??
        generalItems[0];

  if (!recommendedItem || recommendedItem.tracks.length === 0) {
    return null;
  }

  const recommendedTrack =
    getNextUncompletedTrack(recommendedItem, state.completedTrackIds) ??
    recommendedItem.tracks[0];

  return {
    mode: 'recommended',
    item: recommendedItem,
    track: recommendedTrack,
    resumePositionSeconds: 0,
  };
}

export function markSessionCompleted(
  trackId: string,
  packId: string,
  durationSeconds: number,
  uid?: string | null,
  playSessionId?: string,
): SyncState {
  const current = loadLocalSyncState();

  if (playSessionId) {
    const processed = readProcessedPlaySessions();
    if (processed.includes(playSessionId)) {
      return current;
    }
    recordProcessedPlaySession(playSessionId);
  }

  const now = new Date();
  const completedProgress: SessionProgress = {
    trackId,
    packId,
    positionSeconds: 0,
    durationSeconds,
    completed: true,
    completedAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };

  let next: SyncState;

  if (isVethathiriTrackOrPack(trackId, packId)) {
    const vethCompletedIds = current.vethathiri.completedTrackIds.includes(trackId)
      ? current.vethathiri.completedTrackIds
      : [...current.vethathiri.completedTrackIds, trackId];

    next = {
      ...current,
      vethathiri: {
        ...current.vethathiri,
        completedTrackIds: vethCompletedIds,
        resumePositions: {
          ...current.vethathiri.resumePositions,
          [trackId]: completedProgress,
        },
        lastPlayedTrackId: trackId,
      },
      pendingSync: true,
    };
  } else {
    const todayKey = getLocalDateKey(now);
    const yesterdayKey = getYesterdayDateKey(now);

    const completedTrackIds = current.completedTrackIds.includes(trackId)
      ? current.completedTrackIds
      : [...current.completedTrackIds, trackId];

    const prevLastDate = current.streaks.lastCompletedDate;
    let nextStreak = current.streaks.currentStreak;

    if (prevLastDate === todayKey) {
      nextStreak = Math.max(1, nextStreak);
    } else if (prevLastDate === yesterdayKey) {
      nextStreak = nextStreak + 1;
    } else {
      nextStreak = 1;
    }

    const completedDates = current.streaks.completedDates.includes(todayKey)
      ? current.streaks.completedDates
      : [...current.streaks.completedDates, todayKey];

    const minutesAdded = Math.max(1, Math.round(durationSeconds / 60));

    const group = resolveGeneralTimeGroup(trackId, packId);
    const nextDay = { ...current.dayResumePositions };
    const nextNight = { ...current.nightResumePositions };
    if (group === 'night') {
      nextNight[trackId] = completedProgress;
      delete nextDay[trackId];
    } else {
      nextDay[trackId] = completedProgress;
      delete nextNight[trackId];
    }

    next = {
      ...current,
      completedTrackIds,
      resumePositions: {
        ...current.resumePositions,
        [trackId]: completedProgress,
      },
      dayResumePositions: nextDay,
      nightResumePositions: nextNight,
      streaks: {
        currentStreak: nextStreak,
        longestStreak: Math.max(current.streaks.longestStreak, nextStreak),
        totalSessionsCompleted: current.streaks.totalSessionsCompleted + 1,
        totalMinutesMeditated: current.streaks.totalMinutesMeditated + minutesAdded,
        lastCompletedDate: todayKey,
        completedDates,
      },
      pendingSync: true,
    };
  }

  const saved = saveLocalSyncState(next);
  scheduleRemoteSync(uid, saved);
  return saved;
}

export interface AddBookmarkInput {
  trackId: string;
  packId: string;
  positionSeconds: number;
  label: string;
  note?: string;
}

export function addVethathiriBookmark(
  input: AddBookmarkInput,
  uid?: string | null,
): SyncState {
  if (!isVethathiriTrackId(input.trackId)) {
    throw new Error('Bookmarks are only supported for Vethathiri tracks.');
  }

  const current = loadLocalSyncState();
  const nowIso = new Date().toISOString();
  const bookmark: TrackBookmark = {
    id: `bm_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    trackId: input.trackId,
    packId: input.packId,
    positionSeconds: Math.max(0, Math.floor(input.positionSeconds)),
    label: input.label.trim() || 'Bookmark',
    ...(input.note?.trim() ? { note: input.note.trim() } : {}),
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const existing = current.vethathiri.bookmarksByTrackId[input.trackId] ?? [];
  const nextList = [...existing, bookmark].sort(
    (a, b) => a.positionSeconds - b.positionSeconds,
  );

  const next: SyncState = {
    ...current,
    vethathiri: {
      ...current.vethathiri,
      bookmarksByTrackId: {
        ...current.vethathiri.bookmarksByTrackId,
        [input.trackId]: nextList,
      },
    },
    pendingSync: true,
  };

  const saved = saveLocalSyncState(next);
  scheduleRemoteSync(uid, saved);
  return saved;
}

export function updateVethathiriBookmark(
  trackId: string,
  bookmarkId: string,
  updates: Partial<Pick<TrackBookmark, 'positionSeconds' | 'label' | 'note'>>,
  uid?: string | null,
): SyncState {
  if (!isVethathiriTrackId(trackId)) {
    throw new Error('Bookmarks are only supported for Vethathiri tracks.');
  }

  const current = loadLocalSyncState();
  const existing = current.vethathiri.bookmarksByTrackId[trackId] ?? [];
  const idx = existing.findIndex((bm) => bm.id === bookmarkId);
  if (idx === -1) {
    return current;
  }

  const prev = existing[idx];
  const updated: TrackBookmark = {
    ...prev,
    ...(updates.positionSeconds !== undefined
      ? { positionSeconds: Math.max(0, Math.floor(updates.positionSeconds)) }
      : {}),
    ...(updates.label !== undefined
      ? { label: updates.label.trim() || prev.label }
      : {}),
    ...(updates.note !== undefined
      ? { note: updates.note.trim() || undefined }
      : {}),
    updatedAt: new Date().toISOString(),
  };

  const nextList = existing
    .map((bm) => (bm.id === bookmarkId ? updated : bm))
    .sort((a, b) => a.positionSeconds - b.positionSeconds);

  const next: SyncState = {
    ...current,
    vethathiri: {
      ...current.vethathiri,
      bookmarksByTrackId: {
        ...current.vethathiri.bookmarksByTrackId,
        [trackId]: nextList,
      },
    },
    pendingSync: true,
  };

  const saved = saveLocalSyncState(next);
  scheduleRemoteSync(uid, saved);
  return saved;
}

export function deleteVethathiriBookmark(
  trackId: string,
  bookmarkId: string,
  uid?: string | null,
): SyncState {
  if (!isVethathiriTrackId(trackId)) {
    throw new Error('Bookmarks are only supported for Vethathiri tracks.');
  }

  const current = loadLocalSyncState();
  const existing = current.vethathiri.bookmarksByTrackId[trackId] ?? [];
  const nextList = existing.filter((bm) => bm.id !== bookmarkId);
  const nextBookmarks = { ...current.vethathiri.bookmarksByTrackId };

  if (nextList.length > 0) {
    nextBookmarks[trackId] = nextList;
  } else {
    delete nextBookmarks[trackId];
  }

  const next: SyncState = {
    ...current,
    vethathiri: {
      ...current.vethathiri,
      bookmarksByTrackId: nextBookmarks,
    },
    pendingSync: true,
  };

  const saved = saveLocalSyncState(next);
  scheduleRemoteSync(uid, saved);
  return saved;
}

export function toggleFavouriteTrack(
  trackId: string,
  uid?: string | null,
): SyncState {
  const current = loadLocalSyncState();
  let next: SyncState;

  if (isVethathiriTrackId(trackId)) {
    const exists = current.vethathiri.favouriteTrackIds.includes(trackId);
    const nextFavs = exists
      ? current.vethathiri.favouriteTrackIds.filter((id) => id !== trackId)
      : [...current.vethathiri.favouriteTrackIds, trackId];

    next = {
      ...current,
      vethathiri: {
        ...current.vethathiri,
        favouriteTrackIds: nextFavs,
      },
      pendingSync: true,
    };
  } else {
    const exists = current.favouriteTrackIds.includes(trackId);
    const nextFavs = exists
      ? current.favouriteTrackIds.filter((id) => id !== trackId)
      : [...current.favouriteTrackIds, trackId];

    next = {
      ...current,
      favouriteTrackIds: nextFavs,
      pendingSync: true,
    };
  }

  const saved = saveLocalSyncState(next);
  scheduleRemoteSync(uid, saved);
  return saved;
}

export function recordRecentTrack(
  trackId: string,
  packId: string,
  uid?: string | null,
): SyncState {
  const current = loadLocalSyncState();
  const entry: RecentTrackRecord = {
    trackId,
    packId,
    playedAt: new Date().toISOString(),
  };

  let next: SyncState;
  if (isVethathiriTrackOrPack(trackId, packId)) {
    const nextRecents = mergeRecentTrackLists([entry], current.vethathiri.recentTracks);
    next = {
      ...current,
      vethathiri: {
        ...current.vethathiri,
        recentTracks: nextRecents,
        lastPlayedTrackId: trackId,
      },
      pendingSync: true,
    };
  } else {
    const nextRecents = mergeRecentTrackLists([entry], current.recentTracks);
    next = {
      ...current,
      recentTracks: nextRecents,
      pendingSync: true,
    };
  }

  const saved = saveLocalSyncState(next);
  scheduleRemoteSync(uid, saved);
  return saved;
}
