import { useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  AlertTriangle,
  Award,
  Bell,
  Clock,
  Download,
  ExternalLink,
  Flame,
  HardDrive,
  Info,
  Loader2,
  LogIn,
  LogOut,
  Monitor,
  Moon,
  RefreshCw,
  Sun,
  Trash2,
  User as UserIcon,
} from 'lucide-react';
import {
  APK_LATEST_DOWNLOAD_URL,
  formatAppVersionLabel,
  getBundledAppVersion,
  openApkDownload,
  type UpdateCheckResult,
} from '../services/appUpdater';
import type {
  OfflineTrackRecord,
  SyncState,
  ThemeMode,
  UserPreferences,
} from '../types/catalog';
import type { AuthSession } from '../services/firebase';
import {
  catalog,
  formatBytes,
  getGeneralLibraryItems,
  getPackProgress,
} from '../data/catalog';

interface ProfilePageProps {
  authSession: AuthSession;
  syncState: SyncState;
  offlineMap: Record<string, OfflineTrackRecord>;
  updateInfo?: UpdateCheckResult | null;
  checkingUpdates?: boolean;
  onCheckForUpdates?: () => Promise<UpdateCheckResult | null>;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onUpdatePreferences: (partial: Partial<UserPreferences>) => void;
  onRemoveTrackOffline: (trackId: string) => Promise<void>;
  onClearAllOffline: () => Promise<void>;
}

function ProgressRing({
  percent,
  color,
  label,
  sublabel,
}: {
  percent: number;
  color: string;
  label: string;
  sublabel: string;
}) {
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (percent / 100) * circumference;

  return (
    <div className="flex items-center gap-3 p-3 rounded-2xl bg-brand-sand/70 dark:bg-slate-900/50 border border-stone-200/70 dark:border-slate-800">
      <div className="relative w-16 h-16 shrink-0 flex items-center justify-center">
        <svg className="w-16 h-16 -rotate-90" viewBox="0 0 64 64">
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="5"
            className="text-stone-200 dark:text-slate-800"
          />
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={offset}
          />
        </svg>
        <span className="absolute text-xs font-bold">{percent}%</span>
      </div>
      <div className="min-w-0">
        <p className="text-sm font-bold truncate">{label}</p>
        <p className="text-xs text-stone-500 dark:text-slate-400">{sublabel}</p>
      </div>
    </div>
  );
}

export function ProfilePage({
  authSession,
  syncState,
  offlineMap,
  updateInfo = null,
  checkingUpdates = false,
  onCheckForUpdates,
  onSignIn,
  onSignOut,
  onUpdatePreferences,
  onRemoveTrackOffline,
  onClearAllOffline,
}: ProfilePageProps) {
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const isNativeAndroid = Capacitor.isNativePlatform();
  const bundledVersion = getBundledAppVersion();
  const displayVersion = updateInfo?.supported
    ? formatAppVersionLabel(updateInfo.installedVersion, updateInfo.installedBuild)
    : formatAppVersionLabel(bundledVersion.version, bundledVersion.build);

  const downloadedTracks = useMemo(
    () => Object.values(offlineMap).filter((r) => r.status === 'downloaded'),
    [offlineMap],
  );
  const totalOfflineBytes = useMemo(
    () => downloadedTracks.reduce((sum, r) => sum + (r.sizeBytes ?? 0), 0),
    [downloadedTracks],
  );

  const generalLibraryItems = useMemo(() => getGeneralLibraryItems(), []);
  const totalGeneralTracks = useMemo(
    () => generalLibraryItems.reduce((sum, item) => sum + item.tracks.length, 0),
    [generalLibraryItems],
  );
  const completedGeneralTracks = useMemo(() => {
    const generalIds = new Set(
      generalLibraryItems.flatMap((item) => item.tracks.map((t) => t.id)),
    );
    return syncState.completedTrackIds.filter((id) => generalIds.has(id)).length;
  }, [generalLibraryItems, syncState.completedTrackIds]);

  const packRings = useMemo(() => {
    const started = catalog.sections.packs
      .map((pack) => ({
        pack,
        progress: getPackProgress(pack, syncState.completedTrackIds),
      }))
      .filter((entry) => entry.progress.completed > 0)
      .slice(0, 4);

    if (started.length > 0) return started;
    return catalog.sections.packs.slice(0, 3).map((pack) => ({
      pack,
      progress: getPackProgress(pack, syncState.completedTrackIds),
    }));
  }, [syncState.completedTrackIds]);

  const handleOpenExternalUrl = (url: string) => {
    setUpdateError(null);
    void openApkDownload(url).catch((err: unknown) => {
      setUpdateError(
        err instanceof Error
          ? err.message
          : 'Unable to open download link in browser.',
      );
    });
  };

  const handleAuthAction = async (action: 'in' | 'out') => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      if (action === 'in') await onSignIn();
      else await onSignOut();
    } catch (err: unknown) {
      setAuthError(
        err instanceof Error
          ? err.message
          : 'Sign-in failed. Please check your connection and try again.',
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const themeOptions: Array<{ id: ThemeMode; label: string; icon: typeof Sun }> = [
    { id: 'light', label: 'Light', icon: Sun },
    { id: 'dark', label: 'Dark', icon: Moon },
    { id: 'system', label: 'System', icon: Monitor },
  ];

  return (
    <div className="space-y-6 pb-8">
      <header>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Profile &amp; Progress</h1>
          <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-stone-200/70 dark:bg-slate-800 text-stone-700 dark:text-slate-300">
            {displayVersion}
          </span>
        </div>
        <p className="text-sm text-stone-600 dark:text-slate-400 mt-1">
          Your mindfulness journey, sync account, and offline storage.
        </p>
        {!isNativeAndroid && (
          <a
            href={APK_LATEST_DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-2 min-h-[40px] rounded-xl border border-current/30 px-4 py-2 text-sm font-semibold hover:bg-black/5 dark:hover:bg-white/5 transition-colors"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Download for Android</span>
          </a>
        )}
      </header>

      {/* Account Card */}
      <section className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {authSession.user?.photoURL ? (
              <img
                src={authSession.user.photoURL}
                alt={authSession.user.displayName ?? 'Profile'}
                className="w-14 h-14 rounded-2xl object-cover"
              />
            ) : (
              <div className="w-14 h-14 rounded-2xl bg-brand-orange/15 text-brand-orange flex items-center justify-center">
                <UserIcon className="w-7 h-7" />
              </div>
            )}

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-lg font-bold">
                  {authSession.user?.displayName ?? 'Mindful Guest'}
                </h2>
                {authSession.isDemo && (
                  <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400">
                    Demo Mode
                  </span>
                )}
              </div>
              <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                {authSession.user?.email ?? 'Local storage only'}
              </p>
              {authError && (
                <p className="mt-1.5 text-xs text-rose-500 bg-rose-500/10 px-2.5 py-1.5 rounded-lg">
                  {authError}
                </p>
              )}
            </div>
          </div>

          {authSession.isDemo || !authSession.user ? (
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleAuthAction('in')}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-brand-orange text-white text-sm font-semibold shadow-sm hover:opacity-95 disabled:opacity-60"
            >
              <LogIn className="w-4 h-4" />
              <span>{authSession.isDemo ? 'Sign In (Demo)' : 'Sign In with Google'}</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={authBusy}
              onClick={() => void handleAuthAction('out')}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl border border-stone-300 dark:border-slate-700 text-sm font-semibold hover:bg-stone-50 dark:hover:bg-slate-800"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          )}
        </div>

        {authSession.isDemo && (
          <div className="mt-4 flex items-start gap-2.5 p-3.5 rounded-2xl bg-brand-sand dark:bg-slate-900/60 border border-stone-200/70 dark:border-slate-800 text-xs text-stone-600 dark:text-slate-300">
            <Info className="w-4 h-4 text-brand-orange shrink-0 mt-0.5" />
            <p>
              Firebase keys are not configured yet, so Mediation Space is running in{' '}
              <strong>Demo Mode</strong>. Your streaks, progress, and offline downloads are saved locally on this device. Add <code className="px-1 py-0.5 rounded bg-stone-200/70 dark:bg-slate-800">VITE_FIREBASE_*</code> env vars to enable Google Drive OAuth &amp; cloud sync.
            </p>
          </div>
        )}
      </section>

      {/* Stats Grid */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-4 shadow-sm">
          <Clock className="w-5 h-5 text-brand-sage mb-2" />
          <p className="text-2xl font-bold">{syncState.streaks.totalMinutesMeditated}</p>
          <p className="text-xs text-stone-500 dark:text-slate-400">Total Minutes</p>
        </div>
        <div className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-4 shadow-sm">
          <Award className="w-5 h-5 text-brand-sky mb-2" />
          <p className="text-2xl font-bold">{syncState.streaks.totalSessionsCompleted}</p>
          <p className="text-xs text-stone-500 dark:text-slate-400">Sessions Completed</p>
        </div>
        <div className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-4 shadow-sm">
          <Flame className="w-5 h-5 text-brand-orange mb-2" />
          <p className="text-2xl font-bold">{syncState.streaks.currentStreak}</p>
          <p className="text-xs text-stone-500 dark:text-slate-400">Current Streak (days)</p>
        </div>
        <div className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-4 shadow-sm">
          <Flame className="w-5 h-5 text-amber-500 mb-2" />
          <p className="text-2xl font-bold">{syncState.streaks.longestStreak}</p>
          <p className="text-xs text-stone-500 dark:text-slate-400">Longest Streak</p>
        </div>
      </section>

      {/* Pack Progress Rings */}
      <section className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-base font-bold">Pack Progress</h3>
          <span className="text-xs text-stone-500 dark:text-slate-400">
            {completedGeneralTracks} of {totalGeneralTracks} general library tracks completed
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {packRings.map(({ pack, progress }) => (
            <ProgressRing
              key={pack.id}
              percent={progress.percent}
              color={pack.colorPalette.primary}
              label={pack.title}
              sublabel={`${progress.completed} of ${progress.total} sessions`}
            />
          ))}
        </div>
      </section>

      {/* Preferences */}
      <section className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-5">
        <h3 className="text-base font-bold">Preferences</h3>

        {/* Theme Toggle */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">Appearance</p>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Choose Light, Dark, or match your system theme.
            </p>
          </div>
          <div className="inline-flex p-1 rounded-2xl bg-brand-sand dark:bg-slate-900 border border-stone-200/80 dark:border-slate-800 self-start">
            {themeOptions.map(({ id, label, icon: Icon }) => {
              const active = syncState.preferences.theme === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => onUpdatePreferences({ theme: id })}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
                    active
                      ? 'bg-white dark:bg-brand-twilight text-brand-orange shadow-sm'
                      : 'text-stone-600 dark:text-slate-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Auto Sleep Night Mode */}
        <div className="flex items-center justify-between gap-4 pt-3 border-t border-stone-200/70 dark:border-slate-800">
          <div>
            <p className="text-sm font-semibold">Automatic Sleep Night Mode</p>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Dim the screen to ultra-low-brightness slate (#0F172A) on the Sleep tab.
            </p>
          </div>
          <input
            type="checkbox"
            checked={syncState.preferences.autoSleepNightMode}
            onChange={(e) =>
              onUpdatePreferences({ autoSleepNightMode: e.target.checked })
            }
            aria-label="Automatic Sleep Night Mode"
            className="w-5 h-5 accent-brand-orange rounded cursor-pointer"
          />
        </div>

        {/* Reduced Motion */}
        <div className="flex items-center justify-between gap-4 pt-3 border-t border-stone-200/70 dark:border-slate-800">
          <div>
            <p className="text-sm font-semibold">Reduced Motion</p>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Disable Breathing Orb scaling animations.
            </p>
          </div>
          <input
            type="checkbox"
            checked={syncState.preferences.reducedMotion}
            onChange={(e) => onUpdatePreferences({ reducedMotion: e.target.checked })}
            aria-label="Reduced Motion"
            className="w-5 h-5 accent-brand-orange rounded cursor-pointer"
          />
        </div>

        {/* Daily Reminder */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-stone-200/70 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <Bell className="w-4 h-4 text-brand-orange" />
            <div>
              <p className="text-sm font-semibold">Daily Mindful Reminder</p>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                Gentle daily nudge at your preferred time.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <input
              type="time"
              value={syncState.preferences.reminderTime}
              onChange={(e) => onUpdatePreferences({ reminderTime: e.target.value })}
              aria-label="Daily reminder time"
              className="px-3 py-1.5 rounded-xl bg-brand-sand dark:bg-slate-900 border border-stone-200 dark:border-slate-700 text-xs font-semibold"
            />
            <input
              type="checkbox"
              checked={syncState.preferences.reminderEnabled}
              onChange={(e) =>
                onUpdatePreferences({ reminderEnabled: e.target.checked })
              }
              aria-label="Enable daily reminder"
              className="w-5 h-5 accent-brand-orange rounded cursor-pointer"
            />
          </div>
        </div>
      </section>

      {/* App Updates (Android APK) */}
      {isNativeAndroid && onCheckForUpdates && (
        <section className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <RefreshCw className="w-5 h-5 text-brand-orange" aria-hidden="true" />
              <div>
                <h3 className="text-base font-bold">App Updates</h3>
                <p className="text-xs text-stone-500 dark:text-slate-400">
                  {updateInfo?.installedBuild
                    ? `Installed Build #${updateInfo.installedBuild} (v${updateInfo.installedVersion})`
                    : 'Check GitHub Releases for newer APK builds'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={checkingUpdates}
                onClick={() => {
                  setUpdateError(null);
                  void onCheckForUpdates().catch((err: unknown) => {
                    setUpdateError(
                      err instanceof Error
                        ? err.message
                        : 'Could not reach GitHub Releases. Check your connection.',
                    );
                  });
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl border border-stone-300 dark:border-slate-700 text-xs font-semibold hover:bg-stone-50 dark:hover:bg-slate-800 disabled:opacity-60"
              >
                {checkingUpdates ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{checkingUpdates ? 'Checking...' : 'Check for Updates'}</span>
              </button>

              {updateInfo?.updateAvailable && (
                <button
                  type="button"
                  onClick={() => handleOpenExternalUrl(updateInfo.downloadUrl)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 min-h-[40px] rounded-xl bg-brand-orange text-white text-xs font-semibold shadow-sm"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Update to {updateInfo.latestTag ?? `Build #${updateInfo.latestBuild}`}</span>
                </button>
              )}
            </div>
          </div>

          {updateInfo &&
            !updateInfo.updateAvailable &&
            !updateError &&
            !updateInfo.errorMessage &&
            updateInfo.latestBuild !== null && (
              <p className="text-xs text-emerald-600 dark:text-emerald-400">
                You are on the latest release ({updateInfo.latestTag ?? `Build #${updateInfo.installedBuild}`}).
              </p>
            )}

          {updateInfo?.errorMessage && !updateError && (
            <div
              className={`flex flex-wrap items-center justify-between gap-2 text-xs px-3 py-2.5 rounded-xl ${
                updateInfo.rateLimited
                  ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/20'
                  : 'bg-rose-500/10 text-rose-500'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{updateInfo.errorMessage}</span>
              </div>
              {updateInfo.releaseUrl && (
                <button
                  type="button"
                  onClick={() => handleOpenExternalUrl(updateInfo.releaseUrl!)}
                  className="inline-flex items-center gap-1 font-semibold underline shrink-0 min-h-[32px]"
                >
                  <span>Open Releases</span>
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {updateError && (
            <p className="text-xs text-rose-500 bg-rose-500/10 px-3 py-2 rounded-xl">
              {updateError}
            </p>
          )}
        </section>
      )}

      {/* Offline Storage Manager */}
      <section className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-5 sm:p-6 shadow-sm space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <HardDrive className="w-5 h-5 text-emerald-500" />
            <div>
              <h3 className="text-base font-bold">Offline Storage</h3>
              <p className="text-xs text-stone-500 dark:text-slate-400">
                {downloadedTracks.length} cached tracks • {formatBytes(totalOfflineBytes)}
              </p>
            </div>
          </div>

          {downloadedTracks.length > 0 && (
            <button
              type="button"
              onClick={() => void onClearAllOffline()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-rose-600 bg-rose-500/10 hover:bg-rose-500/20"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear All</span>
            </button>
          )}
        </div>

        {downloadedTracks.length === 0 ? (
          <p className="text-xs text-stone-500 dark:text-slate-400">
            No tracks downloaded yet. Tap any download icon in Meditate or Sleep to listen offline.
          </p>
        ) : (
          <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
            {downloadedTracks.map((rec) => (
              <div
                key={rec.trackId}
                className="flex items-center justify-between gap-3 p-3 rounded-2xl bg-brand-sand/60 dark:bg-slate-900/50 border border-stone-200/70 dark:border-slate-800"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold truncate">{rec.fileName}</p>
                  <p className="text-[11px] text-stone-500 dark:text-slate-400">
                    {formatBytes(rec.sizeBytes)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void onRemoveTrackOffline(rec.trackId)}
                  aria-label={`Remove ${rec.fileName} from offline storage`}
                  className="p-2 rounded-xl text-stone-500 hover:text-rose-500 hover:bg-rose-500/10 transition-colors"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
