import { useEffect, useState } from 'react';
import AlertsIndicator from './AlertsIndicator';
import { CalendarDays, Cloud, CloudOff, Flag, Lightbulb, PieChart, RefreshCw, Moon, Settings, Sun } from 'lucide-react';
import LogoMark from './Logo';
import { useStore, useUI } from '../store/store';
import { cx } from './ui';
import { useSyncStatus } from './SyncSection';
import { AccountChip } from './Account';

export const NAV = [
  // Maquettes validées (01-Onglets) : Aujourd'hui · Idées · « + » · Objectifs · Bilan.
  { view: 'today', label: 'Aujourd’hui', icon: CalendarDays, also: ['calendar', 'tasks'] },
  { view: 'ideas', label: 'Idées', icon: Lightbulb, also: ['idea', 'refine'] },
  // Planning : fusionné dans Aujourd'hui (#60).
  // Événements : retirés du menu (bouton « + » flottant « Nouvel événement », lien « Mes événements » sur Aujourd'hui).
  { view: 'goals', label: 'Objectifs', icon: Flag, also: ['goal', 'goalsYear', 'goalsAll', 'stage'] },
  { view: 'capacity', label: 'Bilan', icon: PieChart }, // anciennement « Solde-time »
  // Vue d'ensemble, Plan long terme et Revue hebdo : retirés du menu (liens en bas de la page Aujourd'hui).
  // Statistiques : retirées du menu (indicateurs du mois dans Bilan).
];

/** En ligne ? (suit les évènements online / offline du navigateur). */
export function useOnline() {
  const [on, setOn] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine !== false));
  useEffect(() => {
    const up = () => setOn(true);
    const down = () => setOn(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return on;
}

function SyncIndicator({ onClick }) {
  const st = useSyncStatus();
  const online = useOnline();
  if (!online) {
    return (
      <button
        type="button"
        title="Hors ligne : les modifications restent sur cet appareil et seront synchronisées au retour du réseau"
        onClick={onClick}
        className="flex items-center gap-1 rounded-md p-2 text-amber-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
      >
        <CloudOff className="h-4 w-4" />
        <span className="text-[11px] font-medium">Hors ligne</span>
      </button>
    );
  }
  if (st.state === 'off') {
    return (
      <button type="button" title="Non synchronisé : cliquez pour activer la synchronisation" onClick={onClick} className="rounded-md p-2 text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800">
        <CloudOff className="h-4 w-4" />
      </button>
    );
  }
  const Icon = st.state === 'error' ? CloudOff : st.state === 'syncing' ? RefreshCw : Cloud;
  const title =
    st.state === 'error' ? `Synchronisation : ${st.error}` : st.state === 'syncing' ? 'Synchronisation…' : 'Synchronisé avec vos autres appareils';
  return (
    <button
      type="button"
      title={title}
      onClick={onClick}
      className={cx(
        'rounded-md p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800',
        st.state === 'error' ? 'text-red-500' : st.state === 'syncing' ? 'text-indigo-500' : 'text-emerald-500'
      )}
    >
      <Icon className={cx('h-4 w-4', st.state === 'syncing' && 'animate-spin')} />
    </button>
  );
}

/**
 * Barre de navigation horizontale en haut (ordinateur et tablette, ≥ 1024 px) : logo, destinations principales,
 * puis compte, synchronisation, thème et paramètres à droite. Sur téléphone, les mêmes destinations sont
 * dans la barre d'onglets du bas (MobileNav) : usage courant des applications (Material 3, Apple HIG).
 */
export default function TopNav() {
  const { state, actions } = useStore();
  const { route, navigate, openModal } = useUI();
  return (
    <header className="safe-top sticky top-0 z-30 hidden border-b border-zinc-200 bg-white/90 backdrop-blur lg:block dark:border-zinc-800 dark:bg-zinc-900/90">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-8">
        <button type="button" onClick={() => navigate('today')} className="flex shrink-0 items-center gap-2.5" title="Time-out — Plan">
          <LogoMark size="h-8 w-8" glyph="h-[18px] w-[18px]" />
          <span className="font-display text-[17px] font-bold tracking-tight text-indigo-600 dark:text-white">Time-out</span>
        </button>
        <nav className="flex items-center gap-1" aria-label="Navigation principale">
          {NAV.map(({ view, label, icon: Icon, also }) => {
            const active = route.view === view || also?.includes(route.view);
            return (
              <button
                key={view}
                type="button"
                onClick={() => navigate(view)}
                aria-current={active ? 'page' : undefined}
                className={cx(
                  'flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
                  active
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/25'
                    : 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100'
                )}
              >
                <Icon className="h-4 w-4" />
                {label}
              </button>
            );
          })}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={actions.toggleTheme}
            title={state.theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
            aria-label={state.theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
            className="rounded-md p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            {state.theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <AlertsIndicator />
          <SyncIndicator onClick={() => openModal('settings', { section: 'sync' })} />
          <button
            type="button"
            title="Paramètres"
            aria-label="Paramètres"
            onClick={() => openModal('settings')}
            className="rounded-md p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            <Settings className="h-4 w-4" />
          </button>
          <AccountChip className="ml-1" />
        </div>
      </div>
    </header>
  );
}

/** Indicateur de synchronisation, réutilisé dans l'en-tête du téléphone. */
export { SyncIndicator };
