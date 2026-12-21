// Récapitulatifs des cases de Solde-time : ce qui compose chaque chiffre.
import { commitmentIntervals, commitmentRangeLabel, total } from './capacity';
import { fmtDate, fmtHours, fmtMinutes } from './dates';
import { anchorOf } from './taskAnchor';

const dayLabel = (d) => fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' });
const byMinDesc = (a, b) => b.min - a.min;

/**
 * Détail de la semaine pour PlannedShare : { busy, events, tasks, free }, chacun { rows, note }.
 * rows : { key, label, sub, value }.
 */
export function weekShareDetails(state, cap, from, to) {
  const goals = Object.fromEntries((state.goals || []).map((g) => [g.id, g]));

  // Activités obligatoires et prières : temps de chaque activité sur la semaine.
  const busy = {};
  const add = (key, label, sub, min) => {
    if (min <= 0) return;
    busy[key] = busy[key] || { key, label, sub, min: 0 };
    busy[key].min += min;
  };
  for (const x of cap.days) {
    for (const c of x.commitments) add(c.id, c.title, commitmentRangeLabel(c), total(commitmentIntervals([c], x.weekday)));
    for (const [a, b, p] of x.prayers) add(p.type, p.type === 'prayer' ? 'Prières' : 'Horaires du Ramadan', p.type === 'prayer' ? '5 prières par jour' : 'suhur, iftar…', b - a);
  }
  const busyRows = Object.values(busy).sort(byMinDesc);
  const busySum = busyRows.reduce((s, r) => s + r.min, 0);

  // Événements (habitudes avec une heure).
  const ev = {};
  for (const x of cap.days)
    for (const [a, b, h] of x.habits) {
      ev[h.id] = ev[h.id] || { key: h.id, label: h.title || h.name || 'Événement', n: 0, min: 0, time: h.time };
      ev[h.id].n++;
      ev[h.id].min += b - a;
    }
  const evRows = Object.values(ev)
    .sort(byMinDesc)
    .map((r) => ({ ...r, sub: `${r.n} fois · ${r.time}` }));
  const evSum = evRows.reduce((s, r) => s + r.min, 0);

  // Tâches prévues (hors tâches rattachées à une activité ou un événement, déjà comptées).
  const tasks = (state.tasks || [])
    .filter((t) => t.date && t.date >= from && t.date <= to && t.status !== 'postponed' && !['commitment', 'habit'].includes(anchorOf(t)))
    .sort((a, b) => (a.date + (a.startTime || '')).localeCompare(b.date + (b.startTime || '')));
  const taskRows = tasks.map((t) => ({
    key: t.id,
    label: `${t.status === 'done' ? '✓ ' : ''}${t.title}`,
    sub: [dayLabel(t.date), t.startTime, goals[t.goalId]?.title].filter(Boolean).join(' · '),
    min: Number(t.estimatedMinutes) || 0,
  }));

  // Temps libre restant, jour par jour.
  const freeRows = cap.days.map((x) => {
    const tMin = tasks.filter((t) => t.date === x.date).reduce((s, t) => s + (Number(t.estimatedMinutes) || 0), 0);
    const min = Math.max(0, 1440 - x.busyMin - x.habitMin - tMin);
    return { key: x.date, label: dayLabel(x.date), sub: x.protectedMin ? `dont ${fmtHours(x.protectedMin)} protégées` : null, min };
  });

  const withValue = (rows) => rows.map((r) => ({ ...r, value: fmtHours(r.min) }));
  return {
    busy: {
      rows: withValue(busyRows),
      note: busySum > cap.busyMin + 1 ? `Les chevauchements (${fmtHours(busySum - cap.busyMin)}) ne sont comptés qu'une fois dans le total.` : null,
      empty: 'Aucune activité obligatoire cette semaine.',
    },
    events: {
      rows: withValue(evRows),
      note: evSum > cap.habitMin + 1 ? "Le temps d'un événement qui chevauche une activité ou une plage protégée n'est compté qu'une fois." : null,
      empty: 'Aucun événement à heure fixe cette semaine.',
    },
    tasks: {
      rows: taskRows.map((r) => ({ ...r, value: r.min ? fmtMinutes(r.min) : '—' })),
      note: 'Durées estimées. Les tâches rattachées à une activité ou un événement sont déjà comptées dans leur temps.',
      empty: 'Aucune tâche datée cette semaine.',
    },
    free: { rows: withValue(freeRows), note: 'Temps restant chaque jour (24 h) une fois retirés activités, prières, événements et tâches.', empty: '' },
  };
}

/** Détail des indicateurs du mois : { invested, done, accuracy, active }. */
export function monthKpiDetails(state, idx, m) {
  const goals = idx.goalById || {};
  const invested = Object.entries(m.byGoal)
    .map(([id, min]) => ({
      key: id,
      label: id === '_other' ? 'Sans objectif' : goals[id]?.title || 'Objectif supprimé',
      sub: m.habitByGoal[id] ? `dont ${fmtMinutes(m.habitByGoal[id])} d'événements liés` : null,
      min,
    }))
    .sort(byMinDesc)
    .map((r) => ({ ...r, value: fmtMinutes(r.min) }));

  const done = (m.doneTasks || []).map((t) => ({
    key: t.id,
    label: t.title,
    sub: goals[t.goalId]?.title || null,
    value: idx.actualByTask[t.id] ? fmtMinutes(idx.actualByTask[t.id]) : '—',
  }));

  const accuracy = (m.doneTasks || [])
    .filter((t) => t.estimatedMinutes > 0 && idx.actualByTask[t.id] > 0)
    .map((t) => {
      const a = idx.actualByTask[t.id];
      const d = Math.round(((a - t.estimatedMinutes) / t.estimatedMinutes) * 100);
      return { key: t.id, label: t.title, sub: `prévu ${fmtMinutes(t.estimatedMinutes)} · réel ${fmtMinutes(a)}`, d, value: `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)} %` };
    })
    .sort((x, y) => Math.abs(y.d) - Math.abs(x.d));

  const active = Object.entries(m.byDay)
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([d, min]) => ({ key: d, label: fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' }), value: fmtMinutes(min) }));

  return {
    invested: { rows: invested, note: 'Temps chronométré sur les tâches, plus les événements liés à un objectif.', empty: 'Aucun temps enregistré ce mois-ci.' },
    done: {
      rows: done,
      note: m.completion == null ? null : `${m.dueDone} des ${m.due} tâches prévues jusqu'à aujourd'hui sont terminées (${m.completion} %).`,
      empty: 'Aucune tâche terminée ce mois-ci.',
    },
    accuracy: { rows: accuracy, note: 'Tâches terminées ayant une durée estimée et du temps chronométré, de la plus grande à la plus petite différence.', empty: 'Pas encore de tâche terminée avec estimation et temps chronométré.' },
    active: { rows: active, note: `${m.activeDays} jour${m.activeDays > 1 ? 's' : ''} avec du temps enregistré sur ${m.elapsedDays} écoulés.`, empty: 'Aucun jour actif pour le moment.' },
  };
}
