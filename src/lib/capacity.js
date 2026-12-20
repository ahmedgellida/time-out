// Calcul du temps disponible à partir des activités obligatoires.
// Les intervalles sont exprimés en minutes depuis minuit : [début, fin[.
import { addDays, parseISO, timeToMin, todayISO, weekDays } from './dates';
import { prayerIntervals } from './prayer';
import { habitIntervals, inPause } from './habits';
import { holidayPauses } from './holidays';
import { commitmentsOn, ramadanIntervals } from './ramadan';

/** 0 = lundi … 6 = dimanche */
export const weekdayOf = (iso) => (parseISO(iso).getDay() + 6) % 7;

export const total = (intervals) => intervals.reduce((s, [a, b]) => s + Math.max(0, b - a), 0);

export function mergeIntervals(list) {
  const sorted = list.filter(([a, b]) => b > a).map(([a, b]) => [a, b]).sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [a, b] of sorted) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/**
 * Intervalles occupés par chaque activité un jour de semaine donné.
 * Une activité qui passe minuit (ex. sommeil 23:00 → 07:00) occupe la fin du jour
 * sélectionné et le début du jour suivant.
 */
export function commitmentIntervals(commitments, weekday) {
  const res = [];
  const prev = (weekday + 6) % 7;
  for (const c of commitments) {
    if (c.days.includes(weekday)) {
      const d = onWeekday(c, weekday);
      const s = timeToMin(d.start);
      const e = timeToMin(d.end);
      res.push([s, e > s ? e : 1440, d]);
    }
    if (c.days.includes(prev)) {
      const d = onWeekday(c, prev);
      const s = timeToMin(d.start);
      const e = timeToMin(d.end);
      if (e <= s && e > 0) res.push([0, e, d]); // fin, ce jour-ci, de l'activité commencée la veille
    }
  }
  return res;
}

/** Horaire propre à un jour (#87) : c.hours[jour] = { start, end } remplace l'horaire général ce jour-là. */
export const slotOf = (c, weekday) => {
  const h = c?.hours?.[weekday];
  return h?.start && h?.end && h.start !== h.end ? h : c;
};
/** L'activité avec l'horaire du jour de semaine `weekday`. */
export const onWeekday = (c, weekday) => {
  const h = slotOf(c, weekday);
  return h === c ? c : { ...c, start: h.start, end: h.end };
};
/** L'activité a-t-elle des horaires différents selon les jours (parmi ses jours) ? */
export const hasDayHours = (c) => (c?.days || []).some((d) => slotOf(c, d) !== c);
/** « 09:00–17:00 », ou « horaires selon les jours ». */
export const commitmentRangeLabel = (c, sep = '–') =>
  hasDayHours(c) ? 'horaires selon les jours' : `${c.start}${sep}${c.end}${timeToMin(c.end) <= timeToMin(c.start) ? ' (+1 j)' : ''}`;

export const busyIntervals = (commitments, weekday) =>
  mergeIntervals(commitmentIntervals(commitments, weekday).map(([a, b]) => [a, b]));

/** Complément des intervalles occupés dans la plage [from, to[. */
export function complement(busy, from, to) {
  const out = [];
  let cur = from;
  for (const [a, b] of busy) {
    if (b <= cur) continue;
    if (a >= to) break;
    if (a > cur) out.push([cur, Math.min(a, to)]);
    cur = Math.max(cur, b);
  }
  if (cur < to) out.push([cur, to]);
  return out;
}

/** Créneaux libres exploitables d'un jour (dans la plage de planification, ≥ créneau minimal). */
export function freeSlots(commitments, weekday, settings, extraBusy = []) {
  const busy = mergeIntervals([...busyIntervals(commitments, weekday), ...extraBusy]);
  return complement(busy, timeToMin(settings.dayStart), timeToMin(settings.dayEnd)).filter(
    ([a, b]) => b - a >= settings.minSlot
  );
}

/** Durée hebdomadaire (minutes) d'une activité. */
export function commitmentWeeklyMinutes(c) {
  return (c.days || []).reduce((sum, d) => {
    const h = slotOf(c, d);
    const s = timeToMin(h.start);
    const e = timeToMin(h.end);
    return sum + (e > s ? e - s : 1440 - s + e);
  }, 0);
}

/** Intervalles bloqués par les prières à une date (format [début, fin]). */
export const prayerBusy = (iso, settings) => prayerIntervals(iso, settings).map(([a, b]) => [a, b]);

/**
 * Plages protégées d'une date : [début, fin, protection].
 * Temps libre volontairement réservé (repos, famille, congés) : jamais utilisé par le plan
 * ni par la replanification, mais non compté comme activité obligatoire.
 * - kind 'weekly' : jours de la semaine (0 = lundi) ; 'dates' : du `from` au `to` inclus.
 * - allDay, ou start–end (une plage qui passe minuit déborde sur le lendemain).
 */
export function protectedIntervals(protections = [], iso) {
  const out = [];
  const applies = (p, date) =>
    p.kind === 'dates'
      ? p.yearly
        ? inPause({ from: p.from, to: p.to || p.from, yearly: true }, date)
        : date >= p.from && date <= (p.to || p.from)
      : (p.days || []).includes(weekdayOf(date));
  const prev = addDays(iso, -1);
  for (const p of protections) {
    if (p.allDay) {
      if (applies(p, iso)) out.push([0, 1440, p]);
      continue;
    }
    const s = timeToMin(p.start);
    const e = timeToMin(p.end);
    if (e > s) {
      if (applies(p, iso)) out.push([s, e, p]);
    } else {
      if (applies(p, iso)) out.push([s, 1440, p]);
      if (e > 0 && applies(p, prev)) out.push([0, e, p]);
    }
  }
  return out;
}

/**
 * Protections effectives : celles de l'utilisateur + les périodes communes (settings.habitPauses)
 * marquées « tâches aussi » (tasks !== false), vues comme des journées entières protégées.
 * Résultat mis en cache par état (référence stable tant que rien ne change).
 */
const protCache = new WeakMap();
export function effectiveProtections(state) {
  const own = state?.protections || [];
  const hol = holidayPauses(state?.settings, 'tasks');
  const shared = (state?.settings?.habitPauses || []).filter((p) => p.tasks !== false && p.from && p.to);
  if (!shared.length && !hol.length) return own;
  const hit = protCache.get(own);
  if (hit && hit.src === state.settings.habitPauses && hit.hol === hol) return hit.out;
  const out = [
    ...own,
    ...[...shared, ...hol].map((p, i) => ({
      id: p.holiday ? `holiday:${p.id}` : `shared:${i}:${p.from}`,
      title: p.label || 'Période commune',
      kind: 'dates',
      allDay: true,
      from: p.from,
      to: p.to,
      yearly: Boolean(p.yearly),
      shared: true,
      ...(p.holiday ? { holiday: true } : {}),
    })),
  ];
  protCache.set(own, { src: state.settings.habitPauses, hol, out });
  return out;
}

/** Tout ce que le plan doit éviter à une date, en plus des activités : prières, plages protégées, habitudes à heure fixe. */
export const blockedIntervals = (iso, settings, protections, habits) => [
  ...prayerBusy(iso, settings),
  ...ramadanIntervals(iso, settings).map(([a, b]) => [a, b]),
  ...protectedIntervals(protections, iso).map(([a, b]) => [a, b]),
  ...habitIntervals(habits, iso).map(([a, b]) => [a, b]),
];

/**
 * Synthèse hebdomadaire (semaine contenant refDate, les prières variant chaque jour) :
 * temps obligatoire, libre, planifiable et alloué aux objectifs.
 */
export function weeklyCapacity(commitments, settings, refDate = todayISO(), protections = [], habits = []) {
  const days = weekDays(refDate).map((date, d) => {
    const prayers = [...prayerIntervals(date, settings), ...ramadanIntervals(date, settings)];
    const prayerIv = prayers.map(([a, b]) => [a, b]);
    const prot = protectedIntervals(protections, date);
    const cms = commitmentsOn(commitments, date, settings);
    const busy = mergeIntervals([...busyIntervals(cms, d), ...prayerIv]);
    const hab = habitIntervals(habits, date);
    const unprotected = freeSlots(cms, d, settings, prayerIv);
    const noHabit = freeSlots(cms, d, settings, [...prayerIv, ...prot.map(([a, b]) => [a, b])]);
    const slots = freeSlots(cms, d, settings, [...prayerIv, ...prot.map(([a, b]) => [a, b]), ...hab.map(([a, b]) => [a, b])]);
    return {
      weekday: d, date, prayers, commitments: cms, protected: prot, habits: hab, busy, slots,
      busyMin: total(busy), freeMin: 1440 - total(busy), plannableMin: total(slots),
      protectedMin: Math.max(0, total(unprotected) - total(noHabit)),
      habitMin: Math.max(0, total(noHabit) - total(slots)),
    };
  });
  const sum = (k) => days.reduce((s, x) => s + x[k], 0);
  const byType = {};
  for (const c of commitments) byType[c.type] = (byType[c.type] || 0) + commitmentWeeklyMinutes(c);
  const minOf = (type) => days.reduce((s, x) => s + total(x.prayers.filter(([, , p]) => p.type === type)), 0);
  const prayerMin = minOf('prayer');
  if (prayerMin) byType.prayer = (byType.prayer || 0) + prayerMin;
  const ramadanMin = minOf('ramadan');
  if (ramadanMin) byType.ramadan = ramadanMin;
  // Horaires du Ramadan : temps de travail et de sommeil recalculés jour par jour.
  if (days.some((x) => x.commitments !== commitments)) {
    for (const type of ['work', 'sleep']) {
      const m = days.reduce((s, x) => s + total(commitmentIntervals(x.commitments.filter((c) => c.type === type), x.weekday).map(([a, b]) => [a, b])), 0);
      if (m) byType[type] = m;
    }
  }
  const plannableMin = sum('plannableMin');
  return {
    days,
    byType,
    busyMin: sum('busyMin'),
    freeMin: sum('freeMin'),
    plannableMin,
    protectedMin: sum('protectedMin'),
    habitMin: sum('habitMin'),
    goalMin: Math.round((plannableMin * settings.allocationPct) / 100),
  };
}

/**
 * Activités obligatoires qui commencent un jour donné (planning).
 * sel : 'all' (toutes), '' (aucune) ou liste d'identifiants à afficher.
 * Une activité qui passe minuit (sommeil 23:00 → 07:00) est rattachée au jour où elle commence.
 */
export function commitmentsForDay(commitments = [], date, settings, sel = 'all') {
  if (!sel || (Array.isArray(sel) && !sel.length)) return [];
  const wd = weekdayOf(date);
  const keep = Array.isArray(sel) ? new Set(sel) : null;
  return commitmentsOn(commitments, date, settings)
    .filter((c) => c.days?.includes(wd) && (!keep || keep.has(c.id)) && c.start && c.end)
    .map((c) => onWeekday(c, wd))
    .map((c) => {
      const s = timeToMin(c.start);
      let e = timeToMin(c.end);
      const overnight = e <= s;
      if (overnight) e += 1440;
      return { id: c.id, title: c.title, type: c.type, start: c.start, end: c.end, startMin: s, minutes: e - s, overnight };
    })
    .sort((a, b) => a.startMin - b.startMin);
}
