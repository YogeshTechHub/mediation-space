import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import ReleaseHistory from '../src/components/ReleaseHistory';

it('recovers from an uncached failure and renders the tag, date and notes as text', async () => {
  localStorage.clear();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const rawNotes = '<em>Improved playback</em>\nFixed a crash.';
  vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockResolvedValueOnce(new Response(JSON.stringify([
    { tag_name: 'v2.4', body: rawNotes, published_at: '2025-05-01T00:00:00Z', draft: false, prerelease: false },
  ]))));
  const host = document.createElement('div');
  const root = createRoot(host);
  try {
    await act(async () => root.render(createElement(ReleaseHistory)));
    expect(host.querySelector('[role="alert"]')?.textContent).toMatch(/connection/i);
    await act(async () => host.querySelector('button')!.click());
    expect(host.textContent).toContain('v2.4');
    expect(host.querySelector('time')?.dateTime).toBe('2025-05-01T00:00:00Z');
    expect(host.textContent).toContain(rawNotes);
    expect(host.querySelector('em')).toBeNull();
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
    localStorage.clear();
  }
});
