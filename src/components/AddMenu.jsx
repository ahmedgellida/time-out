import { useEffect } from 'react';
import { Briefcase, CalendarDays, ChevronRight, Flag, Lightbulb, Mountain, SquareCheckBig, X } from 'lucide-react';
import { useUI } from '../store/store';
import { todayISO } from '../lib/dates';

/**
 * Menu « Ajouter » du bouton central : Tâche, Rendez-vous, Activité obligatoire, Idée, Objectif, Palier de vie.
 * Les valeurs par défaut dépendent de l'onglet actif (date du jour, objectif ou idée ouverts).
 */
export default function AddMenu({ onClose }) {
  const { route, openModal } = useUI();
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const goalId = route.view === 'goal' ? route.goalId : null;
  const items = [
    {
      key: 'task',
      icon: SquareCheckBig,
      label: 'Tâche',
      sub: 'Une action, avec ou sans date',
      run: () => openModal('task', { defaults: route.view === 'today' ? { date: todayISO() } : goalId ? { goalId } : {} }),
    },
    { key: 'rdv', icon: CalendarDays, label: 'Rendez-vous', sub: 'Un créneau à réserver', run: () => openModal('habit', { defaults: { frequency: 'once', ...(goalId ? { goalId } : {}) } }) },
    { key: 'commitment', icon: Briefcase, label: 'Activité obligatoire', sub: 'Travail, cours… chaque semaine', run: () => openModal('commitment') },
    { key: 'idea', icon: Lightbulb, label: 'Idée', sub: 'Une piste à explorer', run: () => openModal('idea', { defaults: goalId ? { goalId } : {} }) },
    { key: 'goal', icon: Flag, label: 'Objectif', sub: 'Un résultat à atteindre cette année', run: () => openModal('goal') },
    { key: 'stage', icon: Mountain, label: 'Palier de vie', sub: 'Une étape sans date imposée', run: () => openModal('stage') },
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button type="button" aria-label="Fermer le menu" className="absolute inset-0 bg-zinc-950/40 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="add-menu-title" className="safe-bottom relative w-full max-w-md rounded-t-[28px] bg-white px-6 pb-6 pt-3 shadow-2xl sm:rounded-[28px] dark:bg-zinc-900">
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-zinc-200 dark:bg-zinc-700 sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between">
          <h2 id="add-menu-title" className="text-[28px] font-bold">
            Ajouter
          </h2>
          <button type="button" onClick={onClose} aria-label="Fermer" className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
            <X className="h-5 w-5" />
          </button>
        </div>
        <ul className="mt-2">
          {items.map(({ key, icon: Icon, label, sub, run }) => (
            <li key={key}>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  run();
                }}
                className="flex w-full items-center gap-4 py-3 text-left"
              >
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                  <Icon className="h-6 w-6" />
                </span>
                <span className="flex min-w-0 flex-1 items-center border-b border-zinc-100 pb-3 pt-1 dark:border-zinc-800">
                  <span className="min-w-0 flex-1">
                    <span className="block text-[17px] font-bold">{label}</span>
                    <span className="block text-sm text-zinc-500">{sub}</span>
                  </span>
                  <ChevronRight className="h-5 w-5 text-indigo-500" />
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
