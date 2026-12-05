import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { loadReleaseHistory, RELEASE_HISTORY_TTL_MS } from '../src/services/releaseHistory';

const stable = { tag_name: 'v1', body: 'Line one\nLine two', published_at: '2025-05-01T12:00:00Z', draft: false, prerelease: false };
const page = (rows: unknown[], link?: string) => new Response(JSON.stringify(rows), { headers: link ? { Link: link } : {} });
const api = 'https://api.github.com/repos/YogeshTechHub/mediation-space/releases';
const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal('fetch', fetchMock.mockReset());
});
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('continues through a page containing only unstable releases and keeps every stable tag, notes and publication date', async () => {
  fetchMock.mockResolvedValueOnce(page([{ ...stable, draft: true }, { ...stable, prerelease: true }], `<${api}?page=2>; rel="next"`))
    .mockResolvedValueOnce(page([stable, { ...stable, tag_name: 'v2', body: null, published_at: '2025-06-01T00:00:00Z' }]));
  const result = await loadReleaseHistory();
  expect(String(fetchMock.mock.calls[0][0])).toMatch(/^https:\/\/api.github.com\/repos\/YogeshTechHub\/mediation-space\/releases\?/);
  expect(result.releases).toEqual([
    { tag: 'v2', notes: '', publishedAt: '2025-06-01T00:00:00Z' },
    { tag: 'v1', notes: stable.body, publishedAt: stable.published_at },
  ]);
});

it('serves fresh cache without fetching, falls back after a failed second page, then refreshes when online', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  const now = Date.now();
  fetchMock.mockResolvedValueOnce(page([stable]));
  const initial = await loadReleaseHistory();
  vi.setSystemTime(now + RELEASE_HISTORY_TTL_MS - 1);
  expect((await loadReleaseHistory()).releases).toEqual(initial.releases);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  vi.setSystemTime(now + RELEASE_HISTORY_TTL_MS);
  fetchMock.mockResolvedValueOnce(page([], `<${api}?page=2>; rel="next"`)).mockRejectedValueOnce(new TypeError('Failed to fetch'));
  expect(await loadReleaseHistory()).toMatchObject({ releases: initial.releases, stale: true });
  fetchMock.mockResolvedValueOnce(page([]));
  expect(await loadReleaseHistory()).toMatchObject({ releases: [], stale: false });
});

it('reports rate limits and rejects malformed responses without caching an empty history', async () => {
  fetchMock.mockResolvedValueOnce(new Response('', { status: 429 })).mockResolvedValueOnce(page([{}])).mockResolvedValueOnce(page([]));
  await expect(loadReleaseHistory()).rejects.toThrow(/rate limit/i);
  await expect(loadReleaseHistory()).rejects.toThrow(/invalid/i);
  expect(await loadReleaseHistory()).toMatchObject({ releases: [] });
});
