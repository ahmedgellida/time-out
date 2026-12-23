// Bilan du jour : temps consacré aux objectifs comparé au temps prévu, objectif par objectif.
import { habitTimeEntries } from './calc';
import { habitsForDay } from './habits';

/**
 * { spent, planned, goals: [{ goal, spent, planned }] } en minutes pour la journée `date`.
 * Consacré : temps enregistré (chronomètre, saisie) sur les tâches de l'objectif et habitudes comptées,
 *   plus la durée estimée des tâches terminées ce jour-là sans temps enregistré.
 * Prévu : durée estimée des tâches de l'objectif datées de ce jour, plus les habitudes rattachées prévues ce jour.
 */
export function dayGoalTime(state, idx, date) {
  const spent = {};
  const planned = {};
  const add = (m, g, v) => {
    if (g && v > 0) m[g] = (m[g] || 0) + v;
  };
  for (const e of state.timeEntries || []) if (e.date === date) add(spent, idx.taskById[e.taskId]?.goalId, e.minutes);
  for (const e of habitTimeEntries(state)) if (e.date === date) add(spent, e.goalId, e.minutes);
  for (const t of state.tasks) {
    if (!t.goalId) continue;
    if (t.date === date && t.status !== 'postponed') add(planned, t.goalId, t.estimatedMinutes || 0);
    if (t.status === 'done' && t.doneAt === date && !(idx.actualByTask[t.id] > 0)) add(spent, t.goalId, t.estimatedMinutes || 0);
  }
  for (const h of habitsForDay(state, date)) if (h.goalId && h.countsForGoal !== false) add(planned, h.goalId, h.minutes || 0);

  const ids = new Set([...Object.keys(spent), ...Object.keys(planned)].filter((g) => idx.goalById[g]));
  const goals = [...ids]
    .map((g) => ({ goal: idx.goalById[g], spent: spent[g] || 0, planned: planned[g] || 0 }))
    .sort((a, b) => b.planned - a.planned || b.spent - a.spent);
  return { spent: goals.reduce((s, x) => s + x.spent, 0), planned: goals.reduce((s, x) => s + x.planned, 0), goals };
}
