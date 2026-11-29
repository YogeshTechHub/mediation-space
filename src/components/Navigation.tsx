import { Compass, Moon, Music, Sun, User } from 'lucide-react';

export type NavTab = 'today' | 'meditate' | 'sleep' | 'music' | 'profile';

interface NavigationProps {
  activeTab: NavTab;
  onSelectTab: (tab: NavTab) => void;
  nightMode: boolean;
  offlineCount: number;
}

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Sun }> = [
  { id: 'today', label: 'Today', icon: Sun },
  { id: 'meditate', label: 'Meditate', icon: Compass },
  { id: 'sleep', label: 'Sleep', icon: Moon },
  { id: 'music', label: 'Music', icon: Music },
  { id: 'profile', label: 'Profile', icon: User },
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
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition-all ${
                  isActive
                    ? nightMode
                      ? 'bg-indigo-500/20 text-indigo-200'
                      : 'bg-brand-orange/12 text-brand-orange dark:bg-brand-orange/20 dark:text-brand-amber'
                    : nightMode
                      ? 'text-slate-400 hover:bg-slate-800/70 hover:text-slate-200'
                      : 'text-stone-600 dark:text-slate-400 hover:bg-stone-100 dark:hover:bg-slate-800/60'
                }`}
                aria-current={isActive ? 'page' : undefined}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span>{label}</span>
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
        <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const isActive = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onSelectTab(id)}
                className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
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
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
