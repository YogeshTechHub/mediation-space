import { describe, expect, it } from 'vitest';
import {
  formatAppVersionLabel,
  formatCleanVersion,
  isNewerBuildAvailable,
  parseReleaseBuildNumber,
} from '../src/services/appUpdater';

describe('appUpdater version comparison', () => {
  it('parses build numbers from GitHub release tags', () => {
    expect(parseReleaseBuildNumber('android-8')).toBe(8);
    expect(parseReleaseBuildNumber('android-14')).toBe(14);
    expect(parseReleaseBuildNumber('v1.2.3')).toBe(3);
    expect(parseReleaseBuildNumber('')).toBeNull();
    expect(parseReleaseBuildNumber(null)).toBeNull();
  });

  it('detects when a newer Android build is available', () => {
    expect(isNewerBuildAvailable(8, 9)).toBe(true);
    expect(isNewerBuildAvailable(9, 9)).toBe(false);
    expect(isNewerBuildAvailable(10, 9)).toBe(false);
    expect(isNewerBuildAvailable(8, null)).toBe(false);
  });

  it('formats major versions rounded off and minor versions with points', () => {
    expect(formatCleanVersion('1.0.0')).toBe('1.0');
    expect(formatCleanVersion('2.0.0')).toBe('2.0');
    expect(formatCleanVersion('1.1.0')).toBe('1.1');
    expect(formatCleanVersion('1.2.3')).toBe('1.2.3');
    expect(formatAppVersionLabel('1.1.0', 11)).toBe('v1.1 (Build #11)');
    expect(formatAppVersionLabel('2.0.0', 'local')).toBe('v2.0');
  });
});
