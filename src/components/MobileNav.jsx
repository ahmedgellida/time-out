import { useState } from 'react';
import { CalendarPlus, ListPlus, Lock, Plus, Target } from 'lucide-react';
import { NAV } from './Sidebar';
import { useStore, useUI } from '../store/store';
import { todayISO } from '../lib/dates';
import { cx } from './ui';

// Mêmes destinations que la barre du haut (ordinateur) : barre d'onglets du bas, 3 à 5 destinations (Material 3, Apple HIG).
const TABS = NAV;

/** Barre d'onglets du bas (téléphone). */
export function BottomNav() {
  const { route, navigate } = useUI();
  return (
    <nav className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200 bg-white/95 backdrop-blur lg:hidden dark:border-zinc-800 dark:bg-zinc-900/95">
      <div className={cx('mx-auto grid max-w-lg', TABS.length === 2 ? 'grid-cols-2' : TABS.length === 3 ? 'grid-cols-3' : 'grid-cols-4')}>
        {TABS.map(({ view, label, icon: Icon, also }) => {
          const active = route.view === view || also?.includes(route.view);
          return (
            <button
              key={view}
              type="button"
              onClick={() => {
                navigate(view);
              }}
              className={cx('relative flex flex-col items-center gap-1 pb-2 pt-2.5 text-[11px]', active ? 'font-bold text-indigo-600 dark:text-indigo-400' : 'font-medium text-zinc-500')}
              aria-current={active ? 'page' : undefined}
            >
              {/* Charte : trait mauve au-dessus de l'onglet actif */}
              <span className={cx('absolute top-0 h-[3px] w-12 rounded-b-full', active ? 'bg-indigo-600 dark:bg-indigo-400' : 'bg-transparent')} aria-hidden="true" />
              <Icon className="h-6 w-6" strokeWidth={2} />
              {label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/**
 * Boutons « + » flottants.
 * Ordinateur : empilés en bas à droite — le principal (tâche ; objectif sur la page Objectifs,
 * événement sur la page Événements) et, au-dessus, « Nouvel événement », « Nouvel objectif » et « Activité obligatoire ».
 * Téléphone : un seul « + » qui ouvre un petit menu (choix écrits en clair), pour ne pas cacher le contenu.
 */
export function Fab() {
  const { state } = useStore();
  const { route, openModal } = useUI();
  const [open, setOpen] = useState(false);
  // Chronomètre actif : le « + » reste disponible, placé au-dessus du chronomètre (#85).
  const above = Boolean(state.activeTimer);
  const add = () => {
    if (route.view === 'goals') return openModal('goal');
    if (route.view === 'habits') return openModal('habit');
    openModal('task', { defaults: route.view === 'today' ? { date: todayISO() } : route.view === 'goal' ? { goalId: route.goalId } : {} });
  };
  const label = route.view === 'goals' ? 'Nouvel objectif' : route.view === 'habits' ? 'Nouvel événement' : 'Nouvelle tâche';
  const extras = [
    route.view !== 'habits' && { key: 'habit', label: 'Nouvel événement', icon: CalendarPlus },
    route.view !== 'goals' && { key: 'goal', label: 'Nouvel objectif', icon: Target },
    { key: 'commitment', label: 'Activité obligatoire', icon: Lock }, // #97
  ].filter(Boolean);
  const btn =
    'pointer-events-auto flex h-14 w-14 items-center justify-center rounded-full bg-indigo-600 text-white shadow-lg shadow-indigo-600/30 transition-transform hover:bg-indigo-500 active:scale-95';
  const menu = [{ key: 'main', label, icon: ListPlus, run: add }, ...extras.map((e) => ({ ...e, run: () => openModal(e.key) }))];
  const pick = (run) => {
    setOpen(false);
    run();
  };
  return (
    <>
      {/* Téléphone */}
      {open && <button type="button" aria-label="Fermer le menu" onClick={() => setOpen(false)} className="fixed inset-0 z-30 bg-zinc-900/30 backdrop-blur-[1px] lg:hidden" />}
      <div className={cx('fixed right-4 z-30 flex flex-col items-end gap-3 lg:hidden', above ? 'bottom-[calc(4.75rem+env(safe-area-inset-bottom)+var(--timer-h,0px)+0.75rem)]' : 'bottom-[calc(4.75rem+env(safe-area-inset-bottom))]')}>
        {open &&
          menu.map(({ key, label: l, icon: Icon, run }) => (
            <button
              key={key}
              type="button"
              onClick={() => pick(run)}
              className="flex items-center gap-2 rounded-full bg-white py-2.5 pl-4 pr-3 text-sm font-medium text-zinc-800 shadow-lg ring-1 ring-zinc-200 active:scale-95 dark:bg-zinc-800 dark:text-zinc-100 dark:ring-zinc-700"
            >
              {l}
              <Icon className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
            </button>
          ))}
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? 'Fermer' : 'Ajouter'}
          aria-expanded={open}
          className={cx(btn, 'h-12 w-12')}
        >
          <Plus className={cx('h-6 w-6 transition-transform', open && 'rotate-45')} />
        </button>
      </div>
      {/* Ordinateur */}
      <div className={cx('pointer-events-none fixed right-6 z-30 hidden flex-col-reverse gap-4 lg:flex', above ? 'bottom-[calc(1rem+env(safe-area-inset-bottom)+var(--timer-h,0px)+1rem)]' : 'bottom-6')}>
        <button type="button" onClick={add} aria-label={label} title={label} className={btn}>
          <Plus className="h-6 w-6" />
        </button>
        {extras.map(({ key, label: l, icon: Icon }) => (
          <button key={key} type="button" onClick={() => openModal(key)} aria-label={l} title={l} className={btn}>
            <span className="relative">
              <Icon className="h-6 w-6" />
              {(key === 'goal' || key === 'commitment') && <Plus className="absolute -right-2 -top-2 h-3.5 w-3.5 rounded-full bg-indigo-600 stroke-[3]" />}
            </span>
          </button>
        ))}
      </div>
    </>
  );
}
