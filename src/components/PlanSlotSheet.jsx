import { useEffect, useMemo, useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { clock, dur, slotLabel, tasksForSlot } from '../lib/today';
import { minToTime } from '../lib/dates';
import { showToast } from './Toast';
import { cx } from './ui';

/**
 * « Planifier une tâche » dans un créneau libre { date, start, end } : choix parmi les tâches qui y tiennent,
 * avec le temps qui restera libre. taskId : tâche présélectionnée (bouton « Planifier 30 min »).
 */
export default function PlanSlotSheet({ slot, taskId, onClose }) {
  const { state, idx, actions } = useStore();
  const { openModal } = useUI();
  const minutes = slot.end - slot.start;
  const list = useMemo(() => tasksForSlot(state, minutes, slot.date).slice(0, 6), [state, minutes, slot.date]);
  const [pick, setPick] = useState(() => (list.some((t) => t.id === taskId) ? taskId : list[0]?.id || null));
  const task = idx.taskById[pick];
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const confirm = () => {
    if (!task) return;
    actions.scheduleTask(task.id, { date: slot.date, startTime: minToTime(slot.start), estimatedMinutes: task.estimatedMinutes });
    onClose();
    showToast(`« ${task.title} » planifiée à ${clock(slot.start)}`);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button type="button" aria-label="Fermer" className="absolute inset-0 bg-zinc-950/40 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="plan-slot-title" className="safe-bottom relative w-full max-w-md rounded-t-[28px] bg-white px-6 pb-6 pt-3 shadow-2xl sm:rounded-[28px] dark:bg-zinc-900">
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-zinc-200 dark:bg-zinc-700 sm:hidden" aria-hidden="true" />
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="plan-slot-title" className="text-[26px] font-bold leading-tight">
              Planifier une tâche
            </h2>
            <p className="mt-1 text-base text-zinc-500">{slotLabel(slot)}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fermer" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
            <X className="h-5 w-5" />
          </button>
        </div>

        {list.length ? (
          <ul className="mt-5 space-y-3" role="radiogroup" aria-label="Tâche à planifier">
            {list.map((t) => {
              const on = t.id === pick;
              const left = minutes - t.estimatedMinutes;
              const goal = t.goalId ? idx.goalById[t.goalId] : null;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setPick(t.id)}
                    className={cx(
                      'flex w-full items-center gap-4 rounded-[19px] border-2 px-4 py-3.5 text-left transition',
                      on ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-500/10' : 'border-zinc-100 dark:border-zinc-800'
                    )}
                  >
                    <span className={cx('flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2', on ? 'border-indigo-600' : 'border-indigo-200 dark:border-indigo-500/40')}>
                      {on && <span className="h-3 w-3 rounded-full bg-indigo-600" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-bold">{t.title}</span>
                      <span className="block truncate text-sm text-zinc-500">
                        {dur(t.estimatedMinutes)} · {left > 0 ? `Il restera ${dur(left)} de libre` : 'Remplit le créneau'}
                        {goal ? ` · ${goal.title}` : ''}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="mt-5 rounded-[19px] bg-indigo-50/70 px-5 py-4 text-[15px] dark:bg-indigo-500/10">
            Aucune tâche à planifier ne tient dans ces {dur(minutes)}. Crée-en une, ou ajoute une durée estimée à tes tâches.
          </div>
        )}

        {task ? (
          <button type="button" onClick={confirm} className="mt-6 flex h-[50px] w-full items-center justify-center gap-3 rounded-[15px] bg-indigo-600 text-base font-bold text-white hover:bg-indigo-500">
            Planifier de {clock(slot.start)} à {clock(slot.start + task.estimatedMinutes)} <Check className="h-5 w-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              onClose();
              openModal('task', { defaults: { date: slot.date, startTime: minToTime(slot.start), estimatedMinutes: Math.min(minutes, 60) } });
            }}
            className="mt-6 flex h-[50px] w-full items-center justify-center gap-2 rounded-[15px] bg-indigo-600 text-base font-bold text-white hover:bg-indigo-500"
          >
            <Plus className="h-5 w-5" /> Nouvelle tâche dans ce créneau
          </button>
        )}
      </div>
    </div>
  );
}
