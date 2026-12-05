import { useEffect, useId, useState } from 'react';
import { loadReleaseHistory, type ReleaseHistoryResult } from '../services/releaseHistory';

type State = { status: 'loading' } | { status: 'error'; message: string } | ({ status: 'ready' } & ReleaseHistoryResult);
const dateFormat = new Intl.DateTimeFormat(undefined, { year: 'numeric', month: 'long', day: 'numeric' });

export default function ReleaseHistory() {
  const headingId = useId();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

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
        <ol className="space-y-3">
          {state.releases.map(release => (
            <li key={release.tag} className="min-w-0 space-y-2 rounded-xl border border-stone-300 bg-white p-4 dark:border-slate-600 dark:bg-slate-800">
              <h3 className="break-words font-semibold">{release.tag}</h3>
              <time dateTime={release.publishedAt} className="block text-sm text-stone-600 dark:text-slate-300">{dateFormat.format(new Date(release.publishedAt))}</time>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{release.notes.trim() ? release.notes : 'No release notes provided.'}</p>
            </li>
          ))}
        </ol>
      ))}
    </section>
  );
}
