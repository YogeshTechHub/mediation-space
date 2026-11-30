import { useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Download,
  Film,
  Heart,
  Loader2,
  Play,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { CatalogItem, CatalogTrack, OfflineTrackRecord } from '../types/catalog';
import {
  formatBytes,
  getNextUncompletedTrack,
  getPackProgress,
  getTrackDisplayTitle,
  isVethathiriItem,
  isVideoTrack,
} from '../data/catalog';

interface PackDetailModalProps {
  item: CatalogItem;
  completedTrackIds: string[];
  currentTrackId?: string;
  offlineMap: Record<string, OfflineTrackRecord>;
  nightMode: boolean;
  favouriteTrackIds?: string[];
  onToggleFavourite?: (trackId: string) => void;
  onClose: () => void;
  onPlayTrack: (track: CatalogTrack, item: CatalogItem) => void;
  onDownloadTrack: (track: CatalogTrack) => Promise<void>;
  onRemoveTrackOffline: (trackId: string) => Promise<void>;
}

export function PackDetailModal({
  item,
  completedTrackIds,
  currentTrackId,
  offlineMap,
  nightMode,
  favouriteTrackIds,
  onToggleFavourite,
  onClose,
  onPlayTrack,
  onDownloadTrack,
  onRemoveTrackOffline,
}: PackDetailModalProps) {
  const [downloadingIds, setDownloadingIds] = useState<Record<string, boolean>>({});
  const [packDownloading, setPackDownloading] = useState(false);

  const progress = getPackProgress(item, completedTrackIds);
  const nextTrack = getNextUncompletedTrack(item, completedTrackIds);
  const completedSet = useMemo(() => new Set(completedTrackIds), [completedTrackIds]);
  const favouriteSet = useMemo(
    () => new Set(favouriteTrackIds ?? []),
    [favouriteTrackIds],
  );
  const canFavourite = !isVethathiriItem(item) && Boolean(onToggleFavourite);

  const downloadedCount = item.tracks.filter(
    (t) => offlineMap[t.id]?.status === 'downloaded',
  ).length;
  const allDownloaded = item.tracks.length > 0 && downloadedCount === item.tracks.length;

  const handleToggleTrackDownload = async (track: CatalogTrack) => {
    const isDownloaded = offlineMap[track.id]?.status === 'downloaded';
    setDownloadingIds((prev) => ({ ...prev, [track.id]: true }));
    try {
      if (isDownloaded) {
        await onRemoveTrackOffline(track.id);
      } else {
        await onDownloadTrack(track);
      }
    } catch {
      // Failure state and errorMessage are persisted in offlineMap by driveAudio
    } finally {
      setDownloadingIds((prev) => ({ ...prev, [track.id]: false }));
    }
  };

  const handlePackDownloadToggle = async () => {
    if (packDownloading) return;
    setPackDownloading(true);
    try {
      if (allDownloaded) {
        for (const track of item.tracks) {
          await onRemoveTrackOffline(track.id);
        }
      } else {
        for (const track of item.tracks) {
          if (offlineMap[track.id]?.status !== 'downloaded') {
            setDownloadingIds((prev) => ({ ...prev, [track.id]: true }));
            try {
              await onDownloadTrack(track);
            } catch {
              // Continue downloading remaining tracks if one fails
            } finally {
              setDownloadingIds((prev) => ({ ...prev, [track.id]: false }));
            }
          }
        }
      }
    } finally {
      setPackDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-40 flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pack-modal-title"
    >
      <div
        className={`w-full sm:max-w-2xl max-h-[90dvh] pb-safe flex flex-col rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden transition-colors ${
          nightMode
            ? 'bg-[#0F172A] text-slate-100 border border-slate-800'
            : 'bg-white dark:bg-brand-dusk text-brand-slate dark:text-slate-100'
        }`}
      >
        {/* Header Banner */}
        <div
          className="relative px-6 pt-6 pb-5"
          style={{
            background: nightMode
              ? 'linear-gradient(135deg, #1E293B 0%, #0F172A 100%)'
              : `linear-gradient(135deg, ${item.colorPalette.primary}22 0%, ${item.colorPalette.secondary}33 100%)`,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close pack details"
            className={`absolute top-4 right-4 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-full transition-colors ${
              nightMode
                ? 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                : 'bg-white/80 dark:bg-slate-800/80 text-stone-600 dark:text-slate-300 hover:bg-white'
            }`}
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>

          <div className="pr-10">
            <span
              className="inline-block text-xs font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full mb-2"
              style={{
                backgroundColor: nightMode
                  ? 'rgba(99, 102, 241, 0.2)'
                  : `${item.colorPalette.primary}22`,
                color: nightMode ? '#A5B4FC' : item.colorPalette.accent || item.colorPalette.primary,
              }}
            >
              {item.category}
            </span>
            <h2 id="pack-modal-title" className="text-2xl font-bold tracking-tight">
              {item.title}
            </h2>
            <p
              className={`mt-1.5 text-sm leading-relaxed ${
                nightMode ? 'text-slate-300' : 'text-stone-600 dark:text-slate-300'
              }`}
            >
              {item.description}
            </p>
          </div>

          {/* Progress Bar */}
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs font-medium mb-1.5">
              <span>
                {progress.completed} of {progress.total} completed
              </span>
              <span>{progress.percent}%</span>
            </div>
            <div
              className={`h-2 rounded-full overflow-hidden ${
                nightMode ? 'bg-slate-800' : 'bg-stone-200/80 dark:bg-slate-800'
              }`}
            >
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{
                  width: `${progress.percent}%`,
                  backgroundColor: nightMode ? '#818CF8' : item.colorPalette.primary,
                }}
              />
            </div>
          </div>

          {/* Action Buttons */}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            {nextTrack && (
              <button
                type="button"
                onClick={() => onPlayTrack(nextTrack, item)}
                className="inline-flex items-center gap-2 px-5 py-2.5 min-h-[44px] rounded-2xl text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-95"
                style={{
                  backgroundColor: nightMode ? '#6366F1' : item.colorPalette.primary,
                }}
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>
                  {progress.completed > 0 && progress.completed < progress.total
                    ? 'Continue'
                    : 'Start Session'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => void handlePackDownloadToggle()}
              disabled={packDownloading}
              className={`inline-flex items-center gap-2 px-4 py-2.5 min-h-[44px] rounded-2xl text-sm font-medium border transition-colors ${
                allDownloaded
                  ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                  : nightMode
                    ? 'border-slate-700 bg-slate-800/80 text-slate-200 hover:bg-slate-800'
                    : 'border-stone-300 dark:border-slate-700 bg-white/80 dark:bg-slate-800/80 hover:bg-white'
              }`}
            >
              {packDownloading ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : allDownloaded ? (
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Download className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {packDownloading
                  ? 'Downloading...'
                  : allDownloaded
                    ? 'Remove Offline Pack'
                    : `Download Pack (${downloadedCount}/${item.tracks.length})`}
              </span>
            </button>
          </div>
        </div>

        {/* Track List */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 py-4 space-y-2">
          {item.tracks.map((track, idx) => {
            const isCompleted = completedSet.has(track.id);
            const isCurrent = currentTrackId === track.id;
            const isFavourite = favouriteSet.has(track.id);
            const offlineRecord = offlineMap[track.id];
            const offlineStatus = offlineRecord?.status;
            const isDownloaded = offlineStatus === 'downloaded';
            const isBusy = Boolean(downloadingIds[track.id]) || offlineStatus === 'downloading';
            const isError = offlineStatus === 'error' && !isBusy;
            const progressPercent = offlineRecord?.progressPercent;
            const errorMessage = offlineRecord?.errorMessage || offlineRecord?.error;
            const isVideo = isVideoTrack(track);
            const trackTitle = getTrackDisplayTitle(track);

            return (
              <div
                key={track.id}
                className={`p-3 rounded-2xl border transition-colors ${
                  isCurrent
                    ? nightMode
                      ? 'border-indigo-500/60 bg-indigo-500/15'
                      : 'border-brand-orange/60 bg-brand-orange/10'
                    : nightMode
                      ? 'border-slate-800 bg-slate-900/50 hover:bg-slate-800/70'
                      : 'border-stone-200/70 dark:border-slate-800 bg-brand-sand/50 dark:bg-slate-900/40 hover:bg-stone-100/80 dark:hover:bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => onPlayTrack(track, item)}
                    className="flex items-center gap-3 flex-1 min-w-0 text-left min-h-[40px]"
                  >
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 text-xs font-bold ${
                        isCompleted
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : isCurrent
                            ? 'bg-brand-orange text-white'
                            : nightMode
                              ? 'bg-slate-800 text-slate-300'
                              : 'bg-white dark:bg-slate-800 text-stone-600 dark:text-slate-300 shadow-sm'
                      }`}
                    >
                      {isCompleted ? (
                        <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
                      ) : isVideo ? (
                        <Film className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <span>{track.order || idx + 1}</span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate">{trackTitle}</p>
                      <p
                        className={`text-xs flex flex-wrap items-center gap-x-2 gap-y-0.5 ${
                          nightMode ? 'text-slate-400' : 'text-stone-500 dark:text-slate-400'
                        }`}
                      >
                        <span>{isVideo ? 'Animation (MP4)' : 'Audio (MP3)'}</span>
                        {track.sizeBytes ? <span>• {formatBytes(track.sizeBytes)}</span> : null}
                        {isDownloaded ? (
                          <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                            • Offline
                          </span>
                        ) : isBusy ? (
                          <span className="text-brand-orange font-medium">
                            •{' '}
                            {typeof progressPercent === 'number'
                              ? `Downloading ${Math.round(progressPercent)}%`
                              : 'Downloading...'}
                          </span>
                        ) : null}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1 shrink-0">
                    {canFavourite && (
                      <button
                        type="button"
                        onClick={() => onToggleFavourite?.(track.id)}
                        aria-label={
                          isFavourite
                            ? `Remove ${trackTitle} from favourites`
                            : `Add ${trackTitle} to favourites`
                        }
                        aria-pressed={isFavourite}
                        className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl transition-colors ${
                          isFavourite
                            ? 'text-rose-500 bg-rose-500/10 hover:bg-rose-500/20'
                            : nightMode
                              ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                              : 'text-stone-500 dark:text-slate-400 hover:bg-stone-200/70 dark:hover:bg-slate-800'
                        }`}
                      >
                        <Heart
                          className={`w-4 h-4 ${isFavourite ? 'fill-current' : ''}`}
                          aria-hidden="true"
                        />
                      </button>
                    )}

                    {isError ? (
                      <button
                        type="button"
                        onClick={() => void handleToggleTrackDownload(track)}
                        aria-label={`Retry download for ${trackTitle}`}
                        className="inline-flex items-center gap-1 px-2.5 min-h-[40px] rounded-xl text-xs font-semibold bg-rose-500/15 text-rose-600 dark:text-rose-400 hover:bg-rose-500/25 transition-colors"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Retry</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleToggleTrackDownload(track)}
                        disabled={isBusy}
                        aria-label={
                          isDownloaded
                            ? `Remove offline copy of ${trackTitle}`
                            : `Download ${trackTitle} for offline`
                        }
                        title={
                          isDownloaded
                            ? 'Downloaded (tap to remove)'
                            : 'Download for offline'
                        }
                        className={`min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl transition-colors ${
                          isDownloaded
                            ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10 hover:bg-emerald-500/20'
                            : nightMode
                              ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'
                              : 'text-stone-500 dark:text-slate-400 hover:bg-stone-200/70 dark:hover:bg-slate-800'
                        }`}
                      >
                        {isBusy ? (
                          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        ) : isDownloaded ? (
                          <Check className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Download className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onPlayTrack(track, item)}
                      aria-label={`Play ${trackTitle}`}
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl bg-brand-orange/15 text-brand-orange hover:bg-brand-orange hover:text-white transition-colors"
                    >
                      <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {/* Download progress bar */}
                {isBusy && typeof progressPercent === 'number' && (
                  <div
                    className={`mt-2 h-1.5 rounded-full overflow-hidden ${
                      nightMode ? 'bg-slate-800' : 'bg-stone-200/80 dark:bg-slate-800'
                    }`}
                  >
                    <div
                      className="h-full rounded-full bg-brand-orange transition-all duration-200"
                      style={{
                        width: `${Math.max(0, Math.min(100, progressPercent))}%`,
                      }}
                    />
                  </div>
                )}

                {/* Download error message */}
                {isError && (
                  <div className="mt-2 flex items-start gap-1.5 text-xs text-rose-600 dark:text-rose-400">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{errorMessage || 'Download failed. Tap Retry to try again.'}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
