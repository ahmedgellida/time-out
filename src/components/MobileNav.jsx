import { Plus } from 'lucide-react';
import { NAV } from './Sidebar';
import { useStore, useUI } from '../store/store';
import { cx } from './ui';

// Maquettes validées (01-Onglets) : Aujourd'hui · Idées · « + » · Objectifs · Bilan.
// Le « + » central ouvre le menu « Ajouter » depuis l'onglet actif.

function Tab({ view, label, icon: Icon, also }) {
  const { route, navigate } = useUI();
  const active = route.view === view || also?.includes(route.view);
  return (
    <button
      type="button"
      onClick={() => navigate(view)}
      className={cx('relative flex min-w-0 flex-col items-center gap-1 pb-2 pt-2.5 text-[11px]', active ? 'font-bold text-indigo-600 dark:text-indigo-400' : 'font-medium text-zinc-500')}
      aria-current={active ? 'page' : undefined}
    >
      {/* Trait au-dessus de l'onglet actif */}
      <span className={cx('absolute top-0 h-[3px] w-12 rounded-b-full', active ? 'bg-indigo-600 dark:bg-indigo-400' : 'bg-transparent')} aria-hidden="true" />
      <Icon className="h-6 w-6" strokeWidth={2} />
      <span className="keep-line max-w-full truncate">{label}</span>
    </button>
  );
}

/** Barre d'onglets du bas (téléphone), avec le bouton central « + ». */
export function BottomNav() {
  const { openModal } = useUI();
  const half = Math.ceil(NAV.length / 2);
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-white/95 backdrop-blur lg:hidden dark:border-zinc-800 dark:bg-zinc-900/95">
      <div className="mx-auto grid max-w-lg grid-cols-5 items-center">
        {NAV.slice(0, half).map((t) => (
          <Tab key={t.view} {...t} />
        ))}
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => openModal('add')}
            aria-label="Ajouter"
            title="Ajouter"
            className="flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 transition-transform hover:bg-indigo-500 active:scale-95"
          >
            <Plus className="h-7 w-7" strokeWidth={2.5} />
          </button>
        </div>
        {NAV.slice(half).map((t) => (
          <Tab key={t.view} {...t} />
        ))}
      </div>
    </nav>
  );
}

/** Ordinateur : un « + » flottant en bas à droite, qui ouvre le même menu « Ajouter ». */
export function Fab() {
  const { state } = useStore();
  const { openModal } = useUI();
  // Chronomètre actif : le « + » reste disponible, placé au-dessus du chronomètre (#85).
  const above = Boolean(state.activeTimer);
  return (
    <button
      type="button"
      onClick={() => openModal('add')}
      aria-label="Ajouter"
      title="Ajouter"
      className={cx(
        'fixed right-6 z-30 hidden h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 transition-transform hover:bg-indigo-500 active:scale-95 lg:flex',
        above ? 'bottom-[calc(1rem+env(safe-area-inset-bottom)+var(--timer-h,0px)+1rem)]' : 'bottom-6'
      )}
    >
      <Plus className="h-6 w-6" />
    </button>
  );
}
