// Rappels à l'avance des événements (anniversaires, déclarations, fêtes…) : envoyés à l'heure du résumé
// du matin, le jour du rappel (jour de l'événement moins remindDays). Utilisé par les rappels locaux
// (lib/reminders.js) et le programme serveur (lib/pushSchedule.js). Clé : `ev:${id}:${date de l'événement}`.
import { addDays, fmtDate } from './dates';
import { atDate, doneDates, effectiveHabits, isScheduled } from './habits';
import { EVENT_CATEGORIES, categoryOf, eventEmoji, remindDaysOf } from './events';

/** Rappels d'événements à envoyer le jour `fireDate` : [{ key, title, body, url, date }]. */
export function eventNotices(state, fireDate) {
  const done = doneDates(state.habitLogs);
  const religion = state.settings?.religion;
  const out = [];
  for (const h of effectiveHabits(state)) {
    if (h.archived) continue;
    const rd = remindDaysOf(h);
    if (rd < 0) continue;
    const date = addDays(fireDate, rd);
    if (!isScheduled(h, date) || done[h.id]?.has(date)) continue;
    const when =
      rd === 0 ? "Aujourd'hui" : rd === 1 ? 'Demain' : `Dans ${rd} jours, ${fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' })}`;
    out.push({
      key: `ev:${h.id}:${date}`,
      date,
      title: `${eventEmoji(h, religion)} ${h.title}`,
      body: [atDate(h, date).time ? `${when} à ${atDate(h, date).time}` : when, EVENT_CATEGORIES[categoryOf(h)].label, h.location && `📍 ${h.location}`].filter(Boolean).join(' · '),
      url: './#/habits',
    });
  }
  return out;
}
