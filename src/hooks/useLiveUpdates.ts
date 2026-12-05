import { useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { liveCatalog } from '../data/catalog';
import { shouldOfferShellRefresh } from '../services/liveCatalog';

const nativePagesBase = 'https://yogeshtechhub.github.io/mediation-space/';
const pollInterval = 15 * 60_000;

/** Only the explicit refresh action can reload, never a timer or a network callback. */
export function useLiveUpdates(hasPlayback: boolean) {
  const [webUpdateAvailable, setWebUpdateAvailable] = useState(false);
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    const native = Capacitor.isNativePlatform();
    const base = native ? nativePagesBase : new URL(import.meta.env.BASE_URL, document.baseURI).href;
    let mounted = true;
    let lastAttempt = -Infinity;
    const check = async () => {
      if (document.visibilityState === 'hidden' || Date.now() - lastAttempt < 60_000) return;
      lastAttempt = Date.now();
      const remote = await liveCatalog.check(base);
      if (mounted && remote) setWebUpdateAvailable(shouldOfferShellRefresh(import.meta.env.VITE_SHELL_BUILD_ID, remote, native));
    };
    const online = () => { lastAttempt = -Infinity; void check(); };
    void check();
    const timer = window.setInterval(check, pollInterval);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', online);
    return () => {
      mounted = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', online);
    };
  }, []);
  return {
    webUpdateAvailable,
    refreshWebApp() {
      if (!hasPlayback && webUpdateAvailable && !Capacitor.isNativePlatform()) window.location.reload();
    },
  };
}
