// @vitest-environment node
import { createElement, act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { expect, it, vi } from 'vitest';
import { useLiveUpdates } from '../src/hooks/useLiveUpdates';
import { liveCatalog } from '../src/data/catalog';

it('checks in the background without reloading and blocks explicit refresh until playback is closed', async () => {
  const dom = new JSDOM('<main></main>', { url: 'https://example.org/mediation-space/', pretendToBeVisual: true });
  const reload = vi.fn();
  const fakeWindow = new Proxy(dom.window, { get: (target, prop) => prop === 'location' ? { reload } : Reflect.get(target, prop) });
  vi.stubGlobal('window', fakeWindow);
  vi.stubGlobal('document', dom.window.document);
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubEnv('PROD', true);
  const check = vi.spyOn(liveCatalog, 'check').mockResolvedValue('new-build');
  const root = createRoot(document.querySelector('main')!);
  let result: ReturnType<typeof useLiveUpdates> | undefined;
  function Probe({ playing }: { playing: boolean }) { result = useLiveUpdates(playing); return null; }
  try {
    await act(async () => { root.render(createElement(Probe, { playing: true })); });
    expect(check).toHaveBeenCalled();
    expect(result?.webUpdateAvailable).toBe(true);
    expect(reload).not.toHaveBeenCalled();
    result!.refreshWebApp(); expect(reload).not.toHaveBeenCalled();
    await act(async () => { root.render(createElement(Probe, { playing: false })); });
    expect(reload).not.toHaveBeenCalled();
    result!.refreshWebApp(); expect(reload).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    check.mockRestore(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); dom.window.close();
  }
});
