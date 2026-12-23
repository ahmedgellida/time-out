// Calculs dérivés : progression, temps cumulés, santé des objectifs, KPIs.
import { diffDays, todayISO, weekDays, addDays } from './dates';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export const timerElapsed = (t, now) => t.elapsedBefore + (t.runningSince ? now - t.runningSince : 0);

/** Durée (minutes) de la phase Pomodoro courante. Pause longue tous les 4 cycles. */
export const phaseMinutes = (t) => {
  if (t.phase === 'focus') return t.focusMin;
  return t.cycles > 0 && t.cycles % 4 === 0 ? t.longBreakMin : t.breakMin;
};

export function milestoneProgress(m, tasks) {
  if (m.status === 'done') return 100;
  if (!tasks.length) return 0;
  return Math.round((tasks.filter((t) => t.status === 'done').length / tasks.length) * 100);
}

/**
 * Temps des habitudes comptées dans un objectif : un enregistrement par jour coché
 * { goalId, habitId, date, minutes } (durée au moment du cochage, sinon durée de l'habitude).
 */
export function habitTimeEntries(state) {
  const goals = new Set(state.goals.map((g) => g.id));
  const byId = {};
  for (const h of state.habits || []) if (h.goalId && goals.has(h.goalId) && h.countsForGoal !== false) byId[h.id] = h;
  const out = [];
  for (const l of state.habitLogs || []) {
    const h = byId[l.habitId];
    if (!h) continue;
    const minutes = l.minutes || h.minutes || 0;
    if (minutes > 0) out.push({ goalId: h.goalId, habitId: h.id, date: l.date, minutes });
  }
  return out;
}

/** Construit tous les index et statistiques dérivés de l'état. */
export function buildIndex(state, today = todayISO()) {
  const goalById = {};
  const milestoneById = {};
  const taskById = {};
  const actualByTask = {};
  const milestonesByGoal = {};
  const tasksByMilestone = {};
  const tasksByGoal = {};
  const directTasksByGoal = {};

  for (const g of state.goals) {
    goalById[g.id] = g;
    milestonesByGoal[g.id] = [];
    tasksByGoal[g.id] = [];
    directTasksByGoal[g.id] = [];
  }
  for (const m of [...state.milestones].sort((a, b) => a.order - b.order)) {
    milestoneById[m.id] = m;
    tasksByMilestone[m.id] = [];
    milestonesByGoal[m.goalId]?.push(m);
  }
  for (const e of state.timeEntries) actualByTask[e.taskId] = (actualByTask[e.taskId] || 0) + e.minutes;
  for (const t of state.tasks) {
    taskById[t.id] = t;
    tasksByGoal[t.goalId]?.push(t);
    if (t.milestoneId && tasksByMilestone[t.milestoneId]) tasksByMilestone[t.milestoneId].push(t);
    else directTasksByGoal[t.goalId]?.push(t);
  }

  const habitByGoal = {};
  for (const e of habitTimeEntries(state)) habitByGoal[e.goalId] = (habitByGoal[e.goalId] || 0) + e.minutes;

  const sumEst = (ts) => ts.reduce((s, t) => s + (t.estimatedMinutes || 0), 0);
  const sumAct = (ts) => ts.reduce((s, t) => s + (actualByTask[t.id] || 0), 0);

  const milestoneStats = {};
  for (const m of Object.values(milestoneById)) {
    const ts = tasksByMilestone[m.id];
    milestoneStats[m.id] = {
      progress: milestoneProgress(m, ts),
      tasksDone: ts.filter((t) => t.status === 'done').length,
      tasksTotal: ts.length,
      estimated: sumEst(ts),
      actual: sumAct(ts),
    };
  }

  const goalStats = {};
  for (const g of state.goals) {
    const ms = milestonesByGoal[g.id];
    const ts = tasksByGoal[g.id];
    const tasksDone = ts.filter((t) => t.status === 'done').length;
    let progress;
    if (ms.length) progress = Math.round(ms.reduce((s, m) => s + milestoneStats[m.id].progress, 0) / ms.length);
    else progress = ts.length ? Math.round((tasksDone / ts.length) * 100) : 0;
    // Suivi par quantité (maquette 06) : « 12 avis sur 20 ».
    if (g.track === 'quantity' && Number(g.target) > 0) progress = Math.min(100, Math.round(((Number(g.count) || 0) / Number(g.target)) * 100));

    const estimated = g.estimateMode === 'manual' ? g.manualEstimateMinutes || 0 : sumEst(ts);
    const actual = sumAct(ts);
    const daysLeft = diffDays(today, g.deadline);
    const totalDays = Math.max(1, diffDays(g.startDate, g.deadline));
    const expected = Math.round((clamp(diffDays(g.startDate, today), 0, totalDays) / totalDays) * 100);

    let health = 'on_track';
    if (progress >= 100) health = 'done';
    else if (daysLeft < 0) health = 'late';
    else if (
      progress + 15 < expected ||
      (daysLeft <= 7 && progress < 75) ||
      (estimated > 0 && actual > estimated * 1.2 && progress < 90)
    )
      health = 'at_risk';

    goalStats[g.id] = {
      progress,
      expected,
      milestonesDone: ms.filter((m) => m.status === 'done').length,
      milestonesTotal: ms.length,
      tasksDone,
      tasksTotal: ts.length,
      estimated,
      actual, // temps passé sur les tâches (comparé à l'estimation, santé, calibrage)
      habitTime: habitByGoal[g.id] || 0, // temps des habitudes liées
      invested: actual + (habitByGoal[g.id] || 0), // temps investi total
      daysLeft,
      health,
    };
  }

  return {
    goalById, milestoneById, taskById, actualByTask,
    milestonesByGoal, tasksByMilestone, tasksByGoal, directTasksByGoal,
    milestoneStats, goalStats,
  };
}

/** Minutes enregistrées par jour sur une semaine, ventilées par objectif. */
/** Temps investi par objectif et par jour de la semaine (tâches + habitudes liées). */
export function weeklyBreakdown(state, idx, anyDayOfWeek) {
  const days = weekDays(anyDayOfWeek);
  const habit = habitTimeEntries(state);
  return days.map((d) => {
    const row = { date: d, total: 0 };
    for (const e of state.timeEntries) {
      if (e.date !== d) continue;
      const goalId = idx.taskById[e.taskId]?.goalId;
      if (!goalId) continue;
      row[goalId] = (row[goalId] || 0) + e.minutes;
      row.total += e.minutes;
    }
    for (const e of habit) {
      if (e.date !== d) continue;
      row[e.goalId] = (row[e.goalId] || 0) + e.minutes;
      row.total += e.minutes;
    }
    return row;
  });
}

/** Temps investi entre deux dates (tâches + habitudes liées à un objectif). */
export function minutesBetween(state, from, to) {
  const inRange = (e) => e.date >= from && e.date <= to;
  return (
    state.timeEntries.filter(inRange).reduce((s, e) => s + e.minutes, 0) + habitTimeEntries(state).filter(inRange).reduce((s, e) => s + e.minutes, 0)
  );
}

export function weekRange(iso) {
  const days = weekDays(iso);
  return [days[0], days[6]];
}

export function previousWeekRange(iso) {
  return weekRange(addDays(iso, -7));
}

export const byTime = (a, b) => {
  if (a.startTime && b.startTime) return a.startTime.localeCompare(b.startTime);
  if (a.startTime) return -1;
  if (b.startTime) return 1;
  return a.title.localeCompare(b.title);
};
