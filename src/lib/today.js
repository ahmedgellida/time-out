// Écran « Aujourd'hui » et « Mes tâches » : prochain créneau libre, tâches qui y tiennent, horaires lisibles.
import { addDays, fmtDate, minToTime, timeToMin, todayISO } from './dates';
import { blockedIntervals, commitmentIntervals, complement, freeSlots, mergeIntervals, weekdayOf, effectiveProtections } from './capacity';
import { commitmentsOn } from './ramadan';
import { effectiveHabits } from './habits';

export const isOpen = (t) => t.status !== 'done' && t.status !== 'postponed';
export const nowMinutes = (d = new Date()) => d.getHours() * 60 + d.getMinutes();

/** « 10 h 15 », « 11 h ». */
export function clock(min) {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return m ? `${h} h ${String(m).padStart(2, '0')}` : `${h} h`;
}
export const clockOf = (hhmm) => clock(timeToMin(hhmm));
/** « 30 min », « 1 h », « 1 h 30 ». */
export function dur(min) {
  const m = Math.round(min || 0);
  if (m < 60) return `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m / 60} h`;
}

/** « Aujourd'hui », « Demain », « Hier », « Ven. 15 mai ». */
export function dayLabel(iso, today = todayISO()) {
  if (iso === today) return 'Aujourd’hui';
  if (iso === addDays(today, 1)) return 'Demain';
  if (iso === addDays(today, -1)) return 'Hier';
  const s = fmtDate(iso, { weekday: 'short', day: 'numeric', month: 'short' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Trajet pour se rendre au lieu d'une tâche (minutes), s'il est renseigné. */
const taskTravel = (t) => (t.location ? Math.max(0, Number(t.travelMinutes) || 0) : 0);

/** Créneaux libres d'un jour [début, fin] en minutes : activités, temps protégés, habitudes et tâches à horaire déduits. */
export function daySlots(state, date) {
  const settings = state.settings;
  const busy = state.tasks
    .filter((t) => t.date === date && t.startTime && t.status !== 'postponed')
    .map((t) => {
      const s = timeToMin(t.startTime);
      return [Math.max(0, s - taskTravel(t)), s + (t.estimatedMinutes || 30)];
    });
  return freeSlots(commitmentsOn(state.commitments, date, settings), weekdayOf(date), settings, [
    ...busy,
    ...blockedIntervals(date, settings, effectiveProtections(state), effectiveHabits(state)),
  ]);
}

/**
 * Prochain créneau libre à partir de maintenant (aujourd'hui puis les 6 jours suivants) : { date, start, end, minutes }.
 * Le début est arrondi aux 5 minutes ; un créneau de moins de 15 minutes est ignoré.
 */
export function nextFreeSlot(state, now = new Date()) {
  const today = todayISO();
  const min = Math.max(15, state.settings?.minSlot || 15);
  const from = Math.ceil(nowMinutes(now) / 5) * 5;
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i);
    for (const [a0, b] of daySlots(state, date)) {
      const a = i === 0 ? Math.max(a0, from) : a0;
      if (b - a >= min) return { date, start: a, end: b, minutes: b - a };
    }
  }
  return null;
}

/**
 * Tâches à faire, sans horaire, qui tiennent dans un créneau de `minutes` le jour `date` :
 * d'abord celles du jour, puis les retards, puis les tâches liées à un objectif ; les plus longues d'abord.
 */
export function tasksForSlot(state, minutes, date = todayISO()) {
  const rank = (t) => (t.date === date ? 0 : t.date && t.date < date ? 1 : t.goalId ? 2 : 3);
  return state.tasks
    .filter((t) => isOpen(t) && !t.startTime && (!t.date || t.date <= date) && (t.estimatedMinutes || 0) > 0 && t.estimatedMinutes <= minutes)
    .sort((a, b) => rank(a) - rank(b) || b.estimatedMinutes - a.estimatedMinutes || a.title.localeCompare(b.title));
}

/** Libellé d'un créneau : « Aujourd'hui de 10 h 15 à 11 h ». */
export const slotLabel = (slot) => `${dayLabel(slot.date)} de ${clock(slot.start)} à ${clock(slot.end)}`;
export const slotTime = (slot) => minToTime(slot.start);

/**
 * Occupations d'un jour, nommées : activités obligatoires, temps réservés (prières, plages protégées,
 * événements à heure fixe) et tâches déjà à horaire (sauf `excludeId`, la tâche qu'on place).
 */
export function dayBusy(state, date, excludeId = null) {
  const settings = state.settings;
  const list = commitmentIntervals(commitmentsOn(state.commitments || [], date, settings), weekdayOf(date)).map(([a, b, c]) => ({
    a, b, kind: 'commitment',
    label: c.travel === 'aller' ? `le trajet vers « ${c.title} »` : c.travel === 'retour' ? `le trajet retour de « ${c.title} »` : `l’activité obligatoire « ${c.title} »`,
  }));
  for (const [a, b] of blockedIntervals(date, settings, effectiveProtections(state), effectiveHabits(state)))
    list.push({ a, b, kind: 'blocked', label: 'un temps réservé (prière, plage protégée ou événement)' });
  for (const t of state.tasks) {
    if (t.id === excludeId || t.date !== date || !t.startTime || t.status === 'postponed') continue;
    const s = timeToMin(t.startTime);
    const travel = taskTravel(t);
    if (travel) list.push({ a: Math.max(0, s - travel), b: s, kind: 'task', label: `le trajet vers « ${t.title} »` });
    list.push({ a: s, b: s + (t.estimatedMinutes || 30), kind: 'task', label: `la tâche « ${t.title} »` });
  }
  return list;
}

/**
 * Heures de début libres (en minutes) pour `minutes` de travail le jour `date` : jamais pendant une activité
 * obligatoire ni un autre élément planifié. Une proposition au début de chaque créneau libre, puis à chaque heure pleine.
 */
export function freeStarts(state, date, minutes, excludeId = null, { from = 0, max = 8 } = {}) {
  const settings = state.settings;
  const need = Math.max(5, Number(minutes) || 30);
  const busy = mergeIntervals(dayBusy(state, date, excludeId).map((x) => [x.a, x.b]));
  const out = [];
  for (const [a0, b] of complement(busy, timeToMin(settings.dayStart), timeToMin(settings.dayEnd))) {
    let a = Math.ceil(Math.max(a0, from) / 5) * 5;
    while (a + need <= b && out.length < max) {
      out.push(a);
      a = (Math.floor(a / 60) + 1) * 60;
    }
  }
  return out;
}

/** Ce qui occupe déjà le créneau (début « HH:MM », durée) : « l'activité obligatoire « Travail » (9 h – 17 h) », ou null s'il est libre. */
export function slotConflict(state, date, startTime, minutes, excludeId = null) {
  if (!date || !startTime) return null;
  const s = timeToMin(startTime);
  const e = s + Math.max(1, Number(minutes) || 30);
  const order = { commitment: 0, task: 1, blocked: 2 };
  const hit = dayBusy(state, date, excludeId)
    .filter((x) => x.a < e && x.b > s)
    .sort((x, y) => order[x.kind] - order[y.kind])[0];
  return hit ? `${hit.label} (${clock(hit.a)} – ${clock(Math.min(hit.b, 1440))})` : null;
}

/** Heures libres proposées pour une tâche, à partir de maintenant si c'est aujourd'hui. */
export function proposedStarts(state, date, minutes, excludeId = null, max = 8) {
  if (!date) return [];
  const from = date === todayISO() ? nowMinutes() : 0;
  return freeStarts(state, date, minutes, excludeId, { from, max }).map(minToTime);
}
