// Rattachement d'une tâche à un événement, une activité obligatoire ou un objectif :
// la tâche doit se dérouler pendant la période de l'élément choisi.
import { addDays, fmtDate, minToTime, timeToMin, todayISO } from './dates';
import { atDate, isScheduled } from './habits';
import { commitmentsOn } from './ramadan';
import { onWeekday, weekdayOf } from './capacity';

export const ANCHORS = {
  '': 'Aucun',
  habit: 'Événement',
  commitment: 'Activité obligatoire',
  goal: 'Objectif',
};

/** Type de rattachement d'une tâche (déduit pour les anciennes tâches liées à un événement). */
export const anchorOf = (t) => t?.anchor ?? (t?.habitId ? 'habit' : '');

/** Créneau horaire [a, b] (minutes, b peut dépasser 1440) d'un événement à une date, ou null. */
function habitWindow(h, date) {
  if (!isScheduled(h, date)) return { off: true };
  const x = atDate(h, date);
  if (!x.time) return null;
  const a = timeToMin(x.time);
  let b = x.endTime ? timeToMin(x.endTime) : a + (x.minutes || 0);
  if (b <= a) b += x.endTime ? 1440 : 0;
  return b > a ? { a, b } : null;
}

/** Créneau d'une activité obligatoire à une date (jour où elle commence), ou { off }. */
function commitmentWindow(c, date, settings) {
  const c0 = commitmentsOn([c], date, settings)[0];
  if (!c0) return { off: true }; // suspendue ce jour férié
  if (!c0.days?.includes(weekdayOf(date))) return { off: true };
  const cc = onWeekday(c0, weekdayOf(date));
  const a = timeToMin(cc.start);
  let b = timeToMin(cc.end);
  if (b <= a) b += 1440;
  return cc.pause ? { a, b, pause: [timeToMin(cc.pause.start), timeToMin(cc.pause.end)] } : { a, b };
}

/**
 * Période imposée par le rattachement.
 * Renvoie { label, dateMin, dateMax, window: {a,b}|null, off, item } ou null si pas de rattachement.
 */
export function anchorPeriod(state, form) {
  const kind = anchorOf(form);
  const date = form.date || null;
  if (kind === 'habit') {
    const h = (state.habits || []).find((x) => x.id === form.habitId);
    if (!h) return null;
    const w = date ? habitWindow(h, date) : null;
    return { kind, item: h, label: `l'événement « ${h.title} »`, off: Boolean(w?.off), window: w?.off ? null : w };
  }
  if (kind === 'commitment') {
    const c = (state.commitments || []).find((x) => x.id === form.commitmentId);
    if (!c) return null;
    const w = date ? commitmentWindow(c, date, state.settings) : null;
    return { kind, item: c, label: `l'activité « ${c.title} »`, off: Boolean(w?.off), window: w?.off ? null : w };
  }
  if (kind === 'goal') {
    const g = (state.goals || []).find((x) => x.id === form.goalId);
    if (!g) return null;
    // Étape choisie : son échéance limite aussi la date (la plus proche des deux).
    const m = form.milestoneId ? (state.milestones || []).find((x) => x.id === form.milestoneId && x.goalId === g.id) : null;
    const md = m?.targetDate || null;
    const dateMax = md && (!g.deadline || md < g.deadline) ? md : g.deadline || null;
    const label = md && dateMax === md ? `l'étape « ${m.title} »` : `l'objectif « ${g.title} »`;
    return { kind, item: g, milestone: m, label, dateMin: g.startDate || null, dateMax, window: null, off: false };
  }
  return null;
}

const hm = (m) => minToTime(m % 1440);
export const windowLabel = (w) => (w ? `${hm(w.a)}–${hm(w.b)}${w.b > 1440 ? ' (+1 j)' : ''}` : '');

/** Message d'erreur si la tâche sort de la période du rattachement, sinon ''. */
export function anchorError(state, form) {
  const kind = anchorOf(form);
  if (!kind) return '';
  if (kind === 'habit' && !form.habitId) return 'Choisissez l’événement.';
  if (kind === 'commitment' && !form.commitmentId) return 'Choisissez l’activité obligatoire.';
  if (kind === 'goal' && !form.goalId) return 'Choisissez l’objectif.';
  const p = anchorPeriod(state, form);
  if (!p) return '';
  if (!form.date) return kind === 'goal' ? '' : `Choisissez une date où ${p.label} a lieu.`;
  if (p.dateMin && form.date < p.dateMin) return `La date doit être dans la période de ${p.label} (à partir du ${fmtDate(p.dateMin)}).`;
  if (p.dateMax && form.date > p.dateMax) return `La date doit être dans la période de ${p.label} (au plus tard le ${fmtDate(p.dateMax)}).`;
  if (p.off) return `${p.label[0].toUpperCase()}${p.label.slice(1)} n'a pas lieu le ${fmtDate(form.date)}.`;
  if (!p.window) return '';
  if (!form.startTime) return `Indiquez l'heure de début (créneau de ${p.label} : ${windowLabel(p.window)}).`;
  let s = timeToMin(form.startTime);
  if (s < p.window.a && p.window.b > 1440) s += 1440; // après minuit, dans une activité de nuit
  const e = s + (Number(form.estimatedMinutes) || 0);
  if (s < p.window.a || e > p.window.b) return `La tâche (${hm(s)}–${hm(e)}) doit se dérouler pendant ${p.label} : ${windowLabel(p.window)}.`;
  return '';
}

/** Première date (à partir de `from`) où l'élément a lieu, et son créneau, pour « Placer dans le créneau ». */
export function nextAnchorSlot(state, form, from = form.date || todayISO()) {
  let d = from;
  for (let i = 0; i < 400; i++, d = addDays(d, 1)) {
    const p = anchorPeriod(state, { ...form, date: d });
    if (!p) return null;
    if (p.dateMax && d > p.dateMax) return null;
    if (p.dateMin && d < p.dateMin) continue;
    if (!p.off) return { date: d, window: p.window };
  }
  return null;
}

/** Premier début possible (minutes) dans le créneau `win` pour `minutes`, en évitant `busy` ([a,b]) et avant `from`. */
export function fitInWindow(win, minutes, busy = [], from = 0) {
  let start = Math.max(win.a, from);
  const sorted = [...busy].sort((x, y) => x[0] - y[0]);
  for (const [a, b] of sorted) {
    if (start + minutes <= a) break;
    if (b > start) start = b;
  }
  return start + minutes <= win.b ? start : null;
}

/**
 * Déplacement d'une tâche à une autre date (glisser-déposer, « Demain »…) en respectant son rattachement.
 * Renvoie { patch } (date, et si besoin heure/durée ramenées dans le créneau) ou { error }.
 */
export function placeOnDate(state, task, date) {
  const kind = anchorOf(task);
  if (!kind) return { patch: { date } };
  const moved = { ...task, date };
  const p = anchorPeriod(state, moved);
  if (!p) return { patch: { date } };
  if (kind === 'goal') {
    const err = anchorError(state, moved);
    return err ? { error: err } : { patch: { date } };
  }
  if (p.off) return { error: anchorError(state, moved) };
  if (!p.window) return { patch: { date } };
  if (task.startTime && !anchorError(state, moved)) return { patch: { date } };
  const len = p.window.b - p.window.a;
  const minutes = Math.min(Number(task.estimatedMinutes) || len, len);
  return { patch: { date, startTime: minToTime(p.window.a % 1440), estimatedMinutes: minutes }, adjusted: true };
}

/** Minutes de tâches rattachées à chaque activité obligatoire sur une période (dates incluses). */
export function commitmentLoad(state, from, to) {
  const out = {};
  for (const t of state.tasks || []) {
    if (anchorOf(t) !== 'commitment' || !t.commitmentId || !t.date || t.date < from || t.date > to) continue;
    out[t.commitmentId] = (out[t.commitmentId] || 0) + (Number(t.estimatedMinutes) || 0);
  }
  return out;
}


/** Minutes de tâches déjà rattachées au même élément le même jour (hors `excludeId`). */
export function anchorDayLoad(state, kind, id, date, excludeId = null) {
  if (!id || !date) return 0;
  const key = kind === 'habit' ? 'habitId' : 'commitmentId';
  return (state.tasks || [])
    .filter((t) => t.id !== excludeId && t.date === date && anchorOf(t) === kind && t[key] === id)
    .reduce((s, t) => s + (Number(t.estimatedMinutes) || 0), 0);
}

/** Avertissement (non bloquant) si les tâches de l'élément dépassent sa durée ce jour-là, sinon ''. */
export function overloadWarning(state, form, excludeId = null) {
  const kind = anchorOf(form);
  if ((kind !== 'habit' && kind !== 'commitment') || !form.date) return '';
  const p = anchorPeriod(state, form);
  if (!p?.window) return '';
  const len = p.window.b - p.window.a;
  const total = anchorDayLoad(state, kind, kind === 'habit' ? form.habitId : form.commitmentId, form.date, excludeId) + (Number(form.estimatedMinutes) || 0);
  if (total <= len) return '';
  const h = (m) => (m % 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m / 60} h`);
  return `Avec les autres tâches de ce jour, ${h(total)} de tâches sont prévues pendant ${p.label}, qui ne dure que ${h(len)}.`;
}

const PRIO = { critical: 0, high: 1, medium: 2, low: 3 };

/** Pause par défaut (min) entre deux tâches placées par « Remplir » (réglage settings.fillGap). */
export const fillGapOf = (settings) => {
  const g = Number(settings?.fillGap);
  return Number.isFinite(g) && g >= 0 ? g : 5;
};

/** L'élément accepte-t-il d'être rempli par des tâches élémentaires ? (jamais le sommeil ; événements : sur option) */
export function fillAllowed(item, kind) {
  if (!item) return false;
  if (kind === 'commitment') return item.type !== 'sleep' && item.fill !== false;
  return Boolean(item.fill);
}

const FILL_MIN = 15;
const down5 = (m) => Math.floor(m / 5) * 5;
const fillId = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);
const baseOf = (title) => String(title || '').replace(/\s*\(\d+\/\d+\)\s*$/, '');

/** Créneaux libres [a, b] d'un créneau `win`, hors `busy`, à partir de `from`. */
function freeGaps(win, busy, from) {
  const out = [];
  let cur = Math.max(win.a, from);
  for (const [a, b] of [...busy].sort((x, y) => x[0] - y[0])) {
    if (b <= cur) continue;
    if (a > cur) out.push([cur, Math.min(a, win.b)]);
    cur = Math.max(cur, b);
    if (cur >= win.b) break;
  }
  if (cur < win.b) out.push([cur, win.b]);
  return out.filter(([a, b]) => b > a);
}

/**
 * « Remplir » par des tâches élémentaires : les tâches « à programmer » sont placées dans les créneaux libres
 * d'une activité obligatoire (kind 'commitment') ou d'un événement (kind 'habit'), sur un ou plusieurs jours.
 * Une tâche plus longue que la session élémentaire (réglage sessionMax) ou que le créneau libre est découpée
 * en sessions « (k/n) » ; ce qui ne tient pas reste à programmer comme dernière partie.
 * Rien n'est modifié : renvoie { moves, updates, adds, undo } (moves : aperçu ; updates/adds : pour applySplit ; undo : pour undoSplit).
 * Options : keep(t) filtre, fromFor(date) minute de départ, gap pause entre deux tâches, sessionMax.
 */
export function fillAnchorDays(state, kind, id, dates, { keep = () => true, fromFor = () => 0, gap = fillGapOf(state.settings), sessionMax = state.settings?.sessionMax || 60 } = {}) {
  const empty = { moves: [], updates: [], adds: [], undo: { patches: {}, removeIds: [] } };
  const key = kind === 'habit' ? 'habitId' : 'commitmentId';
  const item = kind === 'habit' ? (state.habits || []).find((h) => h.id === id) : (state.commitments || []).find((c) => c.id === id);
  if (kind === 'commitment' && item?.type === 'sleep') return empty; // jamais de tâche pendant le sommeil
  // Créneaux de l'élément, jour par jour, avec les tâches déjà posées.
  const slots = [];
  for (const date of dates) {
    const p = anchorPeriod(state, { anchor: kind, [key]: id, date });
    if (!p?.window) continue;
    const busy = p.window.pause ? [p.window.pause] : []; // pas de tâche pendant la pause d'une journée coupée
    for (const t of state.tasks || []) {
      if (t.date !== date || !t.startTime) continue;
      let st = timeToMin(t.startTime);
      if (st < p.window.a && p.window.b > 1440) st += 1440;
      busy.push([st, st + (Number(t.estimatedMinutes) || 0) + gap]);
    }
    slots.push({ date, win: p.window, busy, from: fromFor(date) });
  }
  if (!slots.length) return empty;

  const actual = {};
  for (const e of state.timeEntries || []) actual[e.taskId] = (actual[e.taskId] || 0) + (Number(e.minutes) || 0);
  const goals = Object.fromEntries((state.goals || []).map((g) => [g.id, g]));
  const ms = Object.fromEntries((state.milestones || []).map((m) => [m.id, m]));
  const target = (t) => (t.milestoneId && ms[t.milestoneId]?.targetDate) || goals[t.goalId]?.deadline || '9999-12-31';
  const queue = (state.tasks || [])
    .filter((t) => !t.date && t.status !== 'done' && keep(t))
    .filter((t) => !['habit', 'commitment'].includes(anchorOf(t)) || (anchorOf(t) === kind && t[key] === id))
    .sort((a, b) => (PRIO[goals[a.goalId]?.priority] ?? 2) - (PRIO[goals[b.goalId]?.priority] ?? 2) || target(a).localeCompare(target(b)));

  const out = { moves: [], updates: [], adds: [], undo: { patches: {}, removeIds: [] } };
  const anchorPatch = (t) => (anchorOf(t) === 'goal' ? {} : { anchor: kind, habitId: kind === 'habit' ? id : null, commitmentId: kind === 'commitment' ? id : null });
  for (const t of queue) {
    const done = actual[t.id] || 0;
    let rem = Math.max(FILL_MIN, (Number(t.estimatedMinutes) || 30) - done);
    const pieces = [];
    for (const sl of slots) {
      if (anchorOf(t) === 'goal' && anchorError(state, { ...t, date: sl.date })) continue;
      while (rem > 0) {
        const gaps = freeGaps(sl.win, sl.busy, sl.from).map(([a, b]) => [Math.ceil(a / 5) * 5, b]).filter(([a, b]) => b - a >= FILL_MIN);
        if (!gaps.length) break;
        const [a, b] = gaps[0];
        let m = Math.min(rem, sessionMax, down5(b - a));
        if (m < rem && rem - m < FILL_MIN) m = rem - FILL_MIN; // pas de reste minuscule
        if (m < FILL_MIN) break;
        pieces.push({ date: sl.date, start: a, minutes: m });
        sl.busy.push([a, a + m + gap]);
        rem -= m;
      }
      if (rem <= 0) break;
    }
    if (!pieces.length) continue;
    const whole = pieces.length === 1 && rem <= 0;
    const n = pieces.length + (rem > 0 ? 1 : 0);
    const title = baseOf(t.title);
    const label = (k) => (whole ? t.title : `${title} (${k}/${n})`);
    out.undo.patches[t.id] = { title: t.title, estimatedMinutes: t.estimatedMinutes, status: t.status, date: t.date ?? null, startTime: t.startTime ?? null, anchor: t.anchor ?? null, habitId: t.habitId ?? null, commitmentId: t.commitmentId ?? null };
    pieces.forEach((pc, i) => {
      const startTime = minToTime(pc.start % 1440);
      const placed = { date: pc.date, startTime, ...anchorPatch(t) };
      if (i === 0) {
        out.updates.push({ id: t.id, patch: { ...placed, title: label(1), ...(whole ? {} : { estimatedMinutes: done + pc.minutes }) } });
      } else {
        const nid = fillId();
        out.undo.removeIds.push(nid);
        out.adds.push({ id: nid, splitOf: t.id, title: label(i + 1), goalId: t.goalId || null, milestoneId: t.milestoneId || null, estimatedMinutes: pc.minutes, notes: `Partie ${i + 1}/${n} de « ${title} ».`, status: 'planned', recurrence: 'none', ...(t.anchor === 'goal' ? { anchor: 'goal' } : {}), ...placed });
      }
      out.moves.push({ taskId: t.id, title: label(i + 1), date: pc.date, startTime, minutes: pc.minutes });
    });
    if (rem > 0) {
      const nid = fillId();
      out.undo.removeIds.push(nid);
      out.adds.push({ id: nid, splitOf: t.id, title: label(n), goalId: t.goalId || null, milestoneId: t.milestoneId || null, estimatedMinutes: rem, notes: `Partie ${n}/${n} de « ${title} » (reste à programmer).`, status: 'planned', recurrence: 'none', date: null, startTime: null, ...(t.anchor === 'goal' ? { anchor: 'goal' } : {}) });
      out.moves.push({ taskId: t.id, title: label(n), date: null, startTime: null, minutes: rem, left: true });
    }
  }
  out.moves.sort((x, y) => (x.date || '9999').localeCompare(y.date || '9999') || (x.startTime || '').localeCompare(y.startTime || ''));
  return out;
}

/** « Remplir » un seul jour. */
export const fillAnchor = (state, kind, id, date, { from = 0, ...opts } = {}) => fillAnchorDays(state, kind, id, [date], { ...opts, fromFor: () => from });

/** « Remplir l'activité » (compatibilité) : une activité obligatoire, un jour. */
export const fillCommitment = (state, commitmentId, date, opts) => fillAnchor(state, 'commitment', commitmentId, date, opts);

/** Par activité obligatoire, sur [from, to] : temps prévu (tâches rattachées) et temps réel (chronomètre). */
export function commitmentTimeStats(state, from, to) {
  const byTask = {};
  for (const t of state.tasks || []) if (anchorOf(t) === 'commitment' && t.commitmentId) byTask[t.id] = t.commitmentId;
  const out = {};
  const row = (id) => (out[id] ||= { planned: 0, real: 0, tasks: 0, done: 0 });
  for (const t of state.tasks || []) {
    const id = byTask[t.id];
    if (!id || !t.date || t.date < from || t.date > to) continue;
    const r = row(id);
    r.planned += Number(t.estimatedMinutes) || 0;
    r.tasks += 1;
    if (t.status === 'done') r.done += 1;
  }
  for (const e of state.timeEntries || []) {
    const id = byTask[e.taskId];
    if (!id || !e.date || e.date < from || e.date > to) continue;
    row(id).real += Number(e.minutes) || 0;
  }
  return out;
}

/**
 * Temps réel (chronomètre) des tâches rattachées à chaque activité obligatoire, semaine par semaine.
 * Renvoie { rows: [{ wk, label, total, [commitmentId]: heures }], ids } sur `weeks` semaines finissant par celle de `ref`.
 */
export function commitmentWeeklyReal(state, weeks = 8, ref = todayISO()) {
  const byTask = {};
  for (const t of state.tasks || []) if (anchorOf(t) === 'commitment' && t.commitmentId) byTask[t.id] = t.commitmentId;
  const mondayOf = (iso) => addDays(iso, -weekdayOf(iso));
  const last = mondayOf(ref);
  const starts = Array.from({ length: weeks }, (_, i) => addDays(last, -7 * (weeks - 1 - i)));
  const rows = starts.map((wk) => ({ wk, label: fmtDate(wk, { day: 'numeric', month: 'short' }), total: 0 }));
  const idx = Object.fromEntries(starts.map((w, i) => [w, i]));
  const ids = new Set();
  for (const e of state.timeEntries || []) {
    const id = byTask[e.taskId];
    if (!id || !e.date) continue;
    const i = idx[mondayOf(e.date)];
    if (i == null) continue;
    const h = (Number(e.minutes) || 0) / 60;
    rows[i][id] = Math.round(((rows[i][id] || 0) + h) * 100) / 100;
    rows[i].total += Number(e.minutes) || 0;
    ids.add(id);
  }
  return { rows, ids: [...ids] };
}

/** Minutes disponibles de chaque activité obligatoire sur [from, to] (créneau de chaque jour où elle a lieu). */
export function commitmentCapacity(state, from, to) {
  const out = {};
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const c of state.commitments || []) {
      const p = anchorPeriod(state, { anchor: 'commitment', commitmentId: c.id, date: d });
      if (p?.window) out[c.id] = (out[c.id] || 0) + (p.window.b - p.window.a);
    }
  }
  return out;
}

/** Plage [premier, dernier jour] d'un mois « AAAA-MM ». */
export function monthRange(ym) {
  const [y, m] = ym.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return [`${ym}-01`, `${ym}-${String(last).padStart(2, '0')}`];
}

/**
 * Remplissage automatique d'une journée : toutes les activités et tous les événements qui ont l'option,
 * dans l'ordre de leur heure de début. Renvoie un plan unique { moves, updates, adds, undo, items }.
 */
export function autoFillDay(state, date, { from = 0, keep } = {}) {
  const items = [];
  for (const c of state.commitments || []) {
    if (!fillAllowed(c, 'commitment')) continue;
    const p = anchorPeriod(state, { anchor: 'commitment', commitmentId: c.id, date });
    if (p?.window && p.window.b > from) items.push({ kind: 'commitment', id: c.id, title: c.title, at: p.window.a });
  }
  for (const h of state.habits || []) {
    if (h.archived || !fillAllowed(h, 'habit')) continue;
    const p = anchorPeriod(state, { anchor: 'habit', habitId: h.id, date });
    if (p?.window && p.window.b > from) items.push({ kind: 'habit', id: h.id, title: h.title, at: p.window.a });
  }
  items.sort((a, b) => a.at - b.at);
  const plan = { moves: [], updates: [], adds: [], undo: { patches: {}, removeIds: [] }, items: [] };
  let tasks = state.tasks || [];
  for (const it of items) {
    const r = fillAnchor({ ...state, tasks }, it.kind, it.id, date, { from, keep });
    if (!r.moves.some((m) => !m.left)) continue;
    plan.items.push({ ...it, count: r.moves.filter((m) => !m.left).length });
    const addIds = new Set(plan.adds.map((x) => x.id));
    for (const u of r.updates) {
      if (addIds.has(u.id)) {
        // Partie restante d'un remplissage précédent, placée à son tour : on complète la tâche créée.
        const i = plan.adds.findIndex((x) => x.id === u.id);
        plan.adds[i] = { ...plan.adds[i], ...u.patch };
      } else {
        const j = plan.updates.findIndex((x) => x.id === u.id);
        if (j >= 0) plan.updates[j] = { id: u.id, patch: { ...plan.updates[j].patch, ...u.patch } };
        else plan.updates.push(u);
      }
    }
    plan.adds.push(...r.adds);
    for (const [id, p] of Object.entries(r.undo.patches)) if (!addIds.has(id) && !plan.undo.patches[id]) plan.undo.patches[id] = p;
    plan.undo.removeIds.push(...r.undo.removeIds);
    plan.moves.push(...r.moves.map((m) => ({ ...m, item: it.title })));
    // État simulé pour l'élément suivant.
    const up = Object.fromEntries(r.updates.map((u) => [u.id, u.patch]));
    tasks = [...tasks.map((t) => (up[t.id] ? { ...t, ...up[t.id] } : t)), ...r.adds];
  }
  // Renumérote les sessions de chaque tâche d'origine (« (k/n) » sur toute la journée) et refait l'aperçu.
  const addById = Object.fromEntries(plan.adds.map((x) => [x.id, x]));
  const rootOf = (id) => {
    let r = id;
    while (addById[r]?.splitOf) r = addById[r].splitOf;
    return r;
  };
  const orig = Object.fromEntries((state.tasks || []).map((t) => [t.id, t]));
  const spentOn = {};
  for (const e of state.timeEntries || []) spentOn[e.taskId] = (spentOn[e.taskId] || 0) + (Number(e.minutes) || 0);
  const groups = {};
  for (const u of plan.updates) (groups[u.id] ||= []).push({ obj: u.patch, est: u.patch.estimatedMinutes ?? orig[u.id]?.estimatedMinutes, isUpdate: true });
  for (const x of plan.adds) (groups[rootOf(x.id)] ||= []).push({ obj: x, est: x.estimatedMinutes });
  const itemTitle = (o) =>
    o.anchor === 'habit' ? (state.habits || []).find((h) => h.id === o.habitId)?.title : (state.commitments || []).find((c) => c.id === o.commitmentId)?.title;
  plan.moves = [];
  for (const [rid, parts] of Object.entries(groups)) {
    const t = orig[rid];
    if (!t) continue;
    parts.sort((x, y) => (x.obj.date || '9999').localeCompare(y.obj.date || '9999') || (x.obj.startTime || '').localeCompare(y.obj.startTime || '') || (y.isUpdate ? 1 : 0) - (x.isUpdate ? 1 : 0));
    const n = parts.length;
    const base = baseOf(t.title);
    parts.forEach((p, i) => {
      if (n > 1) p.obj.title = `${base} (${i + 1}/${n})`;
      if (p.obj.notes && /^Partie \d+\/\d+ de/.test(p.obj.notes)) p.obj.notes = `Partie ${i + 1}/${n} de « ${base} ».`;
      // Partie 1 (tâche d'origine) : son estimation inclut le temps déjà passé.
      const minutes = Math.max(0, (Number(p.est) || 0) - (p.isUpdate ? spentOn[rid] || 0 : 0));
      plan.moves.push({ taskId: rid, title: n > 1 ? p.obj.title : t.title, date: p.obj.date || null, startTime: p.obj.startTime || null, minutes, left: !p.obj.date, item: itemTitle(p.obj) });
    });
  }
  plan.moves.sort((x, y) => (x.date || '9999').localeCompare(y.date || '9999') || (x.startTime || '').localeCompare(y.startTime || ''));
  return plan;
}

/** Heure limite du remplissage automatique (« HH:MM ») ou '' (toute la journée). */
export const autoFillUntilOf = (settings) => (/^\d\d:\d\d$/.test(settings?.autoFillUntil || '') ? settings.autoFillUntil : '');

/** Le remplissage automatique peut-il encore avoir lieu à la minute `nowMin` ? */
export const autoFillOpen = (settings, nowMin) => {
  const u = autoFillUntilOf(settings);
  return !u || nowMin < timeToMin(u);
};

/**
 * Notification du matin annonçant le remplissage automatique d'un jour (application fermée) :
 * { time, title, body } ou null. Calculée sur l'appareil à partir des données synchronisées ;
 * les sessions sont placées à l'ouverture de l'application (avant l'heure limite s'il y en a une).
 */
export function autoFillNotice(state, date, morningTime = '08:00') {
  const s = state.settings || {};
  if (!s.autoFill || s.autoFillDate === date) return null;
  const until = autoFillUntilOf(s);
  let fire = timeToMin(morningTime);
  if (until && fire >= timeToMin(until)) fire = Math.max(0, timeToMin(until) - 30);
  const plan = autoFillDay(state, date, { from: fire });
  const placed = plan.moves.filter((m) => !m.left);
  if (!placed.length) return null;
  const n = placed.length;
  const list = placed
    .slice(0, 3)
    .map((m) => `${m.startTime} ${m.title}${m.item ? ` (${m.item})` : ''}`)
    .join(' · ');
  return {
    time: minToTime(fire),
    title: `Remplissage du matin : ${n} session${n > 1 ? 's' : ''} prête${n > 1 ? 's' : ''}`,
    body: `${list}${n > 3 ? ` · +${n - 3}` : ''}. Ouvrez Out-Time${until ? ` avant ${until}` : ''} pour les placer.`,
  };
}
