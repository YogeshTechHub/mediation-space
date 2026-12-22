import type { AmbientIconKey, AmbientMixPreset, CatalogTrack } from '../types/catalog';

export const AMBIENT_DRIVE_FOLDER_ID = '1KjwGH16LRvswAauEerAND9cGo6j-o40d';

export interface AmbientSoundDefinition {
  id: string;
  title: string;
  subtitle: string;
  icon: AmbientIconKey;
  accentColor: string;
  defaultVolume: number;
  requiresHeadphones?: boolean;
  track: CatalogTrack;
}

export const AMBIENT_SOUNDS: AmbientSoundDefinition[] = [
  {
    id: 'ambient-rain',
    title: 'Rain',
    subtitle: 'Steady rainfall loop',
    icon: 'rain',
    accentColor: '#38BDF8',
    defaultVolume: 45,
    track: {
      id: 'ambient-rain',
      name: '01_Rain_Heavy.ogg',
      title: 'Rain',
      mimeType: 'audio/ogg',
      extension: 'ogg',
      driveFileId: '1p9f03Hw5D9mTN9sD0uXuOaYjCT-DDGKC',
      order: 1,
      durationSeconds: 50,
      sizeBytes: 1027707,
    },
  },
  {
    id: 'ambient-fire',
    title: 'Fire',
    subtitle: 'Warm hearth crackle',
    icon: 'fire',
    accentColor: '#F97316',
    defaultVolume: 40,
    track: {
      id: 'ambient-fire',
      name: '02_Fire_Fireplace.ogg',
      title: 'Fire',
      mimeType: 'audio/ogg',
      extension: 'ogg',
      driveFileId: '1X_8UW80pFUk34WovTHvXJPt394VE9Yz6',
      order: 2,
      durationSeconds: 108,
      sizeBytes: 2292050,
    },
  },
  {
    id: 'ambient-waves',
    title: 'Ocean Waves',
    subtitle: 'Gentle rolling surf',
    icon: 'waves',
    accentColor: '#0EA5E9',
    defaultVolume: 45,
    track: {
      id: 'ambient-waves',
      name: '03_Ocean_Waves.ogg',
      title: 'Ocean Waves',
      mimeType: 'audio/ogg',
      extension: 'ogg',
      driveFileId: '1FkJWc1Za5r4f_KE_jCKaXM4YBefVmZar',
      order: 3,
      durationSeconds: 90,
      sizeBytes: 1554958,
    },
  },
  {
    id: 'ambient-thunder',
    title: 'Thunder',
    subtitle: 'Distant rolling storm',
    icon: 'thunder',
    accentColor: '#8B5CF6',
    defaultVolume: 35,
    track: {
      id: 'ambient-thunder',
      name: '04_Thunderstorm.ogg',
      title: 'Thunder',
      mimeType: 'audio/ogg',
      extension: 'ogg',
      driveFileId: '1qskCaIGmc04B2g0djlrKLCDMK8bL-o-R',
      order: 4,
      durationSeconds: 180,
      sizeBytes: 4167282,
    },
  },
  {
    id: 'ambient-singing-bowl',
    title: 'Singing Bowl',
    subtitle: 'Tibetan harmonic resonance',
    icon: 'singing_bowl',
    accentColor: '#F59E0B',
    defaultVolume: 35,
    track: {
      id: 'ambient-singing-bowl',
      name: '05_Singing_Bowl.ogg',
      title: 'Singing Bowl',
      mimeType: 'audio/ogg',
      extension: 'ogg',
      driveFileId: '1ErRVy3Ckdqf9Ex7P5n-wVf2nqK0HDFI-',
      order: 5,
      durationSeconds: 180,
      sizeBytes: 813498,
    },
  },
  {
    id: 'ambient-forest-birds',
    title: 'Forest Birds',
    subtitle: 'Morning woodland chorus',
    icon: 'forest_birds',
    accentColor: '#10B981',
    defaultVolume: 40,
    track: {
      id: 'ambient-forest-birds',
      name: '06_Forest_Birds.ogg',
      title: 'Forest Birds',
      mimeType: 'audio/ogg',
      extension: 'ogg',
      driveFileId: '10fm1E87GqYOhzt_GcZDAhJxBJ82mwjRi',
      order: 6,
      durationSeconds: 120,
      sizeBytes: 1504777,
    },
  },
];

export const BUILTIN_AMBIENT_MIXES: AmbientMixPreset[] = [
  {
    id: 'mix-rain-bowl',
    name: 'Rain & Singing Bowl',
    activeIds: ['ambient-rain', 'ambient-singing-bowl'],
    volumes: { 'ambient-rain': 45, 'ambient-singing-bowl': 35 },
  },
  {
    id: 'mix-forest-dawn',
    name: 'Forest Dawn',
    activeIds: ['ambient-forest-birds', 'ambient-waves'],
    volumes: { 'ambient-forest-birds': 50, 'ambient-waves': 30 },
  },
  {
    id: 'mix-cozy-storm',
    name: 'Cozy Storm',
    activeIds: ['ambient-rain', 'ambient-thunder', 'ambient-fire'],
    volumes: { 'ambient-rain': 50, 'ambient-thunder': 30, 'ambient-fire': 45 },
  },
];

export function inferAmbientIconFromName(name: string): AmbientIconKey {
  const lower = name.toLowerCase();
  if (lower.includes('rain') || lower.includes('drizzle')) return 'rain';
  if (lower.includes('fire') || lower.includes('flame') || lower.includes('camp')) return 'fire';
  if (lower.includes('ocean') || lower.includes('wave') || lower.includes('sea') || lower.includes('water')) return 'waves';
  if (lower.includes('thunder') || lower.includes('storm') || lower.includes('lightning')) return 'thunder';
  if (lower.includes('bowl') || lower.includes('bell') || lower.includes('chime') || lower.includes('om')) return 'singing_bowl';
  if (lower.includes('bird') || lower.includes('forest') || lower.includes('jungle') || lower.includes('wood')) return 'forest_birds';
  if (lower.includes('theta') || lower.includes('alpha') || lower.includes('delta') || lower.includes('binaural') || lower.includes('hz') || lower.includes('schumann') || lower.includes('drone') || lower.includes('om')) return 'brainwave';
  return 'custom';
}

export function getAmbientDefaultVolumes(): Record<string, number> {
  const volumes: Record<string, number> = {};
  for (const sound of AMBIENT_SOUNDS) {
    volumes[sound.id] = sound.defaultVolume;
  }
  return volumes;
}
