import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { checkForAndroidUpdate, type UpdateCheckResult } from '../services/appUpdater';
import { AppUpdate, idleStage, shouldStageRelease } from '../services/updateFlow';

export function useAndroidUpdates() {
  const android = Capacitor.getPlatform() === 'android';
  const [info, setInfo] = useState<UpdateCheckResult | null>(null);
  const [stage, setStage] = useState(idleStage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const sequence = useRef(0);
  const run = useCallback(async (action: () => Promise<void>) => {
    if (!android || lock.current) return;
    lock.current = true;
    sequence.current++;
    setBusy(true); setError(null);
    try { await action(); }
    catch (e) { setError(e instanceof Error ? e.message : 'Update unavailable. Check your connection and retry.'); }
    finally { lock.current = false; setBusy(false); }
  }, [android]);
  const check = useCallback((manual = false) => run(async () => {
    // Restore a verified installer before trying the network, including offline launches.
    const current = await AppUpdate.getState();
    setStage(current);
    const result = await checkForAndroidUpdate({ force: manual });
    setInfo(result);
    if (result.errorMessage) setError(result.errorMessage);
    if (result.updateAvailable && result.latestTag && shouldStageRelease(result.latestTag, result.installedBuild, current.status, current.tag, manual)) {
      setStage(await AppUpdate.startDownload({ tag: result.latestTag }));
    }
  }), [run]);
  const install = useCallback(() => run(async () => { setStage(await AppUpdate.install()); }), [run]);
  useEffect(() => {
    if (!android) return;
    const refresh = () => { if (!document.hidden) void check(); };
    refresh();
    const timer = window.setInterval(refresh, 30 * 60_000);
    window.addEventListener('online', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => { clearInterval(timer); window.removeEventListener('online', refresh); document.removeEventListener('visibilitychange', refresh); };
  }, [android, check]);
  useEffect(() => {
    if (stage.status !== 'downloading') return;
    let alive = true;
    let polling = false;
    const timer = window.setInterval(async () => {
      if (document.hidden || lock.current || polling) return;
      const id = sequence.current;
      polling = true;
      try { const next = await AppUpdate.getState(); if (alive && id === sequence.current) setStage(next); }
      catch { if (alive) setError('Cannot read download progress. Check for updates to retry.'); }
      finally { polling = false; }
    }, 1250);
    return () => { alive = false; clearInterval(timer); };
  }, [stage.status]);
  return { android, info, stage, busy, error, check, install };
}
export type AndroidUpdates = ReturnType<typeof useAndroidUpdates>;
