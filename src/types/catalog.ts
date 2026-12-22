export type CatalogSection =
  | 'packs'
  | 'singles'
  | 'sleep'
  | 'kids'
  | 'minis'
  | 'animations'
  | 'vethathiri'
  | 'music';

export interface ColorPalette {
  primary: string;
  secondary: string;
  accent: string;
  background: string;
  text: string;
}

export interface CatalogTrack {
  id: string;
  name: string;
  title?: string;
  tamilTitle?: string;
  description?: string;
  recommendedTiming?: string;
  preferredDays?: string[];
  benefits?: string[];
  posture?: string;
  level?: string;
  isPriorityPick?: boolean;
  lyrics?: string;
  mimeType: string;
  extension: string;
  driveFileId: string;
  order: number;
  durationSeconds?: number;
  sizeBytes?: number;
}

export interface CatalogItem {
  id: string;
  title: string;
  section: CatalogSection;
  category: string;
  description: string;
  colorPalette: ColorPalette;
  tracks: CatalogTrack[];
  trackCount?: number;
  coverImageUrl?: string;
  tags?: string[];
}

export interface SectionStats {
  folders: number;
  files: number;
}

export interface CatalogStats {
  totalFolders: number;
  totalFiles: number;
  bySection: Record<CatalogSection, SectionStats>;
  generatedAt?: string;
  targetRootId?: string;
}

export interface MusicSectionMetadata {
  enabled: boolean;
  description: string;
  supportedFormats: string[];
}

export interface CatalogData {
  stats: CatalogStats;
  sections: Record<CatalogSection, CatalogItem[]>;
  musicMetadata?: MusicSectionMetadata;
}

export type ThemeMode = 'light' | 'dark' | 'sleep' | 'system';

export type PlaybackMode = 'off' | 'play_next' | 'repeat_track' | 'repeat_queue';

export type TodayTimeGroup = 'day' | 'night';

export type AmbientIconKey =
  | 'rain'
  | 'fire'
  | 'waves'
  | 'thunder'
  | 'singing_bowl'
  | 'forest_birds'
  | 'brainwave'
  | 'custom';

export interface AmbientMixPreset {
  id: string;
  name: string;
  volumes: Record<string, number>;
  activeIds: string[];
  createdAt?: string;
}

export interface AmbientPreferences {
  volumes: Record<string, number>;
  ambientActiveIds: string[];
  vethathiriActiveIds: string[];
  vethathiriHiddenIds: string[];
  meanderEnabled: boolean;
  savedMixes: AmbientMixPreset[];
}

export interface UserPreferences {
  theme: ThemeMode;
  reminderEnabled: boolean;
  reminderTime: string; // HH:mm 24-hour format, e.g. "08:00"
  defaultDurationMinutes: number;
  autoSleepNightMode: boolean;
  reducedMotion: boolean;
  playbackMode: PlaybackMode;
  vethathiriPlaybackSpeed?: number;
  ambient?: AmbientPreferences;
}

export interface SessionProgress {
  trackId: string;
  packId: string;
  positionSeconds: number;
  durationSeconds: number;
  completed: boolean;
  completedAt?: string;
  updatedAt: string;
}

export interface TrackBookmark {
  id: string;
  trackId: string;
  packId: string;
  positionSeconds: number;
  label: string;
  note?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecentTrackRecord {
  trackId: string;
  packId: string;
  playedAt: string;
}

export interface VethathiriSyncState {
  completedTrackIds: string[];
  resumePositions: Record<string, SessionProgress>;
  bookmarksByTrackId: Record<string, TrackBookmark[]>;
  favouriteTrackIds: string[];
  recentTracks: RecentTrackRecord[];
  lastPlayedTrackId: string | null;
}

export interface StreakData {
  currentStreak: number;
  longestStreak: number;
  totalSessionsCompleted: number;
  totalMinutesMeditated: number;
  lastCompletedDate: string | null; // YYYY-MM-DD local date
  completedDates: string[];
}

export type OfflineDownloadStatus =
  | 'not_downloaded'
  | 'downloading'
  | 'downloaded'
  | 'error';

export interface OfflineTrackRecord {
  trackId: string;
  driveFileId: string;
  fileName: string;
  mimeType: string;
  status: OfflineDownloadStatus;
  sizeBytes?: number;
  localUri?: string;
  downloadedAt?: string;
  progressPercent?: number;
  error?: string;
  errorMessage?: string;
}

export interface SyncState {
  preferences: UserPreferences;
  streaks: StreakData;
  completedTrackIds: string[];
  resumePositions: Record<string, SessionProgress>;
  dayResumePositions: Record<string, SessionProgress>;
  nightResumePositions: Record<string, SessionProgress>;
  favouriteTrackIds: string[];
  recentTracks: RecentTrackRecord[];
  vethathiri: VethathiriSyncState;
  migrationVersion: number;
  lastSyncedAt: string | null;
  pendingSync: boolean;
}
