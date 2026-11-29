import { useRef, useState } from 'react';
import { FolderPlus, Headphones, Music, Play, Sparkles, Upload } from 'lucide-react';
import type { CatalogItem, CatalogTrack } from '../types/catalog';
import { catalog } from '../data/catalog';
import type { ActivePlayback } from '../components/AudioPlayer';

interface MusicPageProps {
  onPlayTrack: (track: CatalogTrack, item: CatalogItem) => void;
  onPlayLocalTrack: (playback: ActivePlayback) => void;
  onOpenPack: (item: CatalogItem) => void;
}

interface LocalMusicEntry {
  track: CatalogTrack;
  objectUrl: string;
  sizeBytes: number;
}

export function MusicPage({
  onPlayTrack,
  onPlayLocalTrack,
  onOpenPack,
}: MusicPageProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [localEntries, setLocalEntries] = useState<LocalMusicEntry[]>([]);

  const musicItems = catalog.sections.music ?? [];
  const supportedFormats = catalog.musicMetadata?.supportedFormats ?? [
    'mp3',
    'm4a',
    'flac',
    'ogg',
    'wav',
  ];

  const handleSelectLocalFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const nextEntries: LocalMusicEntry[] = Array.from(files).map((file, idx) => {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? 'mp3';
      const objectUrl = URL.createObjectURL(file);
      return {
        track: {
          id: `local-${file.name}-${file.size}-${idx}`,
          name: file.name,
          title: file.name.replace(/\.[^.]+$/, ''),
          mimeType: file.type || 'audio/mpeg',
          extension: ext,
          driveFileId: '',
          order: idx + 1,
          sizeBytes: file.size,
        },
        objectUrl,
        sizeBytes: file.size,
      };
    });
    setLocalEntries((prev) => [...prev, ...nextEntries]);
  };

  const localPack: CatalogItem = {
    id: 'local-music-preview',
    title: 'Local Soundscapes',
    section: 'music',
    category: 'Custom Folder Preview',
    description: 'Audio files loaded directly from your device.',
    colorPalette: {
      primary: '#5E8C7F',
      secondary: '#94C5B6',
      accent: '#3F6E61',
      background: '#F2F7F5',
      text: '#1F2937',
    },
    tracks: localEntries.map((e) => e.track),
  };

  return (
    <div className="space-y-6 pb-8">
      <header>
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Music &amp; Soundscapes</h1>
        <p className="text-sm text-stone-600 dark:text-slate-400 mt-1">
          Focus ambience, binaural beats, and nature soundscapes.
        </p>
      </header>

      {musicItems.length > 0 ? (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {musicItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenPack(item)}
              className="text-left rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-5 shadow-sm hover:border-brand-sage/50 transition-all"
            >
              <div className="flex items-center justify-between mb-3">
                <span className="text-[11px] font-semibold uppercase tracking-wider px-2.5 py-1 rounded-full bg-brand-sage/15 text-brand-sage">
                  {item.category}
                </span>
                <span className="inline-flex items-center gap-1 text-xs text-stone-500 dark:text-slate-400">
                  <Headphones className="w-3.5 h-3.5" />
                  {item.tracks.length}
                </span>
              </div>
              <h3 className="font-bold text-base">{item.title}</h3>
              <p className="text-xs text-stone-600 dark:text-slate-400 mt-1 line-clamp-2">
                {item.description}
              </p>
              {item.tracks[0] && (
                <div className="mt-4">
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      onPlayTrack(item.tracks[0], item);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-sage hover:underline"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    Play first track
                  </span>
                </div>
              )}
            </button>
          ))}
        </section>
      ) : (
        <section className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-6 sm:p-8 shadow-sm">
          <div className="max-w-xl space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-brand-sage/15 text-brand-sage flex items-center justify-center">
              <Music className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold">Ready for Your Music Bunches</h2>
            <p className="text-sm text-stone-600 dark:text-slate-300 leading-relaxed">
              Your Google Drive catalog does not have a <code className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-slate-800 text-xs">Music</code> folder populated yet. Whenever Yogesh adds music bunches to Drive, simply re-run <code className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-slate-800 text-xs">scripts/build_catalog.py</code> and they will appear here automatically.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              {supportedFormats.map((fmt) => (
                <span
                  key={fmt}
                  className="text-xs font-semibold uppercase px-2.5 py-1 rounded-xl bg-brand-sand dark:bg-slate-900 text-stone-600 dark:text-slate-300 border border-stone-200/80 dark:border-slate-700"
                >
                  .{fmt}
                </span>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Custom Local / Drive Music Folder Preview */}
      <section className="rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200/80 dark:border-slate-800 p-6 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-2xl bg-brand-orange/15 text-brand-orange flex items-center justify-center shrink-0">
              <FolderPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold">Local Music Folder Preview</h3>
              <p className="text-xs text-stone-500 dark:text-slate-400 mt-0.5">
                Load any local audio files from your device to test or listen alongside your library.
              </p>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*"
            multiple
            className="hidden"
            onChange={(e) => handleSelectLocalFiles(e.target.files)}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-2xl bg-brand-orange text-white text-xs font-semibold shadow-sm hover:opacity-95 transition-opacity self-start sm:self-auto"
          >
            <Upload className="w-4 h-4" />
            <span>Add Audio Files</span>
          </button>
        </div>

        {localEntries.length > 0 ? (
          <div className="space-y-2 pt-2">
            {localEntries.map((entry) => (
              <button
                key={entry.track.id}
                type="button"
                onClick={() =>
                  onPlayLocalTrack({
                    track: entry.track,
                    item: localPack,
                    localObjectUrl: entry.objectUrl,
                    localUrls: Object.fromEntries(localEntries.map((e) => [e.track.id, e.objectUrl])),
                  })
                }
                className="w-full flex items-center justify-between gap-3 p-3 rounded-2xl bg-brand-sand/70 dark:bg-slate-900/50 border border-stone-200/70 dark:border-slate-800 hover:border-brand-orange/50 transition-colors text-left"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Sparkles className="w-4 h-4 text-brand-sage shrink-0" />
                  <span className="text-sm font-medium truncate">
                    {entry.track.title}
                  </span>
                </div>
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-brand-orange shrink-0">
                  <Play className="w-3.5 h-3.5 fill-current" />
                  Play
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-stone-500 dark:text-slate-400 italic">
            No local files loaded yet. Selected files stay private on your device.
          </p>
        )}
      </section>
    </div>
  );
}
