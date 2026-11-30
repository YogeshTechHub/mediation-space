import { useCallback, useEffect, useState } from 'react';
import { App as CapacitorApp } from '@capacitor/app';
import type { TodayTimeGroup } from '../types/catalog';
import { getTimeWindow } from '../services/syncStore';

export interface UseTimeWindowResult {
  timeWindow: TodayTimeGroup;
  now: Date;
}

/**
 * Returns the next local 05:00 or 21:00 boundary strictly after `now`.
 */
export function getNextTimeWindowBoundary(now: Date): Date {
  const today05 = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    5,
    0,
    0,
    0,
  );
  if (now.getTime() < today05.getTime()) {
    return today05;
  }

  const today21 = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    21,
    0,
    0,
    0,
  );
  if (now.getTime() < today21.getTime()) {
    return today21;
  }

  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    5,
    0,
    0,
    0,
  );
}

/**
 * Tracks the active local time window ('day' 05:00–20:59, 'night' 21:00–04:59),
 * scheduling an exact timeout for the next boundary and refreshing when the app
 * or browser tab returns to the foreground.
 */
export function useTimeWindow(): UseTimeWindowResult {
  const [state, setState] = useState<UseTimeWindowResult>(() => {
    const initialNow = new Date();
    return {
      timeWindow: getTimeWindow(initialNow),
      now: initialNow,
    };
  });

  const refresh = useCallback(() => {
    const current = new Date();
    setState({
      timeWindow: getTimeWindow(current),
      now: current,
    });
  }, []);

  useEffect(() => {
    const nextBoundary = getNextTimeWindowBoundary(state.now);
    const delayMs = Math.max(1, nextBoundary.getTime() - Date.now());
    const timeoutId = window.setTimeout(refresh, delayMs);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [state.now, refresh]);

  useEffect(() => {
    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        refresh();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }

    let cancelled = false;
    let removeAppListener: (() => Promise<void>) | undefined;

    if (typeof CapacitorApp?.addListener === 'function') {
      try {
        const listenerPromise = CapacitorApp.addListener(
          'appStateChange',
          ({ isActive }) => {
            if (isActive) {
              refresh();
            }
          },
        );
        void Promise.resolve(listenerPromise)
          .then((handle) => {
            if (cancelled) {
              void handle.remove();
            } else {
              removeAppListener = () => handle.remove();
            }
          })
          .catch(() => {
            // Ignore when Capacitor App plugin is unavailable
          });
      } catch {
        // Ignore when Capacitor App plugin is unavailable
      }
    }

    return () => {
      cancelled = true;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (removeAppListener) {
        void removeAppListener().catch(() => {});
      }
    };
  }, [refresh]);

  return state;
}
