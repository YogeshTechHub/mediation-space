import type { AndroidUpdates } from '../hooks/useAndroidUpdates';
import ReleaseHistory from './ReleaseHistory';

const button = 'min-h-[48px] px-4 rounded-xl border border-stone-300 dark:border-slate-600 text-sm font-semibold disabled:opacity-60';
export function AppUpdates({ updates, playing, webUpdateAvailable, refreshWebApp }: {
  updates: AndroidUpdates; playing: boolean; webUpdateAvailable: boolean; refreshWebApp: () => void;
}) {
  const { stage, info, busy, android, error } = updates;
  const installable = ['ready', 'permissionRequired', 'installerOpened'].includes(stage.status);
  return <section id="app-updates" aria-labelledby="updates-heading" className="scroll-mt-6 rounded-3xl bg-white dark:bg-brand-twilight border border-stone-200 dark:border-slate-800 p-5 sm:p-6 space-y-3">
    <h3 id="updates-heading" className="font-bold">App updates</h3>
    {android ? <>
      <p className="text-sm">New versions download in the background. Install when you’re ready; Android will ask for confirmation and restart the app.</p>
      {info && <p className="text-xs">Installed: v{info.installedVersion} (build {info.installedBuild})</p>}
      <p role="status" className="text-sm font-medium">{stage.status === 'downloading' ? `Downloading ${stage.tag}…` : installable ? `${stage.tag} is ready to install.` : stage.status === 'failed' ? 'The update could not be prepared.' : info && !info.updateAvailable && !info.errorMessage && info.latestBuild ? 'You’re up to date.' : busy ? 'Checking for updates…' : ''}</p>
      {stage.status === 'downloading' && <progress className="w-full" aria-label="Update download" value={stage.totalBytes ? stage.downloadedBytes : undefined} max={stage.totalBytes || undefined} />}
      {stage.status === 'permissionRequired' && <p className="text-sm">Allow installs from Mediation Space in Android settings, then return and tap Install again.</p>}
      {installable && playing && <p className="text-sm">Pause playback before installing.</p>}
      {(error || stage.error) && <p role="alert" className="break-words text-sm">{stage.error || error}</p>}
      <div className="flex flex-wrap gap-2">
        {installable && <button className={button} disabled={busy || playing} onClick={() => void updates.install()}>Install update</button>}
        <button className={button} disabled={busy || stage.status === 'downloading'} onClick={() => void updates.check(true)}>{stage.status === 'failed' ? 'Retry update' : 'Check for updates'}</button>
      </div>
    </> : <>
      <p className="text-sm">{webUpdateAvailable ? 'A new web version is available.' : 'This web app checks for new versions automatically.'}</p>
      {webUpdateAvailable && <button className={button} disabled={playing} onClick={refreshWebApp}>{playing ? 'Close the player to refresh' : 'Refresh to update'}</button>}
    </>}
    <ReleaseHistory />
  </section>;
}
