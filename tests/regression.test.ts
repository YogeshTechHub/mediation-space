// @vitest-environment node
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  catalog,
  getExploreItems,
  getExploreTagCounts,
  getGeneralLibraryItems,
  getSessionTimeGroup,
  itemHasExploreTag,
  searchExploreTracks,
} from '../src/data/catalog';
import { getNextTimeWindowBoundary } from '../src/hooks/useTimeWindow';
import {
  addVethathiriBookmark,
  createDefaultSyncState,
  deleteVethathiriBookmark,
  getContinueOrRecommendedForWindow,
  getTimeWindow,
  loadLocalSyncState,
  markSessionCompleted,
  saveLocalSyncState,
  saveResumePosition,
  updatePreferences,
  updateVethathiriBookmark,
} from '../src/services/syncStore';
import {
  downloadTrackForOffline,
  getOfflineTrackRecord,
  listOfflineTracks,
  reconcileOfflineIndex,
} from '../src/services/driveAudio';
import { SleepPage } from '../src/pages/SleepPage';
import { TodayPage } from '../src/pages/TodayPage';
import { AudioPlayer } from '../src/components/AudioPlayer';
import type { CatalogSection } from '../src/types/catalog';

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

function createMockCacheStorage() {
  const cacheMap = new Map<string, Response>();
  const mockCache = {
    put: vi.fn(async (key: RequestInfo | URL, response: Response) => {
      cacheMap.set(String(key), response);
    }),
    match: vi.fn(async (key: RequestInfo | URL) => cacheMap.get(String(key))),
    delete: vi.fn(async (key: RequestInfo | URL) => cacheMap.delete(String(key))),
  };
  return {
    cacheMap,
    mockCache,
    caches: {
      open: vi.fn(async () => mockCache),
    },
  };
}

const BODY_RELAXATION_DRIVE_ID = '17AXTzDXZ5dVXrXNcjsTe-zOnPH7_FKp5';

describe('Today 05:00 / 21:00 boundaries & Vethathiri exclusion', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMockLocalStorage());
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('switches timeWindow and unfinished continue session across 04:59 -> 05:00 -> 21:00', () => {
    const dayPack = catalog.sections.packs[0];
    const dayTrack = dayPack.tracks[0];
    const sleepPack = catalog.sections.sleep[0];
    const sleepTrack = sleepPack.tracks[0];

    // Save an unfinished day track at 09:00 and an unfinished night/sleep track at 22:00
    vi.setSystemTime(new Date(2026, 10, 29, 9, 0, 0));
    saveResumePosition({
      trackId: dayTrack.id,
      packId: dayPack.id,
      positionSeconds: 125,
      durationSeconds: 600,
      completed: false,
    });

    vi.setSystemTime(new Date(2026, 10, 29, 22, 0, 0));
    const state = saveResumePosition({
      trackId: sleepTrack.id,
      packId: sleepPack.id,
      positionSeconds: 210,
      durationSeconds: 900,
      completed: false,
    });

    // At 04:59 -> night window -> unfinished night (sleep) session
    const at0459 = new Date(2026, 10, 30, 4, 59, 0);
    expect(getTimeWindow(at0459)).toBe('night');
    expect(getNextTimeWindowBoundary(at0459)).toEqual(
      new Date(2026, 10, 30, 5, 0, 0, 0),
    );
    const pick0459 = getContinueOrRecommendedForWindow(state, getTimeWindow(at0459));
    expect(pick0459?.mode).toBe('continue');
    expect(pick0459?.track.id).toBe(sleepTrack.id);
    expect(pick0459?.resumePositionSeconds).toBe(210);

    // At 05:00 -> day window -> unfinished day session
    const at0500 = new Date(2026, 10, 30, 5, 0, 0);
    expect(getTimeWindow(at0500)).toBe('day');
    expect(getNextTimeWindowBoundary(at0500)).toEqual(
      new Date(2026, 10, 30, 21, 0, 0, 0),
    );
    const pick0500 = getContinueOrRecommendedForWindow(state, getTimeWindow(at0500));
    expect(pick0500?.mode).toBe('continue');
    expect(pick0500?.track.id).toBe(dayTrack.id);
    expect(pick0500?.resumePositionSeconds).toBe(125);

    // At 21:00 -> night window -> switches back to unfinished night session
    const at2100 = new Date(2026, 10, 30, 21, 0, 0);
    expect(getTimeWindow(at2100)).toBe('night');
    expect(getNextTimeWindowBoundary(at2100)).toEqual(
      new Date(2026, 11, 1, 5, 0, 0, 0),
    );
    const pick2100 = getContinueOrRecommendedForWindow(state, getTimeWindow(at2100));
    expect(pick2100?.mode).toBe('continue');
    expect(pick2100?.track.id).toBe(sleepTrack.id);
    expect(pick2100?.resumePositionSeconds).toBe(210);
  });

  it('renders calm night greeting at 04:59 and morning greeting at 05:00 on TodayPage', () => {
    const state = createDefaultSyncState();

    vi.setSystemTime(new Date(2026, 10, 30, 4, 59, 0));
    const html0459 = renderToStaticMarkup(
      createElement(TodayPage, {
        syncState: state,
        userName: 'Yogesh',
        onPlayTrack: vi.fn(),
        onOpenPack: vi.fn(),
        onNavigateExplore: vi.fn(),
      }),
    );
    expect(html0459).toContain('Quiet night');
    expect(html0459).not.toContain('Good morning');

    vi.setSystemTime(new Date(2026, 10, 30, 5, 0, 0));
    const html0500 = renderToStaticMarkup(
      createElement(TodayPage, {
        syncState: state,
        userName: 'Yogesh',
        onPlayTrack: vi.fn(),
        onOpenPack: vi.fn(),
        onNavigateExplore: vi.fn(),
      }),
    );
    expect(html0500).toContain('Good morning');
  });

  it('keeps Sleep tracks in the night group even when played during the day', () => {
    const sleepPack = catalog.sections.sleep[0];
    const sleepTrack = sleepPack.tracks[0];
    expect(getSessionTimeGroup(sleepPack)).toBe('night');

    // Play/save a Sleep track at 14:00 (daytime)
    vi.setSystemTime(new Date(2026, 10, 30, 14, 0, 0));
    const state = saveResumePosition({
      trackId: sleepTrack.id,
      packId: sleepPack.id,
      positionSeconds: 180,
      durationSeconds: 900,
      completed: false,
    });

    expect(state.nightResumePositions[sleepTrack.id]?.positionSeconds).toBe(180);
    expect(state.dayResumePositions[sleepTrack.id]).toBeUndefined();

    const dayPick = getContinueOrRecommendedForWindow(state, 'day');
    expect(dayPick?.item.section).not.toBe('sleep');
    expect(dayPick?.track.id).not.toBe(sleepTrack.id);

    const nightPick = getContinueOrRecommendedForWindow(state, 'night');
    expect(nightPick?.mode).toBe('continue');
    expect(nightPick?.track.id).toBe(sleepTrack.id);
  });

  it('never offers Vethathiri in Today or recommendations even after migrating legacy shared history', () => {
    const vethPack = catalog.sections.vethathiri[0];
    const vethTrack1 = vethPack.tracks[0];
    const vethTrack2 = vethPack.tracks[1];

    // Seed legacy v1 state where Vethathiri IDs were mixed into general fields
    const legacyState = {
      completedTrackIds: [vethTrack1.id],
      resumePositions: {
        [vethTrack2.id]: {
          trackId: vethTrack2.id,
          packId: vethPack.id,
          positionSeconds: 320,
          durationSeconds: 1200,
          completed: false,
          updatedAt: '2026-11-30T04:00:00.000Z',
        },
      },
      favouriteTrackIds: [vethTrack1.id],
      recentTracks: [
        {
          trackId: vethTrack2.id,
          packId: vethPack.id,
          playedAt: '2026-11-30T04:00:00.000Z',
        },
      ],
      migrationVersion: 1,
    };

    localStorage.setItem('mediation_space_sync_state_v1', JSON.stringify(legacyState));
    const migrated = loadLocalSyncState();

    // Migrated out of general collections into isolated vethathiri state
    expect(migrated.migrationVersion).toBe(2);
    expect(migrated.completedTrackIds).not.toContain(vethTrack1.id);
    expect(migrated.resumePositions[vethTrack2.id]).toBeUndefined();
    expect(migrated.dayResumePositions[vethTrack2.id]).toBeUndefined();
    expect(migrated.nightResumePositions[vethTrack2.id]).toBeUndefined();
    expect(migrated.favouriteTrackIds).not.toContain(vethTrack1.id);
    expect(migrated.recentTracks).toHaveLength(0);

    expect(migrated.vethathiri.completedTrackIds).toContain(vethTrack1.id);
    expect(migrated.vethathiri.resumePositions[vethTrack2.id]?.positionSeconds).toBe(320);
    expect(migrated.vethathiri.favouriteTrackIds).toContain(vethTrack1.id);
    expect(migrated.vethathiri.recentTracks.map((r) => r.trackId)).toContain(vethTrack2.id);

    // Day & Night recommendations and TodayPage must exclude Vethathiri
    const dayPick = getContinueOrRecommendedForWindow(migrated, 'day');
    const nightPick = getContinueOrRecommendedForWindow(migrated, 'night');
    expect(dayPick?.item.section).not.toBe('vethathiri');
    expect(nightPick?.item.section).not.toBe('vethathiri');

    // Even if unmigrated state were passed directly, getContinueOrRecommendedForWindow rejects Vethathiri
    const unmigratedCheck = getContinueOrRecommendedForWindow(
      {
        ...createDefaultSyncState(),
        resumePositions: legacyState.resumePositions,
      },
      'day',
    );
    expect(unmigratedCheck?.item.section).not.toBe('vethathiri');

    // General library helper must not include Vethathiri
    expect(getGeneralLibraryItems().some((i) => i.section === 'vethathiri')).toBe(false);

    vi.setSystemTime(new Date(2026, 10, 30, 10, 0, 0));
    const todayHtml = renderToStaticMarkup(
      createElement(TodayPage, {
        syncState: migrated,
        onPlayTrack: vi.fn(),
        onOpenPack: vi.fn(),
        onNavigateExplore: vi.fn(),
      }),
    );
    expect(todayHtml).not.toContain(vethTrack1.title ?? 'Body Relaxation');
    expect(todayHtml).not.toContain(vethTrack2.title ?? vethTrack2.name);
  });
});

describe('Vethathiri separation, Body Relaxation, Start from beginning & Bookmarks', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMockLocalStorage());
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 30, 8, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('places Body Relaxation as track #1 in vethathiri[0] and excludes it from SleepPage/TodayPage shortcuts', () => {
    const vethPack = catalog.sections.vethathiri[0];
    expect(vethPack).toBeDefined();
    expect(vethPack.tracks[0].order).toBe(1);
    expect(vethPack.tracks[0].isPriorityPick).toBe(true);
    expect(vethPack.tracks[0].driveFileId).toBe(BODY_RELAXATION_DRIVE_ID);

    const bodyRelaxTitle = vethPack.tracks[0].title ?? 'Body Relaxation';
    expect(
      catalog.sections.sleep.some((item) =>
        item.tracks.some((t) => t.driveFileId === BODY_RELAXATION_DRIVE_ID),
      ),
    ).toBe(false);

    const sleepHtml = renderToStaticMarkup(
      createElement(SleepPage, {
        completedTrackIds: [],
        offlineMap: {},
        sleepTimerMinutes: null,
        nightMode: false,
        onSetSleepTimer: vi.fn(),
        onPlayTrack: vi.fn(),
        onOpenPack: vi.fn(),
      }),
    );
    expect(sleepHtml).not.toContain(bodyRelaxTitle);
    expect(sleepHtml).not.toContain('Vethathiri');

    const syncWithVethFav = createDefaultSyncState();
    syncWithVethFav.vethathiri.favouriteTrackIds = [vethPack.tracks[0].id];
    const todayHtml = renderToStaticMarkup(
      createElement(TodayPage, {
        syncState: syncWithVethFav,
        onPlayTrack: vi.fn(),
        onOpenPack: vi.fn(),
        onNavigateExplore: vi.fn(),
      }),
    );
    expect(todayHtml).not.toContain(bodyRelaxTitle);
  });

  it('saves & restores Vethathiri resume position in syncState.vethathiri only', () => {
    const vethPack = catalog.sections.vethathiri[0];
    const bodyRelax = vethPack.tracks[0];

    saveResumePosition({
      trackId: bodyRelax.id,
      packId: vethPack.id,
      positionSeconds: 412,
      durationSeconds: 1200,
      completed: false,
    });

    const reloaded = loadLocalSyncState();
    expect(reloaded.vethathiri.resumePositions[bodyRelax.id]?.positionSeconds).toBe(412);
    expect(reloaded.vethathiri.lastPlayedTrackId).toBe(bodyRelax.id);
    expect(reloaded.resumePositions[bodyRelax.id]).toBeUndefined();
    expect(reloaded.dayResumePositions[bodyRelax.id]).toBeUndefined();
    expect(reloaded.nightResumePositions[bodyRelax.id]).toBeUndefined();
  });

  it('supports multiple timestamp bookmarks per Vethathiri track (add/edit/delete + reload) and rejects non-Vethathiri tracks', () => {
    const vethPack = catalog.sections.vethathiri[0];
    const vethTrack = vethPack.tracks[0];

    addVethathiriBookmark({
      trackId: vethTrack.id,
      packId: vethPack.id,
      positionSeconds: 245,
      label: 'Thuriya transition',
    });
    const afterAdd2 = addVethathiriBookmark({
      trackId: vethTrack.id,
      packId: vethPack.id,
      positionSeconds: 75,
      label: 'Body scan start',
    });

    const addedList = afterAdd2.vethathiri.bookmarksByTrackId[vethTrack.id];
    expect(addedList).toHaveLength(2);
    // Sorted ascending by positionSeconds
    expect(addedList[0].positionSeconds).toBe(75);
    expect(addedList[0].label).toBe('Body scan start');
    expect(addedList[1].positionSeconds).toBe(245);
    expect(addedList[1].label).toBe('Thuriya transition');

    // Edit label and note
    updateVethathiriBookmark(vethTrack.id, addedList[0].id, {
      label: 'Relax feet & legs',
      note: 'Deep breath',
    });

    // Reload from localStorage
    const reloadedAfterEdit = loadLocalSyncState();
    const persisted = reloadedAfterEdit.vethathiri.bookmarksByTrackId[vethTrack.id];
    expect(persisted).toHaveLength(2);
    expect(persisted[0].label).toBe('Relax feet & legs');
    expect(persisted[0].note).toBe('Deep breath');

    // Delete second bookmark
    deleteVethathiriBookmark(vethTrack.id, persisted[1].id);
    const reloadedAfterDelete = loadLocalSyncState();
    expect(reloadedAfterDelete.vethathiri.bookmarksByTrackId[vethTrack.id]).toHaveLength(1);
    expect(reloadedAfterDelete.vethathiri.bookmarksByTrackId[vethTrack.id][0].label).toBe(
      'Relax feet & legs',
    );

    // Strictly reject general, Sleep, and Music tracks
    const generalTrack = catalog.sections.packs[0].tracks[0];
    const sleepTrack = catalog.sections.sleep[0].tracks[0];
    const musicTrackId = 'music-custom-track-1';

    for (const [badTrackId, badPackId] of [
      [generalTrack.id, catalog.sections.packs[0].id],
      [sleepTrack.id, catalog.sections.sleep[0].id],
      [musicTrackId, 'local-music-preview'],
    ]) {
      expect(() =>
        addVethathiriBookmark({
          trackId: badTrackId,
          packId: badPackId,
          positionSeconds: 30,
          label: 'Should fail',
        }),
      ).toThrow(/Vethathiri/i);
      expect(() =>
        updateVethathiriBookmark(badTrackId, 'bm_1', { label: 'Nope' }),
      ).toThrow(/Vethathiri/i);
      expect(() => deleteVethathiriBookmark(badTrackId, 'bm_1')).toThrow(/Vethathiri/i);
    }

    // AudioPlayer renders Start from beginning & Timestamp Bookmarks ONLY for Vethathiri tracks
    const basePlayerProps = {
      driveAccessToken: null,
      completedTrackIds: [],
      offlineMap: {},
      defaultNightMode: false,
      reducedMotion: false,
      playbackMode: 'off' as const,
      onChangePlaybackMode: vi.fn(),
      sleepTimerStopAtMs: null,
      sleepTimerRemainingSeconds: null,
      onClearSleepTimer: vi.fn(),
      isExpanded: true,
      onClose: vi.fn(),
      onSelectTrack: vi.fn(),
      onMarkComplete: vi.fn(),
      onSaveResume: vi.fn(),
      onDownloadTrack: vi.fn(async () => {}),
      onRemoveTrackOffline: vi.fn(async () => {}),
    };

    const vethPlayerHtml = renderToStaticMarkup(
      createElement(AudioPlayer, {
        ...basePlayerProps,
        playback: { track: vethTrack, item: vethPack },
        vethathiriBookmarks: reloadedAfterDelete.vethathiri.bookmarksByTrackId[vethTrack.id],
        onAddBookmark: vi.fn(),
      }),
    );
    expect(vethPlayerHtml).toContain('Start from beginning');
    expect(vethPlayerHtml).toContain('Timestamp Bookmarks');

    const generalPlayerHtml = renderToStaticMarkup(
      createElement(AudioPlayer, {
        ...basePlayerProps,
        playback: {
          track: generalTrack,
          item: catalog.sections.packs[0],
        },
      }),
    );
    expect(generalPlayerHtml).not.toContain('Start from beginning');
    expect(generalPlayerHtml).not.toContain('Timestamp Bookmarks');
  });
});

describe('PlaybackMode persistence & Repeat-session counting', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMockLocalStorage());
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 29, 9, 0, 0));
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('defaults playbackMode to off and persists play_next, repeat_track, and repeat_queue', () => {
    const initial = loadLocalSyncState();
    expect(initial.preferences.playbackMode).toBe('off');

    for (const mode of ['play_next', 'repeat_track', 'repeat_queue', 'off'] as const) {
      updatePreferences({ playbackMode: mode });
      expect(loadLocalSyncState().preferences.playbackMode).toBe(mode);
    }

    // Invalid value normalizes safely to 'off'
    const corrupted = createDefaultSyncState();
    (corrupted.preferences as unknown as { playbackMode: string }).playbackMode = 'invalid';
    saveLocalSyncState(corrupted);
    expect(loadLocalSyncState().preferences.playbackMode).toBe('off');
  });

  it('deduplicates overlapping completion events with same playSessionId while counting repeats on another day', () => {
    const pack = catalog.sections.packs[0];
    const track = pack.tracks[0];

    // First playthrough (>=90% then ended with same playSessionId)
    markSessionCompleted(track.id, pack.id, 600, null, 'ps_run_1');
    const afterOverlap = markSessionCompleted(track.id, pack.id, 600, null, 'ps_run_1');

    expect(afterOverlap.streaks.totalSessionsCompleted).toBe(1);
    expect(afterOverlap.streaks.totalMinutesMeditated).toBe(10);
    expect(afterOverlap.streaks.currentStreak).toBe(1);
    expect(afterOverlap.completedTrackIds).toEqual([track.id]);

    // Repeat the same track the next day with a new playSessionId
    vi.setSystemTime(new Date(2026, 10, 30, 9, 0, 0));
    const afterRepeatNextDay = markSessionCompleted(
      track.id,
      pack.id,
      600,
      null,
      'ps_run_2',
    );

    expect(afterRepeatNextDay.streaks.totalSessionsCompleted).toBe(2);
    expect(afterRepeatNextDay.streaks.totalMinutesMeditated).toBe(20);
    expect(afterRepeatNextDay.streaks.currentStreak).toBe(2);
    expect(afterRepeatNextDay.streaks.longestStreak).toBe(2);
    // completedTrackIds remains unique
    expect(afterRepeatNextDay.completedTrackIds).toEqual([track.id]);
  });

  it('isolates Vethathiri completions from general completedTrackIds and streaks', () => {
    const vethPack = catalog.sections.vethathiri[0];
    const vethTrack = vethPack.tracks[0];

    const afterVeth = markSessionCompleted(vethTrack.id, vethPack.id, 900, null, 'ps_v1');
    expect(afterVeth.vethathiri.completedTrackIds).toEqual([vethTrack.id]);
    expect(afterVeth.completedTrackIds).toEqual([]);
    expect(afterVeth.streaks.totalSessionsCompleted).toBe(0);
    expect(afterVeth.streaks.currentStreak).toBe(0);
  });
});

describe('Concurrent offline downloads & error retry', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMockLocalStorage());
    const cacheStorage = createMockCacheStorage();
    vi.stubGlobal('caches', cacheStorage.caches);
    vi.stubGlobal('window', { caches: cacheStorage.caches });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('preserves both downloaded records when two different tracks download concurrently out of order', async () => {
    const trackA = catalog.sections.packs[0].tracks[0];
    const trackB = catalog.sections.packs[0].tracks[1];

    let resolveA!: (res: Response) => void;
    let resolveB!: (res: Response) => void;

    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes(trackA.driveFileId)) {
        return new Promise<Response>((resolve) => {
          resolveA = resolve;
        });
      }
      if (url.includes(trackB.driveFileId)) {
        return new Promise<Response>((resolve) => {
          resolveB = resolve;
        });
      }
      return Promise.reject(new Error(`Unexpected URL ${url}`));
    });
    vi.stubGlobal('fetch', fetchMock);

    const pA = downloadTrackForOffline(trackA);
    const pB = downloadTrackForOffline(trackB);

    // Track B finishes before Track A
    resolveB(
      new Response(new Blob(['track-b-bytes'], { type: 'audio/mpeg' }), {
        status: 200,
      }),
    );
    await pB;

    resolveA(
      new Response(new Blob(['track-a-bytes-longer'], { type: 'audio/mpeg' }), {
        status: 200,
      }),
    );
    await Promise.all([pA, pB]);

    const recA = getOfflineTrackRecord(trackA.id);
    const recB = getOfflineTrackRecord(trackB.id);
    expect(recA?.status).toBe('downloaded');
    expect(recA?.progressPercent).toBe(100);
    expect(recB?.status).toBe('downloaded');
    expect(recB?.progressPercent).toBe(100);
    expect(listOfflineTracks()).toHaveLength(2);
  });

  it('records error state on download failure and succeeds cleanly on Retry', async () => {
    const track = catalog.sections.singles[0].tracks[0];

    const failingFetch = vi.fn(async () => new Response('Forbidden', { status: 403 }));
    vi.stubGlobal('fetch', failingFetch);

    await expect(downloadTrackForOffline(track)).rejects.toThrow(/HTTP 403/);
    const failedRec = getOfflineTrackRecord(track.id);
    expect(failedRec?.status).toBe('error');
    expect(failedRec?.errorMessage).toContain('403');

    // Retry succeeds
    const okFetch = vi.fn(
      async () =>
        new Response(new Blob(['recovered-audio'], { type: 'audio/mpeg' }), {
          status: 200,
        }),
    );
    vi.stubGlobal('fetch', okFetch);

    const retriedRec = await downloadTrackForOffline(track);
    expect(retriedRec.status).toBe('downloaded');
    expect(retriedRec.errorMessage).toBeUndefined();
    expect(getOfflineTrackRecord(track.id)?.status).toBe('downloaded');
  });

  it('reconciles stale downloading records back to not_downloaded on startup', async () => {
    const track = catalog.sections.packs[1].tracks[0];
    localStorage.setItem(
      'mediation_space_offline_tracks',
      JSON.stringify({
        [track.id]: {
          trackId: track.id,
          driveFileId: track.driveFileId,
          fileName: `${track.id}.mp3`,
          mimeType: 'audio/mpeg',
          status: 'downloading',
          progressPercent: 45,
        },
      }),
    );

    const reconciled = await reconcileOfflineIndex();
    expect(reconciled[track.id]?.status).toBe('not_downloaded');
    expect(reconciled[track.id]?.progressPercent).toBeUndefined();
  });
});

describe('Explore tags, counts & track search', () => {
  const exploreSections: Array<'all' | CatalogSection> = [
    'all',
    'packs',
    'singles',
    'kids',
    'minis',
    'animations',
  ];

  it('matches every tag chip count from getExploreTagCounts with distinct items filtered by itemHasExploreTag across all Explore tabs', () => {
    const allExploreItems = getExploreItems();
    expect(allExploreItems.some((i) => i.section === 'vethathiri')).toBe(false);
    expect(allExploreItems.some((i) => i.section === 'sleep')).toBe(false);

    for (const section of exploreSections) {
      const scopedItems =
        section === 'all' ? allExploreItems : catalog.sections[section];
      const tagCounts = getExploreTagCounts(scopedItems);

      // Redundant section names must never appear as tag chips
      for (const redundant of [
        'packs',
        'singles',
        'kids',
        'minis',
        'animations',
        'vethathiri',
        'music',
      ]) {
        expect(tagCounts.some((t) => t.tag === redundant)).toBe(false);
      }

      for (const chip of tagCounts) {
        const distinctMatchingIds = new Set(
          scopedItems
            .filter((item) => itemHasExploreTag(item, chip.tag))
            .map((item) => item.id),
        );
        expect(chip.count).toBe(distinctMatchingIds.size);
        expect(chip.count).toBeGreaterThan(0);
      }
    }
  });

  it('returns matching tracks with their parent pack names from searchExploreTracks', () => {
    const basicsPack = catalog.sections.packs.find((p) =>
      p.title.toLowerCase().includes('basics'),
    );
    expect(basicsPack).toBeDefined();

    const results = searchExploreTracks('Day 1', getExploreItems());
    expect(results.length).toBeGreaterThan(0);
    expect(results.some((m) => m.item.id === basicsPack?.id)).toBe(true);
    for (const match of results) {
      expect(match.track).toBeDefined();
      expect(match.item).toBeDefined();
      expect(match.item.title.length).toBeGreaterThan(0);
      expect(match.item.section).not.toBe('vethathiri');
    }

    expect(searchExploreTracks('   ', getExploreItems())).toEqual([]);
  });
});
