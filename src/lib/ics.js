// Export du planning vers un agenda (Google Agenda, Outlook, Apple Calendrier).
// - buildICS : fichier iCalendar (RFC 5545) des tâches planifiées, à importer ;
// - googleCalendarUrl : lien « ajouter cet événement » pré-rempli pour une tâche.
// Les heures sont converties en UTC depuis l'heure locale de l'appareil.
import { addDays, parseISO, todayISO } from './dates';
import { holidayList } from './holidays';
import { ramadanPeriods } from './ramadan';

const APP_URL = 'https://ahmedgellida.github.io/time-out/';
const p2 = (n) => String(n).padStart(2, '0');

export const utcStamp = (d) =>
  `${d.getUTCFullYear()}${p2(d.getUTCMonth() + 1)}${p2(d.getUTCDate())}T${p2(d.getUTCHours())}${p2(d.getUTCMinutes())}${p2(d.getUTCSeconds())}Z`;
const dayStamp = (iso) => iso.replaceAll('-', '');

/** Début et fin d'une tâche (null si elle n'a pas d'heure). */
export function taskSpan(t) {
  if (!t.date || !t.startTime) return null;
  const [h, m] = t.startTime.split(':').map(Number);
  const start = parseISO(t.date);
  start.setHours(h, m, 0, 0);
  return { start, end: new Date(start.getTime() + Math.max(5, t.estimatedMinutes || 30) * 60000) };
}

const esc = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Replie une ligne à 75 octets (UTF-8), sans couper un caractère. */
function fold(line) {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts = [];
  let cur = '';
  let bytes = 0;
  for (const ch of line) {
    const b = enc.encode(ch).length;
    if (bytes + b > (parts.length ? 74 : 75)) {
      parts.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  parts.push(cur);
  return parts.join('\r\n ');
}

function details(t, idx) {
  const goal = idx.goalById[t.goalId];
  const ms = t.milestoneId ? idx.milestoneById?.[t.milestoneId] : null;
  return [goal && `Objectif : ${goal.title}`, ms && `Étape : ${ms.title}`, t.notes, `Time-Out : ${APP_URL}#/today`].filter(Boolean).join('\n');
}

export const PERIODS = [
  { value: 7, label: '7 prochains jours' },
  { value: 30, label: '30 prochains jours' },
  { value: 90, label: '3 prochains mois' },
  { value: 0, label: 'Tout ce qui est planifié' },
];

/** Tâches exportées : non terminées, datées entre aujourd'hui et aujourd'hui + days (0 = sans limite). */
export function exportableTasks(state, { days = 30, allDay = false } = {}) {
  const from = todayISO();
  const to = days ? addDays(from, days - 1) : '9999-12-31';
  return state.tasks
    .filter((t) => t.status !== 'done' && t.date && t.date >= from && t.date <= to && (t.startTime || allDay))
    .sort((a, b) => (a.date + (a.startTime || '')).localeCompare(b.date + (b.startTime || '')));
}

/**
 * Jours fériés, ponts, Ramadan et périodes communes (datées ou annuelles) qui chevauchent
 * la période exportée, en événements « journée entière » : [{ uid, title, from, to, note }].
 */
export function exportablePeriods(state, { days = 30 } = {}) {
  const from = todayISO();
  const to = addDays(from, (days || 365) - 1);
  const s = state.settings || {};
  const out = [];
  const add = (uid, title, a, b, note) => {
    if (a <= to && b >= from) out.push({ uid, title, from: a, to: b, note });
  };
  for (const h of holidayList(s, from)) {
    add(`${h.id}`, h.label, h.from, h.to, h.religious && !h.confirmed ? 'Jour férié (date estimée)' : h.kind === 'bridge' ? 'Pont' : 'Jour férié');
  }
  if (s.ramadan?.enabled) for (const r of ramadanPeriods(s, from)) add(r.id, 'Ramadan', r.from, r.to, r.confirmed ? 'Ramadan' : 'Dates estimées');
  const Y = Number(from.slice(0, 4));
  (s.habitPauses || []).forEach((p, i) => {
    if (!p.from || !p.to) return;
    const title = p.label || 'Période commune';
    if (!p.yearly) return add(`shared-${i}-${p.from}`, title, p.from, p.to, 'Période commune');
    const wrap = p.to.slice(5) < p.from.slice(5);
    for (const y of [Y - 1, Y, Y + 1]) add(`shared-${i}-${y}`, title, `${y}-${p.from.slice(5)}`, `${wrap ? y + 1 : y}-${p.to.slice(5)}`, 'Période commune (chaque année)');
  });
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

/**
 * Fichier .ics. Chaque tâche garde le même UID d'un export à l'autre, avec un SEQUENCE
 * croissant (date de modification) : un agenda qui gère les mises à jour remplace l'événement.
 * lead : minutes d'alarme avant le début (-1 = aucune).
 */
export function buildICS(state, idx, { days = 30, lead = 5, allDay = false, periods = false, now = new Date() } = {}) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Time-Out//Planning//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Time-Out'];
  const tasks = exportableTasks(state, { days, allDay });
  for (const t of tasks) {
    const span = taskSpan(t);
    const goal = idx.goalById[t.goalId];
    lines.push(
      'BEGIN:VEVENT',
      `UID:${t.id}@stepstime`,
      `DTSTAMP:${utcStamp(now)}`,
      `SEQUENCE:${Math.max(0, Math.floor((t.updatedAt || 0) / 1000) - 1700000000)}`,
      ...(span ? [`DTSTART:${utcStamp(span.start)}`, `DTEND:${utcStamp(span.end)}`] : [`DTSTART;VALUE=DATE:${dayStamp(t.date)}`, `DTEND;VALUE=DATE:${dayStamp(addDays(t.date, 1))}`]),
      `SUMMARY:${esc(t.title)}`,
      `DESCRIPTION:${esc(details(t, idx))}`,
      ...(t.location ? [`LOCATION:${esc(t.location)}`] : []),
      ...(goal ? [`CATEGORIES:${esc(goal.title)}`] : []),
      'TRANSP:OPAQUE'
    );
    if (span && lead >= 0) {
      lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(t.title)}`, `TRIGGER:-PT${lead}M`, 'END:VALARM');
    }
    lines.push('END:VEVENT');
  }
  const extra = periods ? exportablePeriods(state, { days }) : [];
  for (const p of extra) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:period-${p.uid}@stepstime`,
      `DTSTAMP:${utcStamp(now)}`,
      `DTSTART;VALUE=DATE:${dayStamp(p.from)}`,
      `DTEND;VALUE=DATE:${dayStamp(addDays(p.to, 1))}`,
      `SUMMARY:${esc(p.title)}`,
      `DESCRIPTION:${esc(`${p.note} · Time-Out`)}`,
      'TRANSP:TRANSPARENT',
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');
  return { text: lines.map(fold).join('\r\n') + '\r\n', count: tasks.length + extra.length };
}

export function downloadICS(text, name = `time-out-${todayISO()}.ics`) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Lien Google Agenda pré-rempli (s'ouvre dans l'appli Google Agenda sur téléphone). */
export function googleCalendarUrl(t, idx) {
  const span = taskSpan(t);
  const dates = span ? `${utcStamp(span.start)}/${utcStamp(span.end)}` : `${dayStamp(t.date)}/${dayStamp(addDays(t.date, 1))}`;
  const q = new URLSearchParams({ action: 'TEMPLATE', text: t.title, dates, details: details(t, idx), ...(t.location ? { location: t.location } : {}) });
  return `https://calendar.google.com/calendar/render?${q}`;
}
