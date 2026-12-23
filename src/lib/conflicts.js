// Conflits de trajet dans la journée : l'élément précédent finit trop tard pour arriver à l'heure au suivant.
import { commitmentIntervals, weekdayOf } from './capacity';
import { commitmentsOn } from './ramadan';
import { effectiveHabits, habitIntervals } from './habits';
import { distanceM, knownCoords, roundUp5 } from './travel';
import { minToTime, timeToMin } from './dates';

const norm = (s) => String(s || '').trim().toLowerCase();

/** Durée estimée (minutes) entre deux lieux connus par leurs coordonnées : distance routière ≈ 1,3 × vol d'oiseau, 30 km/h en ville. */
export function estimateMinutes(fromCoords, toCoords) {
  const km = distanceM(fromCoords, toCoords) / 1000;
  if (km < 0.2) return 0;
  return roundUp5((km * 1.3 * 60) / 30);
}

/** Éléments à horaire d'un jour, avec leur lieu et leur temps de trajet enregistré. */
export function dayItems(state, date) {
  const items = [];
  for (const t of state.tasks) {
    if (t.date !== date || !t.startTime || t.status === 'postponed') continue;
    const a = timeToMin(t.startTime);
    const place = t.location ? { name: t.location, url: t.locationUrl } : null;
    items.push({ key: `t:${t.id}`, title: t.title, a, b: a + (t.estimatedMinutes || 30), place, travel: place ? Number(t.travelMinutes) || 0 : 0, inside: t.anchor === 'commitment' ? `c:${t.commitmentId}` : t.anchor === 'habit' ? `h:${t.habitId}` : null });
  }
  for (const [a, b, c] of commitmentIntervals(commitmentsOn(state.commitments || [], date, state.settings), weekdayOf(date))) {
    if (c.travel || c.type === 'sleep' || a === 0) continue; // trajets, sommeil et fin d'une activité commencée la veille
    const p = (c.places || [])[0];
    items.push({ key: `c:${c.id}`, title: c.title, a, b, place: p ? { name: p.name, url: p.url } : null, travel: Number(c.travelBefore) || 0, container: true });
  }
  for (const [a, b, h] of habitIntervals(effectiveHabits(state), date)) {
    if (h.travel) continue;
    const place = h.location ? { name: h.location, url: h.locationUrl } : null;
    items.push({ key: `h:${h.id}`, title: h.title, a, b, place, travel: place ? Number(h.travelMinutes) || 0 : 0, container: true });
  }
  return items.sort((x, y) => x.a - y.a || x.b - y.b);
}

/** Trajet nécessaire pour aller de `from` à `to` : { min, sure } (sure = false si l'on ne connaît que la différence de lieux). */
function travelNeed(from, to) {
  if (from.place && to.place) {
    if (norm(from.place.name) === norm(to.place.name) && norm(from.place.url) === norm(to.place.url)) return { min: 0, sure: true };
    const c1 = knownCoords(from.place.name, from.place.url);
    const c2 = knownCoords(to.place.name, to.place.url);
    if (c1 && c2) return { min: estimateMinutes(c1, c2), sure: true, estimated: true };
  }
  if (to.travel > 0) return { min: to.travel, sure: true };
  if (from.place && to.place) return { min: 0, sure: false }; // deux lieux différents, durée inconnue
  return { min: 0, sure: true };
}

/**
 * Conflits du jour, détaillés : [{ key, item, prev, gap, need, msg }].
 * Pour chaque élément qui demande un déplacement, on regarde l'élément qui le précède (celui qui finit le plus tard
 * avant son début) : s'il finit trop tard pour faire le trajet, on le signale.
 */
export function dayConflictList(state, date) {
  const items = dayItems(state, date);
  const out = [];
  for (const it of items) {
    if (!it.place && !(it.travel > 0)) continue;
    // Élément précédent : commencé avant, et qui n'englobe pas celui-ci (tâche pendant son activité).
    const prev = items
      .filter((p) => p !== it && p.a < it.a && p.key !== it.inside && !(p.container && p.b > it.a))
      .sort((x, y) => y.b - x.b)[0];
    if (!prev) continue;
    const gap = it.a - prev.b;
    const need = travelNeed(prev, it);
    const where = it.place?.name ? ` (${it.place.name})` : '';
    let msg = null;
    if (gap < 0) {
      msg = `Chevauche « ${prev.title} », qui finit à ${minToTime(prev.b)} : pas le temps de rejoindre « ${it.title} »${where}.`;
    } else if (need.sure && need.min > gap) {
      const leave = minToTime(((it.a - need.min) % 1440 + 1440) % 1440);
      msg = `Trajet impossible : il faut ${need.estimated ? 'environ ' : ''}${need.min} min pour rejoindre « ${it.title} »${where} (départ à ${leave}), mais « ${prev.title} » finit à ${minToTime(prev.b)}${gap ? ` : il ne reste que ${gap} min` : ''}.`;
    } else if (!need.sure && gap === 0) {
      msg = `Aucun temps de trajet entre « ${prev.title} » (${prev.place.name}) et « ${it.title} »${where} : prévoyez le déplacement.`;
    }
    if (msg) out.push({ key: it.key, item: it, prev, gap, need, msg });
  }
  return out;
}

/** Conflits du jour : Map clé (« t:id », « c:id », « h:id ») → message. */
export function dayConflicts(state, date) {
  return new Map(dayConflictList(state, date).map((c) => [c.key, c.msg]));
}

/** Temps pour rejoindre le lieu d'une tâche depuis l'élément qui la précède ce jour-là (minutes). */
export function travelInto(state, task, date, start) {
  const items = dayItems({ ...state, tasks: state.tasks.filter((t) => t.id !== task.id) }, date);
  const me = { key: `t:${task.id}`, a: start, place: task.location ? { name: task.location, url: task.locationUrl } : null, travel: task.location ? Number(task.travelMinutes) || 0 : 0 };
  if (!me.place && !me.travel) return 0;
  const prev = items.filter((p) => p.a < start && !(p.container && p.b > start)).sort((x, y) => y.b - x.b)[0];
  return prev ? travelNeed(prev, me).min : me.travel;
}
