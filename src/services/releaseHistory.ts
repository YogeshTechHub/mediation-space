const endpoint = 'https://api.github.com/repos/YogeshTechHub/mediation-space/releases';
const cacheKey = 'mediation-space.release-history.v1';
export const RELEASE_HISTORY_TTL_MS = 60 * 60 * 1000;

export interface HistoryRelease {
  tag: string;
  publishedAt: string;
  notes: string;
}

export interface ReleaseHistoryResult {
  releases: HistoryRelease[];
  stale: boolean;
}

interface CacheEntry {
  savedAt: number;
  releases: HistoryRelease[];
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function validDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value));
}

function readCache(): CacheEntry | null {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(cacheKey) ?? 'null');
    if (record(value) && typeof value.savedAt === 'number' && Number.isFinite(value.savedAt) &&
        Array.isArray(value.releases) && value.releases.every(r => record(r) && typeof r.tag === 'string' &&
          r.tag.trim() && typeof r.notes === 'string' && validDate(r.publishedAt))) {
      return { savedAt: value.savedAt, releases: value.releases };
    }
  } catch { /* Storage is optional in restricted browser contexts. */ }
  return null;
}

function invalidResponse(): Error {
  return new Error('GitHub returned an invalid release history. Please try again later.');
}

async function fetchAll(signal?: AbortSignal): Promise<HistoryRelease[]> {
  const releases = new Map<string, HistoryRelease>();
  let page = 1;
  while (true) {
    let response: Response;
    try {
      response = await fetch(`${endpoint}?per_page=100&page=${page}`, {
        headers: { Accept: 'application/vnd.github+json' }, signal,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new Error('Could not reach GitHub. Check your connection and try again.');
    }
    if (!response.ok) {
      if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
        throw new Error('GitHub’s rate limit was reached. Please try again later.');
      }
      throw new Error(`Could not load releases from GitHub (HTTP ${response.status}). Please try again later.`);
    }
    const rows: unknown = await response.json().catch(() => { throw invalidResponse(); });
    if (!Array.isArray(rows)) throw invalidResponse();
    for (const row of rows) {
      if (!record(row) || typeof row.draft !== 'boolean' || typeof row.prerelease !== 'boolean') throw invalidResponse();
      if (row.draft || row.prerelease) continue;
      if (typeof row.tag_name !== 'string' || !row.tag_name.trim() || !validDate(row.published_at) ||
          !(typeof row.body === 'string' || row.body == null)) throw invalidResponse();
      releases.set(row.tag_name, { tag: row.tag_name, publishedAt: row.published_at, notes: row.body ?? '' });
    }
    const next = response.headers.get('link')?.match(/<([^>]+)>;\s*rel="next"/i);
    if (!next) break;
    // GitHub can return a numeric repository URL. Only take its page number;
    // keep every request on the configured repository endpoint.
    const nextPage = Number(new URL(next[1], endpoint).searchParams.get('page'));
    if (!Number.isSafeInteger(nextPage) || nextPage <= page) throw invalidResponse();
    page = nextPage;
  }
  return [...releases.values()].sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

export async function loadReleaseHistory(signal?: AbortSignal): Promise<ReleaseHistoryResult> {
  const cached = readCache();
  const age = cached ? Date.now() - cached.savedAt : Infinity;
  if (cached && age >= 0 && age < RELEASE_HISTORY_TTL_MS) return { releases: cached.releases, stale: false };
  try {
    const releases = await fetchAll(signal);
    try { localStorage.setItem(cacheKey, JSON.stringify({ savedAt: Date.now(), releases })); }
    catch { /* A full/unavailable cache must not hide a successful result. */ }
    return { releases, stale: false };
  } catch (error) {
    if (cached && !signal?.aborted) return { releases: cached.releases, stale: true };
    throw error;
  }
}
