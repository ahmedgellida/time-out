// Rappels des tâches du jour.
// Aucun serveur : les rappels sont calculés sur l'appareil tant que Time-Out est ouvert
// (onglet, fenêtre ou application installée encore active en arrière-plan).
// Les réglages et l'historique restent propres à chaque appareil (non synchronisés).
import { haptic } from './haptic';
import { addDays, fmtMinutes, minToTime, timeToMin, todayISO } from './dates';
import { doneDates, habitNotice, habitTasksOn, habitsForDay } from './habits';
import { pendingReport, pendingTitle } from './monthlyReport';
import { pendingReview } from './reviewReminder';
import { deadlineNotification, deadlineReminderOf, upcomingDeadlines } from './deadlines';
import { holidayEveNotification, holidaysOf } from './holidays';
import { OBSERVATION_TIME, checkNotification, datesToCheck, observationNotification } from './dateChecks';
import { eventNotices } from './eventReminders';
import { eveningSummary } from './evening';
import { dayConflictList } from './conflicts';
import { directionsUrl } from './location';

const CFG_KEY = 'stepstime-reminders';
const LOG_KEY = 'stepstime-reminders-log';

// alarm : alerte insistante (vibration longue, nouvelle alerte même si elle en remplace une autre) ;
// keep : la notification reste affichée jusqu'à ce qu'on la touche (tâches et habitudes).
// early : alerte supplémentaire plus tôt (min avant ; 1440 = la veille à la même heure ; 0 = non) ;
// nudge / nudgeAfter / nudgeCount : relances (1 à 5) toutes les nudgeAfter min tant que la tâche n'est ni faite ni
// chronométrée (ou l'événement pas coché) ; le programme est recalculé à chaque modification, ce qui les arrête ;
// endAlert : alerte à la fin prévue d'une tâche (début + durée estimée) ;
// untimed / untimedTimes : rappels en journée des tâches du jour sans heure encore à faire.
export const DEFAULT_REMINDERS = {
  enabled: false, lead: 5, exact: true, morning: true, morningTime: '08:00', evening: true, eveningTime: '21:00', alarm: true, keep: true,
  early: 60, nudge: true, nudgeAfter: 15, nudgeCount: 5, quiet: true, quietFrom: '22:00', quietTo: '07:00', quietStrict: false, endAlert: true, untimed: true, untimedTimes: ['14:00', '18:00'],
};

/**
 * Heures calmes (quiet, quietFrom → quietTo, à cheval sur minuit possible) : `min` = minutes depuis minuit.
 * Par défaut elles suspendent les alertes complémentaires ; avec quietStrict, toutes les alertes.
 */
export function inQuiet(cfg, min) {
  const c = { ...DEFAULT_REMINDERS, ...cfg };
  if (!c.quiet || !c.quietFrom || !c.quietTo) return false;
  const m = ((min % 1440) + 1440) % 1440;
  const a = timeToMin(c.quietFrom);
  const b = timeToMin(c.quietTo);
  if (a === b) return false;
  return a < b ? m >= a && m < b : m >= a || m < b;
}

/** Suffixes des alertes complémentaires d'une tâche ou d'un événement (clés « t:… » / « h:… »). */
export const EARLY_SUFFIX = ':tot';
export const NUDGE_SUFFIX = ':relance';
export const MAX_NUDGES = 5;
/** Clé d'une relance : « …:relance » (1re), puis « …:relance2 » … « …:relance5 ». */
export const isNudgeKey = (key = '') => /:relance\d*$/.test(String(key).split('|snooze|')[0]);
const nudgeKey = (key, i) => `${key}${NUDGE_SUFFIX}${i > 1 ? i : ''}`;
export const END_SUFFIX = ':fin';

const leadLabel = (m) => (m >= 1440 ? 'Demain' : `Dans ${fmtMinutes(m)}`);
const plural = (n, w) => `${n} ${w}${n > 1 ? 's' : ''}`;

/**
 * Alertes complémentaires d'une journée : plus tôt, relance, fin de tâche, tâches sans heure.
 * Chaque entrée : { key, min (minutes depuis minuit le jour `date`, négatif = la veille), kind, title, body, url, taskId?, habitId? }.
 * Partagé par les rappels locaux (application ouverte) et le programme envoyé au serveur (application fermée).
 */
export function extraAlerts(state, idx, cfg, date) {
  const c = { ...DEFAULT_REMINDERS, ...cfg };
  const out = [];
  const tasks = state.tasks.filter((t) => t.date === date && open(t));
  const hDone = doneDates(state.habitLogs);
  const habitAt = {};
  const early = Number(c.early) || 0;
  const wantEarly = early > (Number(c.lead) || 0);
  const after = Math.max(5, Number(c.nudgeAfter) || 15);
  const count = Math.max(1, Math.min(MAX_NUDGES, Number(c.nudgeCount) || 1));
  // Relances n° 1…count, toutes les `after` min, sans dépasser minuit ni tomber à la minute d'une autre alerte (skip).
  const nudges = (start, skip) =>
    Array.from({ length: count }, (_, j) => ({ i: j + 1, min: start + after * (j + 1) })).filter((n) => n.min < 1440 && n.min !== skip);
  const nth = (i) => (count > 1 ? `Relance ${i}/${count} · ` : '');
  const win = Math.min(GRACE, after - 1); // fenêtre locale : deux relances ne partent jamais ensemble

  for (const h of habitsForDay(state, date)) {
    if (!h.time || hDone[h.id]?.has(date)) continue;
    habitAt[h.id] = h.time;
    const start = timeToMin(h.time);
    const key = `h:${h.id}:${date}`;
    const n = habitNotice(h, habitTasksOn(state, h.id, date));
    if (wantEarly) out.push({ key: key + EARLY_SUFFIX, min: start - early, kind: 'habit', habitId: h.id, minutes: h.minutes, title: n.title, body: `${leadLabel(early)} à ${h.time} · ${n.body}`, url: './#/habits' });
    if (c.nudge !== false)
      for (const z of nudges(start)) out.push({ key: nudgeKey(key, z.i), min: z.min, win, kind: 'habit', habitId: h.id, minutes: h.minutes, title: n.title, body: `${nth(z.i)}Prévu à ${h.time} · pas encore fait ?`, url: './#/habits' });
  }

  for (const t of tasks) {
    if (!t.startTime) continue;
    if (t.habitId && habitAt[t.habitId] === t.startTime) continue; // annoncée avec son événement
    const start = timeToMin(t.startTime);
    const key = `t:${t.id}:${t.startTime}`;
    const goal = idx.goalById?.[t.goalId];
    const extra = [fmtMinutes(t.estimatedMinutes), t.location && `📍 ${t.location}`, goal?.title].filter(Boolean);
    const running = state.activeTimer?.taskId === t.id;
    const started = running || (idx.actualByTask?.[t.id] || 0) > 0;
    if (wantEarly) out.push({ key: key + EARLY_SUFFIX, min: start - early, kind: 'task', taskId: t.id, title: t.title, body: [`${leadLabel(early)} à ${t.startTime}`, ...extra].join(' · '), url: './#/today' });
    if (c.nudge !== false && !started) {
      const end = c.endAlert !== false && t.estimatedMinutes > 0 ? start + t.estimatedMinutes : null; // la fin prévue a sa propre alerte
      for (const z of nudges(start, end))
        out.push({ key: nudgeKey(key, z.i), min: z.min, win, kind: 'task', taskId: t.id, title: t.title, body: [`${nth(z.i)}Prévue à ${t.startTime} · pas encore commencée ?`, goal?.title].filter(Boolean).join(' · '), url: './#/today' });
    }
    if (c.endAlert !== false && t.estimatedMinutes > 0 && start + t.estimatedMinutes < 1440)
      out.push({
        key: key + END_SUFFIX,
        min: start + t.estimatedMinutes,
        kind: 'task',
        taskId: t.id,
        title: t.title,
        body: [`Fin prévue (${minToTime(start + t.estimatedMinutes)})`, running ? 'chronomètre en cours' : `${fmtMinutes(t.estimatedMinutes)} prévues`, 'terminée ou à prolonger ?'].join(' · '),
        url: './#/today',
      });
  }

  // Alerte de départ (#67) : « Partez maintenant » à début − temps de trajet, pour les éléments avec lieu.
  const depart = (key, start, travel, what, time, location, url, extra) => {
    if (!(travel > 0) || !location) return;
    out.push({
      key: `${key}:depart:${travel}`,
      min: start - travel,
      kind: 'depart',
      title: `🚗 Partez maintenant · ${what}`,
      body: [`Pour arriver à ${time}`, `${fmtMinutes(travel)} de trajet`, `📍 ${location}`].join(' · '),
      dirUrl: directionsUrl(location, url),
      // Toucher l'alerte ouvre l'itinéraire Google Maps (lu par public/sw.js).
      url: directionsUrl(location, url) ? `./?go=${encodeURIComponent(directionsUrl(location, url))}#/today` : './#/today',
      ...extra,
    });
  };
  for (const t of tasks) {
    if (!t.startTime || state.activeTimer?.taskId === t.id || (idx.actualByTask?.[t.id] || 0) > 0) continue;
    depart(`t:${t.id}:${t.startTime}`, timeToMin(t.startTime), Number(t.travelMinutes) || 0, t.title, t.startTime, t.location, t.locationUrl, { taskId: t.id });
  }
  for (const h of habitsForDay(state, date)) {
    if (!h.time || hDone[h.id]?.has(date)) continue;
    depart(`h:${h.id}:${date}`, timeToMin(h.time), Number(h.travelMinutes) || 0, h.title, h.time, h.location, h.locationUrl, { habitId: h.id });
  }

  // Trajet impossible : alerte 30 min avant le départ nécessaire, pour avancer ou reprogrammer à temps.
  for (const x of dayConflictList(state, date)) {
    const leave = x.item.a - (x.need?.min || 0);
    out.push({
      key: `x:${x.key}:${x.item.a}`,
      min: Math.max(0, leave - 30),
      kind: 'conflict',
      title: `⚠ Trajet impossible · ${x.item.title}`,
      body: `${x.msg} Ouvrez Time-Out pour reprogrammer.`,
      url: './#/today',
    });
  }

  if (c.untimed !== false) {
    const loose = tasks.filter((t) => !t.startTime);
    if (loose.length) {
      const total = loose.reduce((s2, t) => s2 + (t.estimatedMinutes || 0), 0);
      (c.untimedTimes || []).filter(Boolean).forEach((time, i) => {
        out.push({
          key: `u:${date}:${i}`,
          min: timeToMin(time),
          kind: 'untimed',
          title: `${plural(loose.length, 'tâche')} sans heure à faire${total ? ` · ${fmtMinutes(total)}` : ''}`,
          body: loose.slice(0, 3).map((t) => t.title).join(', ') + (loose.length > 3 ? '…' : ''),
          url: './#/today',
        });
      });
    }
  }
  // Heures calmes : alertes complémentaires suspendues (sauf l'alerte de départ, demandée pour cet élément).
  return out.filter((x) => x.kind === 'depart' || !inQuiet(c, x.min));
}

const open = (t) => t.status !== 'done' && t.status !== 'postponed';

/** Seconde alerte à l'heure exacte (en plus de celle « X min avant ») : clé suffixée « :pile ». */
export const EXACT_SUFFIX = ':pile';
export const wantsExact = (cfg) => Boolean(cfg.exact !== false && cfg.lead > 0);

/** Vibrations (ms : vibre, pause, vibre…). */
export const VIBRATE_ALARM = [600, 200, 600, 200, 600, 200, 1000];
export const VIBRATE_SOFT = [200, 100, 200];

/** Options d'affichage d'une notification selon le style choisi (mêmes règles que public/sw.js). */
export function notifStyle(key = '', cfg = getReminderConfig()) {
  const timed = key.startsWith('t:') || key.startsWith('h:') || key.startsWith('test');
  return {
    vibrate: cfg.alarm ? VIBRATE_ALARM : VIBRATE_SOFT,
    renotify: Boolean(cfg.alarm && key),
    requireInteraction: Boolean(cfg.keep && timed),
    silent: false,
  };
}

/** Le service worker (notifications application fermée) ne lit pas localStorage : copie du style dans le cache. */
export async function shareNotifPrefs(cfg = getReminderConfig()) {
  try {
    const c = await caches.open('stepstime-prefs');
    await c.put('./__notif-prefs', new Response(JSON.stringify({ alarm: Boolean(cfg.alarm), keep: Boolean(cfg.keep), local: Boolean(cfg.enabled) }), { headers: { 'Content-Type': 'application/json' } }));
  } catch {
    /* navigateur sans Cache Storage : le service worker garde son style par défaut (insistant) */
  }
}
/**
 * Alerte dans l'application ouverte : vibration + court carillon (le rappel serveur n'est pas
 * affiché quand Time-Out est à l'écran, c'est donc la seule alerte audible à ce moment-là).
 * iPhone : Safari bloque le son tant qu'il n'a pas été « débloqué » par un toucher, et n'a pas
 * d'API Vibration. unlockAlarmAudio() est donc appelé au premier toucher (voir ReminderManager),
 * et un retour haptique de secours remplace la vibration.
 */
let audioCtx = null;
function ctx() {
  const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  if (!audioCtx || audioCtx.state === 'closed') audioCtx = new AC();
  return audioCtx;
}
/** À appeler pendant un geste de l'utilisateur : rend le carillon audible ensuite (Safari, Chrome). */
export function unlockAlarmAudio() {
  try {
    const c = ctx();
    if (!c) return false;
    if (c.state !== 'running') c.resume?.();
    // Un son vide joué pendant le geste suffit à débloquer Safari pour la suite.
    const b = c.createBuffer(1, 1, 22050);
    const src = c.createBufferSource();
    src.buffer = b;
    src.connect(c.destination);
    src.start(0);
    return c.state === 'running';
  } catch {
    return false;
  }
}
export const alarmAudioReady = () => Boolean(audioCtx && audioCtx.state === 'running');

export function alarmInApp(cfg = getReminderConfig()) {
  const pattern = cfg.alarm ? VIBRATE_ALARM : VIBRATE_SOFT;
  try {
    if (typeof navigator.vibrate === 'function') navigator.vibrate(pattern);
    else {
      // iPhone : petits « tics » haptiques au rythme de la vibration (Safari 18 et plus).
      let t = 0;
      pattern.forEach((ms, i) => {
        if (i % 2 === 0) for (let k = 0; k < Math.max(1, Math.round(ms / 200)); k++) setTimeout(() => haptic(), t + k * 120);
        t += ms;
      });
    }
  } catch {
    /* pas de vibreur */
  }
  try {
    const c = ctx();
    if (!c) return;
    // Alerte insistante : sonner même téléphone en mode silencieux (iPhone, Safari 17 et plus).
    try {
      if (navigator.audioSession) navigator.audioSession.type = cfg.alarm ? 'playback' : 'auto';
    } catch {
      /* non pris en charge */
    }
    c.resume?.();
    const t0 = c.currentTime + 0.05;
    const notes = cfg.alarm ? [880, 1175, 880, 1175, 1568, 0, 880, 1175, 880, 1175, 1568] : [880, 1175];
    notes.forEach((f, i) => {
      if (!f) return;
      const o = c.createOscillator();
      const g = c.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      const t = t0 + i * 0.28;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
      o.connect(g).connect(c.destination);
      o.start(t);
      o.stop(t + 0.27);
    });
  } catch {
    /* son bloqué par le navigateur : la vibration et l'encadré restent */
  }
}
/** Un rappel manqué de plus de GRACE minutes (appli fermée) n'est plus envoyé. */
export const GRACE = 15;

const read = (k, d) => {
  try {
    return JSON.parse(localStorage.getItem(k)) ?? d;
  } catch {
    return d;
  }
};

export const getReminderConfig = () => ({ ...DEFAULT_REMINDERS, ...read(CFG_KEY, {}) });
export const setReminderConfig = (cfg) => {
  localStorage.setItem(CFG_KEY, JSON.stringify(cfg));
  shareNotifPrefs({ ...DEFAULT_REMINDERS, ...cfg });
};

/** Historique : { clé: 'sent' | horodatage de report (ms) }, uniquement pour aujourd'hui. */
export function getLog(today = todayISO()) {
  const log = read(LOG_KEY, {});
  return log.day === today ? log : { day: today };
}
export const saveLog = (log) => localStorage.setItem(LOG_KEY, JSON.stringify(log));

export const notifSupported = () => typeof window !== 'undefined' && 'Notification' in window;
export const notifPermission = () => (notifSupported() ? Notification.permission : 'unsupported');


/**
 * Rappels à envoyer maintenant.
 * - une tâche datée du jour avec heure de début : entre (début − avance) et (début + GRACE) ;
 * - le résumé du matin : entre l'heure choisie et 3 h après, s'il reste des tâches.
 * - le bilan du mois écoulé (et, en janvier, celui de l'année) : une fois par appareil, à partir de l'heure
 *   du résumé du matin, du 1er au 7, tant qu'il n'a pas été ouvert (cfg.reportNotified / cfg.yearNotified).
 * Une entrée reportée revient à son heure de report, sans délai de grâce.
 */
export function dueReminders(state, idx, cfg, log, now = new Date()) {
  if (!cfg.enabled) return [];
  const today = todayISO();
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const ms = now.getTime();
  const out = [];
  const ready = (key, inWindow) => {
    const v = log[key];
    if (v === 'sent') return false;
    if (typeof v === 'number') return ms >= v;
    return inWindow;
  };

  const todays = state.tasks.filter((t) => t.date === today && open(t));
  // Habitudes à heure fixe non cochées : leur alerte annonce aussi leurs tâches (pas d'alerte en double à la même heure).
  const hDone = doneDates(state.habitLogs);
  const habitAt = {};
  for (const h of habitsForDay(state, today)) if (h.time && !hDone[h.id]?.has(today)) habitAt[h.id] = h.time;
  for (const t of todays) {
    if (!t.startTime || state.activeTimer?.taskId === t.id) continue;
    if (t.habitId && habitAt[t.habitId] === t.startTime) continue;
    const start = timeToMin(t.startTime);
    const key = `t:${t.id}:${t.startTime}`;
    const goal = idx.goalById[t.goalId];
    const exact = wantsExact(cfg);
    // Alerte à l'heure pile : remplace l'alerte « avant » si celle-ci n'a pas pu partir à temps.
    if (exact && ready(key + EXACT_SUFFIX, nowMin >= start && nowMin <= start + GRACE)) {
      if (!log[key]) log[key] = 'sent';
      out.push({
        key: key + EXACT_SUFFIX,
        kind: 'task',
        taskId: t.id,
        title: t.title,
        body: [`C'est l'heure (${t.startTime})`, fmtMinutes(t.estimatedMinutes), goal?.title].filter(Boolean).join(' · '),
      });
      continue;
    }
    if (!ready(key, nowMin >= start - cfg.lead && (exact ? nowMin < start : nowMin <= start + GRACE))) continue;
    const delta = start - nowMin;
    out.push({
      key,
      kind: 'task',
      taskId: t.id,
      title: t.title,
      body: [
        delta > 0 ? `Dans ${delta} min (${t.startTime})` : delta === 0 ? `Maintenant (${t.startTime})` : `Prévue à ${t.startTime}`,
        fmtMinutes(t.estimatedMinutes),
        t.location && `📍 ${t.location}`,
        goal?.title,
      ]
        .filter(Boolean)
        .join(' · '),
    });
  }

  // Habitudes à heure fixe, non cochées aujourd'hui.
  for (const h of habitsForDay(state, today)) {
    if (!h.time || hDone[h.id]?.has(today)) continue;
    const start = timeToMin(h.time);
    const key = `h:${h.id}:${today}`;
    const n = habitNotice(h, habitTasksOn(state, h.id, today));
    const exact = wantsExact(cfg);
    if (exact && ready(key + EXACT_SUFFIX, nowMin >= start && nowMin <= start + GRACE)) {
      if (!log[key]) log[key] = 'sent';
      out.push({ key: key + EXACT_SUFFIX, kind: 'habit', habitId: h.id, minutes: h.minutes, title: n.title, body: `C'est l'heure · ${n.body}` });
      continue;
    }
    if (!ready(key, nowMin >= start - cfg.lead && (exact ? nowMin < start : nowMin <= start + GRACE))) continue;
    out.push({ key, kind: 'habit', habitId: h.id, minutes: h.minutes, title: n.title, body: n.body });
  }

  // Alertes complémentaires (plus tôt, relance, fin, tâches sans heure) : aujourd'hui, et demain pour « la veille ».
  for (const [date, shift] of [[today, 0], [addDays(today, 1), 1440]]) {
    for (const x of extraAlerts(state, idx, cfg, date)) {
      const m = x.min + shift - nowMin; // minutes écoulées depuis l'heure de l'alerte : m ≤ 0 → passée
      const win = x.win ?? (x.kind === 'untimed' ? 60 : GRACE);
      if (!ready(x.key, m <= 0 && m >= -win)) continue;
      const { min, win: w, ...rest } = x; // eslint-disable-line no-unused-vars
      out.push(rest);
    }
  }

  // Événements à venir (anniversaires, déclarations, fêtes…) : à l'heure du résumé du matin.
  {
    const m = timeToMin(cfg.morningTime || '08:00');
    for (const e of eventNotices(state, today)) {
      if (!ready(e.key, nowMin >= m && nowMin <= m + 180)) continue;
      out.push({ key: e.key, kind: 'event', title: e.title, body: e.body, url: e.url });
    }
  }

  if (cfg.morning && todays.length) {
    const m = timeToMin(cfg.morningTime);
    const key = `m:${today}`;
    if (ready(key, nowMin >= m && nowMin <= m + 180)) {
      const total = todays.reduce((s, t) => s + (t.estimatedMinutes || 0), 0);
      const first = todays.filter((t) => t.startTime).sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
      out.push({
        key,
        kind: 'morning',
        title: `${todays.length} tâche${todays.length > 1 ? 's' : ''} aujourd'hui · ${fmtMinutes(total)}`,
        body: first ? `Première : ${first.title} à ${first.startTime}` : todays.slice(0, 3).map((t) => t.title).join(', '),
      });
    }
  }
  // Résumé du soir : fait / reste / demain (3 h de fenêtre).
  if (cfg.evening !== false) {
    const m = timeToMin(cfg.eveningTime || '21:00');
    const key = `e:${today}`;
    const n = nowMin >= m && nowMin <= m + 180 ? eveningSummary(state, today) : null;
    if (n && ready(key, true)) out.push({ key, kind: 'evening', url: './#/today', ...n });
  }
  // Revue hebdomadaire : une fois par jour au plus, tant qu'elle n'est pas enregistrée.
  const rv = pendingReview(state, idx, now, cfg.morningTime || '08:00');
  if (rv && ready(`v:${rv.week}`, true)) out.push({ key: `v:${rv.week}`, kind: 'review', week: rv.week, url: './#/review', title: rv.title, body: rv.body });

  // Échéances : à partir de l'heure du résumé du matin, une notification groupée pour les étapes et objectifs
  // qui entrent dans un nouveau stade (proche, aujourd'hui, dépassée) ; cfg.deadlineNotified retient ceux déjà annoncés.
  const dr = deadlineReminderOf(state.settings);
  if (dr.enabled && nowMin >= timeToMin(cfg.morningTime || '08:00')) {
    const seen = new Set(cfg.deadlineNotified || []);
    const fresh = upcomingDeadlines(state, idx, today, dr.days).filter((d) => !seen.has(d.key));
    const n = deadlineNotification(fresh);
    if (n && ready(`dl:${today}`, true)) {
      out.push({ key: `dl:${today}`, kind: 'deadline', deadlineKeys: fresh.map((d) => d.key), goalId: fresh.length === 1 ? fresh[0].goalId : null, url: fresh.length === 1 ? `./#/goal/${fresh[0].goalId}` : './#/today', ...n });
    }
  }

  // Date estimée à vérifier : à partir du résumé du matin, 2 jours avant (ou plus tard si l'appli était fermée).
  if (nowMin >= timeToMin(cfg.morningTime || '08:00')) {
    for (const x of datesToCheck(state.settings, today).filter((y) => y.daysUntil <= 2)) {
      const n = checkNotification(x);
      if (ready(n.key, true)) out.push({ ...n, kind: 'holiday' });
    }
  }

  // Soir de l'observation du croissant (#109) : à 20:30 (3 h de fenêtre).
  {
    const at = timeToMin(OBSERVATION_TIME);
    for (const x of datesToCheck(state.settings, today).filter((y) => y.obs === today)) {
      const n = observationNotification(x);
      if (ready(n.key, nowMin >= at && nowMin <= at + 180)) out.push({ ...n, kind: 'holiday' });
    }
  }

  // Veille d'un jour férié, ou d'un pont : à l'heure choisie (3 h de fenêtre).
  const he = holidayEveNotification(state, today);
  if (he) {
    const at = timeToMin(holidaysOf(state.settings).eveTime || '19:00');
    if (ready(he.key, nowMin >= at && nowMin <= at + 180)) out.push({ ...he, kind: 'holiday' });
  }

  const rep = pendingReport(state, idx, today);
  const fresh = rep && ((rep.month && cfg.reportNotified !== rep.month.ym) || (rep.year && cfg.yearNotified !== rep.year.year));
  if (fresh && nowMin >= timeToMin(cfg.morningTime || '08:00')) {
    const key = `r:${rep.month?.ym || ''}:${rep.year?.year || ''}`;
    if (ready(key, true)) {
      out.push({
        key,
        kind: 'report',
        ym: rep.month?.ym || null,
        year: rep.year?.year || null,
        url: rep.year ? './#/stats/report-year' : './#/stats/report',
        title: pendingTitle(rep),
        body: (rep.year || rep.month).summary,
      });
    }
  }
  if (cfg.quietStrict && inQuiet(cfg, nowMin)) return []; // silence total
  return out;
}

/** Boutons d'une notification (tâche : Démarrer / +10 min ; habitude : Fait / +10 min). Voir public/sw.js. */
export function notifActions(key = '') {
  if (/:depart:\d+$/.test(key.split('|snooze|')[0])) return [{ action: 'route', title: '🧭 Itinéraire' }, { action: 'snooze', title: '+10 min' }];
  if (key.startsWith('t:') && key.split('|snooze|')[0].endsWith(END_SUFFIX)) return [{ action: 'done', title: '✓ Terminée' }, { action: 'snooze', title: '+10 min' }];
  if (key.startsWith('t:') && isNudgeKey(key)) return [{ action: 'start', title: '▶ Démarrer' }, { action: 'later', title: '⏰ Reporter' }];
  if (key.startsWith('t:')) return [{ action: 'start', title: '▶ Démarrer' }, { action: 'snooze', title: '+10 min' }];
  if (key.startsWith('h:')) return [{ action: 'done', title: '✓ Fait' }, { action: 'snooze', title: '+10 min' }];
  return [];
}

/** Action demandée depuis une notification → { kind, id, date? } (null si la clé n'est pas reconnue). */
export function parseReminderKey(key = '') {
  const base = String(key).split('|snooze|')[0];
  const [p, id, rest] = base.split(':');
  if (p === 't' && id) return { kind: 'task', id };
  if (p === 'h' && id) return { kind: 'habit', id, date: rest || null };
  return null;
}

/** Notification système (via le service worker si possible : obligatoire sur Android). */
export async function systemNotify({ key, title, body, url }) {
  if (notifPermission() !== 'granted') return false;
  const opts = { body, tag: key, icon: './icon-192.png', badge: './icon-192.png', data: { url: url || './#/today', key }, timestamp: Date.now(), ...notifStyle(key) };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.showNotification(title, { ...opts, actions: notifActions(key) });
      return true;
    }
    new Notification(title, opts);
    return true;
  } catch {
    return false;
  }
}
