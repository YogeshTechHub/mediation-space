import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';

export const GITHUB_LATEST_RELEASE_API =
  'https://api.github.com/repos/YogeshTechHub/mediation-space/releases/latest';

export const APK_LATEST_DOWNLOAD_URL =
  'https://github.com/YogeshTechHub/mediation-space/releases/latest/download/Meditation-Space.apk';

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
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubReleaseResponse {
  tag_name?: string;
  name?: string;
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

export async function checkForAndroidUpdate(): Promise<UpdateCheckResult> {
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

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 8000);

  try {
    const response = await fetch(GITHUB_LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`Unable to check updates (HTTP ${response.status}).`);
    }

    const data = (await response.json()) as GitHubReleaseResponse;
    const latestTag = data.tag_name ?? null;
    const latestBuild = parseReleaseBuildNumber(latestTag);
    const apkAsset = data.assets?.find(
      (asset) => asset.name?.toLowerCase().endsWith('.apk') && asset.browser_download_url,
    );

    return {
      supported: true,
      installedBuild,
      installedVersion: appInfo.version || bundled.version,
      latestBuild,
      latestTag,
      latestName: data.name ?? latestTag,
      downloadUrl: apkAsset?.browser_download_url ?? APK_LATEST_DOWNLOAD_URL,
      releaseUrl: data.html_url ?? null,
      updateAvailable: isNewerBuildAvailable(installedBuild, latestBuild),
    };
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export function openApkDownload(downloadUrl: string = APK_LATEST_DOWNLOAD_URL): void {
  window.open(downloadUrl, '_system', 'noopener,noreferrer');
}
