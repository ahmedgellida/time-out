// Habitudes récurrentes : cochage quotidien, séries (streaks), taux de réussite.
//
// Habitude : { id, title, goalId|null, frequency: 'daily'|'days'|'weekly', days: [0..6] (lundi = 0),
//              timesPerWeek, minutes, time ('HH:MM' ou null = début), endTime ('HH:MM' ou null = fin),
//              pauses: [{ from, to, label, yearly }], startDate, archived }
// Pause : période sans l'habitude (dates ISO). yearly = répétée chaque année (comparaison sur MM-JJ,
// une période peut chevaucher le 31 décembre, ex. 20/12 → 05/01).
// Périodes communes : settings.habitPauses, appliquées à toutes les habitudes sauf celles marquées
// useSharedPauses: false. effectiveHabits(state) les attache (champ calculé _shared, jamais enregistré).
// Cochage : collection habitLogs { id: `${habitId}@${date}`, habitId, date, minutes } —
// identifiant déterministe : cocher le même jour sur deux appareils ne crée pas de doublon.
import { addDays, diffDays, fmtDate, fmtMinutes, parseISO, startOfWeek, timeToMin, todayISO } from './dates';
import { allHolidayPeriods, holidayPauses } from './holidays';
import { isFeastOn, feastOf } from './feasts';
import { EVENT_CATEGORIES, categoryOf, isEventFrequency } from './events';

const weekdayOf = (iso) => (parseISO(iso).getDay() + 6) % 7; // 0 = lundi

export const FREQUENCIES = {
  daily: 'Tous les jours',
  days: 'Certains jours',
  weekly: 'Plusieurs fois par semaine',
  once: 'Une seule fois',
  monthly: 'Tous les mois',
  quarterly: 'Tous les trimestres',
  yearly: 'Tous les ans',
  feast: 'Fête religieuse',
};
export const logId = (habitId, date) => `${habitId}@${date}`;

const DAY_SHORT = ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'];

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

export function frequencyLabel(h) {
  const sd = h.startDate || todayISO();
  const day = Number(sd.slice(8, 10));
  if (h.frequency === 'once') return `Le ${fmtDate(sd, { day: 'numeric', month: 'long', year: 'numeric' })}`;
  if (h.frequency === 'monthly') return `Le ${day === 1 ? '1er' : day} de chaque mois`;
  if (h.frequency === 'quarterly') return `Le ${day === 1 ? '1er' : day}, tous les 3 mois`;
  if (h.frequency === 'yearly') return `Chaque année le ${day === 1 ? '1er' : day} ${MONTHS[Number(sd.slice(5, 7)) - 1]}`;
  if (h.frequency === 'feast') return `${feastOf(h.feast)?.label || 'Fête'} · chaque année (date calculée)`;
  if (h.frequency === 'daily') return 'Tous les jours';
  if (h.frequency === 'weekly') return `${h.timesPerWeek} fois par semaine`;
  const d = [...(h.days || [])].sort();
  if (hasDayTimes(h))
    return d
      .map((x) => {
        const t = h.dayTimes[x];
        return t?.time ? `${DAY_SHORT[x]} ${t.time}${t.endTime ? `–${t.endTime}` : ''}` : DAY_SHORT[x];
      })
      .join(', ');
  if (d.join() === '0,1,2,3,4') return 'Du lundi au vendredi';
  if (d.join() === '5,6') return 'Le week-end';
  return d.map((x) => DAY_SHORT[x]).join(', ');
}

/** La date tombe-t-elle dans cette période de pause ? */
export function inPause(p, date) {
  if (!p?.from || !p?.to) return false;
  if (!p.yearly) return date >= p.from && date <= p.to;
  const md = date.slice(5);
  const a = p.from.slice(5);
  const b = p.to.slice(5);
  return a <= b ? md >= a && md <= b : md >= a || md <= b;
}

/** Congés saisis dans « Solde-time » : temps protégés « dates » sur la journée entière. */
export const leavePeriods = (protections = []) =>
  protections.filter((p) => p.kind === 'dates' && p.allDay && p.from).map((p) => ({ from: p.from, to: p.to || p.from, label: p.title, yearly: Boolean(p.yearly), leave: true }));

/**
 * Périodes communes applicables à une habitude :
 *  - périodes communes (settings.habitPauses) si useSharedPauses !== false ;
 *  - jours fériés / ponts : pauseHolidays true → toujours, false → jamais, absent → réglage général (si périodes communes) ;
 *  - congés (temps protégés journée entière) : si pauseLeaves.
 */
export function sharedPausesFor(h, { own = [], hol = [], all = [], leaves = [] } = {}) {
  const useShared = h.useSharedPauses !== false;
  const out = useShared ? [...own] : [];
  if (h.pauseHolidays === true) out.push(...all);
  else if (h.pauseHolidays === undefined && useShared) out.push(...hol);
  if (h.pauseLeaves) out.push(...leaves);
  return out;
}

/** Habitudes avec leurs périodes communes attachées (_shared, jamais enregistré). Résultat mis en cache par état. */
const effCache = new WeakMap();
const NO_PROT = [];
export function effectiveHabits(state) {
  const habits = state?.habits || [];
  const own = state?.settings?.habitPauses || [];
  const hol = holidayPauses(state?.settings, 'habits');
  const prot = state?.protections || NO_PROT;
  const wantsAll = habits.some((h) => h.pauseHolidays);
  const all = wantsAll ? allHolidayPeriods(state?.settings) : null;
  const wantsLeaves = habits.some((h) => h.pauseLeaves);
  if (!own.length && !hol.length && !wantsAll && !wantsLeaves) return habits;
  const hit = effCache.get(habits);
  if (hit && hit.own === own && hit.hol === hol && hit.all === all && hit.prot === prot) return hit.out;
  const ctx = { own, hol, all: all || [], leaves: wantsLeaves ? leavePeriods(prot) : [] };
  const out = habits.map((h) => {
    const sh = sharedPausesFor(h, ctx);
    return sh.length ? { ...h, _shared: sh } : h;
  });
  effCache.set(habits, { own, hol, all, prot, out });
  return out;
}

/** Période de pause en cours à cette date (ou null) : propre à l'habitude ou commune. Les événements datés (anniversaire, déclaration…) ne sont jamais en pause. */
export const activePause = (h, date) =>
  isEventFrequency(h.frequency) ? null : (h.pauses || []).find((p) => inPause(p, date)) || (h._shared || []).find((p) => inPause(p, date)) || null;
export const isPaused = (h, date) => Boolean(activePause(h, date));

/** Fin de la pause en cours (dernier jour), pour l'affichage « en pause jusqu'au … ». */
export function pauseEnd(h, date) {
  let d = date;
  for (let i = 0; i < 400 && isPaused(h, addDays(d, 1)); i++) d = addDays(d, 1);
  return d;
}

export const pauseLabel = (p) =>
  `${p.label ? `${p.label} : ` : ''}${fmtDate(p.from, { day: 'numeric', month: 'short', ...(p.yearly ? {} : { year: 'numeric' }) })} → ${fmtDate(p.to, {
    day: 'numeric',
    month: 'short',
    ...(p.yearly ? {} : { year: 'numeric' }),
  })}${p.yearly ? ' (chaque année)' : ''}`;

/** Durée en minutes entre deux heures 'HH:MM' (passage de minuit accepté) ; null si incomplet ou nul. */
export function spanMinutes(start, end) {
  if (!start || !end) return null;
  const m = (timeToMin(end) - timeToMin(start) + 1440) % 1440;
  return m || null;
}

/** Horaires propres à chaque jour (« certains jours » avec heures différentes) ? */
export const hasDayTimes = (h) => h?.frequency === 'days' && h.dayTimes && Object.keys(h.dayTimes).length > 0;

/** « 07:00–07:30 » ou « à 07:00 » (null si les horaires varient selon le jour : voir frequencyLabel). */
export const timeLabel = (h) => (hasDayTimes(h) ? null : h.time ? (h.endTime ? `${h.time}–${h.endTime}` : `à ${h.time}`) : null);

/**
 * L'événement tel qu'il se présente ce jour-là : pour « certains jours » avec des horaires par jour (dayTimes),
 * l'heure de début, de fin et la durée du jour remplacent celles par défaut.
 */
export function atDate(h, date) {
  if (!hasDayTimes(h)) return h;
  const dt = h.dayTimes[weekdayOf(date)] || {};
  const time = dt.time || null;
  const endTime = time && dt.endTime ? dt.endTime : null;
  return { ...h, dayTimes: undefined, time, endTime, minutes: spanMinutes(time, endTime) ?? h.minutes };
}

const lastDayOfMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** Même jour du mois que la date d'ancrage (le 31 → dernier jour des mois plus courts ; 29 février → 28). */
function sameMonthDay(anchor, date) {
  const want = Number(anchor.slice(8, 10));
  return Number(date.slice(8, 10)) === Math.min(want, lastDayOfMonth(Number(date.slice(0, 4)), Number(date.slice(5, 7))));
}

/** L'événement a-t-il lieu ce jour-là (récurrence seule, sans pauses ni date de début) ? */
export function occursOn(h, date) {
  const a = h.startDate || date;
  switch (h.frequency) {
    case 'days':
      return (h.days || []).includes(weekdayOf(date));
    case 'once':
      return date === a;
    case 'monthly':
      return sameMonthDay(a, date);
    case 'quarterly':
      return sameMonthDay(a, date) && (((Number(date.slice(5, 7)) - Number(a.slice(5, 7))) % 3) + 3) % 3 === 0;
    case 'yearly':
      return date.slice(5, 7) === a.slice(5, 7) && sameMonthDay(a, date);
    case 'feast':
      return Boolean(h.feast) && isFeastOn(h.feast, date);
    default:
      return true; // daily, weekly (n'importe quel jour compte)
  }
}

/** L'événement est-il attendu ce jour-là ? (pour « N fois par semaine », n'importe quel jour compte) */
export const isScheduled = (h, date) => date >= (h.startDate || '0000') && occursOn(h, date) && !isPaused(h, date);

/** Prochaine date de l'événement à partir de `from` (incluse), dans l'horizon donné (jours), ou null. */
export function nextOccurrence(h, from = todayISO(), horizon = 400) {
  if (h.frequency === 'once') return (h.startDate || from) >= from ? h.startDate || from : null;
  for (let i = 0; i <= horizon; i++) {
    const d = addDays(from, i);
    if (isScheduled(h, d)) return d;
  }
  return null;
}
/** Dernière date passée de l'événement (avant `before`, exclue), dans l'horizon donné, ou null. */
export function lastOccurrence(h, before = todayISO(), horizon = 400) {
  for (let i = 1; i <= horizon; i++) {
    const d = addDays(before, -i);
    if (d < (h.startDate || '0000')) return null;
    if (isScheduled(h, d)) return d;
  }
  return null;
}

/** Objectif d'une semaine « N fois » réduit au prorata des jours hors pause (0 = semaine entièrement en pause). */
function weekNeed(h, ws) {
  const n = Math.max(1, h.timesPerWeek || 1);
  if (!h.pauses?.length && !h._shared?.length) return n;
  let a = 0;
  for (let i = 0; i < 7; i++) if (!isPaused(h, addDays(ws, i))) a++;
  return a === 7 ? n : Math.min(a, Math.ceil((n * a) / 7));
}

/** { habitId: Set(dates cochées) } */
export function doneDates(logs = []) {
  const out = {};
  for (const l of logs) (out[l.habitId] ||= new Set()).add(l.date);
  return out;
}

/**
 * Statistiques d'une habitude.
 * - quotidienne / certains jours : série = jours attendus consécutifs cochés (aujourd'hui non coché ne casse pas la série) ;
 * - N fois par semaine : série = semaines consécutives où l'objectif est atteint (semaine en cours comptée si atteinte).
 * rate : réussite sur les 30 derniers jours (ou 4 dernières semaines), en %.
 */
export function habitStats(h, done = new Set(), today = todayISO()) {
  const start = h.startDate || today;
  // Événements ponctuels (une fois, mensuels, annuels, fêtes) : pas de série, prochaine date à la place.
  if (isEventFrequency(h.frequency)) {
    const next = nextOccurrence(h, today);
    return {
      unit: 'événement',
      event: true,
      next,
      inDays: next ? diffDays(today, next) : null,
      last: lastOccurrence(h, today),
      current: 0,
      best: 0,
      rate: null,
      doneToday: done.has(today),
      scheduledToday: isScheduled(h, today),
    };
  }
  if (h.frequency === 'weekly') {
    const countWeek = (ws) => {
      let c = 0;
      for (let i = 0; i < 7; i++) if (done.has(addDays(ws, i))) c++;
      return c;
    };
    const cur = startOfWeek(today);
    const thisWeek = countWeek(cur);
    const curNeed = weekNeed(h, cur);
    let current = curNeed && thisWeek >= curNeed ? 1 : 0;
    const first = startOfWeek(start);
    for (let ws = addDays(cur, -7); ws >= first; ws = addDays(ws, -7)) {
      const need = weekNeed(h, ws);
      if (!need) continue; // semaine en pause : ne casse pas la série
      if (countWeek(ws) >= need) current++;
      else break;
    }
    let best = 0;
    let run = 0;
    for (let ws = first; ws <= cur; ws = addDays(ws, 7)) {
      const need = weekNeed(h, ws);
      if (!need) continue;
      if (countWeek(ws) >= need) best = Math.max(best, ++run);
      else if (ws !== cur) run = 0;
    }
    let got = 0;
    let want = 0;
    for (let k = 1; k <= 4; k++) {
      const ws = addDays(cur, -7 * k);
      const need = weekNeed(h, ws);
      if (need && addDays(ws, 6) >= start) {
        got += Math.min(need, countWeek(ws));
        want += need;
      }
    }
    if (curNeed && thisWeek >= curNeed) {
      got += curNeed;
      want += curNeed;
    }
    const rate = want ? Math.round((got / want) * 100) : null;
    return { unit: 'semaine', current, best: Math.max(best, current), rate, thisWeek, target: curNeed, doneToday: done.has(today) };
  }

  let current = 0;
  for (let d = today; d >= start; d = addDays(d, -1)) {
    if (!isScheduled(h, d)) continue;
    if (done.has(d)) current++;
    else if (d !== today) break;
  }
  let best = 0;
  let run = 0;
  for (let d = start; d <= today; d = addDays(d, 1)) {
    if (!isScheduled(h, d)) continue;
    if (done.has(d)) best = Math.max(best, ++run);
    else if (d !== today) run = 0;
  }
  let sched = 0;
  let hit = 0;
  for (let i = 0; i < 30; i++) {
    const d = addDays(today, -i);
    if (d < start) break;
    if (!isScheduled(h, d)) continue;
    if (d === today && !done.has(d)) continue;
    sched++;
    if (done.has(d)) hit++;
  }
  return { unit: 'jour', current, best: Math.max(best, current), rate: sched ? Math.round((hit / sched) * 100) : null, doneToday: done.has(today), scheduledToday: isScheduled(h, today) };
}

/** Habitudes à faire aujourd'hui (actives, attendues ce jour, objectif hebdo pas encore atteint). */
export function habitsForDay(state, date = todayISO()) {
  const done = doneDates(state.habitLogs);
  return effectiveHabits(state)
    .filter((h) => !h.archived && isScheduled(h, date))
    .filter((h) => {
      if (h.frequency !== 'weekly') return true;
      const s = habitStats(h, done[h.id], date);
      return s.doneToday || s.thisWeek < s.target;
    })
    .map((h) => atDate(h, date))
    .sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || a.title.localeCompare(b.title));
}

/** Plages réservées par les habitudes à heure fixe (quotidiennes ou certains jours) : [début, fin, habitude]. */
export function habitIntervals(habits = [], date) {
  const out = [];
  for (const h0 of habits) {
    const h = atDate(h0, date);
    if (h.archived || !h.time || !h.minutes || h.frequency === 'weekly' || !isScheduled(h, date)) continue;
    const s = timeToMin(h.time);
    const travel = h.location ? Math.max(0, Number(h.travelMinutes) || 0) : 0;
    if (travel) out.push([Math.max(0, s - travel), s, { ...h, travel: 'aller' }]); // trajet pour s'y rendre
    out.push([s, Math.min(1440, s + h.minutes), h]);
  }
  return out;
}

/** Bilan d'une semaine (lundi → dimanche, jusqu'à aujourd'hui) pour la revue hebdomadaire. */
export function weekHabits(state, weekStart, today = todayISO()) {
  const done = doneDates(state.habitLogs);
  const end = addDays(weekStart, 6);
  return effectiveHabits(state)
    .filter((h) => !h.archived && (h.startDate || '0000') <= end)
    .map((h) => {
      const set = done[h.id] || new Set();
      let target = 0;
      let hit = 0;
      let minutes = 0;
      for (let i = 0; i < 7; i++) {
        const d = addDays(weekStart, i);
        if (set.has(d)) {
          hit++;
          minutes += h.minutes || 0;
        }
        if (h.frequency !== 'weekly' && isScheduled(h, d) && d <= today) target++;
      }
      if (h.frequency === 'weekly') {
        const need = weekNeed(h, weekStart);
        const elapsed = Math.min(7, diffDays(weekStart, today) + 1);
        target = elapsed >= 7 ? need : Math.min(need, Math.ceil((need * elapsed) / 7));
      }
      return { habit: h, hit, target, minutes, rate: target ? Math.min(100, Math.round((hit / target) * 100)) : null };
    });
}

/**
 * Bilan des habitudes jour par jour (vues Mois et Année du planning).
 * Renvoie { date: { items: [{ habit, state }], done, missed, todo, den } } avec state :
 *  - 'done'   : cochée un jour où elle était attendue ;
 *  - 'extra'  : cochée un jour non imposé (habitude « N fois par semaine », ou jour hors programme) ;
 *  - 'missed' : attendue, jour passé, non cochée ;
 *  - 'todo'   : attendue aujourd'hui ou plus tard ;
 *  - 'paused' : jour en pause (propre ou période commune).
 * done compte 'done' + 'extra' ; den = done + missed + todo (jours où l'habitude comptait).
 * Options : habitId (une seule habitude), keep(h) (filtre, ex. par objectif), today.
 */
export function habitDays(state, dates, { today = todayISO(), habitId = null, keep = () => true } = {}) {
  const done = doneDates(state.habitLogs);
  const hs = effectiveHabits(state).filter((h) => !h.archived && (!habitId || h.id === habitId) && keep(h));
  const out = {};
  for (const d of dates) {
    const items = [];
    for (const h of hs) {
      if (d < (h.startDate || '0000')) continue;
      const isDone = done[h.id]?.has(d);
      let st = null;
      if (isDone) st = h.frequency !== 'weekly' && isScheduled(h, d) ? 'done' : 'extra';
      else if (isPaused(h, d)) st = 'paused';
      else if (h.frequency !== 'weekly' && isScheduled(h, d)) st = d < today ? 'missed' : 'todo';
      if (st) items.push({ habit: h, state: st });
    }
    const n = (s) => items.filter((x) => x.state === s).length;
    const r = { items, done: n('done') + n('extra'), missed: n('missed'), todo: n('todo') };
    r.den = r.done + r.missed + r.todo;
    out[d] = r;
  }
  return out;
}

/**
 * Événements datés (une fois, mensuels, trimestriels, annuels, fêtes) par jour entre `from` et `to` inclus :
 * { 'AAAA-MM-JJ': [événement du jour, …] } — pour les vues Mois et Année du planning, toutes années confondues.
 */
export function datedEventsByDate(state, from, to, { habitId = null } = {}) {
  const out = {};
  const hs = (state.habits || []).filter((h) => !h.archived && isEventFrequency(h.frequency) && (!habitId || h.id === habitId));
  if (!hs.length) return out;
  for (let d = from; d <= to; d = addDays(d, 1)) for (const h of hs) if (isScheduled(h, d)) (out[d] ||= []).push(atDate(h, d));
  return out;
}

/** Réussite d'un jour passé (0 à 1), ou null s'il n'y avait rien d'attendu ou si le jour n'est pas fini. */
export const habitDayRate = (r) => (r && r.done + r.missed > 0 && !r.todo ? r.done / (r.done + r.missed) : null);

/**
 * Habitudes d'un jour, pour la vue Jour du planning (cochables).
 * [{ habit, done, state, week }] — state comme habitDays ('done', 'extra', 'missed', 'todo', 'paused'),
 * mais une habitude « N fois par semaine » non cochée est 'todo' (passée : 'open') tant que l'objectif
 * de la semaine n'est pas atteint, sinon elle n'apparaît pas ; week = { count, target } pour ces habitudes.
 * Les habitudes « certains jours » hors programme n'apparaissent que si elles ont été cochées.
 */
export function dayHabits(state, date, { today = todayISO(), keep = () => true } = {}) {
  const done = doneDates(state.habitLogs);
  const out = [];
  for (const h of effectiveHabits(state)) {
    if (h.archived || !keep(h) || date < (h.startDate || '0000')) continue;
    const set = done[h.id] || new Set();
    const isDone = set.has(date);
    let week = null;
    if (h.frequency === 'weekly') {
      const ws = startOfWeek(date);
      let count = 0;
      for (let i = 0; i < 7; i++) if (set.has(addDays(ws, i))) count++;
      week = { count, target: weekNeed(h, ws) };
    }
    let st;
    if (isDone) st = h.frequency !== 'weekly' && isScheduled(h, date) ? 'done' : 'extra';
    else if (isPaused(h, date)) st = 'paused';
    else if (h.frequency === 'weekly') {
      if (week.count >= week.target) continue;
      st = date < today ? 'open' : 'todo';
    } else if (isScheduled(h, date)) st = date < today ? 'missed' : 'todo';
    else continue;
    out.push({ habit: atDate(h, date), done: isDone, state: st, week });
  }
  return out.sort((a, b) => (a.habit.time || '99').localeCompare(b.habit.time || '99') || a.habit.title.localeCompare(b.habit.title));
}

/** Tâches non terminées rattachées à l'habitude et prévues ce jour-là, par heure. */
export function habitTasksOn(state, habitId, date) {
  return (state.tasks || [])
    .filter((t) => t.habitId === habitId && t.date === date && t.status !== 'done' && t.status !== 'postponed')
    .sort((a, b) => (a.startTime || '99').localeCompare(b.startTime || '99') || a.title.localeCompare(b.title));
}

/**
 * Texte de l'alerte de début d'habitude, avec ses tâches du jour :
 * « Travail · 3 tâches » / « Routine · à 09:00 · 8 h — Dossier A, Rapport B, +1 autre ».
 */
export function habitNotice(h, tasks = []) {
  const head = [EVENT_CATEGORIES[categoryOf(h)].label, h.time ? `à ${h.time}` : null, h.minutes ? fmtMinutes(h.minutes) : null, h.location ? `📍 ${h.location}` : null].filter(Boolean).join(' · ');
  if (!tasks.length) return { title: h.title, body: head };
  const names = tasks.slice(0, 3).map((t) => t.title);
  const more = tasks.length - names.length;
  return {
    title: `${h.title} · ${tasks.length} tâche${tasks.length > 1 ? 's' : ''} prévue${tasks.length > 1 ? 's' : ''}`,
    body: `${head} — ${names.join(', ')}${more > 0 ? `, +${more} autre${more > 1 ? 's' : ''}` : ''}`,
  };
}
