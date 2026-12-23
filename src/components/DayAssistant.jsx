import { useMemo, useState } from 'react';
import { AlertTriangle, CalendarClock, FastForward, X } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { assistItems } from '../lib/assist';
import { minToTime, todayISO } from '../lib/dates';
import { showToast } from './Toast';
import { cx } from './ui';

const KEY = 'stepstime-assist-dismissed';
const readDismissed = () => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY)) || {};
    return d.day === todayISO() ? d.ids || [] : [];
  } catch {
    return [];
  }
};

const ICON = { conflict: AlertTriangle, late: CalendarClock, advance: FastForward };
const TONE = {
  conflict: 'border-red-200 bg-red-50/70 text-red-900 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-200',
  late: 'border-amber-200 bg-amber-50/70 text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200',
  advance: 'border-indigo-200 bg-indigo-50/70 text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200',
};

/**
 * Assistant du jour (écran Aujourd'hui) : se met à jour au fil de la journée.
 * Trajets impossibles, tâches manquées, tâche à avancer quand on est libre ; chaque alerte propose
 * des horaires libres qui tiennent compte des activités obligatoires, des trajets et des autres éléments.
 */
export default function DayAssistant({ now }) {
  const { state, idx, actions } = useStore();
  const { openModal } = useUI();
  const [dismissed, setDismissed] = useState(readDismissed);
  const items = useMemo(() => assistItems(state, idx, now), [state, idx, now]).filter((x) => !dismissed.includes(x.id));
  if (!items.length) return null;

  const dismiss = (id) => {
    const ids = [...dismissed, id];
    setDismissed(ids);
    localStorage.setItem(KEY, JSON.stringify({ day: todayISO(), ids }));
  };
  const move = (task, p) => {
    const before = { date: task.date, startTime: task.startTime, estimatedMinutes: task.estimatedMinutes };
    actions.scheduleTask(task.id, { date: p.date, startTime: minToTime(p.start), estimatedMinutes: task.estimatedMinutes });
    showToast(`« ${task.title} » déplacée ${p.date === todayISO() ? 'à' : 'au'} ${p.label}`, () => actions.scheduleTask(task.id, before));
  };

  return (
    <section aria-label="Ajustements proposés" className="day-assistant mb-5 space-y-2">
      {items.slice(0, 3).map((x) => {
        const Icon = ICON[x.kind];
        return (
          <div key={x.id} role="status" className={cx('rounded-[19px] border px-4 py-3', TONE[x.kind])}>
            <div className="flex items-start gap-2.5">
              <Icon className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-bold">{x.title}</p>
                <p className="mt-0.5 text-sm opacity-90">{x.text}</p>
              </div>
              <button type="button" onClick={() => dismiss(x.id)} aria-label="Ignorer cette alerte" className="-mr-1 -mt-1 rounded-full p-1.5 opacity-60 hover:opacity-100">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5 pl-6">
              {x.proposals.length ? (
                <>
                  {x.kind !== 'advance' && <span className="mr-1 text-xs font-medium opacity-80">{x.action} :</span>}
                  {x.proposals.map((p) => (
                    <button
                      key={`${p.date}-${p.start}`}
                      type="button"
                      onClick={() => move(x.task, p)}
                      className="rounded-full bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      {x.kind === 'advance' ? `Avancer à ${p.label}` : p.label}
                    </button>
                  ))}
                </>
              ) : (
                <span className="text-xs opacity-80">Aucun créneau libre assez long dans les 7 prochains jours.</span>
              )}
              <button type="button" onClick={() => openModal('task', { task: x.task })} className="rounded-full px-3 py-1.5 text-xs font-semibold underline-offset-2 hover:underline">
                Autre horaire…
              </button>
            </div>
          </div>
        );
      })}
    </section>
  );
}
