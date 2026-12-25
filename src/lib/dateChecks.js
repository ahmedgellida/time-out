// Alerte « vérifiez la date » : fêtes religieuses et début du Ramadan encore estimés
// (« à confirmer ») qui commencent dans les CHECK_DAYS prochains jours. Le Maroc fixe ces dates à
// l'observation du croissant, annoncée la veille ou l'avant-veille : l'alerte propose de décaler
// d'un jour ou de confirmer, sans passer par les réglages.
import { addDays, diffDays, fmtDate, todayISO } from './dates';
import { RELIGIOUS_HOLIDAYS, confirmHoliday, hijriParts, holidayList, holidaysOf } from './holidays';
import { nextRamadan, ramadanOf } from './ramadan';

export const CHECK_DAYS = 3;

/**
 * Dates à vérifier : [{ id, target: 'holidays'|'ramadan', label, from, to, daysUntil, shift, canShift }],
 * triées par date. id est la clé de décalage et de confirmation (ex. 'fitr-1448', 'ramadan-1448').
 */
export function datesToCheck(settings, today = todayISO(), days = CHECK_DAYS) {
  const cfg = holidaysOf(settings);
  const out = [];
  // Proche : dans les `days` jours, ou dès le soir de l'observation du croissant (#109).
  const near = (from, obs) => from >= today && (diffDays(today, from) <= days || (obs && obs <= today));
  const list = holidayList(settings, today);
  const ids = new Set();
  for (const h of list) {
    const obs = h.kind === 'holiday' && h.religious ? observationDay(h.from, h.key) : null;
    if (h.kind === 'holiday' && h.religious && !h.confirmed && near(h.from, obs)) {
      out.push({ id: h.id, target: 'holidays', label: h.label, from: h.from, to: h.to, shift: h.shift || 0, canShift: true, obs });
      ids.add(h.id);
    }
  }
  if (ramadanOf(settings).enabled) {
    const r = nextRamadan(settings, today);
    const obs = r ? observationDay(r.from) : null;
    if (r && !r.confirmed && near(r.from, obs)) out.push({ id: r.id, target: 'ramadan', label: 'Début du Ramadan', from: r.from, to: r.to, shift: r.shift || 0, canShift: true, obs });
  }
  return out.map((x) => ({ ...x, daysUntil: diffDays(today, x.from) })).sort((a, b) => a.from.localeCompare(b.from));
}

/**
 * Soir de l'observation du croissant pour une fête (clé de RELIGIOUS_HOLIDAYS) ou un début de mois (key absente)
 * commençant à `from` (date estimée) : le 29 du mois hégirien précédent le mois de la fête. Null si inconnu.
 */
export function observationDay(from, key) {
  const r = key ? RELIGIOUS_HOLIDAYS.find((x) => x.key === key) : null;
  const monthStart = addDays(from, -((r?.hd || 1) - 1));
  const prev = addDays(monthStart, -1);
  const h = hijriParts(prev);
  if (!h) return null;
  return h.d >= 30 ? addDays(prev, -1) : prev;
}

/** Heure de la notification du soir de l'observation (après le maghreb, à l'annonce officielle). */
export const OBSERVATION_TIME = '20:30';

/** Notification du soir de l'observation du croissant. */
export function observationNotification(x) {
  return {
    key: `obs:${x.id}`,
    title: `Ce soir : observation du croissant`,
    body: `${x.label} estimé ${fmtDate(x.from, { weekday: 'long', day: 'numeric', month: 'long' })}. Dès l’annonce officielle, confirmez ou décalez d’un jour dans Out-Time.`,
    url: './#/today',
  };
}

/** Réglages à enregistrer pour décaler (d = ±1) ou confirmer (d = 0) une date à vérifier. */
export function checkPatch(settings, item, d) {
  const cur = item.target === 'ramadan' ? ramadanOf(settings) : holidaysOf(settings);
  if (!d) {
    if (item.target === 'holidays') return { holidays: confirmHoliday(settings, item.id, true) };
    return { ramadan: { ...cur, confirmed: [...new Set([...(cur.confirmed || []), item.id])] } };
  }
  const n = Math.max(-2, Math.min(2, (cur.shift?.[item.id] || 0) + d));
  const shift = { ...(cur.shift || {}) };
  if (n) shift[item.id] = n;
  else delete shift[item.id];
  return { [item.target]: { ...cur, shift } };
}

export const checkWhen = (x) =>
  `${x.daysUntil === 0 ? "aujourd'hui" : x.daysUntil === 1 ? 'demain' : `dans ${x.daysUntil} jours`} (${fmtDate(x.from, { weekday: 'long', day: 'numeric', month: 'long' })})`;

/** Notification (2 jours avant, au résumé du matin) pour une date à vérifier. */
export function checkNotification(x) {
  return {
    key: `chk:${x.id}`,
    title: `${x.label} ${checkWhen(x)} : date estimée`,
    body: x.canShift ? 'Vérifiez l’annonce officielle, puis confirmez ou décalez d’un jour dans Out-Time.' : 'Vérifiez la date annoncée, puis confirmez-la dans Out-Time.',
    url: './#/today',
  };
}
