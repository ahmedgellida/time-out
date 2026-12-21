// Statistiques mensuelles : temps investi, réalisation, précision des estimations, habitudes, tendances.
import { addDays, diffDays, parseISO, todayISO } from './dates';
import { doneDates, effectiveHabits, isPaused, isScheduled } from './habits';
import { habitTimeEntries } from './calc';

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

export const monthOf = (iso) => iso.slice(0, 7);
export const addMonths = (ym, n) => {
  const [y, m] = ym.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
export const monthLabel = (ym, short = false) => {
  const [y, m] = ym.split('-').map(Number);
  return short ? `${MONTHS_SHORT[m - 1]} ${String(y).slice(2)}` : `${MONTHS[m - 1]} ${y}`;
};
export function monthBounds(ym) {
  const first = `${ym}-01`;
  const last = addDays(`${addMonths(ym, 1)}-01`, -1);
  return { first, last, days: diffDays(first, last) + 1 };
}

/** Date de fin d'une tâche terminée : doneAt, sinon dernier temps saisi, sinon date prévue. */
export function doneDateOf(t, lastEntryByTask) {
  if (t.status !== 'done') return null;
  return t.doneAt || lastEntryByTask[t.id] || t.date || null;
}

function lastEntries(timeEntries) {
  const out = {};
  for (const e of timeEntries) if (!out[e.taskId] || e.date > out[e.taskId]) out[e.taskId] = e.date;
  return out;
}

/**
 * Statistiques d'un mois (YYYY-MM). Pour le mois en cours, « attendu » s'arrête à aujourd'hui.
 */
export function monthStats(state, idx, ym, today = todayISO()) {
  const { first, last } = monthBounds(ym);
  return { ym, ...periodStats(state, idx, first, last, today) };
}

/**
 * Statistiques d'une période [first, last] : temps (dont habitudes liées), tâches, estimations, habitudes.
 * Pour une période en cours, « attendu » s'arrête à aujourd'hui.
 */
export function periodStats(state, idx, first, last, today = todayISO()) {
  const days = diffDays(first, last) + 1;
  const until = last < today ? last : today;
  const inMonth = (d) => d && d >= first && d <= last;
  const lastByTask = lastEntries(state.timeEntries);

  // Temps
  const byGoal = {};
  const byDay = {};
  const byWeekday = [0, 0, 0, 0, 0, 0, 0];
  let total = 0;
  for (const e of state.timeEntries) {
    if (!inMonth(e.date)) continue;
    total += e.minutes;
    byDay[e.date] = (byDay[e.date] || 0) + e.minutes;
    byWeekday[(parseISO(e.date).getDay() + 6) % 7] += e.minutes;
    const g = idx.taskById[e.taskId]?.goalId || '_other';
    byGoal[g] = (byGoal[g] || 0) + e.minutes;
  }
  // Habitudes liées à un objectif : comptées dans son temps investi.
  const habitByGoal = {};
  for (const e of habitTimeEntries(state)) {
    if (!inMonth(e.date)) continue;
    total += e.minutes;
    byDay[e.date] = (byDay[e.date] || 0) + e.minutes;
    byWeekday[(parseISO(e.date).getDay() + 6) % 7] += e.minutes;
    byGoal[e.goalId] = (byGoal[e.goalId] || 0) + e.minutes;
    habitByGoal[e.goalId] = (habitByGoal[e.goalId] || 0) + e.minutes;
  }
  const elapsedDays = until >= first ? diffDays(first, until) + 1 : 0;

  // Tâches
  const done = state.tasks.filter((t) => inMonth(doneDateOf(t, lastByTask)));
  const due = state.tasks.filter((t) => t.date && t.date >= first && t.date <= until);
  const dueDone = due.filter((t) => t.status === 'done').length;
  let est = 0;
  let act = 0;
  for (const t of done) {
    const a = idx.actualByTask[t.id] || 0;
    if (t.estimatedMinutes > 0 && a > 0) {
      est += t.estimatedMinutes;
      act += a;
    }
  }
  const doneByGoal = {};
  for (const t of done) doneByGoal[t.goalId] = (doneByGoal[t.goalId] || 0) + 1;

  // Habitudes
  const hd = doneDates(state.habitLogs);
  const habits = effectiveHabits(state)
    .filter((h) => (h.startDate || '0000') <= until && (!h.archived || [...(hd[h.id] || [])].some(inMonth)))
    .map((h) => {
      const set = hd[h.id] || new Set();
      let hit = 0;
      let target = 0;
      let best = 0;
      let run = 0;
      for (let d = first; d <= until; d = addDays(d, 1)) {
        const ok = set.has(d);
        if (ok) hit++;
        if (h.frequency !== 'weekly' && isScheduled(h, d)) {
          target++;
          if (ok) best = Math.max(best, ++run);
          else if (d !== today) run = 0;
        }
      }
      if (h.frequency === 'weekly') {
        // Objectif hebdomadaire compté à partir de la création de l'habitude, pas du début de la période.
        const from = h.startDate && h.startDate > first ? h.startDate : first;
        let span = 0; // jours hors pause
        for (let d = from; d <= until; d = addDays(d, 1)) if (!isPaused(h, d)) span++;
        target = Math.round(((h.timesPerWeek || 1) * span) / 7);
      }
      return { habit: h, hit, target, rate: target ? Math.min(100, Math.round((hit / target) * 100)) : null, best, minutes: hit * (h.minutes || 0) };
    });
  const rated = habits.filter((h) => h.rate != null);

  return {
    first, last, days, elapsedDays,
    total, byGoal, byDay, byWeekday, habitByGoal,
    activeDays: Object.keys(byDay).length,
    tasksDone: done.length,
    doneTasks: done,
    doneByGoal,
    due: due.length,
    dueDone,
    estMin: est,
    actMin: act,
    completion: due.length ? Math.round((dueDone / due.length) * 100) : null,
    accuracy: est ? act / est : null,
    habits,
    habitRate: rated.length ? Math.round(rated.reduce((s, h) => s + h.rate, 0) / rated.length) : null,
  };
}

/**
 * Bilan d'un mois de Ramadan { from, to } comparé à la même durée juste avant :
 * { cur, before, perDay, perDayBefore, insights: [texte] }.
 */
export function ramadanReport(state, idx, period, today = todayISO()) {
  const cur = periodStats(state, idx, period.from, period.to, today);
  const len = diffDays(period.from, period.to) + 1;
  const before = periodStats(state, idx, addDays(period.from, -len), addDays(period.from, -1), today);
  const perDay = cur.elapsedDays ? Math.round(cur.total / cur.elapsedDays) : 0;
  const perDayBefore = before.days ? Math.round(before.total / before.days) : 0;
  const insights = [];
  if (perDay && perDayBefore) {
    const d = Math.round(((perDay - perDayBefore) / perDayBefore) * 100);
    insights.push(
      d <= -10
        ? `Rythme réduit de ${-d} % pendant le Ramadan : pensez à alléger les échéances de la même période l'an prochain.`
        : d >= 10
          ? `Rythme en hausse de ${d} % pendant le Ramadan : un mois propice à vos objectifs.`
          : 'Rythme stable pendant le Ramadan.'
    );
  }
  if (cur.habitRate != null && before.habitRate != null && Math.abs(cur.habitRate - before.habitRate) >= 10) {
    insights.push(`Événements : ${cur.habitRate} % de réussite, contre ${before.habitRate} % le mois précédent.`);
  }
  const best = cur.byWeekday.indexOf(Math.max(...cur.byWeekday));
  if (cur.total && best >= 0) insights.push(`Jour le plus productif : le ${WEEKDAY_NAMES[best]}.`);
  return { cur, before, perDay, perDayBefore, insights };
}

/** Tendance sur n mois se terminant par endYm. */
export function monthTrend(state, idx, endYm, n = 6, today = todayISO()) {
  return Array.from({ length: n }, (_, i) => {
    const ym = addMonths(endYm, i - n + 1);
    const m = monthStats(state, idx, ym, today);
    const row = { ym, label: monthLabel(ym, true), total: m.total, accuracy: m.accuracy, completion: m.completion, habitRate: m.habitRate };
    for (const [g, min] of Object.entries(m.byGoal)) row[g] = Math.round((min / 60) * 10) / 10;
    return row;
  });
}

const WEEKDAY_NAMES = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
const h = (min) => `${(Math.round((min / 60) * 10) / 10).toLocaleString('fr-FR')} h`;

/** Constats et conseils du mois. */
export function monthInsights(m, prev, state, idx) {
  const out = [];
  if (prev && prev.total > 0 && m.total > 0) {
    const d = Math.round(((m.total - prev.total) / prev.total) * 100);
    if (Math.abs(d) >= 10) out.push({ tone: d > 0 ? 'good' : 'warning', text: `${h(m.total)} investies, soit ${d > 0 ? '+' : ''}${d} % par rapport au mois précédent (${h(prev.total)}).` });
  }
  const neglected = state.goals.filter((g) => idx.goalStats[g.id]?.health !== 'done' && g.startDate <= m.last && g.deadline >= m.first && !m.byGoal[g.id]);
  if (neglected.length && m.elapsedDays >= 7) {
    out.push({ tone: 'warning', text: `Aucun temps ce mois-ci sur : ${neglected.map((g) => `« ${g.title} »`).join(', ')}. Planifiez au moins une session ou revoyez l'échéance.` });
  }
  if (m.accuracy != null && m.accuracy > 1.2) out.push({ tone: 'warning', action: 'estimate', text: `Vos tâches ont pris ${Math.round((m.accuracy - 1) * 100)} % de temps en plus que prévu : ajustez les estimations des tâches restantes.` });
  else if (m.accuracy != null && m.accuracy < 0.8) out.push({ tone: 'info', action: 'estimate', text: `Vos tâches ont pris ${Math.round((1 - m.accuracy) * 100)} % de temps en moins que prévu : vos estimations sont prudentes, elles peuvent être réduites.` });
  else if (m.accuracy != null) out.push({ tone: 'good', text: `Estimations fiables : écart de ${Math.round(Math.abs(m.accuracy - 1) * 100)} % seulement entre prévu et réel.` });
  if (m.total > 0) {
    const best = m.byWeekday.indexOf(Math.max(...m.byWeekday));
    out.push({ tone: 'info', text: `Votre jour le plus productif : le ${WEEKDAY_NAMES[best]} (${Math.round((m.byWeekday[best] / m.total) * 100)} % du temps du mois).` });
  }
  if (m.completion != null && m.due >= 5 && m.completion < 60) out.push({ tone: 'warning', text: `Seulement ${m.completion} % des tâches prévues ce mois-ci ont été terminées : allégez le plan ou découpez les tâches.` });
  const weak = m.habits.filter((x) => x.rate != null && x.target >= 4 && x.rate < 50);
  if (weak.length) out.push({ tone: 'warning', text: `Événement${weak.length > 1 ? 's' : ''} à relancer : ${weak.map((x) => `« ${x.habit.title} » (${x.rate} %)`).join(', ')}. Réduisez la durée ou la fréquence pour repartir.` });
  const strong = m.habits.filter((x) => x.rate != null && x.target >= 4 && x.rate >= 85);
  if (strong.length) out.push({ tone: 'good', text: `Bravo pour ${strong.map((x) => `« ${x.habit.title} »`).join(', ')} : au moins 85 % de réussite.` });
  return out;
}

// ── Bilan annuel ──

/** Dernière date de fin parmi des tâches toutes terminées (null s'il en reste une ouverte ou s'il n'y en a pas). */
function finishedOn(tasks, lastByTask) {
  if (!tasks?.length || tasks.some((t) => t.status !== 'done')) return null;
  return tasks.map((t) => doneDateOf(t, lastByTask)).filter(Boolean).sort().pop() || null;
}

/**
 * Statistiques d'une année : celles de la période, plus le détail des 12 mois, les étapes validées et
 * les objectifs atteints dans l'année (date = fin de leur dernière tâche), et les revues hebdomadaires.
 */
export function yearStats(state, idx, year, today = todayISO()) {
  const first = `${year}-01-01`;
  const last = `${year}-12-31`;
  const p = periodStats(state, idx, first, last, today);
  const inYear = (d) => d && d >= first && d <= last;
  const lastByTask = lastEntries(state.timeEntries);
  const months = monthTrend(state, idx, `${year}-12`, 12, today);

  const milestonesDone = state.milestones
    .filter((m) => m.status === 'done')
    .map((m) => ({ milestone: m, at: finishedOn(idx.tasksByMilestone[m.id], lastByTask) }))
    .filter((x) => inYear(x.at));
  const milestonesByGoal = {};
  for (const x of milestonesDone) milestonesByGoal[x.milestone.goalId] = (milestonesByGoal[x.milestone.goalId] || 0) + 1;

  const goalsDone = state.goals
    .filter((g) => idx.goalStats[g.id]?.progress >= 100)
    .map((g) => ({ goal: g, at: (idx.tasksByGoal[g.id] || []).filter((t) => t.status === 'done').map((t) => doneDateOf(t, lastByTask)).filter(Boolean).sort().pop() || null }))
    .filter((x) => inYear(x.at))
    .sort((a, b) => a.at.localeCompare(b.at));

  const reviews = (state.reviews || []).filter((r) => inYear(r.weekStart));
  const rated = reviews.filter((r) => r.rating > 0);
  const weeks = p.elapsedDays ? Math.ceil(p.elapsedDays / 7) : 0;
  const bestMonth = months.reduce((b, r) => (r.total > (b?.total || 0) ? r : b), null);

  return {
    year,
    ...p,
    months,
    bestMonth,
    milestonesDone,
    milestonesByGoal,
    goalsDone,
    reviewsCount: reviews.length,
    reviewWeeks: weeks,
    avgRating: rated.length ? rated.reduce((s, r) => s + r.rating, 0) / rated.length : null,
  };
}

/** Faits marquants de l'année. */
export function yearInsights(y, prev, state) {
  const out = [];
  if (!y.total && !y.tasksDone) return out;
  if (prev?.total) {
    const d = Math.round(((y.total - prev.total) / prev.total) * 100);
    out.push({ text: `${h(y.total)} investies en ${y.year}, soit ${d > 0 ? '+' : ''}${d} % par rapport à ${y.year - 1} (${h(prev.total)}).` });
  } else out.push({ text: `${h(y.total)} investies en ${y.year}, sur ${y.activeDays} jour${y.activeDays > 1 ? 's' : ''} actif${y.activeDays > 1 ? 's' : ''}.` });
  if (y.goalsDone.length)
    out.push({ text: `${y.goalsDone.length} objectif${y.goalsDone.length > 1 ? 's' : ''} atteint${y.goalsDone.length > 1 ? 's' : ''} : ${y.goalsDone.map((x) => `« ${x.goal.title} »`).join(', ')}.` });
  if (y.milestonesDone.length) out.push({ text: `${y.milestonesDone.length} étape${y.milestonesDone.length > 1 ? 's' : ''} validée${y.milestonesDone.length > 1 ? 's' : ''} dans l'année.` });
  if (y.bestMonth?.total) out.push({ text: `Votre mois le plus investi : ${monthLabel(y.bestMonth.ym)} (${h(y.bestMonth.total)}).` });
  const top = Object.entries(y.byGoal).filter(([g]) => g !== '_other').sort((a, b) => b[1] - a[1])[0];
  const goal = top && state.goals.find((g) => g.id === top[0]);
  if (goal && y.total) out.push({ text: `« ${goal.title} » a reçu ${Math.round((top[1] / y.total) * 100)} % de votre temps.` });
  const wd = y.byWeekday.indexOf(Math.max(...y.byWeekday));
  if (y.total && y.byWeekday[wd]) out.push({ text: `Votre jour le plus productif : le ${WEEKDAY_NAMES[wd]} (${Math.round((y.byWeekday[wd] / y.total) * 100)} % du temps).` });
  const streak = [...y.habits].sort((a, b) => b.best - a.best)[0];
  if (streak?.best >= 3) out.push({ text: `Plus longue série : « ${streak.habit.title} », ${streak.best} jours d'affilée.` });
  if (y.accuracy != null) {
    const e = Math.round((y.accuracy - 1) * 100);
    out.push({ text: Math.abs(e) <= 10 ? `Estimations fiables sur l'année : écart de ${Math.abs(e)} %.` : `Vos tâches ont pris en moyenne ${Math.abs(e)} % de temps ${e > 0 ? 'de plus' : 'de moins'} que prévu.` });
  }
  return out;
}
