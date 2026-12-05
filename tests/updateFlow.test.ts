import { describe, expect, it } from 'vitest';
import { shouldStageRelease, type StageStatus } from '../src/services/updateFlow';

describe('automatic APK staging', () => {
  const stage = (tag: string, status: StageStatus = 'idle', staged: string | null = null, retry = false) => shouldStageRelease(tag, 10, status, staged, retry);
  it('accepts only a newer workflow-produced tag', () => {
    expect(stage('v2.4-11')).toBe(true);
    for (const tag of ['v2.4-10', 'v2.5.200', '../v2-99', 'v2.4-9999999999999999999']) expect(stage(tag)).toBe(false);
  });
  it('does not redownload staged or failed builds in an automatic check', () => {
    for (const status of ['downloading', 'ready', 'installerOpened', 'permissionRequired', 'failed'] as const) expect(stage('v2.4-11', status, 'v2.4-11')).toBe(false);
    expect(stage('v2.4-11', 'failed', 'v2.4-11', true)).toBe(true);
    expect(stage('v2.4-11', 'ready', 'v2.4-12')).toBe(false);
  });
  it('replaces an older staged installer but never holds two', () => {
    expect(stage('v2.4-13', 'ready', 'v2.4-11')).toBe(true);
    expect(stage('v2.4-13', 'downloading', 'v2.4-11')).toBe(true);
    expect(stage('v2.4-13', 'failed', 'v2.4-99')).toBe(false);
  });
});
