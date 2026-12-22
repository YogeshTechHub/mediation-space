import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import type { CatalogTrack, OfflineTrackRecord } from '../types/catalog';
import { getNativeTrackFileName, resolveTrackAudioUrl } from './driveAudio';
import { NativeAudioPlayer, type AmbientLayerPayload } from './nativeAudio';

export interface AmbientPlaybackLayer {
  track: CatalogTrack;
  volumePercent: number; // 0..100
}

export interface SyncAmbientOptions {
  layers: AmbientPlaybackLayer[];
  playing: boolean;
  syncWithMain: boolean;
  meanderEnabled?: boolean;
  fadeFactor?: number; // 0..1, defaults to 1
  offlineMap?: Record<string, OfflineTrackRecord>;
}

interface ActiveWebChannel {
  source: AudioBufferSourceNode;
  gain: GainNode;
  baseVolume: number;
  phaseOffset: number;
  periodSeconds: number;
}

const decodedBufferCache = new Map<string, AudioBuffer>();
const pendingDecodeMap = new Map<string, Promise<AudioBuffer | null>>();
const activeWebChannels = new Map<string, ActiveWebChannel>();

let audioCtx: AudioContext | null = null;
let meanderTimer: ReturnType<typeof setInterval> | null = null;
let latestOptions: SyncAmbientOptions = {
  layers: [],
  playing: false,
  syncWithMain: false,
  meanderEnabled: false,
  fadeFactor: 1,
};
let currentFadeFactor = 1;
let syncGeneration = 0;

function getOrCreateAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx || audioCtx.state === 'closed') {
    audioCtx = new Ctor();
  }
  return audioCtx;
}

function clampVolume(percent: number): number {
  if (!Number.isFinite(percent)) return 0;
  return Math.max(0, Math.min(1, percent / 100));
}

function stopWebChannel(trackId: string): void {
  const ch = activeWebChannels.get(trackId);
  if (!ch) return;
  try {
    ch.source.stop();
    ch.source.disconnect();
    ch.gain.disconnect();
  } catch {
    // Ignore already-stopped nodes
  }
  activeWebChannels.delete(trackId);
}

export function stopAllAmbientAudio(): void {
  syncGeneration += 1;
  if (meanderTimer) {
    clearInterval(meanderTimer);
    meanderTimer = null;
  }
  for (const id of Array.from(activeWebChannels.keys())) {
    stopWebChannel(id);
  }
  if (Capacitor.isNativePlatform()) {
    void NativeAudioPlayer.setAmbientLayers({
      layers: [],
      playing: false,
      syncWithMain: false,
    }).catch(() => {});
  }
}

export function evictAmbientBuffer(trackId: string): void {
  stopWebChannel(trackId);
  decodedBufferCache.delete(trackId);
  pendingDecodeMap.delete(trackId);
}

async function getDecodedAudioBuffer(
  track: CatalogTrack,
  ctx: AudioContext,
): Promise<AudioBuffer | null> {
  const cached = decodedBufferCache.get(track.id);
  if (cached) return cached;

  const inflight = pendingDecodeMap.get(track.id);
  if (inflight) return inflight;

  const promise = (async (): Promise<AudioBuffer | null> => {
    let revoke: (() => void) | undefined;
    try {
      const resolved = await resolveTrackAudioUrl(track, null);
      revoke = resolved.revoke;
      const response = await fetch(resolved.url);
      if (!response.ok) return null;
      const arrayBuffer = await response.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuffer);
      decodedBufferCache.set(track.id, decoded);
      return decoded;
    } catch {
      return null;
    } finally {
      if (revoke) revoke();
      pendingDecodeMap.delete(track.id);
    }
  })();

  pendingDecodeMap.set(track.id, promise);
  return promise;
}

function computeMeanderFactor(phaseOffset: number, periodSeconds: number): number {
  const nowSec = Date.now() / 1000;
  const wave = Math.sin(((nowSec + phaseOffset) / periodSeconds) * Math.PI * 2);
  // Gently breathe between 60% and 110% of the slider level
  return Math.max(0.55, Math.min(1.12, 0.85 + wave * 0.25));
}

function clampFadeFactor(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, value));
}

function getEffectiveWebTarget(ch: ActiveWebChannel, meanderEnabled: boolean): number {
  const meander = meanderEnabled
    ? computeMeanderFactor(ch.phaseOffset, ch.periodSeconds)
    : 1;
  return Math.min(1, ch.baseVolume * meander * currentFadeFactor);
}

function buildNativeVolumeMap(options: SyncAmbientOptions): Record<string, number> {
  const volumes: Record<string, number> = {};
  options.layers.forEach((layer, index) => {
    const base = clampVolume(layer.volumePercent);
    const meander = options.meanderEnabled
      ? computeMeanderFactor(index * 4.7, 14 + (index % 4) * 3.5)
      : 1;
    volumes[layer.track.id] = Math.min(1, base * meander);
  });
  return volumes;
}

export function setAmbientFadeFactor(fadeFactor: number): void {
  currentFadeFactor = clampFadeFactor(fadeFactor);
  if (!latestOptions.playing || latestOptions.layers.length === 0) return;

  if (Capacitor.isNativePlatform()) {
    void NativeAudioPlayer.setAmbientVolumes({
      volumes: buildNativeVolumeMap(latestOptions),
      fadeFactor: currentFadeFactor,
    }).catch(() => {});
    return;
  }

  if (audioCtx) {
    const now = audioCtx.currentTime;
    for (const ch of activeWebChannels.values()) {
      ch.gain.gain.setTargetAtTime(
        getEffectiveWebTarget(ch, Boolean(latestOptions.meanderEnabled)),
        now,
        0.15,
      );
    }
  }
}

function updateMeanderLoop(enabled: boolean): void {
  if (!enabled || !latestOptions.playing || latestOptions.layers.length === 0) {
    if (meanderTimer) {
      clearInterval(meanderTimer);
      meanderTimer = null;
    }
    return;
  }

  if (meanderTimer) return;

  meanderTimer = setInterval(() => {
    if (!latestOptions.playing || !latestOptions.meanderEnabled) return;

    if (Capacitor.isNativePlatform()) {
      void NativeAudioPlayer.setAmbientVolumes({
        volumes: buildNativeVolumeMap(latestOptions),
        fadeFactor: currentFadeFactor,
      }).catch(() => {});
      return;
    }

    if (audioCtx) {
      const now = audioCtx.currentTime;
      for (const ch of activeWebChannels.values()) {
        ch.gain.gain.setTargetAtTime(
          getEffectiveWebTarget(ch, true),
          now,
          0.45,
        );
      }
    }
  }, 800);
}

async function resolveNativeLayerUrl(
  track: CatalogTrack,
  offlineMap?: Record<string, OfflineTrackRecord>,
): Promise<string | null> {
  const record = offlineMap?.[track.id];
  if (record?.localUri) {
    return record.localUri;
  }
  try {
    const fileName = record?.fileName || getNativeTrackFileName(track);
    const uriResult = await Filesystem.getUri({
      path: `mediation-audio/${fileName}`,
      directory: Directory.Data,
    });
    return uriResult.uri;
  } catch {
    return null;
  }
}

export async function syncAmbientAudio(options: SyncAmbientOptions): Promise<void> {
  latestOptions = options;
  currentFadeFactor = clampFadeFactor(options.fadeFactor);
  const generation = ++syncGeneration;

  if (!options.playing || options.layers.length === 0) {
    currentFadeFactor = 1;
    if (meanderTimer) {
      clearInterval(meanderTimer);
      meanderTimer = null;
    }
    for (const id of Array.from(activeWebChannels.keys())) {
      stopWebChannel(id);
    }
    if (Capacitor.isNativePlatform()) {
      await NativeAudioPlayer.setAmbientLayers({
        layers: [],
        playing: false,
        syncWithMain: options.syncWithMain,
      }).catch(() => {});
    }
    return;
  }

  if (Capacitor.isNativePlatform()) {
    const nativeLayers: AmbientLayerPayload[] = [];
    for (let index = 0; index < options.layers.length; index++) {
      const layer = options.layers[index];
      const url = await resolveNativeLayerUrl(layer.track, options.offlineMap);
      if (url) {
        const base = clampVolume(layer.volumePercent);
        const meander = options.meanderEnabled
          ? computeMeanderFactor(index * 4.7, 14 + (index % 4) * 3.5)
          : 1;
        nativeLayers.push({
          id: layer.track.id,
          url,
          volume: Math.min(1, base * meander),
        });
      }
    }
    if (generation !== syncGeneration) return;
    await NativeAudioPlayer.setAmbientLayers({
      layers: nativeLayers,
      playing: options.playing && nativeLayers.length > 0,
      syncWithMain: options.syncWithMain,
    }).catch(() => {});
    if (currentFadeFactor < 1 && nativeLayers.length > 0) {
      void NativeAudioPlayer.setAmbientVolumes({
        volumes: buildNativeVolumeMap(options),
        fadeFactor: currentFadeFactor,
      }).catch(() => {});
    }
    updateMeanderLoop(Boolean(options.meanderEnabled));
    return;
  }

  // Web / WebView: gapless 0ms looping via Web Audio API AudioBufferSourceNode
  const ctx = getOrCreateAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => {});
  }

  const desiredIds = new Set(options.layers.map((l) => l.track.id));
  for (const id of Array.from(activeWebChannels.keys())) {
    if (!desiredIds.has(id)) {
      stopWebChannel(id);
    }
  }

  await Promise.all(
    options.layers.map(async (layer, index) => {
      const baseVolume = clampVolume(layer.volumePercent);
      const existing = activeWebChannels.get(layer.track.id);
      if (existing) {
        existing.baseVolume = baseVolume;
        const target = getEffectiveWebTarget(existing, Boolean(options.meanderEnabled));
        existing.gain.gain.setTargetAtTime(target, ctx.currentTime, 0.08);
        return;
      }

      const buffer = await getDecodedAudioBuffer(layer.track, ctx);
      if (!buffer || generation !== syncGeneration || !latestOptions.playing) return;

      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.001, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(
        Math.max(0.001, Math.min(1, baseVolume * currentFadeFactor)),
        ctx.currentTime + 0.35,
      );

      source.connect(gain);
      gain.connect(ctx.destination);
      source.start(0);

      activeWebChannels.set(layer.track.id, {
        source,
        gain,
        baseVolume,
        phaseOffset: index * 4.7,
        periodSeconds: 14 + (index % 4) * 3.5,
      });
    }),
  );

  updateMeanderLoop(Boolean(options.meanderEnabled));
}
