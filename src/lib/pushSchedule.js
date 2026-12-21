// Programme des rappels envoyés par le serveur (notifications push, application fermée).
// Calculé sur l'appareil à partir des données synchronisées, pour les PUSH_DAYS prochains jours,
// avec les réglages de rappel de l'appareil destinataire. Les clés reprennent celles des rappels
// locaux (lib/reminders.js) : une notification locale et une notification push d'un même rappel
// portent la même étiquette, la seconde remplace la première au lieu de s'y ajouter.
import { addDays, fmtMinutes, toISO } from './dates';
import { doneDates, habitNotice, habitTasksOn, habitsForDay } from './habits';
import { pendingReview } from './reviewReminder';
import { deadlineNotification, deadlineReminderOf, upcomingDeadlines } from './deadlines';
import { pendingReport, pendingTitle } from './monthlyReport';
import { departureLabel, departureRisks } from './departures';
import { DEFAULT_REMINDERS, END_SUFFIX, EARLY_SUFFIX, EXACT_SUFFIX, GRACE, extraAlerts, inQuiet, isNudgeKey, wantsExact } from './reminders';
import { holidayEveNotification, holidaysOf } from './holidays';
import { OBSERVATION_TIME, checkNotification, datesToCheck, observationNotification } from './dateChecks';
import { eventNotices } from './eventReminders';
import { autoFillNotice } from './taskAnchor';
import { eveningSummary } from './evening';

export const PUSH_DAYS = 3;
const open = (t) => t.status !== 'done' && t.status !== 'postponed';
/** Instant local « date + HH:MM » (moins `minus` minutes). */
const at = (date, time, minus = 0) => {
  const d = new Date(`${date}T${time}:00`);
  d.setMinutes(d.getMinutes() - minus);
  return d;
};

/**
 * Rappels à programmer : [{ key, fireAt (ISO UTC), title, body, url }], triés par heure.
 * cfg : réglages de rappel de l'appareil (avance, résumé du matin, notifications discrètes).
 */
export function upcomingPushes(state, idx, cfg = {}, now = new Date(), days = PUSH_DAYS) {
  const c = { ...DEFAULT_REMINDERS, ...cfg };
  const morning = c.morningTime || '08:00';
  const today = toISO(now);
  const minMs = now.getTime() - GRACE * 60000;
  const out = [];
  const push = (key, when, title, body, url) => {
    if (when.getTime() >= minMs) out.push({ key, fireAt: when.toISOString(), title, body: body || '', url: (url || './#/today').replace(/^\.\/\?/, './&') }); // le serveur ajoute « ?n=… » devant
  };
  const hDone = doneDates(state.habitLogs);
  const announced = new Set(c.deadlineNotified || []);

  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const tasks = state.tasks.filter((t) => t.date === date && open(t));

    // Habitudes à heure fixe non cochées : leur alerte annonce aussi leurs tâches du jour.
    const habitAt = {};
    for (const h of habitsForDay(state, date)) {
      if (!h.time || hDone[h.id]?.has(date)) continue;
      habitAt[h.id] = h.time;
      const n = habitNotice(h, habitTasksOn(state, h.id, date));
      push(`h:${h.id}:${date}`, at(date, h.time, c.lead), n.title, n.body, './#/habits');
      if (wantsExact(c)) push(`h:${h.id}:${date}${EXACT_SUFFIX}`, at(date, h.time, 0), n.title, `C'est l'heure · ${n.body}`, './#/habits');
    }

    for (const t of tasks) {
      if (!t.startTime) continue;
      if (t.habitId && habitAt[t.habitId] === t.startTime) continue; // déjà annoncée avec son habitude
      const goal = idx.goalById[t.goalId];
      push(
        `t:${t.id}:${t.startTime}`,
        at(date, t.startTime, c.lead),
        t.title,
        [c.lead ? `À ${t.startTime} (dans ${c.lead} min)` : `Maintenant (${t.startTime})`, fmtMinutes(t.estimatedMinutes), t.location && `📍 ${t.location}`, goal?.title].filter(Boolean).join(' · ')
      );
      if (wantsExact(c) && state.activeTimer?.taskId !== t.id)
        push(
          `t:${t.id}:${t.startTime}${EXACT_SUFFIX}`,
          at(date, t.startTime, 0),
          t.title,
          [`C'est l'heure (${t.startTime})`, fmtMinutes(t.estimatedMinutes), goal?.title].filter(Boolean).join(' · ')
        );
    }


    // Plus tôt, relance, fin de tâche, tâches sans heure (« la veille » : min négatif → jour précédent).
    for (const x of extraAlerts(state, idx, c, date)) push(x.key, at(date, '00:00', -x.min), x.title, x.body, x.url);

    for (const e of eventNotices(state, date)) push(e.key, at(date, morning), e.title, e.body, e.url);

    // Remplissage automatique du matin : annonce des sessions qui seront placées à l'ouverture.
    const af = autoFillNotice(state, date, morning);
    if (af) push(`af:${date}`, at(date, af.time), af.title, af.body, './#/today');

    if (c.morning && tasks.length) {
      const total = tasks.reduce((s, t) => s + (t.estimatedMinutes || 0), 0);
      const first = tasks.filter((t) => t.startTime).sort((a, b) => a.startTime.localeCompare(b.startTime))[0];
      push(
        `m:${date}`,
        at(date, morning),
        `${tasks.length} tâche${tasks.length > 1 ? 's' : ''} aujourd'hui · ${fmtMinutes(total)}`,
        first ? `Première : ${first.title} à ${first.startTime}` : tasks.slice(0, 3).map((t) => t.title).join(', ')
      );
    }

    // Résumé du soir (calculé avec les données connues au moment de la programmation, remis à jour à chaque modification).
    if (c.evening !== false) {
      const ev = eveningSummary(state, date);
      if (ev) push(`e:${date}`, at(date, c.eveningTime || '21:00'), ev.title, ev.body, './#/today');
    }

    // Échéances : à l'heure du résumé du matin, les étapes et objectifs qui entrent dans un nouveau stade.
    const dr = deadlineReminderOf(state.settings);
    if (dr.enabled) {
      const fresh = upcomingDeadlines(state, idx, date, dr.days).filter((d) => !announced.has(d.key));
      const n = deadlineNotification(fresh);
      if (n) {
        fresh.forEach((d) => announced.add(d.key));
        push(`dl:${date}`, at(date, morning), n.title, n.body, fresh.length === 1 ? `./#/goal/${fresh[0].goalId}` : './#/today');
      }
    }

    // Départ : à J-7 et J-2, si des échéances tombent pendant l'absence ou juste au retour (sauf départ ignoré).
    if (dr.enabled) {
      const seenDep = state.settings?.departureDismissed || [];
      for (const d of departureRisks(state, idx, date)) {
        if (![7, 2].includes(d.daysUntil) || seenDep.includes(d.key)) continue;
        const n = d.items.length;
        push(
          `dep:${d.from}:${date}`,
          at(date, morning),
          `Départ dans ${d.daysUntil} j : ${departureLabel(d)}`,
          `${n === 1 ? '1 échéance tombe' : `${n} échéances tombent`} pendant l'absence ou au retour : ${d.items.slice(0, 3).map((x) => x.title).join(', ')}`,
          './#/today'
        );
      }
    }

    // Date estimée à vérifier (fête religieuse, Ramadan, congés) : le matin, 2 jours avant.
    for (const x of datesToCheck(state.settings, date).filter((y) => y.daysUntil === 2)) {
      const n = checkNotification(x);
      push(n.key, at(date, morning), n.title, n.body, n.url);
    }

    // Soir de l'observation du croissant (#109).
    for (const x of datesToCheck(state.settings, date).filter((y) => y.obs === date)) {
      const n = observationNotification(x);
      push(n.key, at(date, OBSERVATION_TIME), n.title, n.body, n.url);
    }

    // Veille d'un jour férié, ou d'un pont.
    const he = holidayEveNotification(state, date);
    if (he) push(he.key, at(date, holidaysOf(state.settings).eveTime || '19:00'), he.title, he.body, he.url);

    // Bilan du mois (et de l'année en janvier) : une fois, le premier matin où il est proposé.
    const rep = pendingReport(state, idx, date);
    const freshRep = rep && ((rep.month && c.reportNotified !== rep.month.ym) || (rep.year && c.yearNotified !== rep.year.year));
    if (freshRep && !out.some((x) => x.key.startsWith('r:'))) {
      push(`r:${rep.month?.ym || ''}:${rep.year?.year || ''}`, at(date, morning), pendingTitle(rep), (rep.year || rep.month).summary, rep.year ? './#/stats/report-year' : './#/stats/report');
    }

    // Revue hebdomadaire : au jour et à l'heure choisis, puis rattrapage le lundi matin.
    const rt = state.settings?.reviewReminder?.time || '19:00';
    for (const when of [at(date, rt), at(date, morning)]) {
      const rv = pendingReview(state, idx, when, morning);
      if (rv && !out.some((x) => x.key === `v:${rv.week}`)) push(`v:${rv.week}`, when, rv.title, rv.body, './#/review');
    }
  }

  const local = (iso) => {
    const d = new Date(iso);
    return d.getHours() * 60 + d.getMinutes();
  };
  // Silence total : aucune alerte pendant les heures calmes (sinon seules les complémentaires y sont retirées, cf. extraAlerts).
  const kept = c.quietStrict ? out.filter((x) => !inQuiet(c, local(x.fireAt))) : out;
  const sorted = kept.sort((a, b) => a.fireAt.localeCompare(b.fireAt));
  // Notifications discrètes : rien de vos données ne quitte l'appareil en clair.
  if (c.pushDiscreet) {
    return sorted.map((x) => ({ ...x, title: 'Time-Out', body: discreetBody(x.key, x.fireAt) }));
  }
  return sorted;
}

function discreetBody(key, fireAt) {
  const hm = new Date(fireAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  const pile = key.endsWith(EXACT_SUFFIX);
  if (key.endsWith(EARLY_SUFFIX)) return key.startsWith('h:') ? 'Un événement approche.' : 'Une tâche approche.';
  if (isNudgeKey(key)) return key.startsWith('h:') ? "Un événement prévu n'est pas encore fait." : "Une tâche prévue n'a pas encore commencé.";
  if (key.endsWith(END_SUFFIX)) return 'Une tâche arrive à sa fin prévue.';
  if (key.startsWith('u:')) return 'Des tâches sans heure restent à faire.';
  if (key.startsWith('t:')) return pile ? `Une tâche commence maintenant (${hm}).` : `Une tâche commence bientôt (rappel de ${hm}).`;
  if (key.startsWith('h:') && pile) return `Un événement commence maintenant (${hm}).`;
  if (key.startsWith('h:')) return `Un événement est prévu (rappel de ${hm}).`;
  if (key.startsWith('m:')) return 'Votre programme du jour est prêt.';
  if (key.startsWith('e:')) return 'Votre bilan du soir est prêt.';
  if (key.startsWith('dl:')) return 'Des échéances approchent.';
  if (key.startsWith('r:')) return 'Votre bilan est disponible.';
  if (key.startsWith('dep:')) return 'Des échéances tombent pendant une absence prévue.';
  if (key.startsWith('chk:')) return 'Une date de fête est à vérifier.';
  if (key.startsWith('hol:')) return 'Un jour férié ou des vacances commencent demain.';
  if (key.startsWith('v:')) return "C'est l'heure de votre revue hebdomadaire.";
  if (key.startsWith('ev:')) return 'Un événement approche.';
  return 'Vous avez un rappel.';
}

