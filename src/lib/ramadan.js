// Ramadan : dates calculées sur le calendrier hégirien (Umm al-Qura, ± 1 jour, décalage réglable),
// créneaux réservés autour des prières (shour avant l'aube, ftour au coucher du soleil, tarawih après icha)
// et horaire de travail continu (types d'activité « travail »), pour que le temps disponible en tienne compte.
// Réglage settings.ramadan (synchronisé) :
// { enabled, shift: { 'ramadan-1448': 1 }, work, workStart, workEnd, suhoor, ftour, tarawih } (minutes, 0 = aucun).
import { addDays, timeToMin, todayISO } from './dates';
import { resolveListOn } from './commitmentSchedule';
import { prayerTimes } from './prayer';
import { YEARS_AHEAD, allHolidayPeriods, hijriParts, holidayShift, holidaysForYear, holidaysOf, yearsAround } from './holidays';

export const DEFAULT_RAMADAN = {
  enabled: false, shift: {}, confirmed: [],
  work: false, workStart: '09:00', workEnd: '15:00',
  sleep: false, sleepStart: '23:30', sleepEnd: '08:00',
  suhoor: 30, ftour: 45, tarawih: 60,
};
export const ramadanOf = (settings) => ({ ...DEFAULT_RAMADAN, ...(settings?.ramadan || {}) });

const baseCache = new Map();
/** Débuts (1er Ramadan) estimés pendant l'année civile `year` : [{ id, hy, from }]. */
function startsInYear(year) {
  if (baseCache.has(year)) return baseCache.get(year);
  const out = [];
  if (hijriParts(`${year}-01-01`)) {
    for (let d = `${year}-01-01`; d.startsWith(String(year)); d = addDays(d, 1)) {
      const h = hijriParts(d);
      if (h.m === 9 && h.d === 1) out.push({ id: `ramadan-${h.y}`, hy: h.y, from: d });
    }
  }
  baseCache.set(year, out);
  return out;
}

/**
 * Mois de Ramadan de l'année précédente à l'année suivante : [{ id, hy, from, to, shift }].
 * La fin est la veille de l'Aïd al-Fitr (décalage de l'Aïd réglé dans les jours fériés pris en compte).
 */
const periodCache = new WeakMap();
export function ramadanPeriods(settings, today = todayISO()) {
  const cfg = ramadanOf(settings);
  const Y = Number(today.slice(0, 4));
  const hc = holidaysOf(settings);
  const key = `${Y}|${JSON.stringify(cfg.shift)}|${JSON.stringify(cfg.confirmed)}|${JSON.stringify(hc.shift)}|${JSON.stringify(hc.confirmed)}|${JSON.stringify(hc.fitrPin || {})}`;
  const holder = settings?.ramadan || DEFAULT_RAMADAN;
  const hit = periodCache.get(holder);
  if (hit?.key === key) return hit.out;
  const fitr = [...yearsAround(Y), Y + YEARS_AHEAD + 1].flatMap(holidaysForYear).filter((h) => h.key === 'fitr');
  const out = yearsAround(Y).flatMap(startsInYear).map((r) => {
    const s = cfg.shift?.[r.id] || 0;
    const f = fitr.find((x) => x.id === `fitr-${r.hy}`);
    const from = addDays(r.from, s);
    const to = f ? addDays(f.from, holidayShift(settings, f.id) - 1) : addDays(from, 28);
    return {
      id: r.id, hy: r.hy, from, to: to < from ? from : to, shift: s,
      confirmed: (cfg.confirmed || []).includes(r.id),
      fitrId: `fitr-${r.hy}`,
      endConfirmed: (hc.confirmed || []).includes(`fitr-${r.hy}`), // fin = veille de l'Aïd al-Fitr confirmé
    };
  });
  periodCache.set(holder, { key, out });
  return out;
}

/** Période de Ramadan qui contient `iso` (null sinon, ou si l'option est désactivée). */
export function ramadanAt(settings, iso) {
  if (!settings?.ramadan?.enabled) return null;
  return ramadanPeriods(settings, iso).find((p) => iso >= p.from && iso <= p.to) || null;
}

/** Ramadan en cours ou prochain (pour l'affichage), même si l'option est désactivée. */
export function nextRamadan(settings, today = todayISO()) {
  return ramadanPeriods(settings, today).find((p) => p.to >= today) || null;
}

const hm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/**
 * Créneaux réservés un jour de Ramadan, au format des activités :
 * [[début, fin, { id, title, type: 'ramadan', start, end }]].
 */
export function ramadanIntervals(iso, settings) {
  if (!ramadanAt(settings, iso)) return [];
  const cfg = ramadanOf(settings);
  const t = prayerTimes(iso, settings?.prayers?.city || 'marrakech');
  const out = [];
  const add = (id, title, a, b) => {
    a = Math.max(0, a);
    b = Math.min(1440, b);
    if (b > a) out.push([a, b, { id: `ramadan-${id}`, title, type: 'ramadan', start: hm(a), end: hm(b) }]);
  };
  const fajr = timeToMin(t.fajr);
  const maghrib = timeToMin(t.maghrib);
  const isha = timeToMin(t.isha);
  if (cfg.suhoor > 0) add('suhoor', 'Shour', fajr - cfg.suhoor, fajr);
  if (cfg.ftour > 0) add('ftour', 'Ftour', maghrib, maghrib + cfg.ftour);
  if (cfg.tarawih > 0) add('tarawih', 'Tarawih', isha, isha + cfg.tarawih);
  return out;
}

const workCache = new WeakMap();
/**
 * Activités d'un jour : pendant le Ramadan, avec l'horaire de travail continu (activités « travail » sur une
 * seule journée) et l'horaire de sommeil décalé (activités « sommeil »), si ces options sont cochées.
 * Hors Ramadan : la liste d'origine, inchangée.
 */
export function commitmentsOn(commitments = [], iso, settings) {
  commitments = resolveListOn(commitments, iso); // horaire de la date : été, semaines A/B, dates précises (#88–#91)
  const list = holidayFiltered(commitments, iso, settings);
  return list === commitments ? ramadanCommitments(commitments, iso, settings) : ramadanCommitments(list, iso, settings, false);
}

/** Jour férié (ou pont) à la date `iso`, quels que soient les réglages généraux : les activités le demandent pour elles-mêmes. */
export function isHolidayDate(settings, iso) {
  return Boolean(iso) && allHolidayPeriods(settings).some((p) => iso >= p.from && iso <= p.to);
}

/** Retire, un jour férié, les activités marquées skipHolidays ; renvoie la liste d'origine sinon. */
const holCache = new WeakMap();
function holidayFiltered(commitments, iso, settings) {
  if (!commitments?.some?.((c) => c?.skipHolidays && !c._exception) || !isHolidayDate(settings, iso)) return commitments;
  const hit = holCache.get(commitments);
  if (hit && hit.settings === settings) return hit.out;
  const out = commitments.filter((c) => !c?.skipHolidays || c._exception); // une date précise réglée l'emporte
  holCache.set(commitments, { settings, out });
  return out;
}

function ramadanCommitments(commitments, iso, settings, cache = true) {
  const cfg = settings?.ramadan;
  const work = cfg?.work && cfg.workStart && cfg.workEnd;
  const sleep = cfg?.sleep && cfg.sleepStart && cfg.sleepEnd && cfg.sleepStart !== cfg.sleepEnd;
  if (!cfg?.enabled || (!work && !sleep) || !ramadanAt(settings, iso)) return commitments;
  const hit = cache && workCache.get(commitments);
  if (hit && hit.cfg === cfg) return hit.out;
  const out = commitments.map((c) =>
    c._exception ? c
    : work && c.type === 'work' && timeToMin(c.end) > timeToMin(c.start)
      ? { ...c, start: cfg.workStart, end: cfg.workEnd, hours: undefined, pause: null, title: `${c.title} (horaire Ramadan)` }
      : sleep && c.type === 'sleep'
        ? { ...c, start: cfg.sleepStart, end: cfg.sleepEnd, hours: undefined, pause: null, title: `${c.title} (horaire Ramadan)` }
        : c
  );
  workCache.set(commitments, { cfg, out });
  return out;
}
