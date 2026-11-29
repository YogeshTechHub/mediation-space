import { doc, getDoc, setDoc } from 'firebase/firestore';
import type {
  SessionProgress,
  StreakData,
  SyncState,
  UserPreferences,
} from '../types/catalog';
import { getFirestoreDb } from './firebase';

const SYNC_STATE_STORAGE_KEY = 'mediation_space_sync_state_v1';

export const DEFAULT_PREFERENCES: UserPreferences = {
  theme: 'light',
  reminderEnabled: false,
  reminderTime: '08:00',
  defaultDurationMinutes: 10,
  autoSleepNightMode: true,
  reducedMotion: false,
};

export const DEFAULT_STREAKS: StreakData = {
  currentStreak: 0,
  longestStreak: 0,
  totalSessionsCompleted: 0,
  totalMinutesMeditated: 0,
  lastCompletedDate: null,
  completedDates: [],
};

export function createDefaultSyncState(): SyncState {
  return {
    preferences: { ...DEFAULT_PREFERENCES },
    streaks: { ...DEFAULT_STREAKS },
    completedTrackIds: [],
    resumePositions: {},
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
    const defaults = createDefaultSyncState();
    return {
      preferences: { ...defaults.preferences, ...(parsed.preferences ?? {}) },
      streaks: {
        ...defaults.streaks,
        ...(parsed.streaks ?? {}),
        completedDates: Array.isArray(parsed.streaks?.completedDates)
          ? parsed.streaks.completedDates
          : [],
      },
      completedTrackIds: Array.isArray(parsed.completedTrackIds)
        ? parsed.completedTrackIds
        : [],
      resumePositions: parsed.resumePositions ?? {},
      lastSyncedAt: parsed.lastSyncedAt ?? null,
      pendingSync: Boolean(parsed.pendingSync),
    };
  } catch {
    return createDefaultSyncState();
  }
}

export function saveLocalSyncState(state: SyncState): SyncState {
  try {
    localStorage.setItem(SYNC_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
  notifyListeners(state);
  return state;
}

export async function pushSyncStateToFirestore(
  uid: string,
  state: SyncState,
): Promise<SyncState> {
  const db = getFirestoreDb();
  if (!db || !uid || uid === 'demo-local-user') {
    return state;
  }

  const syncedState: SyncState = {
    ...state,
    lastSyncedAt: new Date().toISOString(),
    pendingSync: false,
  };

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

  const remote = snapshot.data() as Partial<SyncState>;

  const mergedCompletedIds = Array.from(
    new Set([...(remote.completedTrackIds ?? []), ...local.completedTrackIds]),
  );

  const mergedResumePositions: Record<string, SessionProgress> = {
    ...(remote.resumePositions ?? {}),
  };
  for (const [trackId, localProgress] of Object.entries(local.resumePositions)) {
    const remoteProgress = mergedResumePositions[trackId];
    if (
      !remoteProgress ||
      new Date(localProgress.updatedAt).getTime() >=
        new Date(remoteProgress.updatedAt).getTime()
    ) {
      mergedResumePositions[trackId] = localProgress;
    }
  }

  const mergedDates = Array.from(
    new Set([
      ...(remote.streaks?.completedDates ?? []),
      ...local.streaks.completedDates,
    ]),
  ).sort();

  const mergedStreaks: StreakData = {
    currentStreak: Math.max(
      remote.streaks?.currentStreak ?? 0,
      local.streaks.currentStreak,
    ),
    longestStreak: Math.max(
      remote.streaks?.longestStreak ?? 0,
      local.streaks.longestStreak,
    ),
    totalSessionsCompleted: Math.max(
      remote.streaks?.totalSessionsCompleted ?? 0,
      local.streaks.totalSessionsCompleted,
    ),
    totalMinutesMeditated: Math.max(
      remote.streaks?.totalMinutesMeditated ?? 0,
      local.streaks.totalMinutesMeditated,
    ),
    lastCompletedDate:
      mergedDates.length > 0
        ? mergedDates[mergedDates.length - 1]
        : local.streaks.lastCompletedDate ?? remote.streaks?.lastCompletedDate ?? null,
    completedDates: mergedDates,
  };

  const merged: SyncState = {
    preferences: local.pendingSync
      ? local.preferences
      : { ...DEFAULT_PREFERENCES, ...(remote.preferences ?? {}), ...local.preferences },
    streaks: mergedStreaks,
    completedTrackIds: mergedCompletedIds,
    resumePositions: mergedResumePositions,
    lastSyncedAt: new Date().toISOString(),
    pendingSync: false,
  };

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
  saveLocalSyncState(next);

  if (uid) {
    void pushSyncStateToFirestore(uid, next).catch(() => {
      // Offline: persistentLocalCache or pendingSync flag will retry later
    });
  }
  return next;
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

  const next: SyncState = {
    ...current,
    resumePositions: {
      ...current.resumePositions,
      [progress.trackId]: nextProgress,
    },
    pendingSync: true,
  };
  saveLocalSyncState(next);

  if (uid) {
    void pushSyncStateToFirestore(uid, next).catch(() => {
      // Keep local state queued
    });
  }
  return next;
}

export function markSessionCompleted(
  trackId: string,
  packId: string,
  durationSeconds: number,
  uid?: string | null,
): SyncState {
  const current = loadLocalSyncState();
  const now = new Date();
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

  const next: SyncState = {
    ...current,
    completedTrackIds,
    resumePositions: {
      ...current.resumePositions,
      [trackId]: {
        trackId,
        packId,
        positionSeconds: 0,
        durationSeconds,
        completed: true,
        completedAt: now.toISOString(),
        updatedAt: now.toISOString(),
      },
    },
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

  saveLocalSyncState(next);

  if (uid) {
    void pushSyncStateToFirestore(uid, next).catch(() => {
      // Keep local state queued
    });
  }

  return next;
}
