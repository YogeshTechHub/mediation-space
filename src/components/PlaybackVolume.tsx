import { useEffect, useId, useRef, useState } from 'react';
import { Minus, Plus, Volume2, VolumeX } from 'lucide-react';

const PRESETS = [
  { label: 'Whisper', volume: 5 },
  { label: 'Quiet', volume: 20 },
  { label: 'Soft', volume: 45 },
  { label: 'Full', volume: 100 },
];

interface PlaybackVolumeProps {
  level: number;
  muted: boolean;
  canSetLevel: boolean;
  nightMode: boolean;
  onLevelChange: (level: number) => void;
  onMuteChange: (muted: boolean) => void;
}

export function PlaybackVolume({
  level,
  muted,
  canSetLevel,
  nightMode,
  onLevelChange,
  onMuteChange,
}: PlaybackVolumeProps) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const groupRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const Icon = muted || (canSetLevel && level === 0) ? VolumeX : Volume2;
  const buttonTone = nightMode
    ? 'bg-slate-800 text-slate-100 hover:bg-slate-700'
    : 'bg-stone-100 text-stone-800 hover:bg-stone-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700';

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !groupRef.current?.contains(event.target)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  return (
    <div
      ref={groupRef}
      className="shrink-0"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          setOpen(false);
          buttonRef.current?.focus();
        }
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={muted ? 'Playback volume, muted' : 'Playback volume'}
        aria-expanded={open}
        aria-controls={panelId}
        title="Playback volume"
        onClick={() => setOpen(!open)}
        className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl transition-colors ${buttonTone}`}
      >
        <Icon className="w-5 h-5" aria-hidden="true" />
      </button>

      <div
        id={panelId}
        role="group"
        aria-label="Playback volume settings"
        hidden={!open}
        className={`absolute z-20 bottom-full mb-2 left-2 right-2 sm:left-auto sm:w-80 max-h-[50dvh] overflow-y-auto p-3 rounded-2xl border shadow-xl ${
          nightMode
            ? 'bg-slate-900 border-slate-700 text-slate-100'
            : 'bg-white border-stone-200 text-stone-800 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-semibold">
            {canSetLevel ? `Volume · ${muted ? 'Muted' : `${level}%`}` : 'Volume'}
          </span>
          <button
            type="button"
            aria-label={muted ? 'Unmute playback' : 'Mute playback'}
            onClick={() => onMuteChange(!muted)}
            className={`min-h-[44px] px-3 rounded-xl text-xs font-semibold ${buttonTone}`}
          >
            {muted ? 'Unmute' : 'Mute'}
          </button>
        </div>

        {canSetLevel ? (
          <>
            <div className="flex items-center gap-2 my-2">
              <button
                type="button"
                aria-label="Decrease volume by 1%"
                disabled={level === 0}
                onClick={() => onLevelChange(level - 1)}
                className={`w-11 h-11 shrink-0 grid place-items-center rounded-xl disabled:opacity-40 ${buttonTone}`}
              >
                <Minus className="w-4 h-4" aria-hidden="true" />
              </button>
              <input
                type="range"
                min={0}
                max={100}
                step={1}
                value={level}
                aria-label="Playback volume level"
                aria-valuetext={`${level}%`}
                onChange={(event) => onLevelChange(event.currentTarget.valueAsNumber)}
                className="w-full min-w-0 h-11 accent-indigo-500"
              />
              <button
                type="button"
                aria-label="Increase volume by 1%"
                disabled={level === 100}
                onClick={() => onLevelChange(level + 1)}
                className={`w-11 h-11 shrink-0 grid place-items-center rounded-xl disabled:opacity-40 ${buttonTone}`}
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 min-[360px]:grid-cols-4 gap-1.5">
              {PRESETS.map((preset) => (
                <button
                  key={preset.volume}
                  type="button"
                  aria-pressed={!muted && level === preset.volume}
                  onClick={() => onLevelChange(preset.volume)}
                  className={`min-h-[44px] px-1.5 py-1 rounded-xl text-xs font-semibold ${
                    !muted && level === preset.volume ? 'bg-indigo-600 text-white' : buttonTone
                  }`}
                >
                  {preset.label}
                  <span className="block font-normal tabular-nums">{preset.volume}%</span>
                </button>
              ))}
            </div>
          </>
        ) : (
          <p className="mt-2 text-xs">Use your device’s volume buttons to adjust the level.</p>
        )}
      </div>
    </div>
  );
}
