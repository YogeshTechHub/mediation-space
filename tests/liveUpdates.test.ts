// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { catalog as bundled } from '../src/data/catalog';
import { createLiveCatalog, isCatalogData, shouldOfferShellRefresh } from '../src/services/liveCatalog';

const bundleRevision = 'a'.repeat(64);
const revision = 'b'.repeat(64);
const changed = () => ({ ...bundled, musicMetadata: { enabled: true, description: 'New collection', supportedFormats: ['mp3'] } });
const meta = (catalogRevision = revision) => ({ schema: 1, buildId: 'next', catalogRevision });
function setup() {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  const fetcher = vi.fn<typeof fetch>();
  const init = () => createLiveCatalog(bundled, bundleRevision);
  const service = init();
  const check = () => service.check('https://example.org/mediation-space/', fetcher);
  const response = (value: unknown) => new Response(JSON.stringify(value));
  return { store, init, service, fetcher, check, response };
}
afterEach(() => vi.unstubAllGlobals());

it('validates sections, ids, color values and optional playback metadata', () => {
  expect(isCatalogData(bundled)).toBe(true);
  const invalid = (mutate: (c: typeof bundled) => void) => { const c = structuredClone(bundled); mutate(c); expect(isCatalogData(c)).toBe(false); };
  invalid(c => { c.sections.sleep[0].section = 'music'; });
  invalid(c => { c.sections.sleep[0].colorPalette.accent = 'url(https://example.org)'; });
  invalid(c => { c.sections.sleep[0].tracks[0].id = '__proto__'; });
  invalid(c => { Object.assign(c.sections.sleep[0].tracks[0], { preferredDays: [null] }); });
});
it('shares concurrent checks, activates once, and restores one last-known-good cache offline', async () => {
  const { store, init, service, fetcher, check, response } = setup();
  fetcher.mockResolvedValueOnce(response(meta())).mockResolvedValueOnce(response(changed()));
  const updates = vi.fn(); service.subscribe(updates);
  expect(await Promise.all([check(), check()])).toEqual(['next', 'next']);
  expect(fetcher.mock.calls.map(([url]) => String(url))).toEqual(['https://example.org/mediation-space/live.json', `https://example.org/mediation-space/catalog-${revision}.json`]);
  expect(updates).toHaveBeenCalledTimes(1);
  expect(store.size).toBe(1);
  const offline = init();
  await offline.check('https://example.org/', vi.fn().mockRejectedValue(Error('offline')));
  expect(offline.getSnapshot().musicMetadata?.description).toBe('New collection');
  fetcher.mockResolvedValueOnce(response(meta('c'.repeat(64)))).mockResolvedValueOnce(response({ sections: null }));
  await check();
  expect(init().getSnapshot()).toEqual(changed());
  fetcher.mockResolvedValueOnce(response(meta(bundleRevision)));
  await check(); expect(store.size).toBe(0); expect(service.getSnapshot()).toBe(bundled);
});
it('ignores invalid metadata, corrupt cache and matching bundled catalogs', async () => {
  const { store, init, service, fetcher, check, response } = setup();
  fetcher.mockResolvedValueOnce(response(meta('../unexpected'))); expect(await check()).toBeNull();
  fetcher.mockResolvedValueOnce(response(meta(bundleRevision))); expect(await check()).toBe('next');
  expect(service.getSnapshot()).toBe(bundled); expect(store.size).toBe(0);
  fetcher.mockResolvedValueOnce(response(meta())).mockResolvedValueOnce(response(changed())); await check();
  for (const k of store.keys()) store.set(k, '{'); expect(init().getSnapshot()).toBe(bundled);
});
it('offers a known new web build even if its catalog temporarily fails to download', async () => {
  const { service, fetcher, check, response } = setup();
  fetcher.mockResolvedValueOnce(response(meta())).mockResolvedValueOnce(new Response(null, { status: 404 }));
  expect(await check()).toBe('next');
  expect(service.getSnapshot()).toBe(bundled);
});
it('never offers a shell reload in native apps or for the current build', () => {
  expect(shouldOfferShellRefresh('old','next',false)).toBe(true);
  expect(shouldOfferShellRefresh('old','next',true)).toBe(false);
  expect(shouldOfferShellRefresh('old','old',false)).toBe(false);
  expect(shouldOfferShellRefresh('old',null,false)).toBe(false);
});
