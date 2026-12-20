// « Reporter » une tâche depuis une relance : propositions d'horaires rapides (issue #49).
import { addDays, fmtMinutes, minToTime, timeToMin, toISO } from './dates';
import { freeSlots, weekdayOf } from './capacity';
import { anchorError } from './taskAnchor';
import { commitmentsOn } from './ramadan';

const ceil5 = (m) => Math.ceil(m / 5) * 5;
const open = (t) => t.status !== 'done' && t.status !== 'postponed';

/** Premier créneau libre de `date` à partir de `from` (min) assez long pour `minutes` (activités et tâches à heure fixe exclues). */
export function nextFreeStart(state, task, date, from, minutes) {
  const busy = state.tasks
    .filter((t) => t.id !== task.id && t.date === date && t.startTime && open(t))
    .map((t) => [timeToMin(t.startTime), timeToMin(t.startTime) + (t.estimatedMinutes || 30)]);
  const settings = { ...state.settings, minSlot: Math.min(state.settings?.minSlot || 30, minutes) };
  for (const [a, b] of freeSlots(commitmentsOn(state.commitments || [], date, settings), weekdayOf(date), settings, busy)) {
    const s = ceil5(Math.max(a, from));
    if (s + minutes <= b) return s;
  }
  return null;
}

/**
 * Propositions : [{ id, label, hint, date, startTime, error }] (error : rattachement non respecté).
 * Pas d'horaire qui finirait après minuit ; pas de doublon d'horaire.
 */
export function laterOptions(state, task, now = new Date()) {
  if (!task) return [];
  const today = toISO(now);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const minutes = Math.max(5, task.estimatedMinutes || 30);
  const out = [];
  const seen = new Set();
  const add = (id, label, date, start) => {
    if (start == null || start + minutes > 1440) return;
    const startTime = minToTime(start);
    const k = `${date} ${startTime}`;
    if (seen.has(k) || (date === task.date && startTime === task.startTime)) return;
    seen.add(k);
    const error = anchorError(state, { ...task, date, startTime, estimatedMinutes: task.estimatedMinutes }) || '';
    out.push({ id, label, hint: date === today ? `aujourd'hui à ${startTime}` : `demain à ${startTime}`, date, startTime, error });
  };
  const free = nextFreeStart(state, task, today, nowMin + 5, minutes);
  add('free', 'Prochain créneau libre', today, free);
  add('30', 'Dans 30 min', today, ceil5(nowMin + 30));
  add('60', 'Dans 1 h', today, ceil5(nowMin + 60));
  const tomorrow = addDays(today, 1);
  add('tomorrow', 'Demain, même heure', tomorrow, task.startTime ? timeToMin(task.startTime) : 9 * 60);
  return out.map((o) => ({ ...o, duration: fmtMinutes(task.estimatedMinutes) }));
}
