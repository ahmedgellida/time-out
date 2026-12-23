import { useStore } from '../store/store';
import { proposedStarts, slotConflict, clockOf } from '../lib/today';
import { cx } from './ui';

/**
 * Heures proposées pour placer une tâche : uniquement des créneaux libres (hors activités obligatoires,
 * temps réservés et autres tâches planifiées). Si l'heure choisie tombe sur un créneau occupé, on le dit.
 */
export default function FreeTimes({ date, minutes, value, excludeId = null, onPick, className }) {
  const { state } = useStore();
  if (!date) return null;
  const starts = proposedStarts(state, date, minutes, excludeId);
  const conflict = value ? slotConflict(state, date, value, minutes, excludeId) : null;
  return (
    <div className={cx('space-y-2', className)}>
      <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
        {starts.length ? 'Heures libres proposées' : 'Aucun créneau libre assez long ce jour-là'}
      </p>
      {starts.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {starts.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onPick(s)}
              className={cx(
                'rounded-md px-2 py-1 text-xs tabular-nums ring-1 ring-inset transition',
                value === s
                  ? 'bg-indigo-600 text-white ring-indigo-600'
                  : 'text-zinc-600 ring-zinc-200 hover:bg-zinc-50 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800'
              )}
            >
              {clockOf(s)}
            </button>
          ))}
        </div>
      )}
      {conflict && (
        <p role="status" className="rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
          ⚠ Ce créneau n’est pas libre : il chevauche {conflict}.{starts.length ? ' Choisissez plutôt une heure libre proposée.' : ''}
        </p>
      )}
    </div>
  );
}
