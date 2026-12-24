// Assistant du jour : alertes au fil de la journée pour avancer ou reprogrammer des tâches,
// avec des propositions qui respectent les activités obligatoires, les trajets et les autres éléments planifiés.
import { addDays, fmtDate, minToTime, timeToMin, todayISO } from './dates';
import { complement, mergeIntervals } from './capacity';
import { dayBusy, nowMinutes, clock, dayLabel, dur as fmtDur } from './today';
import { dayConflictList, travelInto } from './conflicts';
import { anchorOf } from './taskAnchor';
import { overdueTasks } from './reschedule';

const ceil5 = (m) => Math.ceil(m / 5) * 5;
const movable = (t) => t && t.status !== 'done' && t.status !== 'postponed' && !['habit', 'commitment'].includes(anchorOf(t));
const withTask = (state, id, patch) => ({ ...state, tasks: state.tasks.map((t) => (t.id === id ? { ...t, ...patch } : t)) });

/** Le déplacement crée-t-il un conflit (pour la tâche ou pour un élément qui n'en avait pas) ? */
function createsConflict(state, task, date, start) {
  const before = new Set(dayConflictList(state, date).map((c) => c.key));
  const after = dayConflictList(withTask(state, task.id, { date, startTime: minToTime(start) }), date);
  return after.some((c) => c.key === `t:${task.id}` || c.prev.key === `t:${task.id}` || !before.has(c.key));
}

/**
 * Propositions d'horaires pour une tâche : créneaux libres (hors activités obligatoires, trajets, temps réservés,
 * autres tâches), en laissant le temps de rejoindre son lieu, sans créer de conflit de trajet.
 * Aujourd'hui à partir de maintenant, puis les jours suivants. → [{ date, start, label }]
 */
export function proposeSlots(state, task, { now = new Date(), days = 7, max = 3, notBefore = null } = {}) {
  const today = todayISO();
  const dur = Math.max(5, Number(task.estimatedMinutes) || 30);
  const { dayStart, dayEnd } = state.settings;
  const out = [];
  for (let i = 0; i < days && out.length < max; i++) {
    const date = addDays(today, i);
    if (notBefore && date < notBefore) continue;
    const from = i === 0 ? ceil5(nowMinutes(now) + 5) : 0;
    const busy = mergeIntervals(dayBusy(state, date, task.id).map((x) => [x.a, x.b]));
    for (const [a, b] of complement(busy, timeToMin(dayStart), timeToMin(dayEnd))) {
      let s = ceil5(Math.max(a, from));
      let tries = 0;
      while (s + dur <= b && out.length < max && tries++ < 6) {
        const travel = travelInto(state, task, date, s);
        const start = ceil5(Math.max(s, a + travel, from));
        if (start + dur > b) break;
        if (!createsConflict(state, task, date, start)) {
          out.push({ date, start, label: `${date === today ? '' : `${dayLabel(date)} · `}${clock(start)}` });
          break; // une proposition par créneau libre
        }
        s = start + 15;
      }
    }
  }
  return out;
}

/**
 * Alertes du moment : trajets impossibles (à venir), tâches manquées aujourd'hui, tâche à avancer
 * quand on est libre maintenant. → [{ id, kind, title, text, task, proposals }]
 */
// options : lateMax (tâches manquées listées, 2 par défaut), allDays (aussi les jours passés : fenêtre « Alertes du jour »).
export function assistItems(state, idx, now = new Date(), { lateMax = 2, allDays = false } = {}) {
  const today = todayISO();
  const nm = nowMinutes(now);
  const items = [];
  const seen = new Set();

  // 1. Trajets impossibles à venir aujourd'hui (et demain matin).
  for (const date of [today, addDays(today, 1)]) {
    for (const c of dayConflictList(state, date)) {
      if (date === today && c.item.a <= nm) continue;
      // Tâche concernée : elle-même, sinon la tâche qui la précède (on ne déplace pas une activité obligatoire).
      const id = c.key.startsWith('t:') ? c.key.slice(2) : c.prev.key.startsWith('t:') ? c.prev.key.slice(2) : null;
      const task = id && idx.taskById[id];
      if (!movable(task) || seen.has(task.id)) continue;
      seen.add(task.id);
      items.push({
        id: `conflict:${task.id}:${task.date}:${task.startTime}`,
        kind: 'conflict',
        title: `${date === today ? '' : 'Demain · '}Trajet impossible`,
        text: c.msg.replace(/^Trajet impossible : (.)/, (m, ch) => ch.toUpperCase()),
        task,
        action: `Reprogrammer « ${task.title} »`,
        proposals: proposeSlots(state, task, { now }),
      });
    }
  }

  // 2. Tâches d'aujourd'hui manquées (créneau passé, rien d'enregistré).
  for (const t of overdueTasks(state, idx, now).filter((x) => (allDays || x.date === today) && x.startTime && movable(x)).slice(0, lateMax)) {
    if (seen.has(t.id)) continue;
    seen.add(t.id);
    items.push({
      id: `late:${t.id}:${t.startTime}`,
      kind: 'late',
      title: 'Tâche manquée',
      text: `« ${t.title} » était prévue à ${clock(timeToMin(t.startTime))}. Choisissez un nouveau créneau libre :`,
      when: `${t.date === today ? 'Aujourd’hui' : t.date === addDays(today, -1) ? 'Hier' : fmtDate(t.date, { weekday: 'short', day: 'numeric', month: 'short' })} à ${clock(timeToMin(t.startTime))} · ${fmtDur(Math.max(5, Number(t.estimatedMinutes) || 30))}`,
      task: t,
      action: 'Reprogrammer',
      proposals: proposeSlots(state, t, { now }),
    });
  }

  // 3. Libre maintenant : avancer une tâche prévue plus tard aujourd'hui.
  const busy = mergeIntervals(dayBusy(state, today).map((x) => [x.a, x.b]));
  const freeNow = complement(busy, timeToMin(state.settings.dayStart), timeToMin(state.settings.dayEnd)).find(([a, b]) => a <= nm && nm < b);
  if (freeNow && freeNow[1] - nm >= 20) {
    const later = state.tasks
      .filter((t) => t.date === today && t.startTime && timeToMin(t.startTime) >= freeNow[1] && movable(t) && !seen.has(t.id) && !(idx.actualByTask[t.id] > 0))
      .sort((a, b) => a.startTime.localeCompare(b.startTime));
    for (const t of later) {
      const dur = Math.max(5, Number(t.estimatedMinutes) || 30);
      const travel = travelInto(state, t, today, ceil5(nm + 5));
      const start = ceil5(nm + 5 + travel);
      if (start + dur > freeNow[1] || createsConflict(state, t, today, start)) continue;
      items.push({
        id: `advance:${t.id}:${t.startTime}:${freeNow[1]}`,
        kind: 'advance',
        title: `Libre jusqu’à ${clock(freeNow[1])}`,
        text: `Avancer « ${t.title} », prévue à ${clock(timeToMin(t.startTime))}${travel ? ` (${travel} min de trajet compris)` : ''} ?`,
        task: t,
        action: 'Avancer',
        proposals: [{ date: today, start, label: clock(start) }],
      });
      break;
    }
  }
  return items;
}
