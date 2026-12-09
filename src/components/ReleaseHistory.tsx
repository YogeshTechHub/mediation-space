import { useEffect, useId, useState } from 'react';
import { loadReleaseHistory, type ReleaseHistoryResult } from '../services/releaseHistory';

type State = { status: 'loading' } | { status: 'error'; message: string } | ({ status: 'ready' } & ReleaseHistoryResult);
const dateFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

export default function ReleaseHistory() {
  const headingId = useId();
  const selectId = useId();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [selectedTag, setSelectedTag] = useState<string>('');

  useEffect(() => {
    const controller = new AbortController();
    loadReleaseHistory(controller.signal).then(result => {
      if (!controller.signal.aborted) setState({ status: 'ready', ...result });
    }, (error: unknown) => {
      if (!controller.signal.aborted) setState({ status: 'error', message: error instanceof Error ? error.message : 'Could not load release history.' });
    });
    return () => controller.abort();
  }, [attempt]);

  function retry() {
    setState({ status: 'loading' });
    setAttempt(previous => previous + 1);
  }

  const activeRelease =
    state.status === 'ready' && state.releases.length > 0
      ? state.releases.find((r) => r.tag === selectedTag) ?? state.releases[0]
      : null;

  return (
    <section aria-labelledby={headingId} className="min-w-0 space-y-4 text-stone-800 dark:text-slate-100">
      <h2 id={headingId} className="text-lg font-semibold">Release history</h2>
      {state.status === 'loading' && <p role="status">Loading releases…</p>}
      {state.status === 'error' && <p role="alert">{state.message}</p>}
      {state.status === 'ready' && state.stale && <p role="status">Could not refresh releases. Showing the last saved history.</p>}
      {(state.status === 'error' || (state.status === 'ready' && state.stale)) && (
        <button type="button" onClick={retry} className="min-h-12 rounded-lg border border-current px-4 font-semibold active:opacity-75">Try again</button>
      )}
      {state.status === 'ready' && (state.releases.length === 0 ? <p>No stable releases yet.</p> : (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <label htmlFor={selectId} className="text-xs font-semibold text-stone-600 dark:text-slate-300">
              Select version
            </label>
            <select
              id={selectId}
              value={activeRelease?.tag ?? ''}
              onChange={(e) => setSelectedTag(e.target.value)}
              className="min-h-11 rounded-xl border border-stone-300 dark:border-slate-600 bg-white dark:bg-slate-800 px-3 py-2 text-sm font-semibold text-stone-800 dark:text-slate-100"
            >
              {state.releases.map((release) => (
                <option key={release.tag} value={release.tag}>
                  {release.tag} — {dateFormat.format(new Date(release.publishedAt))}
                </option>
              ))}
            </select>
          </div>

          {activeRelease && (
            <div className="min-w-0 space-y-2 rounded-xl border border-stone-300 bg-white p-4 dark:border-slate-600 dark:bg-slate-800">
              <h3 className="break-words font-semibold">{activeRelease.tag}</h3>
              <time dateTime={activeRelease.publishedAt} className="block text-sm text-stone-600 dark:text-slate-300">
                {dateFormat.format(new Date(activeRelease.publishedAt))}
              </time>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">
                {activeRelease.notes.trim() ? activeRelease.notes : 'No release notes provided.'}
              </p>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
