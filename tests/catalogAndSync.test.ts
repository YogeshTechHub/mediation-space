// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import catalogData from '../src/data/catalog.json';
import type { CatalogData, CatalogSection } from '../src/types/catalog';
import {
  createDefaultSyncState,
  loadLocalSyncState,
  markSessionCompleted,
  saveLocalSyncState,
  saveResumePosition,
  updatePreferences,
} from '../src/services/syncStore';

const catalog = catalogData as unknown as CatalogData;

function createMockLocalStorage() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
}

describe('catalog.json integrity', () => {
  it('contains exact total stats: 90 folders and 941 files', () => {
    expect(catalog.stats.totalFolders).toBe(90);
    expect(catalog.stats.totalFiles).toBe(941);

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

    let statsFolders = 0;
    let statsFiles = 0;
    let countedFiles = 0;

    for (const section of sections) {
      expect(Array.isArray(catalog.sections[section])).toBe(true);
      statsFolders += catalog.stats.bySection[section].folders;
      statsFiles += catalog.stats.bySection[section].files;

      for (const item of catalog.sections[section]) {
        countedFiles += item.tracks.length;
      }
    }

    expect(statsFolders).toBe(90);
    expect(statsFiles).toBe(941);
    expect(countedFiles).toBe(941);
  });

  it('includes the Vethathiri Maharishi Meditation collection with 12 enriched tracks and #1 priority pick', () => {
    const vethathiri = catalog.sections.vethathiri;
    expect(vethathiri).toHaveLength(1);
    expect(catalog.stats.bySection.vethathiri).toEqual({ folders: 1, files: 12 });

    const collection = vethathiri[0];
    expect(collection.tracks).toHaveLength(12);

    const firstTrack = collection.tracks[0];
    expect(firstTrack.order).toBe(1);
    expect(firstTrack.name).toBe('Body Relaxation By vethathri Maharishi.mp3');
    expect(firstTrack.isPriorityPick).toBe(true);
    expect(firstTrack.driveFileId).toBe('17AXTzDXZ5dVXrXNcjsTe-zOnPH7_FKp5');

    for (const track of collection.tracks) {
      expect(typeof track.recommendedTiming).toBe('string');
      expect(track.recommendedTiming?.trim().length).toBeGreaterThan(0);

      expect(Array.isArray(track.preferredDays)).toBe(true);
      expect(track.preferredDays?.length).toBeGreaterThan(0);

      expect(Array.isArray(track.benefits)).toBe(true);
      expect(track.benefits?.length).toBeGreaterThan(0);

      expect(typeof track.posture).toBe('string');
      expect(track.posture?.trim().length).toBeGreaterThan(0);
    }
  });

  it('has valid driveFileId values on every track and an empty music array ready for future bunches', () => {
    expect(Array.isArray(catalog.sections.music)).toBe(true);
    expect(catalog.sections.music.length).toBe(0);
    expect(catalog.musicMetadata).toBeDefined();
    expect(Array.isArray(catalog.musicMetadata?.supportedFormats)).toBe(true);

    const allSections = Object.values(catalog.sections).flat();
    for (const item of allSections) {
      expect(item.id).toBeTruthy();
      expect(item.title).toBeTruthy();
      expect(Array.isArray(item.tracks)).toBe(true);
      for (const track of item.tracks) {
        expect(typeof track.driveFileId).toBe('string');
        expect(track.driveFileId.trim().length).toBeGreaterThan(10);
        expect(track.driveFileId).not.toMatch(/\s/);
      }
    }
  });
});

describe('syncStore streak and completion logic', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMockLocalStorage());
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-29T09:00:00Z'));
  });

  it('starts with default state and increments streak on first completion', () => {
    const initial = loadLocalSyncState();
    expect(initial.streaks.currentStreak).toBe(0);
    expect(initial.completedTrackIds).toEqual([]);

    const afterFirst = markSessionCompleted('track-1', 'pack-basics', 600);
    expect(afterFirst.completedTrackIds).toContain('track-1');
    expect(afterFirst.streaks.currentStreak).toBe(1);
    expect(afterFirst.streaks.longestStreak).toBe(1);
    expect(afterFirst.streaks.totalSessionsCompleted).toBe(1);
    expect(afterFirst.streaks.totalMinutesMeditated).toBe(10);
    expect(afterFirst.resumePositions['track-1']?.completed).toBe(true);
  });

  it('keeps streak at 1 for multiple sessions on the same day and increments on consecutive days', () => {
    markSessionCompleted('track-1', 'pack-basics', 300);
    const sameDay = markSessionCompleted('track-2', 'pack-basics', 300);
    expect(sameDay.streaks.currentStreak).toBe(1);
    expect(sameDay.streaks.totalSessionsCompleted).toBe(2);

    // Advance 1 day
    vi.setSystemTime(new Date('2026-11-30T09:00:00Z'));
    const nextDay = markSessionCompleted('track-3', 'pack-basics', 600);
    expect(nextDay.streaks.currentStreak).toBe(2);
    expect(nextDay.streaks.longestStreak).toBe(2);

    // Skip a day -> streak resets to 1, longestStreak stays 2
    vi.setSystemTime(new Date('2026-12-02T09:00:00Z'));
    const afterGap = markSessionCompleted('track-4', 'pack-basics', 600);
    expect(afterGap.streaks.currentStreak).toBe(1);
    expect(afterGap.streaks.longestStreak).toBe(2);
  });

  it('saves resume positions and preferences cleanly', () => {
    saveLocalSyncState(createDefaultSyncState());
    const withResume = saveResumePosition({
      trackId: 'track-99',
      packId: 'pack-sleep',
      positionSeconds: 145,
      durationSeconds: 600,
      completed: false,
    });
    expect(withResume.resumePositions['track-99']?.positionSeconds).toBe(145);

    const withPrefs = updatePreferences({ theme: 'sleep', reminderEnabled: true });
    expect(withPrefs.preferences.theme).toBe('sleep');
    expect(withPrefs.preferences.reminderEnabled).toBe(true);
  });
});
