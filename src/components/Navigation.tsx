import { CloudRain, Compass, Flower2, Moon, Sun, User } from 'lucide-react';
import { getBundledAppVersion } from '../services/appUpdater';

export type NavTab =
  | 'today'
  | 'meditate'
  | 'vethathiri'
  | 'sleep'
  | 'ambient'
  | 'profile';

interface NavigationProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  nightMode: boolean;
  offlineCount: number;
}

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  mobileLabel: string;
  icon: typeof Sun;
}> = [
  { id: 'today', label: 'Today', mobileLabel: 'Today', icon: Sun },
  { id: 'meditate', label: 'Meditate', mobileLabel: 'Meditate', icon: Compass },
  {
    id: 'vethathiri',
    label: 'Vethathiri',
    mobileLabel: 'Vethathiri',
    icon: Flower2,
  },
  { id: 'sleep', label: 'Sleep', mobileLabel: 'Sleep', icon: Moon },
  { id: 'ambient', label: 'Ambient', mobileLabel: 'Ambient', icon: CloudRain },
  { id: 'profile', label: 'Profile', mobileLabel: 'Profile', icon: User },
];

export function Navigation({
  activeTab,
  onSelectTab,
  nightMode,
  offlineCount,
}: NavigationProps) {
  return (
    <>
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex md:flex-col md:w-64 md:fixed md:inset-y-0 md:left-0 z-30 border-r transition-colors duration-300 ${
          nightMode
            ? 'bg-[#0F172A] border-slate-800 text-slate-100'
            : 'bg-white/90 dark:bg-brand-dusk/95 border-stone-200/80 dark:border-slate-800 text-brand-slate dark:text-slate-100 backdrop-blur-md'
        }`}
      >
        <div className="px-6 py-6 flex items-center gap-3">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-brand-orange to-brand-amber flex items-center justify-center shadow-sm">
            <Sun className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="font-bold text-base tracking-tight">Mediation Space</h1>
            <p
              className={`text-xs ${
                nightMode ? 'text-slate-400' : 'text-stone-500 dark:text-slate-400'
              }`}
            >
              Zero-paywall mindfulness
            </p>
          </div>
        </div>

        <nav className="flex-1 px-3 space-y-1.5" aria-label="Main navigation">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            const isVethathiri = id === 'vethathiri';
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium text-left transition-all ${
                  isActive
                    ? nightMode
                      ? 'bg-indigo-500/20 text-indigo-200'
                      : isVethathiri
                        ? 'bg-amber-500/15 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
                        : 'bg-brand-orange/12 text-brand-orange dark:bg-brand-orange/20 dark:text-brand-amber'
                    : nightMode
                      ? 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                      : 'text-stone-600 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-slate-800/60'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className="leading-snug">{label}</span>
              </button>
            );
          })}
        </nav>

        <div
          className={`m-4 p-4 rounded-2xl border text-xs ${
            nightMode
              ? 'bg-slate-900/80 border-slate-800 text-slate-400'
              : 'bg-brand-sand/80 dark:bg-slate-900/60 border-stone-200/70 dark:border-slate-800 text-stone-600 dark:text-slate-400'
          }`}
        >
          <p className="font-semibold mb-1 text-current">Offline Library</p>
          <p>
            {offlineCount === 0
              ? 'No tracks cached yet. Tap any download icon to listen offline.'
              : `${offlineCount} ${offlineCount === 1 ? 'track' : 'tracks'} ready offline.`}
          </p>
          <p className="mt-2 pt-2 border-t border-current/10 text-[11px] opacity-75">
            Version v{getBundledAppVersion().version}
          </p>
        </div>
      </aside>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className={`md:hidden fixed bottom-0 inset-x-0 z-30 border-t pb-safe transition-colors duration-300 ${
          nightMode
            ? 'bg-[#0F172A]/95 border-slate-800 text-slate-200 backdrop-blur-lg'
            : 'bg-white/95 dark:bg-brand-dusk/95 border-stone-200/80 dark:border-slate-800 text-brand-slate dark:text-slate-200 backdrop-blur-lg'
        }`}
        aria-label="Mobile navigation"
      >
        <div className="grid grid-cols-6 h-16 max-w-lg mx-auto">
          {NAV_ITEMS.map(({ id, mobileLabel, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`flex flex-col items-center justify-center gap-1 px-0.5 text-[10px] font-medium transition-colors ${
                  isActive
                    ? nightMode
                      ? 'text-indigo-300'
                      : 'text-brand-orange dark:text-brand-amber'
                    : nightMode
                      ? 'text-slate-400'
                      : 'text-stone-500 dark:text-slate-400'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon className={`w-5 h-5 ${isActive ? 'stroke-[2.25]' : 'stroke-[1.75]'}`} />
                <span className="truncate max-w-full leading-tight">{mobileLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
