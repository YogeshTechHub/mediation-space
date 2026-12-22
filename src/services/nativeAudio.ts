import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export type NativePauseReason = 'user' | 'focus' | 'noisy' | 'timer' | 'ended' | null;

export interface PlayNativeTrackOptions {
  url: string;
  fallbackUrl?: string;
  headers?: Record<string, string>;
  title: string;
  artist: string;
  album: string;
  trackId: string;
  startPositionSeconds?: number;
  volume?: number;
}

export interface NativePlaybackState {
  isPlaying: boolean;
  positionSeconds: number;
  durationSeconds: number;
  trackId: string | null;
  stopAtEpochMs: number | null;
  pauseReason: NativePauseReason;
}

export interface NativeStateChangeEvent {
  isPlaying: boolean;
  trackId: string | null;
  pauseReason: NativePauseReason;
}

export interface NativeTimeUpdateEvent {
  positionSeconds: number;
  durationSeconds: number;
  trackId: string | null;
}

export interface NativeEndedEvent {
  trackId: string | null;
}

export interface NativeErrorEvent {
  message: string;
  code?: string;
  trackId: string | null;
}

export interface NativeSleepTimerTickEvent {
  remainingSeconds: number;
  stopAtEpochMs: number;
}

export type NativeSleepTimerEndedEvent = Record<string, never>;

export interface AmbientLayerPayload {
  id: string;
  url: string;
  volume: number;
}

export interface NativeAudioPlayerPlugin {
  playTrack(options: PlayNativeTrackOptions): Promise<{ ok: boolean }>;
  setVolume(options: { volume: number }): Promise<{ ok: boolean }>;
  setPlaybackSpeed(options: { rate: number }): Promise<{ ok: boolean }>;
  pause(): Promise<{ ok: boolean }>;
  resume(): Promise<{ ok: boolean }>;
  stop(): Promise<{ ok: boolean }>;
  seekTo(options: { positionSeconds: number }): Promise<{ ok: boolean }>;
  setSleepTimer(options: { durationMinutes: number }): Promise<{ stopAtEpochMs: number }>;
  clearSleepTimer(): Promise<{ ok: boolean }>;
  getState(): Promise<NativePlaybackState>;
  openExternalUrl(options: { url: string }): Promise<{ ok: boolean }>;
  moveToBackground(): Promise<{ ok: boolean }>;
  requestNotificationPermission(): Promise<{ granted: boolean }>;
  setAmbientLayers(options: {
    layers: AmbientLayerPayload[];
    playing: boolean;
    syncWithMain: boolean;
  }): Promise<{ ok: boolean }>;
  setAmbientVolumes(options: {
    volumes: Record<string, number>;
    fadeFactor?: number;
  }): Promise<{ ok: boolean }>;

  addListener(
    eventName: 'stateChange',
    listenerFunc: (event: NativeStateChangeEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'timeUpdate',
    listenerFunc: (event: NativeTimeUpdateEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'ended',
    listenerFunc: (event: NativeEndedEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'error',
    listenerFunc: (event: NativeErrorEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'sleepTimerTick',
    listenerFunc: (event: NativeSleepTimerTickEvent) => void,
  ): Promise<PluginListenerHandle>;
  addListener(
    eventName: 'sleepTimerEnded',
    listenerFunc: (event: NativeSleepTimerEndedEvent) => void,
  ): Promise<PluginListenerHandle>;
  removeAllListeners(): Promise<void>;
}

const noopHandle: PluginListenerHandle = {
  remove: async () => {},
};

const webFallback: NativeAudioPlayerPlugin = {
  playTrack: async () => ({ ok: false }),
  setVolume: async () => ({ ok: false }),
  setPlaybackSpeed: async () => ({ ok: false }),
  pause: async () => ({ ok: false }),
  resume: async () => ({ ok: false }),
  stop: async () => ({ ok: false }),
  seekTo: async () => ({ ok: false }),
  setSleepTimer: async () => ({ stopAtEpochMs: 0 }),
  clearSleepTimer: async () => ({ ok: false }),
  getState: async () => ({
    isPlaying: false,
    positionSeconds: 0,
    durationSeconds: 0,
    trackId: null,
    stopAtEpochMs: null,
    pauseReason: null,
  }),
  openExternalUrl: async ({ url }) => {
    if (typeof window !== 'undefined') {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
    return { ok: true };
  },
  moveToBackground: async () => ({ ok: false }),
  requestNotificationPermission: async () => ({ granted: false }),
  setAmbientLayers: async () => ({ ok: false }),
  setAmbientVolumes: async () => ({ ok: false }),
  addListener: async () => noopHandle,
  removeAllListeners: async () => {},
};

export const NativeAudioPlayer = registerPlugin<NativeAudioPlayerPlugin>(
  'NativeAudioPlayer',
  {
    web: async () => webFallback,
  },
);
