import { describe, expect, it } from 'vitest';
import {
  formatAppVersionLabel,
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

  it('formats version and build labels cleanly', () => {
    expect(formatAppVersionLabel('1.0.10', 10)).toBe('v1.0.10 (Build #10)');
    expect(formatAppVersionLabel('1.0.0', 'local')).toBe('v1.0.0');
  });
});
