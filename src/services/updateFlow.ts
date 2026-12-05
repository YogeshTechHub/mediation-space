import { registerPlugin } from '@capacitor/core';

export type StageStatus = 'idle' | 'downloading' | 'ready' | 'permissionRequired' | 'installerOpened' | 'failed';
export interface UpdateStage {
  status: StageStatus;
  tag: string | null;
  downloadedBytes: number;
  totalBytes: number | null;
  error: string | null;
}
export const idleStage: UpdateStage = { status: 'idle', tag: null, downloadedBytes: 0, totalBytes: null, error: null };
export const AppUpdate = registerPlugin<{
  startDownload(options: {tag: string}): Promise<UpdateStage>;
  getState(): Promise<UpdateStage>;
  install(): Promise<UpdateStage>;
  cancel(): Promise<UpdateStage>;
}>('AppUpdate');

function tagBuild(tag: string | null) {
  const match = tag?.match(/^v\d+\.\d+(?:\.\d+)?-([1-9]\d*)$/);
  const build = Number(match?.[1]);
  return Number.isSafeInteger(build) && build <= 2100000000 ? build : 0;
}
export function shouldStageRelease(tag: string, installed: number, status: StageStatus, stagedTag: string | null, retry: boolean) {
  const build = tagBuild(tag);
  if (!installed || build <= installed) return false;
  // Already downloading or staged: only a manual retry may restart the same release.
  if (stagedTag === tag) return status === 'failed' && retry;
  // A newer staged installer wins; an older one is replaced so the phone never holds two.
  return build > tagBuild(stagedTag);
}
