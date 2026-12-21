// Horaires d'une activité obligatoire (#87–#91) :
//  - c.start / c.end : horaire par défaut ; c.pause = { start, end } : pause dans la journée (journée coupée) ;
//  - c.hours[jour] = { start, end, pause? } : horaire propre à un jour de semaine (0 = lundi) ;
//  - c.summer = { enabled, from: 'MM-JJ', to: 'MM-JJ', start, end, pause, hours } : horaire d'été, chaque année ;
//  - c.altWeeks = { enabled, ref: 'AAAA-MM-JJ' (un jour de semaine A), days: [...] } : jours de la semaine B ;
//  - c.exceptions['AAAA-MM-JJ'] = { off: true } | { start, end, pause? } : une date précise.
// Priorité : date précise > semaine A/B et horaire d'été > horaire du jour > horaire par défaut.
import { addDays } from './dates';

const wdOf = (iso) => (new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7;
const min = (t) => {
  const [h, m] = String(t || '').split(':').map(Number);
  return h * 60 + (m || 0);
};
const okSlot = (h) => Boolean(h?.start && h?.end && h.start !== h.end);

/** Pause valable dans un créneau (créneau qui ne passe pas minuit, pause strictement dedans). */
export function validPause(p, slot) {
  if (!p?.start || !p?.end || !slot) return null;
  const s = min(slot.start), e = min(slot.end), a = min(p.start), b = min(p.end);
  return e > s && a > s && b > a && b < e ? { start: p.start, end: p.end } : null;
}

/** Horaire du jour de semaine `weekday` : { start, end } (c.hours[jour] s'il est valable, sinon c). */
export const slotOf = (c, weekday) => {
  const h = c?.hours?.[weekday];
  return okSlot(h) ? h : c;
};
/** Pause du jour : celle du jour si elle y est réglée (même vide), sinon la pause par défaut. */
export const pauseOf = (c, weekday) => {
  const h = c?.hours?.[weekday];
  const p = okSlot(h) && 'pause' in h ? h.pause : c?.pause;
  return validPause(p, slotOf(c, weekday));
};
/** L'activité avec l'horaire (et la pause) du jour de semaine `weekday`. */
export const onWeekday = (c, weekday) => {
  const h = slotOf(c, weekday);
  const pause = pauseOf(c, weekday);
  if (h === c && !pause && !c.pause) return c;
  return { ...c, start: h.start, end: h.end, pause };
};

const mondayOf = (iso) => addDays(iso, -wdOf(iso));
const dayNo = (iso) => Math.round(Date.parse(`${iso}T12:00:00Z`) / 864e5);
/** Semaine B d'une alternance dont `ref` est en semaine A ? */
export const isWeekB = (ref, iso) => (((Math.round((dayNo(mondayOf(iso)) - dayNo(mondayOf(ref))) / 7) % 2) + 2) % 2) === 1;
/** Date dans la période d'été (MM-JJ, éventuellement à cheval sur le 31 décembre) ? */
export function inSeason(s, iso) {
  if (!s?.enabled || !s.from || !s.to) return false;
  const md = iso.slice(5);
  return s.from <= s.to ? md >= s.from && md <= s.to : md >= s.from || md <= s.to;
}

/** Jours actifs de la semaine de `iso` (semaine A : c.days, semaine B : c.altWeeks.days). */
export const daysAt = (c, iso) => (c.altWeeks?.enabled && c.altWeeks.ref && isWeekB(c.altWeeks.ref, iso) ? c.altWeeks.days || [] : c.days || []);

/** Créneau de l'activité à une date : { start, end, pause, exception? } ou null (pas d'activité ce jour-là). */
export function slotFor(c, iso) {
  const ex = c.exceptions?.[iso];
  if (ex) return ex.off || !okSlot(ex) ? null : { start: ex.start, end: ex.end, pause: validPause(ex.pause, ex), exception: true };
  const wd = wdOf(iso);
  if (!daysAt(c, iso).includes(wd)) return null;
  const sch = inSeason(c.summer, iso) ? { ...c.summer, start: c.summer.start || c.start, end: c.summer.end || c.end } : c;
  const h = slotOf(sch, wd);
  return { start: h.start, end: h.end, pause: pauseOf(sch, wd) };
}

/** L'activité a-t-elle un horaire qui dépend de la date (exceptions, été, semaines A/B) ? */
export const datedSchedule = (c) =>
  Boolean(c && ((c.exceptions && Object.keys(c.exceptions).length) || c.summer?.enabled || c.altWeeks?.enabled));

/**
 * L'activité telle qu'elle s'applique à la date `iso` : jours et horaires réduits à ce jour et à la veille
 * (pour la fin d'une nuit commencée la veille), lisibles par commitmentIntervals / onWeekday.
 * Renvoie l'activité d'origine si son horaire ne dépend pas de la date.
 */
export function resolveOn(c, iso) {
  if (!datedSchedule(c)) return c;
  const wd = wdOf(iso), pw = (wd + 6) % 7;
  const today = slotFor(c, iso);
  const prev = slotFor(c, addDays(iso, -1));
  const days = [], hours = {};
  if (today) { days.push(wd); hours[wd] = { start: today.start, end: today.end, pause: today.pause }; }
  if (prev) { days.push(pw); hours[pw] = { start: prev.start, end: prev.end, pause: prev.pause }; }
  return {
    ...c, days, hours, start: today?.start || c.start, end: today?.end || c.end, pause: today?.pause || null,
    ...(today?.exception ? { _exception: true } : {}),
  };
}

const resolveCache = new WeakMap();
/** resolveOn sur une liste, avec cache par liste et par date (identité stable). */
export function resolveListOn(list, iso) {
  if (!list?.some?.(datedSchedule)) return list;
  let m = resolveCache.get(list);
  if (!m) resolveCache.set(list, (m = new Map()));
  if (!m.has(iso)) {
    if (m.size > 400) m.clear();
    m.set(iso, list.map((c) => resolveOn(c, iso)));
  }
  return m.get(iso);
}
