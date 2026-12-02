import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { AudioPlayer, type AudioPlayerProps } from '../src/components/AudioPlayer';
import { getGeneralLibraryItems } from '../src/data/catalog';

it('applies and remembers quiet playback levels while the sleep timer fades from the selected level', async () => {
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const pause = vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const item = getGeneralLibraryItems()[0];
  const onClearSleepTimer = vi.fn();
  const props: AudioPlayerProps = {
    playback: { item, track: item.tracks[0], localObjectUrl: 'blob:test-audio' },
    driveAccessToken: null,
    completedTrackIds: [],
    offlineMap: {},
    defaultNightMode: false,
    reducedMotion: true,
    playbackMode: 'off',
    onChangePlaybackMode: vi.fn(),
    sleepTimerStopAtMs: null,
    sleepTimerRemainingSeconds: null,
    onClearSleepTimer,
    onClose: vi.fn(),
    onSelectTrack: vi.fn(),
    onMarkComplete: vi.fn(),
    onSaveResume: vi.fn(),
    onDownloadTrack: vi.fn(async () => {}),
    onRemoveTrackOffline: vi.fn(async () => {}),
  };
  const render = async (overrides: Partial<AudioPlayerProps> = {}) => {
    await act(async () => root.render(createElement(AudioPlayer, { ...props, ...overrides })));
  };
  const click = async (selector: string) => {
    const button = host.querySelector<HTMLButtonElement>(selector);
    expect(button).not.toBeNull();
    await act(async () => button!.click());
  };

  try {
    await render();
    const audio = host.querySelector('audio')!;
    await click('[aria-label="Playback volume"]');
    const whisper = Array.from(host.querySelectorAll('[aria-pressed]')).find(
      (button) => button.textContent === 'Whisper5%',
    ) as HTMLButtonElement;
    await act(async () => whisper.click());
    expect(audio.volume).toBeCloseTo(0.05);

    await click('[aria-label="Increase volume by 1%"]');
    expect(audio.volume).toBeCloseTo(0.06);
    await click('[aria-label="Mute playback"]');
    expect(audio.muted).toBe(true);
    await click('[aria-label="Unmute playback"]');
    expect(audio.muted).toBe(false);
    expect(audio.volume).toBeCloseTo(0.06);

    const stopAt = Date.now() + 10_000;
    await render({ isExpanded: true, sleepTimerStopAtMs: stopAt, sleepTimerRemainingSeconds: 10 });
    await act(async () => vi.advanceTimersByTime(5000));
    expect(audio.volume).toBeCloseTo(0.03);

    await click('[aria-label="Playback volume"]');
    await click('[aria-label="Increase volume by 1%"]');
    expect(audio.volume).toBeCloseTo(0.035);

    await act(async () => vi.advanceTimersByTime(5000));
    expect(pause).toHaveBeenCalled();
    expect(onClearSleepTimer).toHaveBeenCalledOnce();
    expect(audio.volume).toBeCloseTo(0.07);

    await act(async () => root.render(null));
    await render();
    expect(host.querySelector('audio')!.volume).toBeCloseTo(0.07);
  } finally {
    await act(async () => root.unmount());
    host.remove();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  }
});
