import { useState } from 'react';
import { useStore } from '../store/store';
import { addDays, slotLabel, todayISO } from '../lib/dates';
import { anchorError } from '../lib/taskAnchor';
import { proposedStarts } from '../lib/today';
import FreeTimes from './FreeTimes';
import { Button, DurationInput, Field, Modal, inputCls } from './ui';

/** Planification rapide : date + créneau horaire + durée. */
export default function ScheduleModal({ taskId, date: defaultDate, onClose }) {
  const { state, idx, actions } = useStore();
  const task = idx.taskById[taskId];
  const [date, setDate] = useState(task?.date || defaultDate || todayISO());
  const [duration, setDuration] = useState(task?.estimatedMinutes || 60);
  // Sans horaire : première heure libre du jour (hors activités obligatoires et autres éléments planifiés).
  const [startTime, setStartTime] = useState(() => task?.startTime || proposedStarts(state, task?.date || defaultDate || todayISO(), task?.estimatedMinutes || 60, taskId, 1)[0] || '09:00');
  const [error, setError] = useState('');
  if (!task) return null;

  const submit = (e) => {
    e.preventDefault();
    // Tâche rattachée : elle doit rester dans le créneau de l'événement / l'activité, ou la période de l'objectif.
    const err = anchorError(state, { ...task, date, startTime: startTime || null, estimatedMinutes: duration });
    if (err) return setError(err);
    actions.scheduleTask(task.id, { date, startTime: startTime || null, estimatedMinutes: duration });
    onClose();
  };
  const T = todayISO();

  return (
    <Modal
      open
      onClose={onClose}
      title="Planifier la tâche"
      width="max-w-md"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" type="submit" form="schedule-form">Planifier</Button>
        </>
      }
    >
      <form id="schedule-form" onSubmit={submit} className="space-y-4">
        <p className="text-sm font-medium">{task.title}</p>
        <div className="flex flex-wrap gap-1.5">
          {[
            ["Aujourd'hui", T],
            ['Demain', addDays(T, 1)],
            ['Dans 1 semaine', addDays(T, 7)],
          ].map(([l, d]) => (
            <Button key={l} size="sm" variant={date === d ? 'primary' : 'secondary'} onClick={() => setDate(d)}>
              {l}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <input type="date" required className={inputCls} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Heure de début">
            <input type="time" className={inputCls} value={startTime} onChange={(e) => setStartTime(e.target.value)} />
          </Field>
        </div>
        <FreeTimes date={date} minutes={duration} value={startTime} excludeId={task.id} onPick={setStartTime} />
        <Field label="Durée">
          <DurationInput value={duration} onChange={setDuration} />
        </Field>
        {startTime && (
          <p className="rounded-md bg-zinc-50 px-3 py-2 text-sm tabular-nums dark:bg-zinc-800/60">
            Créneau : <span className="font-semibold">{slotLabel(startTime, duration)}</span>
          </p>
        )}
        {error && <p className="text-sm text-amber-700 dark:text-amber-400">⚠ {error}</p>}
      </form>
    </Modal>
  );
}
