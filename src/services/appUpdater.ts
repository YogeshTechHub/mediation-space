import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { NativeAudioPlayer } from './nativeAudio';

export const GITHUB_LATEST_RELEASE_API =
  'https://api.github.com/repos/YogeshTechHub/mediation-space/releases/latest';

export const GITHUB_RELEASES_LATEST_WEB_URL =
  'https://github.com/YogeshTechHub/mediation-space/releases/latest';

export const APK_LATEST_DOWNLOAD_URL =
  'https://github.com/YogeshTechHub/mediation-space/releases/latest/download/Meditation-Space.apk';

const UPDATE_CACHE_KEY = 'mediation_space_update_check_cache_v1';
const UPDATE_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

export function formatCleanVersion(rawVersion: string | null | undefined): string {
  const raw = rawVersion?.trim();
  if (!raw) return '1.0';
  const parts = raw.split('.');
  if (parts.length === 3 && parts[2] === '0') {
    return `${parts[0]}.${parts[1]}`;
  }
  return raw;
}

export function getBundledAppVersion(): { version: string; build: string } {
  const version = formatCleanVersion(import.meta.env.VITE_APP_VERSION);
  const build = import.meta.env.VITE_BUILD_NUMBER?.trim() || 'local';
  return { version, build };
}

export function formatAppVersionLabel(
  version?: string | null,
  build?: string | number | null,
): string {
  const bundled = getBundledAppVersion();
  const ver = version?.trim() ? formatCleanVersion(version) : bundled.version;
  const bld = build !== undefined && build !== null ? String(build).trim() : bundled.build;
  return bld && bld !== 'local' ? `v${ver} (Build #${bld})` : `v${ver}`;
}

export interface UpdateCheckResult {
  supported: boolean;
  installedBuild: number;
  installedVersion: string;
  latestBuild: number | null;
  latestTag: string | null;
  latestName: string | null;
  downloadUrl: string;
  releaseUrl: string | null;
  updateAvailable: boolean;
  rateLimited?: boolean;
  errorMessage?: string | null;
  releaseNotes?: string | null;
}

interface CachedReleaseCheck {
  checkedAt: number;
  latestBuild: number | null;
  latestTag: string | null;
  latestName: string | null;
  downloadUrl: string;
  releaseUrl: string | null;
  releaseNotes: string | null;
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
  body?: string;
  html_url?: string;
  assets?: GitHubReleaseAsset[];
}

export function parseReleaseBuildNumber(tagName: string | null | undefined): number | null {
  if (!tagName) return null;
  const match = tagName.trim().match(/(\d+)$/);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function parseReleaseTagFromUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  const match = url.match(/\/releases\/tag\/([^/?#]+)/i);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export function isNewerBuildAvailable(
  installedBuild: number,
  latestBuild: number | null,
): boolean {
  return (
    latestBuild !== null &&
    Number.isFinite(installedBuild) &&
    installedBuild > 0 &&
    latestBuild > installedBuild
  );
}

function readCachedReleaseCheck(): CachedReleaseCheck | null {
  try {
    const raw = localStorage.getItem(UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedReleaseCheck;
    if (!parsed || typeof parsed.checkedAt !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedReleaseCheck(entry: CachedReleaseCheck): void {
  try {
    localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(entry));
  } catch {
    // Ignore storage quota errors
  }
}

async function fetchLatestReleaseRedirectFallback(
  signal: AbortSignal,
): Promise<{ tag: string; url: string } | null> {
  try {
    const response = await fetch(GITHUB_RELEASES_LATEST_WEB_URL, {
      redirect: 'follow',
      signal,
    });
    const tag = parseReleaseTagFromUrl(response.url);
    if (tag) {
      return { tag, url: response.url };
    }
  } catch {
    // Ignore redirect fallback errors (e.g. offline/CORS)
  }
  return null;
}

export async function checkForAndroidUpdate(options?: {
  force?: boolean;
}): Promise<UpdateCheckResult> {
  if (!Capacitor.isNativePlatform()) {
    return {
      supported: false,
      installedBuild: 0,
      installedVersion: 'web',
      latestBuild: null,
      latestTag: null,
      latestName: null,
      downloadUrl: APK_LATEST_DOWNLOAD_URL,
      releaseUrl: null,
      updateAvailable: false,
    };
  }

  const appInfo = await CapacitorApp.getInfo();
  const bundled = getBundledAppVersion();
  const parsedBuild = Number.parseInt(appInfo.build, 10);
  const installedBuild = Number.isFinite(parsedBuild) && parsedBuild > 0 ? parsedBuild : 1;
  const installedVersion = appInfo.version || bundled.version;

  const cached = readCachedReleaseCheck();
  if (!options?.force && cached && Date.now() - cached.checkedAt < UPDATE_CACHE_TTL_MS) {
    return {
      supported: true,
      installedBuild,
      installedVersion,
      latestBuild: cached.latestBuild,
      latestTag: cached.latestTag,
      latestName: cached.latestName,
      downloadUrl: cached.downloadUrl,
      releaseUrl: cached.releaseUrl,
      releaseNotes: cached.releaseNotes,
      updateAvailable: isNewerBuildAvailable(installedBuild, cached.latestBuild),
    };
  }

  const controller = new AbortController();
  const timeoutId = globalThis.setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(GITHUB_LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });

    if (response.status === 403 || response.status === 429) {
      const redirectHit = await fetchLatestReleaseRedirectFallback(controller.signal);
      if (redirectHit) {
        const latestBuild = parseReleaseBuildNumber(redirectHit.tag);
        const result: UpdateCheckResult = {
          supported: true,
          installedBuild,
          installedVersion,
          latestBuild,
          latestTag: redirectHit.tag,
          latestName: redirectHit.tag,
          downloadUrl: APK_LATEST_DOWNLOAD_URL,
          releaseUrl: redirectHit.url,
          updateAvailable: isNewerBuildAvailable(installedBuild, latestBuild),
          rateLimited: true,
        };
        writeCachedReleaseCheck({
          checkedAt: Date.now(),
          latestBuild,
          latestTag: redirectHit.tag,
          latestName: redirectHit.tag,
          downloadUrl: APK_LATEST_DOWNLOAD_URL,
          releaseUrl: redirectHit.url,
          releaseNotes: null,
        });
        return result;
      }

      if (cached) {
        return {
          supported: true,
          installedBuild,
          installedVersion,
          latestBuild: cached.latestBuild,
          latestTag: cached.latestTag,
          latestName: cached.latestName,
          downloadUrl: cached.downloadUrl,
          releaseUrl: cached.releaseUrl,
          releaseNotes: cached.releaseNotes,
          updateAvailable: isNewerBuildAvailable(installedBuild, cached.latestBuild),
          rateLimited: true,
          errorMessage:
            'GitHub API rate limit reached; showing last cached release check.',
        };
      }

      return {
        supported: true,
        installedBuild,
        installedVersion,
        latestBuild: null,
        latestTag: null,
        latestName: null,
        downloadUrl: APK_LATEST_DOWNLOAD_URL,
        releaseUrl: GITHUB_RELEASES_LATEST_WEB_URL,
        updateAvailable: false,
        rateLimited: true,
        errorMessage: `GitHub update check was rate-limited (HTTP ${response.status}). Please try again later or open Releases directly.`,
      };
    }

    if (!response.ok) {
      throw new Error(`Unable to check updates (HTTP ${response.status}).`);
    }

    const data = (await response.json()) as GitHubReleaseResponse;
    const latestTag = data.tag_name ?? null;
    const latestBuild = parseReleaseBuildNumber(latestTag);
    const apkAsset = data.assets?.find(
      (asset) => asset.name?.toLowerCase().endsWith('.apk') && asset.browser_download_url,
    );
    const downloadUrl = apkAsset?.browser_download_url ?? APK_LATEST_DOWNLOAD_URL;
    const releaseUrl = data.html_url ?? GITHUB_RELEASES_LATEST_WEB_URL;
    const latestName = data.name ?? latestTag;
    const releaseNotes = data.body ?? null;

    writeCachedReleaseCheck({
      checkedAt: Date.now(),
      latestBuild,
      latestTag,
      latestName,
      downloadUrl,
      releaseUrl,
      releaseNotes,
    });

    return {
      supported: true,
      installedBuild,
      installedVersion,
      latestBuild,
      latestTag,
      latestName,
      downloadUrl,
      releaseUrl,
      releaseNotes,
      updateAvailable: isNewerBuildAvailable(installedBuild, latestBuild),
    };
  } finally {
    globalThis.clearTimeout(timeoutId);
  }
}

export async function openApkDownload(
  downloadUrl: string = APK_LATEST_DOWNLOAD_URL,
): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      await NativeAudioPlayer.openExternalUrl({ url: downloadUrl });
      return;
    } catch {
      // Safe fallback to window.open if native intent fails
    }
    if (typeof window !== 'undefined') {
      window.open(downloadUrl, '_system', 'noopener,noreferrer');
    }
    return;
  }

  if (typeof window !== 'undefined') {
    window.open(downloadUrl, '_blank', 'noopener,noreferrer');
  }
}
