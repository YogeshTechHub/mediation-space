import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookmarkCheck,
  Check,
  Download,
  Loader2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Trash2,
  Volume2,
  X,
} from 'lucide-react';
import {
  AMBIENT_SOUNDS,
  BUILTIN_AMBIENT_MIXES,
  getAmbientDefaultVolumes,
  type AmbientSoundDefinition,
} from '../data/ambientCatalog';
import type {
  AmbientMixPreset,
  AmbientPreferences,
  CatalogTrack,
  OfflineTrackRecord,
} from '../types/catalog';
import { AmbientIcon } from '../components/AmbientIcon';
import { evictAmbientBuffer, syncAmbientAudio } from '../services/ambientAudio';

interface AmbientPageProps {
  ambientPrefs: AmbientPreferences;
  offlineMap: Record<string, OfflineTrackRecord>;
  isMainVethathiriPlaying: boolean;
  onUpdateAmbientPrefs: (patch: Partial<AmbientPreferences>) => void;
  onDownloadTrack: (track: CatalogTrack) => Promise<void>;
  onRemoveTrackOffline: (trackId: string) => Promise<void>;
}

const TIMER_OPTIONS = [0, 10, 15, 30, 45, 60];

function formatBytesMb(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatCountdown(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function AmbientPage({
  ambientPrefs,
  offlineMap,
  isMainVethathiriPlaying,
  onUpdateAmbientPrefs,
  onDownloadTrack,
  onRemoveTrackOffline,
}: AmbientPageProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [showTimers, setShowTimers] = useState(false);
  const [showMixes, setShowMixes] = useState(false);
  const [newMixName, setNewMixName] = useState('');
  const [timerMinutes, setTimerMinutes] = useState(0);
  const [timerRemainingSec, setTimerRemainingSec] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<AmbientSoundDefinition | null>(null);

  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTriggeredRef = useRef(false);

  const downloadedIds = useMemo(
    () =>
      AMBIENT_SOUNDS.filter(
        (sound) => offlineMap[sound.id]?.status === 'downloaded',
      ).map((s) => s.id),
    [offlineMap],
  );

  const downloadedActiveLayers = useMemo(() => {
    const activeSet = new Set(ambientPrefs.ambientActiveIds);
    return AMBIENT_SOUNDS.filter(
      (s) => activeSet.has(s.id) && offlineMap[s.id]?.status === 'downloaded',
    ).map((s) => ({
      track: s.track,
      volumePercent: ambientPrefs.volumes[s.id] ?? s.defaultVolume,
    }));
  }, [ambientPrefs.ambientActiveIds, ambientPrefs.volumes, offlineMap]);

  // Countdown timer for standalone ambient playback
  useEffect(() => {
    if (!isPlaying || timerRemainingSec === null) return;
    if (timerRemainingSec <= 0) {
      setIsPlaying(false);
      setTimerRemainingSec(null);
      setTimerMinutes(0);
      return;
    }
    const id = setTimeout(() => {
      setTimerRemainingSec((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
    }, 1000);
    return () => clearTimeout(id);
  }, [isPlaying, timerRemainingSec]);

  // Keep standalone Ambient tab audio synced when not overridden by Vethathiri playback
  useEffect(() => {
    if (isMainVethathiriPlaying) return;
    void syncAmbientAudio({
      layers: downloadedActiveLayers,
      playing: isPlaying,
      syncWithMain: false,
      meanderEnabled: ambientPrefs.meanderEnabled,
      offlineMap,
    });
  }, [
    isMainVethathiriPlaying,
    downloadedActiveLayers,
    isPlaying,
    ambientPrefs.meanderEnabled,
    offlineMap,
  ]);

  const handleToggleSound = async (sound: AmbientSoundDefinition) => {
    const record = offlineMap[sound.id];
    if (record?.status === 'downloading') return;
    if (record?.status !== 'downloaded') {
      await onDownloadTrack(sound.track);
      return;
    }

    const exists = ambientPrefs.ambientActiveIds.includes(sound.id);
    const nextActive = exists
      ? ambientPrefs.ambientActiveIds.filter((id) => id !== sound.id)
      : [...ambientPrefs.ambientActiveIds, sound.id];

    onUpdateAmbientPrefs({ ambientActiveIds: nextActive });
    if (!exists && !isPlaying && !isMainVethathiriPlaying) {
      setIsPlaying(true);
    }
  };

  const handleVolumeChange = (soundId: string, volume: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(volume)));
    const nextVolumes = { ...ambientPrefs.volumes, [soundId]: clamped };
    const nextActive =
      clamped > 0 &&
      offlineMap[soundId]?.status === 'downloaded' &&
      !ambientPrefs.ambientActiveIds.includes(soundId)
        ? [...ambientPrefs.ambientActiveIds, soundId]
        : clamped === 0
          ? ambientPrefs.ambientActiveIds.filter((id) => id !== soundId)
          : ambientPrefs.ambientActiveIds;

    onUpdateAmbientPrefs({
      volumes: nextVolumes,
      ambientActiveIds: nextActive,
    });
  };

  const handleSelectTimer = (minutes: number) => {
    setTimerMinutes(minutes);
    setTimerRemainingSec(minutes > 0 ? minutes * 60 : null);
    setShowTimers(false);
  };

  const handleApplyMix = (mix: AmbientMixPreset) => {
    const downloadedSet = new Set(downloadedIds);
    const usableIds = mix.activeIds.filter((id) => downloadedSet.has(id));
    onUpdateAmbientPrefs({
      volumes: { ...ambientPrefs.volumes, ...mix.volumes },
      ambientActiveIds: usableIds,
    });
    if (usableIds.length > 0 && !isMainVethathiriPlaying) {
      setIsPlaying(true);
    }
    setShowMixes(false);
  };

  const handleSaveCurrentMix = () => {
    const trimmed = newMixName.trim();
    if (!trimmed || ambientPrefs.ambientActiveIds.length === 0) return;
    const preset: AmbientMixPreset = {
      id: `mix-custom-${Date.now()}`,
      name: trimmed,
      activeIds: [...ambientPrefs.ambientActiveIds],
      volumes: { ...ambientPrefs.volumes },
      createdAt: new Date().toISOString(),
    };
    onUpdateAmbientPrefs({
      savedMixes: [...ambientPrefs.savedMixes, preset],
    });
    setNewMixName('');
  };

  const handleDeleteCustomMix = (mixId: string) => {
    onUpdateAmbientPrefs({
      savedMixes: ambientPrefs.savedMixes.filter((m) => m.id !== mixId),
    });
  };

  const handleConfirmDeleteSound = async () => {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setDeleteTarget(null);
    evictAmbientBuffer(target.id);
    onUpdateAmbientPrefs({
      ambientActiveIds: ambientPrefs.ambientActiveIds.filter((id) => id !== target.id),
      vethathiriActiveIds: ambientPrefs.vethathiriActiveIds.filter(
        (id) => id !== target.id,
      ),
      vethathiriHiddenIds: ambientPrefs.vethathiriHiddenIds.filter(
        (id) => id !== target.id,
      ),
    });
    await onRemoveTrackOffline(target.id);
  };

  const startLongPress = (sound: AmbientSoundDefinition) => {
    if (offlineMap[sound.id]?.status !== 'downloaded') return;
    longPressTriggeredRef.current = false;
    if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    longPressTimerRef.current = setTimeout(() => {
      longPressTriggeredRef.current = true;
      setDeleteTarget(sound);
    }, 550);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleResetAll = () => {
    setIsPlaying(false);
    setTimerRemainingSec(null);
    setTimerMinutes(0);
    onUpdateAmbientPrefs({
      ambientActiveIds: [],
      volumes: getAmbientDefaultVolumes(),
      meanderEnabled: false,
    });
  };

  return (
    <div className="space-y-6 pb-8">
      {/* A Soft Murmur-Inspired Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#1C2536] via-[#26324A] to-[#1A202C] text-white p-6 md:p-8 shadow-lg border border-white/10">
        <div className="absolute -right-12 -top-12 w-52 h-52 rounded-full bg-amber-400/10 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col items-center text-center gap-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 text-amber-200 text-xs font-medium tracking-wide uppercase">
            <Sparkles className="w-3.5 h-3.5" />
            Ambient Soundscape Mixer
          </div>

          <div>
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight">
              Ambient Sounds
            </h2>
            <p className="text-sm text-slate-300 mt-1 max-w-md">
              Download the sounds you love, blend multiple layers, and use them behind your Vethathiri meditations.
            </p>
          </div>

          {/* Center Play / Meander / Reset Row */}
          <div className="flex items-center justify-center gap-5 pt-2">
            <button
              type="button"
              onClick={() =>
                onUpdateAmbientPrefs({ meanderEnabled: !ambientPrefs.meanderEnabled })
              }
              title="Meander — organic volume waves"
              className={`w-11 h-11 rounded-full border flex items-center justify-center transition ${
                ambientPrefs.meanderEnabled
                  ? 'bg-amber-400/20 border-amber-300 text-amber-200 shadow-sm'
                  : 'bg-white/5 border-white/20 text-slate-300 hover:bg-white/10'
              }`}
              aria-pressed={ambientPrefs.meanderEnabled}
              aria-label="Toggle Meander organic volume drift"
            >
              <Activity className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (downloadedActiveLayers.length === 0) return;
                setIsPlaying((prev) => !prev);
              }}
              disabled={downloadedActiveLayers.length === 0 || isMainVethathiriPlaying}
              className={`w-16 h-16 rounded-full flex items-center justify-center shadow-lg transition ${
                downloadedActiveLayers.length === 0 || isMainVethathiriPlaying
                  ? 'bg-white/15 text-white/40 cursor-not-allowed'
                  : isPlaying
                    ? 'bg-amber-400 text-slate-900 hover:bg-amber-300'
                    : 'bg-white text-slate-900 hover:bg-amber-50'
              }`}
              aria-label={isPlaying ? 'Pause ambient mix' : 'Play ambient mix'}
            >
              {isPlaying ? (
                <Pause className="w-7 h-7 fill-current" />
              ) : (
                <Play className="w-7 h-7 fill-current ml-0.5" />
              )}
            </button>

            <button
              type="button"
              onClick={handleResetAll}
              title="Mute & reset sliders"
              className="w-11 h-11 rounded-full border border-white/20 bg-white/5 text-slate-300 hover:bg-white/10 flex items-center justify-center transition"
              aria-label="Mute and reset ambient mix"
            >
              <RotateCcw className="w-5 h-5" />
            </button>
          </div>

          {isMainVethathiriPlaying && (
            <p className="text-xs text-amber-200 bg-amber-500/15 border border-amber-400/30 rounded-full px-3 py-1">
              Vethathiri audio is playing — ambient layers are controlled in the player bar.
            </p>
          )}

          {/* Timers / Mixes Pill Row (like A Soft Murmur) */}
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setShowTimers((v) => !v);
                setShowMixes(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-xs font-medium tracking-wide transition ${
                timerRemainingSec !== null
                  ? 'bg-amber-400/20 border-amber-300 text-amber-100'
                  : 'bg-white/5 border-white/20 text-slate-200 hover:bg-white/10'
              }`}
            >
              <Timer className="w-3.5 h-3.5" />
              {timerRemainingSec !== null
                ? `Timer (${formatCountdown(timerRemainingSec)})`
                : 'Timers'}
            </button>

            <button
              type="button"
              onClick={() => {
                setShowMixes((v) => !v);
                setShowTimers(false);
              }}
              className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border text-xs font-medium tracking-wide transition ${
                showMixes
                  ? 'bg-amber-400/20 border-amber-300 text-amber-100'
                  : 'bg-white/5 border-white/20 text-slate-200 hover:bg-white/10'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              Mixes ({BUILTIN_AMBIENT_MIXES.length + ambientPrefs.savedMixes.length})
            </button>

            {ambientPrefs.meanderEnabled && (
              <span className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-emerald-400/15 border border-emerald-300/30 text-emerald-200 text-xs">
                Meander On
              </span>
            )}
          </div>

          {/* Expandable Timer Selector */}
          {showTimers && (
            <div className="w-full max-w-md rounded-2xl bg-slate-900/80 border border-white/15 p-3 flex flex-wrap items-center justify-center gap-2">
              {TIMER_OPTIONS.map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => handleSelectTimer(mins)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-medium transition ${
                    timerMinutes === mins
                      ? 'bg-amber-400 text-slate-900'
                      : 'bg-white/10 text-slate-200 hover:bg-white/20'
                  }`}
                >
                  {mins === 0 ? 'Off' : `${mins} min`}
                </button>
              ))}
            </div>
          )}

          {/* Expandable Mixes Drawer */}
          {showMixes && (
            <div className="w-full max-w-lg rounded-2xl bg-slate-900/85 border border-white/15 p-4 text-left space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                  Saved &amp; Preset Mixes
                </span>
                <button
                  type="button"
                  onClick={() => setShowMixes(false)}
                  className="text-slate-400 hover:text-white"
                  aria-label="Close mixes"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {BUILTIN_AMBIENT_MIXES.map((mix) => (
                  <button
                    key={mix.id}
                    type="button"
                    onClick={() => handleApplyMix(mix)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-amber-400/20 border border-white/15 text-xs font-medium text-slate-100 transition"
                  >
                    <BookmarkCheck className="w-3.5 h-3.5 text-amber-300" />
                    {mix.name}
                  </button>
                ))}
                {ambientPrefs.savedMixes.map((mix) => (
                  <div
                    key={mix.id}
                    className="inline-flex items-center rounded-xl bg-amber-400/15 border border-amber-300/30 text-xs font-medium text-amber-100 overflow-hidden"
                  >
                    <button
                      type="button"
                      onClick={() => handleApplyMix(mix)}
                      className="px-3 py-1.5 hover:bg-amber-400/20"
                    >
                      {mix.name}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteCustomMix(mix.id)}
                      className="px-2 py-1.5 hover:bg-red-500/30 text-amber-200"
                      aria-label={`Delete mix ${mix.name}`}
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newMixName}
                  onChange={(e) => setNewMixName(e.target.value)}
                  placeholder="Save current active mix as..."
                  className="flex-1 rounded-xl bg-white/10 border border-white/15 px-3 py-1.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-400/50"
                />
                <button
                  type="button"
                  onClick={handleSaveCurrentMix}
                  disabled={!newMixName.trim() || ambientPrefs.ambientActiveIds.length === 0}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-amber-400 text-slate-900 text-xs font-semibold disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Save
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Info strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-stone-500 dark:text-slate-400">
        <span>
          {downloadedIds.length} of {AMBIENT_SOUNDS.length} downloaded · Downloaded sounds automatically appear in Vethathiri.
        </span>
        <span>Long-press any downloaded icon to delete it.</span>
      </div>

      {/* 6 Ambient Sound Cards Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        {AMBIENT_SOUNDS.map((sound) => {
          const rec = offlineMap[sound.id];
          const isDownloaded = rec?.status === 'downloaded';
          const isDownloading = rec?.status === 'downloading';
          const isError = rec?.status === 'error';
          const isActive =
            isDownloaded && ambientPrefs.ambientActiveIds.includes(sound.id);
          const volume = ambientPrefs.volumes[sound.id] ?? sound.defaultVolume;

          return (
            <div
              key={sound.id}
              data-ambient-card={sound.id}
              onPointerDown={() => startLongPress(sound)}
              onPointerUp={cancelLongPress}
              onPointerLeave={cancelLongPress}
              onPointerCancel={cancelLongPress}
              onContextMenu={(e) => {
                if (isDownloaded) {
                  e.preventDefault();
                  setDeleteTarget(sound);
                }
              }}
              className={`relative rounded-3xl border p-4 flex flex-col items-center text-center gap-3 transition select-none ${
                isActive
                  ? 'bg-amber-50/90 dark:bg-amber-500/15 border-amber-400 dark:border-amber-400/60 shadow-md'
                  : isDownloaded
                    ? 'bg-white dark:bg-slate-900/70 border-stone-200 dark:border-slate-800 hover:border-stone-300 dark:hover:border-slate-700'
                    : 'bg-stone-50/80 dark:bg-slate-900/40 border-dashed border-stone-300 dark:border-slate-700'
              }`}
            >
              {/* Status Badge */}
              <div className="w-full flex items-center justify-between text-[11px]">
                <span
                  className={`px-2 py-0.5 rounded-full font-medium ${
                    isDownloaded
                      ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : isDownloading
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                        : isError
                          ? 'bg-red-500/15 text-red-700 dark:text-red-300'
                          : 'bg-stone-200/80 dark:bg-slate-800 text-stone-600 dark:text-slate-400'
                  }`}
                >
                  {isDownloaded
                    ? 'Offline'
                    : isDownloading
                      ? `${rec?.progressPercent ?? 0}%`
                      : isError
                        ? 'Retry'
                        : formatBytesMb(sound.track.sizeBytes)}
                </span>

                {isDownloaded && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteTarget(sound);
                    }}
                    className="p-1 rounded-full text-stone-400 hover:text-red-500 hover:bg-red-500/10 transition"
                    aria-label={`Delete ${sound.title}`}
                    title="Delete offline sound"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Main Icon Toggle / Download Button */}
              <button
                type="button"
                onClick={() => {
                  if (longPressTriggeredRef.current) {
                    longPressTriggeredRef.current = false;
                    return;
                  }
                  void handleToggleSound(sound);
                }}
                className={`w-16 h-16 rounded-2xl flex items-center justify-center transition ${
                  isActive
                    ? 'bg-brand-orange text-white shadow-md scale-105'
                    : isDownloaded
                      ? 'bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-200 hover:bg-stone-200/70'
                      : 'bg-white dark:bg-slate-800/80 text-stone-500 dark:text-slate-400 border border-stone-200 dark:border-slate-700'
                }`}
                aria-label={
                  isDownloaded
                    ? `${isActive ? 'Disable' : 'Enable'} ${sound.title}`
                    : `Download ${sound.title}`
                }
                aria-pressed={isActive}
              >
                {isDownloading ? (
                  <Loader2 className="w-7 h-7 animate-spin text-brand-orange" />
                ) : !isDownloaded ? (
                  <div className="relative flex items-center justify-center">
                    <AmbientIcon kind={sound.icon} className="w-7 h-7 opacity-45" />
                    <Download className="w-4 h-4 absolute -bottom-1 -right-1 text-brand-orange bg-white dark:bg-slate-900 rounded-full p-0.5" />
                  </div>
                ) : (
                  <AmbientIcon kind={sound.icon} className="w-8 h-8" />
                )}
              </button>

              <div>
                <h3 className="font-semibold text-sm text-brand-slate dark:text-slate-100">
                  {sound.title}
                </h3>
                <p className="text-[11px] text-stone-500 dark:text-slate-400">
                  {sound.subtitle}
                </p>
              </div>

              {/* Per-Sound Volume Slider (A Soft Murmur style) */}
              {isDownloaded ? (
                <div className="w-full flex items-center gap-2 pt-1">
                  <Volume2 className="w-3.5 h-3.5 text-stone-400 shrink-0" />
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={volume}
                    onChange={(e) =>
                      handleVolumeChange(sound.id, Number(e.target.value))
                    }
                    aria-label={`${sound.title} volume`}
                    className="w-full accent-brand-orange h-1.5 rounded-lg cursor-pointer"
                  />
                  <span className="text-[11px] w-7 text-right tabular-nums text-stone-500 dark:text-slate-400">
                    {volume}%
                  </span>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void onDownloadTrack(sound.track)}
                  disabled={isDownloading}
                  className="w-full py-1.5 rounded-xl bg-brand-orange/12 text-brand-orange hover:bg-brand-orange/20 text-xs font-semibold transition"
                >
                  {isDownloading
                    ? `Downloading ${rec?.progressPercent ?? 0}%`
                    : isError
                      ? 'Retry Download'
                      : 'Download'}
                </button>
              )}
            </div>
          );
        })}
      </div>

      {/* Long-Press Delete Confirmation Dialog */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-ambient-title"
        >
          <div className="w-full max-w-sm rounded-3xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-2xl bg-red-500/10 text-red-500 flex items-center justify-center">
                <AmbientIcon kind={deleteTarget.icon} className="w-6 h-6" />
              </div>
              <div>
                <h3
                  id="delete-ambient-title"
                  className="font-bold text-base text-brand-slate dark:text-slate-100"
                >
                  Delete {deleteTarget.title}?
                </h3>
                <p className="text-xs text-stone-500 dark:text-slate-400">
                  Removes the offline file ({formatBytesMb(deleteTarget.track.sizeBytes)}) and hides it from Vethathiri until re-downloaded.
                </p>
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 py-2.5 rounded-2xl border border-stone-200 dark:border-slate-700 text-sm font-medium text-stone-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteSound()}
                className="flex-1 py-2.5 rounded-2xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
