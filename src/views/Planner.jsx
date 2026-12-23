import { createContext, forwardRef, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useGoalColor } from '../lib/useGoalColor';
import { AlertTriangle, CalendarClock, Flag, ShieldCheck, CalendarPlus, CalendarSync, Check, ChevronDown, ChevronLeft, ChevronRight, SlidersHorizontal, Filter, Inbox, Pause, Repeat2, X, Moon, Play, Plus, Repeat, Lock, Wand2, Undo2, CalendarCheck } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { byTime } from '../lib/calc';
import { CATEGORIES, COMMITMENT_TYPES, TASK_STATUS } from '../lib/constants';
import { commitmentRangeLabel, commitmentsForDay, effectiveProtections, protectedIntervals, weeklyCapacity } from '../lib/capacity';
import PlannedShare, { plannedTaskMinutes } from '../components/PlannedShare';
import TimeOutCountdown from '../components/TimeOutCountdown';
import { weekShareDetails } from '../lib/shareDetails';
import { anchorDayLoad, anchorOf, anchorPeriod, fillAllowed, fillAnchor, fillAnchorDays, placeOnDate } from '../lib/taskAnchor';
import { addDays, fmtDate, fmtMinutes, minToTime, slotLabel, startOfWeek, timeToMin, todayISO, weekDays } from '../lib/dates';
import { Button, Card, EmptyState, IconButton, ShowMore, cx } from '../components/ui';
import TaskRow from '../components/TaskRow';
import { goalColor } from '../lib/chartColors';
import { isTouchDragging, setTouchDropHandler, touchDragProps } from '../lib/touchDrag';
import { datedEventsByDate, dayHabits, effectiveHabits, frequencyLabel, habitDayRate, habitDays, timeLabel } from '../lib/habits';
import { eventEmoji } from '../lib/events';
import { holidayList, holidaysOf } from '../lib/holidays';
import { CheckButton } from '../components/HabitCheck';
import SwipeRow from '../components/SwipeRow';
import { postponeWithUndo, toggleDoneWithUndo } from '../components/Toast';
import { prayerIntervals } from '../lib/prayer';
import { useLiveTravel } from '../components/Location';
import { liveMinutes } from '../lib/travel';
import { dayConflicts } from '../lib/conflicts';

const VIEW_CHOICES = [
  { v: 'today', l: 'Aujourd’hui' },
  { v: 'tomorrow', l: 'Demain' },
  { v: 'week', l: 'Semaine' },
  { v: 'month', l: 'Mois' },
  { v: 'year', l: 'Année' },
];

/** Filtre par objectif : '' = tout, 'none' = tâches sans objectif, sinon l'id de l'objectif. */
const FilterCtx = createContext({ keep: () => true, keepGoal: () => true });
const useFilter = () => useContext(FilterCtx);
/** Habitudes affichées dans les vues Mois et Année : '' = aucune, 'all' = toutes, sinon l'id d'une habitude. */
const HabitCtx = createContext('');
/** « Remplir » : annonce du dernier remplissage (pour « Annuler »). */
const FillCtx = createContext(() => {});

/** Confirme puis applique un remplissage par tâches élémentaires ; renvoie true si appliqué. */
function confirmFill(plan, title, when, actions, announce) {
  const placed = plan.moves.filter((m) => !m.left);
  if (!placed.length) {
    window.alert(`Aucune tâche « à programmer » ne tient dans les créneaux libres de « ${title} » ${when}.`);
    return false;
  }
  const list = plan.moves
    .map((m) => (m.left ? `• reste à programmer – ${m.title} (${fmtMinutes(m.minutes)})` : `• ${m.date ? `${fmtDate(m.date, { weekday: 'short', day: 'numeric' })} ` : ''}${m.startTime} – ${m.title} (${fmtMinutes(m.minutes)})`))
    .join('\n');
  const parts = plan.adds.length ? `\n(${plan.adds.length} session(s) élémentaire(s) créée(s) par découpage)` : '';
  if (!window.confirm(`Placer ${placed.length} tâche(s) élémentaire(s) pendant « ${title} » ${when} ?${parts}\n\n${list}`)) return false;
  actions.applySplit({ updates: plan.updates, adds: plan.adds.map(({ splitOf, ...t }) => t) }); // eslint-disable-line no-unused-vars
  announce({ count: placed.length, title, when, undo: plan.undo });
  return true;
}

/**
 * Déplace une tâche à une date en respectant son rattachement (événement, activité obligatoire, objectif) :
 * l'heure est ramenée dans le créneau si besoin ; sinon le déplacement est refusé avec un message.
 */
export function moveTask(state, actions, id, date) {
  const task = state.tasks.find((t) => t.id === id);
  if (!task) return;
  const r = placeOnDate(state, task, date);
  if (r.error) {
    window.alert(`Déplacement impossible : ${r.error}`);
    return;
  }
  actions.scheduleTask(id, r.patch);
}
/** Activités obligatoires affichées : 'all', '' (aucune) ou liste d'identifiants. */
const CommitCtx = createContext('all');
const COMMIT_KEY = 'stepstime-planner-commitments';
const loadCommitSel = () => {
  const v = localStorage.getItem(COMMIT_KEY);
  if (v === null || v === 'all') return 'all';
  if (v === '') return '';
  try {
    const a = JSON.parse(v);
    return Array.isArray(a) ? a : 'all';
  } catch {
    return 'all';
  }
};

function useDayCommitments(date) {
  const { state } = useStore();
  const sel = useContext(CommitCtx);
  return commitmentsForDay(state.commitments || [], date, state.settings, sel);
}

const MODE_PHONE = 'stepstime-planner-mode-phone';
const isPhone = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 767px)').matches;
/** Un glissement horizontal change de période, sauf s'il part d'un champ ou d'une zone qui défile horizontalement. */
function swipeAllowed(target, root) {
  for (let n = target; n && n !== root; n = n.parentElement) {
    if (/^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName) || n.isContentEditable || n.hasAttribute('data-swipe-row')) return false;
    if (n.scrollWidth > n.clientWidth + 2 && /(auto|scroll)/.test(getComputedStyle(n).overflowX)) return false;
  }
  return true;
}

const commitRange = (c) => `${c.start}–${c.end}${c.overnight ? ' (+1 j)' : ''}${c.pause ? ` (pause ${c.pause.start}–${c.pause.end})` : ''}`;

/** Activités obligatoires d'un jour : pastilles compactes (semaine) ou blocs (jour). */
function CommitChips({ date, compact = false }) {
  const { state } = useStore();
  const { openModal } = useUI();
  const list = useDayCommitments(date);
  if (!list.length) return null;
  const add = (c) =>
    openModal('task', { defaults: { date, startTime: c.start, anchor: 'commitment', commitmentId: c.id, estimatedMinutes: Math.min(60, c.minutes) } });
  const loads = list.map((c) => ({ c, over: anchorDayLoad(state, 'commitment', c.id, date) > c.minutes }));
  return (
    <>
    {compact && (
      // Téléphone : les activités obligatoires résumées sur une ligne (détail et ajout dans la vue Jour).
      <a href="#/capacity" className="mb-1.5 flex min-w-0 items-center gap-1.5 px-1 text-[11px] text-zinc-500 md:hidden" title="Activités obligatoires — modifier dans Bilan">
        <Lock className="h-3 w-3 shrink-0 text-zinc-400" />
        <span className="flex min-w-0 flex-1 items-center gap-x-2 overflow-hidden whitespace-nowrap">
          {loads.map(({ c, over }) => (
            <span key={c.id} className={cx('inline-flex shrink-0 items-center gap-1', over && 'font-semibold text-red-600 dark:text-red-400')}>
              <span className={cx('h-1.5 w-1.5 rounded-full', COMMITMENT_TYPES[c.type]?.bar || 'bg-zinc-400')} />
              {c.title}
              {over && ' ⚠'}
            </span>
          ))}
        </span>
      </a>
    )}
    <div className={cx(compact ? 'mb-1.5 hidden md:block md:space-y-0.5' : 'flex flex-wrap gap-1')}>
      {list.map((c) => {
        const used = anchorDayLoad(state, 'commitment', c.id, date);
        const over = used > c.minutes;
        return (
          <div
            key={c.id}
            className={cx(
              'flex max-w-full items-center rounded border border-dashed bg-white/70 font-medium',
              compact ? 'text-[11px] md:text-[10px]' : 'text-[10px]',
              'text-zinc-600 dark:bg-zinc-900/60 dark:text-zinc-300',
              over ? 'border-red-400 dark:border-red-500/60' : 'border-zinc-300 dark:border-zinc-700'
            )}
          >
            <a
              href="#/capacity"
              title={`Activité obligatoire : ${c.title} · ${commitRange(c)} (${fmtMinutes(c.minutes)})${used ? ` · tâches : ${fmtMinutes(used)}${over ? ' — dépassement' : ''}` : ''} — modifier dans Bilan`}
              className="flex min-w-0 flex-1 items-center gap-1 py-0.5 pl-1.5 hover:text-zinc-900 dark:hover:text-white"
            >
              <span className={cx('h-2 w-2 shrink-0 rounded-full', COMMITMENT_TYPES[c.type]?.bar || 'bg-zinc-400')} />
              <span className="min-w-0 flex-1 truncate">{compact ? c.title : `${c.title} · ${commitRange(c)} · ${fmtMinutes(c.minutes)}`}</span>
              {compact && over && <span className="shrink-0 text-red-600 dark:text-red-400">⚠</span>}
            </a>
            <button
              type="button"
              title={`Ajouter une tâche pendant « ${c.title} »`}
              aria-label={`Ajouter une tâche pendant « ${c.title} »`}
              onClick={() => add(c)}
              className="shrink-0 rounded px-1 py-0.5 text-zinc-400 hover:bg-indigo-50 hover:text-indigo-600 dark:hover:bg-indigo-500/10"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
        );
      })}
    </div>
    </>
  );
}

/** Choix des activités obligatoires affichées : toutes, aucune ou une sélection. */
function CommitPicker({ commitments, sel, setSel }) {
  const [open, setOpen] = useState(false);
  const ids = commitments.map((c) => c.id);
  const chosen = sel === 'all' ? ids : sel ? sel.filter((id) => ids.includes(id)) : [];
  const label = `Obligatoires : ${!chosen.length ? 'aucune' : chosen.length === ids.length ? 'toutes' : `${chosen.length}/${ids.length}`}`;
  const toggle = (id) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    setSel(next.length === ids.length ? 'all' : next.length ? next : '');
  };
  return (
    <div className="relative min-w-0 flex-1 basis-40 sm:flex-none sm:basis-auto">
      <button
        type="button"
        aria-expanded={open}
        aria-label="Activités obligatoires affichées"
        onClick={() => setOpen((o) => !o)}
        className={cx('inline-flex w-full min-w-0 items-center gap-1.5 rounded-md border px-2 py-1.5 text-sm sm:py-1', chosen.length ? 'border-slate-300 bg-slate-50 text-slate-700 dark:border-slate-500/40 dark:bg-slate-500/10 dark:text-slate-200' : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900')}
      >
        <Lock className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">{label}</span>
      </button>
      {open && (
        <>
          <button type="button" aria-label="Fermer" className="fixed inset-0 z-30 cursor-default" onClick={() => setOpen(false)} />
          <div className="absolute right-0 z-40 mt-1 w-64 max-w-[85vw] rounded-lg border border-zinc-200 bg-white p-2 text-sm shadow-lg dark:border-zinc-800 dark:bg-zinc-900">
            <p className="px-1 pb-1.5 text-[11px] text-zinc-500">Activités obligatoires affichées dans le planning</p>
            <div className="mb-2 grid grid-cols-2 gap-1">
              <button type="button" onClick={() => setSel('all')} className={cx('rounded-md px-2 py-1 text-xs font-medium', sel === 'all' ? 'bg-indigo-600 text-white' : 'bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700')}>Toutes</button>
              <button type="button" onClick={() => setSel('')} className={cx('rounded-md px-2 py-1 text-xs font-medium', !chosen.length ? 'bg-indigo-600 text-white' : 'bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700')}>Aucune</button>
            </div>
            <ul className="max-h-64 space-y-0.5 overflow-y-auto">
              {commitments.map((c) => (
                <li key={c.id}>
                  <label className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-zinc-50 dark:hover:bg-zinc-800/60">
                    <input type="checkbox" checked={chosen.includes(c.id)} onChange={() => toggle(c.id)} className="accent-indigo-600" />
                    <span className={cx('h-2 w-2 shrink-0 rounded-full', COMMITMENT_TYPES[c.type]?.bar || 'bg-zinc-400')} />
                    <span className="min-w-0 flex-1 truncate">{c.title}</span>
                    <span className="max-w-[45%] shrink-0 truncate text-[11px] tabular-nums text-zinc-400">{commitmentRangeLabel(c)}</span>
                  </label>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

/** Bilan des habitudes pour ces jours, selon le choix « Habitudes » et le filtre par objectif (null si masquées). */
function useHabitDays(dates) {
  const { state } = useStore();
  const sel = useContext(HabitCtx);
  const { keep } = useFilter();
  if (!sel) return null;
  return habitDays(state, dates, { habitId: sel === 'all' ? null : sel, keep });
}

/**
 * Jours fériés et ponts (s'ils sont activés) autour de l'année affichée : { 'AAAA-MM-JJ': libellé }.
 * Calculés pour l'année regardée, donc présents quelle que soit l'année (2028, 2030…), même s'ils ne bloquent pas les tâches.
 */
function useHolidayMap(anchor) {
  const { state } = useStore();
  const y = anchor.slice(0, 4);
  return useMemo(() => {
    const out = {};
    if (!holidaysOf(state.settings).enabled) return out;
    for (const h of holidayList(state.settings, `${y}-07-01`)) for (let d = h.from; d <= h.to; d = addDays(d, 1)) out[d] ||= h.label;
    return out;
  }, [state.settings, y]);
}

/** Événements datés (anniversaires, échéances…) entre deux dates, selon le choix « Événements affichés ». */
function useDatedEvents(from, to) {
  const { state } = useStore();
  const sel = useContext(HabitCtx);
  return useMemo(() => (sel ? datedEventsByDate(state, from, to, { habitId: sel === 'all' ? null : sel }) : {}), [state.habits, from, to, sel]);
}

/** Événement daté dans une case du mois : ouvre sa fiche. */
function EventChip({ habit }) {
  const { state } = useStore();
  const { openModal } = useUI();
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        openModal('habit', { habit: state.habits.find((x) => x.id === habit.id) || habit });
      }}
      title={`${habit.title}${habit.time ? ` · ${habit.time}` : ''}${habit.location ? ` · ${habit.location}` : ''} — modifier l’événement`}
      className="flex w-full items-center gap-1 truncate rounded bg-indigo-50 px-1 py-0.5 text-left text-[10px] font-medium text-indigo-800 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
    >
      <span aria-hidden className="shrink-0">{eventEmoji(habit, state.settings.religion)}</span>
      <span className="truncate">{habit.title}</span>
    </button>
  );
}

const H_STATE = {
  done: ['Fait', 'text-emerald-600 dark:text-emerald-400'],
  extra: ['Fait (en plus)', 'text-emerald-600 dark:text-emerald-400'],
  missed: ['Manqué', 'text-rose-600 dark:text-rose-400'],
  todo: ['À faire', 'text-zinc-400'],
  paused: ['En pause', 'text-zinc-400'],
};
const habitTip = (r) => (r?.items.length ? `Événements :\n${r.items.map((x) => `${x.habit.title} : ${H_STATE[x.state][0].toLowerCase()}`).join('\n')}` : '');

/** Marque des habitudes dans une case du mois : « ✓ 3/4 » (toutes) ou l'état d'une seule habitude. */
function HabitMark({ r, single }) {
  if (!r?.items.length) return null;
  if (single) {
    const st = r.items[0].state;
    const Icon = st === 'missed' ? X : st === 'paused' ? Pause : st === 'todo' ? Repeat2 : Check;
    return (
      <div className={cx('mt-0.5 flex items-center gap-0.5 text-[10px] font-medium', H_STATE[st][1])} title={habitTip(r)}>
        <Icon className="h-3 w-3 shrink-0" />
        <span className="hidden truncate sm:inline">{H_STATE[st][0]}</span>
      </div>
    );
  }
  if (!r.den) return null;
  const rate = habitDayRate(r);
  const cls = rate == null ? 'text-zinc-400' : rate >= 1 ? 'text-emerald-600 dark:text-emerald-400' : rate > 0 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400';
  return (
    <div className={cx('mt-0.5 flex items-center gap-0.5 text-[10px] font-medium tabular-nums', cls)} title={habitTip(r)}>
      <Repeat2 className="h-3 w-3 shrink-0" />
      <span>{r.done || r.missed ? `${r.done}/${r.den}` : r.den}</span>
    </div>
  );
}

/** Bilan d'une période (jours passés) : { done, want, rate }. */
function habitTotal(hd, dates) {
  let done = 0;
  let want = 0;
  for (const d of dates) {
    const r = hd?.[d];
    if (!r) continue;
    done += r.items.filter((x) => (x.state === 'done' || x.state === 'extra')).length;
    want += r.items.filter((x) => x.state === 'done' || x.state === 'extra' || x.state === 'missed').length;
  }
  return { done, want, rate: want ? Math.round((done / want) * 100) : null };
}
const habitSummary = (t) => (t.want ? ` · événements : ${t.rate} % réussis (${t.done}/${t.want})` : '');
export function goalFilter(goalId) {
  if (!goalId) return { keep: () => true, keepGoal: () => true };
  if (goalId === 'none') return { keep: (t) => !t.goalId, keepGoal: () => false };
  return { keep: (t) => t.goalId === goalId, keepGoal: (id) => id === goalId };
}
const DRAG_CLS = 'select-none [-webkit-touch-callout:none]';

/** Carte compacte utilisée dans la vue semaine. */
function WeekCard({ task }) {
  const goalColorOf = useGoalColor();
  const { state, idx, actions } = useStore();
  const { openModal } = useUI();
  const goal = idx.goalById[task.goalId];
  const done = task.status === 'done';
  const running = state.activeTimer?.taskId === task.id;
  return (
    <div
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/task-id', task.id)}
      {...touchDragProps(task.id, task.title)}
      onClick={() => openModal('task', { task })}
      className={cx(
        DRAG_CLS,
        'group cursor-pointer rounded-lg border-l-[3px] bg-white px-3 py-2.5 text-xs md:rounded-md md:px-2 md:py-1.5 shadow-sm ring-1 ring-zinc-200 transition hover:ring-zinc-300 dark:bg-zinc-900 dark:ring-zinc-800 dark:hover:ring-zinc-700',
        running && 'ring-2 ring-indigo-500/40'
      )}
      style={{ borderLeftColor: goalColorOf(goal) }}
    >
      {/* Téléphone : carte — titre sur sa ligne, horaire et durée dessous. */}
      <div className="md:hidden">
        <div className="flex items-start gap-2">
          <span className={cx('mt-1.5 h-2 w-2 shrink-0 rounded-full', TASK_STATUS[task.status].dot)} title={TASK_STATUS[task.status].label} />
          <span className={cx('min-w-0 flex-1 text-sm font-medium leading-snug', done && 'text-zinc-400 line-through')}>{task.title}</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 pl-4 text-xs text-zinc-500">
          {task.startTime && <span className="font-semibold tabular-nums text-zinc-700 dark:text-zinc-300">{slotLabel(task.startTime, task.estimatedMinutes)}</span>}
          {task.startTime && <span className="text-zinc-300 dark:text-zinc-600">·</span>}
          <span className="tabular-nums">{fmtMinutes(task.estimatedMinutes)}</span>
          {task.recurrence !== 'none' && <Repeat className="h-3 w-3" />}
          {goal && (
            <span className="inline-flex min-w-0 items-center gap-1">
              <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: goalColorOf(goal) }} />
              <span className="truncate">{goal.title}</span>
            </span>
          )}
        </div>
      </div>
      <div className="hidden items-start gap-1 md:flex">
        <span className={cx('mt-1 h-1.5 w-1.5 shrink-0 rounded-full', TASK_STATUS[task.status].dot)} title={TASK_STATUS[task.status].label} />
        <span className={cx('flex-1 font-medium leading-snug', done && 'text-zinc-400 line-through')}>{task.title}</span>
        {!done && !running && (
          <button
            type="button"
            title="Lancer le chronomètre"
            className="hidden text-zinc-400 hover:text-indigo-600 group-hover:block"
            onClick={(e) => {
              e.stopPropagation();
              actions.startTimer(task.id, 'stopwatch');
            }}
          >
            <Play className="h-3 w-3" />
          </button>
        )}
      </div>
      <div className="mt-0.5 hidden items-center gap-1.5 pl-2.5 text-[11px] text-zinc-500 md:flex">
        <span className="tabular-nums">{task.startTime ? slotLabel(task.startTime, task.estimatedMinutes) : fmtMinutes(task.estimatedMinutes)}</span>
        {task.recurrence !== 'none' && <Repeat className="h-3 w-3" />}
      </div>
    </div>
  );
}

function DropZone({ date, children, className }) {
  const { state, actions } = useStore();
  const [over, setOver] = useState(false);
  return (
    <div
      data-drop-date={date}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const id = e.dataTransfer.getData('text/task-id');
        if (id) moveTask(state, actions, id, date);
      }}
      className={cx(className, over && 'bg-indigo-50 ring-2 ring-inset ring-indigo-400 dark:bg-indigo-500/10')}
    >
      {children}
    </div>
  );
}

/** Temps protégés d'un jour (le plan n'y place rien). */
function ProtectedChips({ date, compact = false }) {
  const { state } = useStore();
  const prot = protectedIntervals(effectiveProtections(state), date);
  if (!prot.length) return null;
  return (
    <div className={cx('flex flex-wrap gap-1', compact && 'mb-1.5 px-1')}>
      {prot.map(([a, b, p]) => (
        <span
          key={`${p.id}-${a}`}
          title={`Temps protégé : ${p.title}`}
          className="inline-flex max-w-full items-center gap-1 truncate rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-medium text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300"
        >
          <ShieldCheck className="h-3 w-3 shrink-0" />
          <span className="truncate">{compact ? (b - a >= 1440 ? p.title : `${minToTime(a)}–${minToTime(b % 1440)}`) : `${p.title} · ${b - a >= 1440 ? 'journée entière' : `${minToTime(a)}–${minToTime(b % 1440)}`}`}</span>
        </span>
      ))}
    </div>
  );
}

const inProtected = (prot, t) => {
  if (!t.startTime) return false;
  const s = timeToMin(t.startTime);
  const e = s + (t.estimatedMinutes || 0);
  return prot.some(([a, b]) => s < b && a < e);
};

const DAY_BADGE = {
  missed: ['Manqué', 'bg-rose-50 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300'],
  extra: ['En plus', 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300'],
  paused: ['En pause', 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400'],
};

/** Habitudes du jour affiché, cochables (jour passé : rattrapage possible ; jour à venir : non). */
function DayHabits({ date }) {
  const { state, idx } = useStore();
  const { openModal } = useUI();
  const edit = (h) => openModal('habit', { habit: state.habits.find((x) => x.id === h.id) || h });
  const { keep } = useFilter();
  const sel = useContext(HabitCtx);
  const T = todayISO();
  const lt = useLiveTravel();
  if (!sel) return null;
  const list = dayHabits(state, date, { today: T, keep }).filter((x) => sel === 'all' || x.habit.id === sel);
  if (!list.length) return null;
  const future = date > T;
  const active = list.filter((x) => x.state !== 'paused');
  const n = active.filter((x) => x.done).length;
  return (
    <div>
      <h3 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
        <Repeat2 className="h-3.5 w-3.5" /> Événements
        {active.length > 0 && (
          <span className={cx('rounded-full px-1.5 text-[11px] normal-case tabular-nums', n === active.length ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300' : 'bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300')}>
            {n}/{active.length}
          </span>
        )}
      </h3>
      {future && <p className="mb-2 text-[11px] text-zinc-500">Jour à venir : vous pourrez les cocher le jour venu.</p>}
      {date < T && <p className="mb-2 text-[11px] text-zinc-500">Jour passé : vous pouvez encore cocher un oubli.</p>}
      <div className="space-y-1.5">
        {list.map(({ habit: h, done, state: st, week }) => {
          const goal = h.goalId ? idx.goalById[h.goalId] : null;
          const badge = st === 'extra' && week ? null : DAY_BADGE[st];
          return (
            <div key={h.id} className="flex items-center gap-3 rounded-lg border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
              {st === 'paused' ? (
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 border-dashed border-zinc-300 text-zinc-400 dark:border-zinc-600">
                  <Pause className="h-3 w-3" />
                </span>
              ) : (
                <CheckButton habit={h} date={date} done={done} size="sm" disabled={future && !done} title={future && !done ? 'Jour à venir' : undefined} />
              )}
              <button type="button" onClick={() => edit(h)} title="Modifier l’événement" className="min-w-0 flex-1 text-left">
                <div className={cx('truncate text-sm font-medium hover:text-indigo-600 dark:hover:text-indigo-400', done && 'text-zinc-400 line-through', st === 'paused' && 'text-zinc-400')}>
                  {eventEmoji(h, state.settings.religion)} {h.title}
                </div>
                <div className="truncate text-[11px] text-zinc-500">
                  {[timeLabel(h), h.minutes ? fmtMinutes(h.minutes) : null, h.location ? `📍 ${h.location}` : null, liveMinutes(h, lt) != null ? `🚗 ${fmtMinutes(liveMinutes(h, lt))} d’ici` : null, week ? `${week.count}/${week.target} cette semaine` : frequencyLabel(h), goal?.title].filter(Boolean).join(' · ')}
                </div>
              </button>
              {badge && <span className={cx('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium', badge[1])}>{badge[0]}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

const nowMin = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

/** Bloc d'une activité obligatoire ou d'un événement dans la vue Jour, avec ses tâches rattachées. */
/** Avertissement de trajet impossible sous un élément de la journée. */
function ConflictNote({ msg, className }) {
  if (!msg) return null;
  return (
    <p role="status" className={cx('day-conflict flex items-start gap-1.5 rounded-md bg-red-50 px-2.5 py-1.5 text-[12px] text-red-700 dark:bg-red-500/10 dark:text-red-300', className)}>
      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> <span>{msg}</span>
    </p>
  );
}

function DayBlock({ b, tasks, onAdd, onFill, conflicts }) {
  const used = tasks.reduce((s, t) => s + (Number(t.estimatedMinutes) || 0), 0);
  const over = used > b.minutes;
  const Head = b.kind === 'commitment' ? 'a' : 'div';
  return (
    <li className="relative flex gap-3">
      <span className={cx('absolute -left-[21px] top-3 h-2.5 w-2.5 ring-4 ring-zinc-50 dark:ring-zinc-950', b.kind === 'habit' ? 'rounded-full' : 'rounded-sm', b.dot)} />
      <div className="w-12 shrink-0 pt-2 text-right text-xs tabular-nums text-zinc-500">
        <div className="font-semibold">{b.start}</div>
        <div className="text-zinc-400">{b.end}{b.overnight && <sup>+1</sup>}</div>
      </div>
      <div className={cx('min-w-0 flex-1 rounded-lg border border-dashed text-sm text-zinc-600 dark:text-zinc-300', b.kind === 'habit' ? 'border-emerald-300 bg-emerald-50/40 dark:border-emerald-500/30 dark:bg-emerald-500/5' : 'border-zinc-300 bg-zinc-50/70 dark:border-zinc-700 dark:bg-zinc-900/40')}>
        <div className="flex items-center gap-2 py-1 pl-3 pr-1">
          <Head {...(b.kind === 'commitment' ? { href: '#/capacity', title: 'Activité obligatoire — modifier dans Bilan' } : {})} className="flex min-w-0 flex-1 items-center gap-2 py-1 hover:text-zinc-900 dark:hover:text-white">
            {b.icon === 'lock' ? <Lock className="h-3.5 w-3.5 shrink-0 text-zinc-400" /> : <Repeat2 className="h-3.5 w-3.5 shrink-0 text-emerald-500" />}
            <span className="min-w-0 flex-1 truncate font-medium">{b.title}</span>
            <span className={cx('shrink-0 text-xs tabular-nums', over ? 'font-semibold text-red-600 dark:text-red-400' : 'text-zinc-400')} title={over ? `Dépassement : ${fmtMinutes(used)} de tâches pour ${fmtMinutes(b.minutes)}` : undefined}>
              {used ? `${over ? '⚠ ' : ''}${fmtMinutes(used)} / ${fmtMinutes(b.minutes)}` : `${b.sub} · ${fmtMinutes(b.minutes)}`}
            </span>
          </Head>
          {onFill && (
            <IconButton title={`Remplir « ${b.title} » avec les tâches à programmer`} onClick={onFill}>
              <Wand2 />
            </IconButton>
          )}
          <IconButton title={`Ajouter une tâche pendant « ${b.title} »`} onClick={onAdd}>
            <Plus />
          </IconButton>
        </div>
        <ConflictNote msg={conflicts?.get(`${b.kind === 'habit' ? 'h' : 'c'}:${b.id}`)} className="mx-1.5 mb-1.5" />
        {over && (
          <p className="border-t border-dashed border-red-200 px-3 py-1 text-[11px] text-red-600 dark:border-red-500/30 dark:text-red-400">
            Dépassement de {fmtMinutes(used - b.minutes)} : les tâches prévues ne tiennent pas dans « {b.title} ».
          </p>
        )}
        {tasks.length > 0 && (
          <div className="space-y-1.5 border-t border-dashed border-zinc-300 p-1.5 sm:p-2 dark:border-zinc-700">
            {tasks.map((t) => (
              <div key={t.id} className="flex gap-2">
                {/* Téléphone : l'heure est déjà dans la ligne de la tâche ; on garde la largeur pour le titre. */}
                <div className="hidden w-11 shrink-0 pt-2.5 text-right text-[11px] tabular-nums sm:block">
                  <div className="font-semibold text-zinc-700 dark:text-zinc-200">{t.startTime}</div>
                  <div className="text-zinc-400">{minToTime((timeToMin(t.startTime) + t.estimatedMinutes) % 1440)}</div>
                </div>
                <div className="min-w-0 flex-1">
                  <TaskRow task={t} showGoal draggable hideDate slot="phone" />
                  <ConflictNote msg={conflicts?.get(`t:${t.id}`)} className="mt-1" />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </li>
  );
}

/** Hauteur de la barre du haut collée en haut de l'écran (téléphone), pour placer ce qui colle en dessous. */
function useHeaderHeight() {
  const [h, setH] = useState(0);
  useEffect(() => {
    const upd = () => setH([...document.querySelectorAll('header.sticky')].find((e) => e.offsetHeight > 0)?.offsetHeight || 0);
    upd();
    window.addEventListener('resize', upd);
    return () => window.removeEventListener('resize', upd);
  }, []);
  return h;
}

/**
 * Téléphone : les 7 jours de la semaine en pastilles. Vue Jour : change de jour ; vue Semaine : fait défiler
 * jusqu'au jour (barre collée en haut, `sticky` = hauteur de la barre du haut).
 */
const DayStrip = forwardRef(function DayStrip({ date, sel = date, onPick, sticky = null }, ref) {
  const { state } = useStore();
  const { keep } = useFilter();
  const T = todayISO();
  const days = weekDays(date);
  return (
    <div
      ref={ref}
      style={sticky !== null ? { top: sticky } : undefined}
      className={cx(
        'grid grid-cols-7 gap-1 md:hidden',
        sticky !== null ? 'sticky z-20 -mx-4 mb-2 border-b border-zinc-200/70 bg-zinc-50/90 px-4 py-2 backdrop-blur dark:border-zinc-800/70 dark:bg-zinc-950/90' : 'mb-3'
      )}
      role="tablist"
      aria-label="Jours de la semaine"
    >
      {days.map((d) => {
        const list = state.tasks.filter((t) => t.date === d && t.status !== 'postponed' && keep(t));
        const open = list.filter((t) => t.status !== 'done').length;
        const on = d === sel;
        const today = d === T;
        return (
          <button
            key={d}
            type="button"
            role="tab"
            aria-selected={on}
            aria-label={`${fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}${list.length ? ` · ${open ? `${open} à faire` : 'tout est fait'}` : ' · libre'}`}
            onClick={() => onPick(d)}
            className={cx(
              'flex flex-col items-center rounded-xl py-1.5 transition',
              on
                ? 'bg-indigo-600 text-white shadow-sm'
                : today
                  ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-300 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/40'
                  : 'text-zinc-600 active:bg-zinc-100 dark:text-zinc-300 dark:active:bg-zinc-800'
            )}
          >
            <span className={cx('text-[10px] font-medium uppercase', on ? 'text-indigo-100' : 'text-zinc-400')}>{fmtDate(d, { weekday: 'short' }).replace('.', '').slice(0, 3)}</span>
            <span className="text-base font-semibold tabular-nums leading-tight">{fmtDate(d, { day: 'numeric' })}</span>
            <span
              className={cx(
                'mt-0.5 h-1.5 w-1.5 rounded-full',
                !list.length ? 'bg-transparent' : open ? (on ? 'bg-white' : 'bg-indigo-500') : on ? 'bg-emerald-300' : 'bg-emerald-500'
              )}
            />
          </button>
        );
      })}
    </div>
  );
});

/** Part du jour déjà planifiée, même encadré que Solde-time (#113). */
function DayShare({ date }) {
  const { state } = useStore();
  const day = useMemo(
    () => weeklyCapacity(state.commitments || [], state.settings, date, effectiveProtections(state), effectiveHabits(state)).days.find((x) => x.date === date),
    [state, date],
  );
  if (!day) return null;
  const T = todayISO();
  const title = date === T ? "Temps planifié aujourd'hui" : date === addDays(T, 1) ? 'Temps planifié demain' : `Temps planifié · ${fmtDate(date)}`;
  // Même présentation que Solde-time : cercle, cases cliquables et compte à rebours de la dernière tâche du jour.
  const details = weekShareDetails(state, { days: [day], busyMin: day.busyMin, habitMin: day.habitMin }, date, date);
  return (
    <PlannedShare
      className="day-share"
      title={title}
      total={1440}
      busyMin={day.busyMin}
      habitMin={day.habitMin}
      taskMin={plannedTaskMinutes(state.tasks, date)}
      details={details}
      aside={<TimeOutCountdown tasks={state.tasks} date={date} title="Time-Out du jour" />}
    />
  );
}

function DayView({ date }) {
  const { state, actions } = useStore();
  const { openModal } = useUI();
  const { keep } = useFilter();
  const tasks = state.tasks.filter((t) => t.date === date && keep(t)).sort(byTime);
  const timed = tasks.filter((t) => t.startTime);
  const untimed = tasks.filter((t) => !t.startTime);
  const planned = tasks.reduce((s, t) => s + t.estimatedMinutes, 0);
  const prot = protectedIntervals(effectiveProtections(state), date);
  const commits = useDayCommitments(date);
  // Trajets impossibles entre deux éléments qui se suivent (lieux différents, pas assez de temps).
  const conflicts = useMemo(() => dayConflicts(state, date), [state, date]);
  const anchorTag = (t) => {
    const k = anchorOf(t);
    const x = k === 'habit' ? state.habits?.find((h) => h.id === t.habitId) : k === 'commitment' ? state.commitments?.find((c) => c.id === t.commitmentId) : null;
    return x ? `Pendant « ${x.title} »` : '';
  };
  const tasksOf = (kind, id) => timed.filter((t) => anchorOf(t) === kind && (kind === 'habit' ? t.habitId : t.commitmentId) === id);
  // Blocs : activités obligatoires affichées, et événements qui ont des tâches rattachées ce jour-là.
  const blocks = [
    ...commits.map((c) => ({
      kind: 'commitment', id: c.id, type: c.type, fillable: fillAllowed(state.commitments?.find((x) => x.id === c.id), 'commitment'), title: c.title, at: c.startMin, start: c.start, end: c.end, overnight: c.overnight, minutes: c.minutes,
      dot: COMMITMENT_TYPES[c.type]?.bar || 'bg-zinc-400', sub: COMMITMENT_TYPES[c.type]?.label?.split(' ')[0] || 'Obligatoire', icon: 'lock',
    })),
    ...(state.habits || [])
      .filter((h) => !h.archived && (tasksOf('habit', h.id).length || fillAllowed(h, 'habit')))
      .map((h) => ({ h, w: anchorPeriod(state, { anchor: 'habit', habitId: h.id, date })?.window }))
      .filter(({ w }) => w)
      .map(({ h, w }) => ({
        kind: 'habit', id: h.id, fillable: fillAllowed(h, 'habit'), title: h.title, at: w.a, start: minToTime(w.a), end: minToTime(w.b % 1440), overnight: w.b > 1440, minutes: w.b - w.a,
        dot: 'bg-emerald-500', sub: 'Événement', icon: 'event',
      })),
  ];
  const inBlock = (t) => blocks.some((b) => anchorOf(t) === b.kind && (b.kind === 'habit' ? t.habitId : t.commitmentId) === b.id);
  const addIn = (b) =>
    openModal('task', {
      defaults: { date, startTime: b.start, anchor: b.kind, ...(b.kind === 'habit' ? { habitId: b.id } : { commitmentId: b.id }), estimatedMinutes: Math.min(60, b.minutes) },
    });
  const announce = useContext(FillCtx);
  const fill = (b) => {
    const from = date === todayISO() ? Math.ceil(nowMin() / 5) * 5 : 0;
    confirmFill(fillAnchor(state, b.kind, b.id, date, { keep, from }), b.title, `le ${fmtDate(date)}`, actions, announce);
  };
  // Prières du jour (créneaux affichés dans la chronologie).
  const prayers = prayerIntervals(date, state.settings).map(([a, b, p]) => ({ a, b, title: p.title.replace('Prière — ', 'Prière · ') }));
  const rows = [
    ...timed.filter((t) => !inBlock(t)).map((t) => ({ k: 't', at: timeToMin(t.startTime), t })),
    ...blocks.map((b) => ({ k: 'b', at: b.at, b })),
    ...prayers.map((p) => ({ k: 'p', at: p.a, p })),
  ].sort((a, b) => a.at - b.at || (a.k === 'b') - (b.k === 'b'));
  // Ligne de l'heure actuelle (aujourd'hui seulement), mise à jour toutes les 30 s.
  const isToday = date === todayISO();
  const [now, setNow] = useState(nowMin);
  useEffect(() => {
    if (!isToday) return undefined;
    setNow(nowMin());
    const i = setInterval(() => setNow(nowMin()), 30000);
    return () => clearInterval(i);
  }, [isToday]);
  const nowAt = isToday ? rows.findIndex((r) => r.at > now) : -2;
  // À l'ouverture sur aujourd'hui : défile jusqu'à la ligne de l'heure (#62),
  // sauf si l'utilisateur a déjà fait défiler la page ou si une fiche est ouverte.
  useEffect(() => {
    if (!isToday) return undefined;
    const tm = setTimeout(() => {
      const el = document.querySelector('.day-now');
      if (!el || window.scrollY > 40 || document.querySelector('[role=dialog]')) return;
      const r = el.getBoundingClientRect();
      if (r.top > window.innerHeight * 0.2 && r.bottom < window.innerHeight * 0.8) return; // déjà bien visible
      window.scrollTo({ top: Math.max(0, r.top + window.scrollY - window.innerHeight * 0.35), behavior: 'smooth' });
    }, 450);
    return () => clearTimeout(tm);
  }, [isToday, date]);
  const swipe = (t) => ({ done: t.status === 'done', onRight: () => toggleDoneWithUndo(actions, t), onLeft: t.status !== 'done' ? () => postponeWithUndo(actions, t) : null });

  return (
    <DropZone date={date} className="space-y-4 rounded-xl transition">
      <ProtectedChips date={date} />
      <DayShare date={date} />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
        <span>{tasks.length} tâche(s)</span>
        <span>Charge planifiée : <span className="font-medium text-zinc-700 dark:text-zinc-300">{fmtMinutes(planned)}</span></span>
        <span>Terminées : {tasks.filter((t) => t.status === 'done').length}</span>
      </div>

      {rows.length > 0 && (
        <ol className="relative space-y-2 border-l border-zinc-200 pl-3 sm:pl-4 dark:border-zinc-800">
          {rows.map(({ k, t, b, p }, i) => [
            i === nowAt && <NowLine key="now" now={now} />,
            k === 'b' ? (
            <DayBlock key={`${b.kind}-${b.id}`} b={b} tasks={tasksOf(b.kind, b.id)} onAdd={() => addIn(b)} onFill={b.fillable ? () => fill(b) : null} conflicts={conflicts} />
          ) : k === 'p' ? (
            <li key={`p-${p.a}`} className="day-prayer relative flex gap-3">
              <span className="absolute -left-[21px] top-2.5 h-2.5 w-2.5 rounded-full bg-teal-500 ring-4 ring-zinc-50 dark:ring-zinc-950" />
              <div className="w-12 shrink-0 pt-1.5 text-right text-xs tabular-nums">
                <div className="font-semibold">{minToTime(p.a)}</div>
              </div>
              <div className="flex min-w-0 flex-1 items-center gap-1.5 rounded-lg border border-dashed border-teal-200 bg-teal-50/60 px-3 py-1.5 text-sm text-teal-800 dark:border-teal-500/30 dark:bg-teal-500/10 dark:text-teal-200">
                <Moon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{p.title}</span>
                <span className="ml-auto shrink-0 text-xs text-teal-600/80 dark:text-teal-300/70">{p.b - p.a} min</span>
              </div>
            </li>
          ) : (
            <li key={t.id} className="relative flex gap-3">
              <span className={cx('absolute -left-[21px] top-3.5 h-2.5 w-2.5 rounded-full ring-4 ring-zinc-50 dark:ring-zinc-950', TASK_STATUS[t.status].dot)} />
              <div className="w-12 shrink-0 pt-2.5 text-right text-xs tabular-nums">
                <div className="font-semibold">{t.startTime}</div>
                <div className="text-zinc-400">{minToTime(timeToMin(t.startTime) + t.estimatedMinutes)}</div>
              </div>
              <div className="min-w-0 flex-1">
                <SwipeRow {...swipe(t)}>
                  <TaskRow task={t} showGoal draggable hideDate slot="hide" />
                </SwipeRow>
                <ConflictNote msg={conflicts.get(`t:${t.id}`)} className="mt-1" />
                {anchorTag(t) && <p className="mt-1 text-[11px] text-zinc-500">⏱ {anchorTag(t)}</p>}
                {inProtected(prot, t) && (
                  <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-700 dark:text-amber-400">
                    <ShieldCheck className="h-3 w-3" /> Programmée sur un temps protégé
                  </p>
                )}
              </div>
            </li>
          ),
          ])}
          {nowAt === -1 && <NowLine now={now} />}
        </ol>
      )}

      {untimed.length > 0 && (
        <div>
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Sans horaire</h3>
          <div className="space-y-2">
            {untimed.map((t) => (
              <SwipeRow key={t.id} {...swipe(t)}>
                <TaskRow task={t} showGoal draggable hideDate />
              </SwipeRow>
            ))}
          </div>
        </div>
      )}

      <DayHabits date={date} />

      {!tasks.length && (
        <EmptyState
          icon={CalendarPlus}
          title="Journée libre"
          text="Aucune tâche ce jour. Glissez ici une tâche « à programmer » ou créez-en une."
          action={
            <Button variant="primary" size="sm" onClick={() => openModal('task', { defaults: { date, startTime: '09:00' } })}>
              <Plus className="h-3.5 w-3.5" /> Nouvelle tâche
            </Button>
          }
        />
      )}
    </DropZone>
  );
}

/** Ligne rouge de l'heure actuelle dans la vue Jour. */
function NowLine({ now }) {
  return (
    <li className="day-now relative -ml-3 flex items-center gap-2 py-0.5 sm:-ml-4" aria-label={`Il est ${minToTime(now)}`}>
      <span className="absolute -left-[5px] h-2.5 w-2.5 rounded-full bg-rose-500" />
      <span className="w-12 shrink-0 pl-3 text-right text-[11px] font-semibold tabular-nums text-rose-500 sm:pl-4">{minToTime(now)}</span>
      <span className="h-px flex-1 bg-rose-400" />
    </li>
  );
}

/** Habitudes d'un jour dans la vue semaine : pastilles cochables (pas les jours à venir). */
function WeekHabits({ date }) {
  const { state, actions } = useStore();
  const { openModal } = useUI();
  const { keep } = useFilter();
  const sel = useContext(HabitCtx);
  const T = todayISO();
  if (!sel) return null;
  const list = dayHabits(state, date, { today: T, keep }).filter((x) => (sel === 'all' || x.habit.id === sel) && x.state !== 'paused');
  if (!list.length) return null;
  return (
    <div className="space-y-1 pt-1">
      {list.map(({ habit: h, done, state: st }) => {
        const future = date > T && !done;
        return (
          <div
            key={h.id}
            className={cx(
              'flex w-full items-center gap-1.5 rounded-md border border-dashed px-1.5 py-1 text-[11px] transition',
              done
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-200'
                : st === 'missed'
                  ? 'border-rose-200 text-rose-700 dark:border-rose-500/30 dark:text-rose-300'
                  : 'border-zinc-300 text-zinc-600 dark:border-zinc-700 dark:text-zinc-300'
            )}
          >
            <button
              type="button"
              disabled={future}
              onClick={() => actions.toggleHabit(h.id, date, h.minutes)}
              title={future ? `${h.title} : jour à venir` : done ? `${h.title} : fait — toucher pour décocher` : `${h.title} : marquer comme fait`}
              className={cx('flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border disabled:cursor-default', done ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-current opacity-60 hover:opacity-100')}
            >
              {done && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
            </button>
            <button
              type="button"
              onClick={() => openModal('habit', { habit: state.habits.find((x) => x.id === h.id) || h })}
              title={`${h.title} — modifier l’événement`}
              className={cx('flex min-w-0 flex-1 items-center gap-1 text-left hover:underline', done && 'line-through opacity-70')}
            >
              <span className="truncate">{eventEmoji(h, state.settings.religion)} {h.title}</span>
            </button>
            {h.time && <span className="shrink-0 tabular-nums opacity-60">{h.time}</span>}
          </div>
        );
      })}
    </div>
  );
}

/** « Remplir la semaine » : une activité obligatoire (ou un événement à horaire) sur les jours restants de la semaine. */
function WeekFill({ days }) {
  const { state, actions } = useStore();
  const { keep } = useFilter();
  const announce = useContext(FillCtx);
  const [sel, setSel] = useState('');
  const T = todayISO();
  const left = days.filter((d) => d >= T);
  const items = [
    ...(state.commitments || []).filter((c) => fillAllowed(c, 'commitment')).map((c) => ({ v: `commitment:${c.id}`, kind: 'commitment', id: c.id, title: c.title, label: `${c.title} (${commitmentRangeLabel(c)})` })),
    ...(state.habits || []).filter((h) => !h.archived && fillAllowed(h, 'habit')).map((h) => ({ v: `habit:${h.id}`, kind: 'habit', id: h.id, title: h.title, label: `${h.title} (événement)` })),
  ];
  const unscheduled = (state.tasks || []).filter((t) => !t.date && t.status !== 'done' && keep(t)).length;
  if (!items.length || !left.length) return null;
  const cur = items.find((x) => x.v === sel) || items[0];
  const run = () => {
    const now = new Date();
    const nm = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 5) * 5;
    const moves = fillAnchorDays(state, cur.kind, cur.id, left, { keep, fromFor: (d) => (d === T ? nm : 0) });
    confirmFill(moves, cur.title, 'cette semaine', actions, announce);
  };
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-zinc-300 px-3 py-2 text-sm dark:border-zinc-700">
      <Wand2 className="h-4 w-4 shrink-0 text-indigo-500" />
      <span className="text-zinc-600 dark:text-zinc-300">Remplir la semaine :</span>
      <select aria-label="Activité à remplir" value={cur.v} onChange={(e) => setSel(e.target.value)} className="min-w-0 max-w-[16rem] truncate rounded-md border border-zinc-200 bg-white px-2 py-1 text-base sm:text-sm dark:border-zinc-800 dark:bg-zinc-900">
        {items.map((x) => (
          <option key={x.v} value={x.v}>{x.label}</option>
        ))}
      </select>
      <Button size="sm" variant="primary" onClick={run} disabled={!unscheduled}>
        Remplir
      </Button>
      <span className="text-xs text-zinc-500">{unscheduled ? `${unscheduled} tâche(s) à programmer` : 'Aucune tâche à programmer'}</span>
    </div>
  );
}

function WeekView({ days, onPickDay }) {
  const { state } = useStore();
  const { openModal } = useUI();
  const { keep } = useFilter();
  const T = todayISO();
  // Téléphone : barre des jours collée en haut ; elle suit le jour à l'écran et fait défiler jusqu'au jour touché.
  const headerH = useHeaderHeight();
  const listRef = useRef(null);
  const stripRef = useRef(null);
  const [cur, setCur] = useState(days.includes(T) ? T : days[0]);
  const lock = useRef(0);
  const edge = () => headerH + (stripRef.current?.offsetHeight || 0) + 12;
  // Jour mis en évidence = dernier jour dont la carte a atteint le bas de la barre.
  const track = useRef(null);
  track.current = () => {
    if (Date.now() < lock.current || !listRef.current || !stripRef.current?.offsetHeight) return;
    const els = [...listRef.current.querySelectorAll('[data-drop-date]')];
    let d = els[0]?.dataset.dropDate;
    for (const e of els) if (e.getBoundingClientRect().top <= edge() + 40) d = e.dataset.dropDate;
    if (d) setCur(d);
  };
  useEffect(() => {
    const id = requestAnimationFrame(() => track.current());
    return () => cancelAnimationFrame(id);
  }, [days[0]]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const onScroll = () => track.current();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [headerH]); // eslint-disable-line react-hooks/exhaustive-deps
  const goTo = (d) => {
    const el = listRef.current?.querySelector(`[data-drop-date="${d}"]`);
    setCur(d);
    if (!el) return;
    lock.current = Date.now() + 700;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - edge(), behavior: 'smooth' });
  };
  return (
    <div className="md:overflow-x-auto">
      <DayStrip ref={stripRef} date={days[0]} sel={cur} onPick={goTo} sticky={headerH} />
      <WeekFill days={days} />
      {/* Téléphone : jours empilés en pleine largeur ; écran large : 7 colonnes. */}
      <div ref={listRef} className="grid gap-2 md:min-w-[840px] md:grid-cols-7">
        {days.map((d) => {
          const tasks = state.tasks.filter((t) => t.date === d && keep(t)).sort(byTime);
          const load = tasks.reduce((s, t) => s + t.estimatedMinutes, 0);
          const isToday = d === T;
          return (
            <DropZone
              key={d}
              date={d}
              className={cx(
                'flex flex-col rounded-xl border p-2 transition md:min-h-80',
                isToday ? 'border-indigo-300 bg-indigo-50/40 dark:border-indigo-500/40 dark:bg-indigo-500/5' : 'border-zinc-200 bg-zinc-50/50 dark:border-zinc-800 dark:bg-zinc-900/40'
              )}
            >
              {/* Téléphone : en-tête sur une ligne — jour, nombre de tâches et charge, ajout. */}
              <div className="mb-1.5 flex items-center gap-2 pl-1 md:hidden">
                <button type="button" onClick={() => onPickDay(d)} className="flex min-w-0 flex-1 items-baseline gap-2 text-left">
                  <span className={cx('block truncate text-[15px] font-semibold first-letter:uppercase', isToday && 'text-indigo-600 dark:text-indigo-400')}>
                    {fmtDate(d, isToday ? { weekday: 'long', day: 'numeric' } : { weekday: 'long', day: 'numeric', month: 'short' })}
                  </span>
                  {isToday && <span className="shrink-0 rounded-full bg-indigo-600 px-1.5 py-px text-[10px] font-semibold text-white">Aujourd’hui</span>}
                </button>
                <span className="shrink-0 text-xs tabular-nums text-zinc-500">
                  {tasks.length ? `${tasks.length} tâche${tasks.length > 1 ? 's' : ''} · ${fmtMinutes(load)}` : 'Libre'}
                </span>
                <IconButton title="Ajouter une tâche ce jour" className="!h-8 !w-8" onClick={() => openModal('task', { defaults: { date: d, startTime: '09:00' } })}>
                  <Plus />
                </IconButton>
              </div>
              <button type="button" onClick={() => onPickDay(d)} className="mb-2 hidden items-baseline justify-between px-1 text-left md:flex">
                <span className="text-xs font-medium capitalize text-zinc-500">{fmtDate(d, { weekday: 'short' })}</span>
                <span className={cx('text-lg font-semibold tabular-nums', isToday && 'text-indigo-600 dark:text-indigo-400')}>{fmtDate(d, { day: 'numeric' })}</span>
              </button>
              <ProtectedChips date={d} compact />
              <CommitChips date={d} compact />
              <div className="flex-1 space-y-2 md:space-y-1.5">
                {tasks.map((t) => (
                  <WeekCard key={t.id} task={t} />
                ))}
                <WeekHabits date={d} />
              </div>
              <div className="mt-2 hidden items-center justify-between px-1 text-[11px] text-zinc-400 md:flex">
                <span className="tabular-nums">{load ? fmtMinutes(load) : '—'}</span>
                <IconButton
                  title="Ajouter une tâche ce jour"
                  className="!h-6 !w-6"
                  onClick={() => openModal('task', { defaults: { date: d, startTime: '09:00' } })}
                >
                  <Plus />
                </IconButton>
              </div>
            </DropZone>
          );
        })}
      </div>
    </div>
  );
}

/** Premier jour du mois de `iso`, décalé de n mois. */
const monthStart = (iso, n = 0) => {
  const [y, m] = iso.split('-').map(Number);
  const d = new Date(y, m - 1 + n, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
};
/** Jours affichés pour le mois de `iso` : semaines complètes, du lundi au dimanche. */
export function monthGrid(iso) {
  const first = monthStart(iso);
  const last = addDays(monthStart(iso, 1), -1);
  const out = [];
  for (let d = startOfWeek(first); d <= last || out.length % 7; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Vue mois : charge de chaque jour, tâches (titres sur grand écran, points sur téléphone), échéances, jours protégés. */
function MonthView({ anchor, onPickDay }) {
  const { state, idx } = useStore();
  const { keep, keepGoal } = useFilter();
  const T = todayISO();
  const days = monthGrid(anchor);
  const ym = anchor.slice(0, 7);
  const prot = effectiveProtections(state);
  const byDate = {};
  for (const t of state.tasks) if (t.date && t.date >= days[0] && t.date <= days[days.length - 1] && keep(t)) (byDate[t.date] ||= []).push(t);
  const due = deadlinesByDate(state, idx, keepGoal);
  const hd = useHabitDays(days);
  const evs = useDatedEvents(days[0], days[days.length - 1]);
  const hol = useHolidayMap(anchor);
  const single = useContext(HabitCtx) !== 'all';
  const ht = habitTotal(hd, days.filter((d) => d.startsWith(ym)));
  const monthTasks = Object.entries(byDate).filter(([d]) => d.startsWith(ym)).flatMap(([, l]) => l);
  const monthLoad = monthTasks.filter((t) => t.status !== 'done').reduce((s2, t) => s2 + (t.estimatedMinutes || 0), 0);
  return (
    <div>
      <p className="mb-2 text-xs text-zinc-500">
        {monthTasks.length} tâche{monthTasks.length > 1 ? 's' : ''} ce mois-ci · {fmtMinutes(monthLoad) || '0 min'} restantes{habitSummary(ht)} · touchez un jour pour l’ouvrir, glissez une tâche pour la déplacer.
      </p>
      <div className="grid grid-cols-7 gap-px overflow-hidden rounded-xl border border-zinc-200 bg-zinc-200 text-xs dark:border-zinc-800 dark:bg-zinc-800">
        {['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].map((d) => (
          <div key={d} className="bg-zinc-50 py-1.5 text-center text-[11px] font-medium uppercase text-zinc-500 dark:bg-zinc-900">
            {d}
          </div>
        ))}
        {days.map((d) => {
          const tasks = (byDate[d] || []).sort(byTime);
          const open = tasks.filter((t) => t.status !== 'done');
          const load = open.reduce((s2, t) => s2 + (t.estimatedMinutes || 0), 0);
          const other = !d.startsWith(ym);
          const p = protectedIntervals(prot, d).find(([a, b]) => b - a >= 1440);
          const dl = due[d] || [];
          return (
            <DropZone key={d} date={d} className={cx('min-h-20 bg-white p-1 sm:min-h-28 dark:bg-zinc-950', other && 'bg-zinc-50/70 dark:bg-zinc-900/60')}>
              <button type="button" onClick={() => onPickDay(d)} className="block w-full text-left" title={`Ouvrir le ${fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })}`}>
                <div className="flex items-center justify-between gap-1">
                  <span
                    className={cx(
                      'flex h-6 w-6 items-center justify-center rounded-full text-[12px] font-semibold tabular-nums',
                      d === T ? 'bg-indigo-600 text-white' : other ? 'text-zinc-300 dark:text-zinc-600' : 'text-zinc-700 dark:text-zinc-200'
                    )}
                  >
                    {Number(d.slice(8))}
                  </span>
                  {load > 0 && <span className="hidden text-[10px] tabular-nums text-zinc-400 sm:inline">{fmtMinutes(load)}</span>}
                </div>
                {p && (
                  <div className="mt-0.5 truncate rounded bg-indigo-50 px-1 text-[10px] text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300" title={`Temps protégé : ${p[2].title}`}>
                    {p[2].title}
                  </div>
                )}
                {hol[d] && hol[d] !== p?.[2].title && (
                  <div className="mt-0.5 truncate rounded bg-blue-50 px-1 text-[10px] text-blue-700 dark:bg-blue-500/10 dark:text-blue-300" title={`Jour férié : ${hol[d]}`}>
                    {hol[d]}
                  </div>
                )}
                {dl.length > 0 && (
                  <div className="mt-0.5 flex items-center gap-0.5 truncate text-[10px] font-medium text-amber-600 dark:text-amber-400" title={dl.map((x) => `${x.kind} : ${x.title}${x.goal ? ` (${x.goal})` : ''}`).join('\n')}>
                    <Flag className="h-3 w-3 shrink-0" />
                    <span className="truncate">{dl.length > 1 ? `${dl.length} échéances` : dl[0].title}</span>
                  </div>
                )}
                {hd && <HabitMark r={hd[d]} single={single} />}
                {/* Téléphone : emoji des événements datés (le jour ouvert les détaille) */}
                {evs[d] && (
                  <div className="mt-0.5 truncate text-[11px] leading-none sm:hidden" title={evs[d].map((h) => h.title).join('\n')}>
                    {evs[d].map((h) => eventEmoji(h, state.settings.religion)).join('')}
                  </div>
                )}
                {/* Téléphone : points colorés ; grand écran : titres */}
                <div className="mt-1 flex flex-wrap gap-0.5 sm:hidden">
                  {tasks.slice(0, 6).map((t) => (
                    <span key={t.id} className={cx('h-1.5 w-1.5 rounded-full', t.status === 'done' && 'opacity-30')} style={{ background: t.goalId ? goalColor(state.goals, t.goalId, state.theme) : '#9CA3B2' }} />
                  ))}
                  {tasks.length > 6 && <span className="text-[9px] leading-none text-zinc-400">+{tasks.length - 6}</span>}
                </div>
              </button>
              <div className="mt-1 hidden space-y-0.5 sm:block">
                {(evs[d] || []).map((h) => (
                  <EventChip key={h.id} habit={h} />
                ))}
                {tasks.slice(0, 3).map((t) => (
                  <MonthChip key={t.id} task={t} />
                ))}
                {tasks.length > 3 && (
                  <button type="button" onClick={() => onPickDay(d)} className="px-1 text-[10px] font-medium text-zinc-500 hover:text-indigo-600">
                    + {tasks.length - 3} autre{tasks.length - 3 > 1 ? 's' : ''}
                  </button>
                )}
              </div>
            </DropZone>
          );
        })}
      </div>
    </div>
  );
}

/** Tâche dans une case du mois : déplaçable, ouvre la fiche. */
function MonthChip({ task }) {
  const { state, idx } = useStore();
  const { openModal } = useUI();
  const goal = idx.goalById[task.goalId];
  const done = task.status === 'done';
  return (
    <div
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/task-id', task.id)}
      {...touchDragProps(task.id, task.title)}
      onClick={() => openModal('task', { task })}
      title={`${task.title}${task.startTime ? ` · ${task.startTime}` : ''} · ${fmtMinutes(task.estimatedMinutes)}${goal ? ` · ${goal.title}` : ''}`}
      className={cx(DRAG_CLS, 'flex cursor-pointer items-center gap-1 truncate rounded px-1 py-0.5 text-[11px] hover:bg-zinc-100 dark:hover:bg-zinc-800', done && 'text-zinc-400 line-through')}
    >
      <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: goal ? goalColor(state.goals, goal.id, state.theme) : '#9CA3B2' }} />
      {task.startTime && <span className="shrink-0 tabular-nums text-zinc-400">{task.startTime}</span>}
      <span className="truncate">{task.title}</span>
    </div>
  );
}

/** Échéances non terminées par date : étapes (targetDate) et objectifs (deadline). */
export function deadlinesByDate(state, idx, keepGoal = () => true) {
  const due = {};
  for (const m of state.milestones) {
    if (m.status !== 'done' && m.targetDate && keepGoal(m.goalId)) (due[m.targetDate] ||= []).push({ title: m.title, goal: idx.goalById[m.goalId]?.title, kind: 'Étape' });
  }
  for (const g of state.goals) if (g.status !== 'done' && g.deadline && keepGoal(g.id)) (due[g.deadline] ||= []).push({ title: g.title, kind: 'Objectif' });
  return due;
}

/** Intensité de la charge d'un jour (0 à 3), en minutes prévues non terminées. */
export const loadLevel = (min) => (min <= 0 ? 0 : min <= 60 ? 1 : min <= 180 ? 2 : 3);
/** Réussite des habitudes d'un jour passé : 0 rien d'attendu, 1 aucune faite, 2 une partie, 3 la moitié ou plus, 4 toutes. */
export const habitLevel = (r) => {
  const rate = habitDayRate(r);
  return rate == null ? 0 : rate >= 1 ? 4 : rate >= 0.5 ? 3 : rate > 0 ? 2 : 1;
};
const HABIT_BG = ['', 'bg-rose-200 dark:bg-rose-500/35', 'bg-emerald-100 dark:bg-emerald-500/20', 'bg-emerald-300 dark:bg-emerald-500/45', 'bg-emerald-500 text-white dark:bg-emerald-400 dark:text-zinc-950'];
const LOAD_BG = ['', 'bg-indigo-100 dark:bg-indigo-500/20', 'bg-indigo-300 dark:bg-indigo-500/45', 'bg-indigo-500 text-white dark:bg-indigo-400 dark:text-zinc-950'];

/** Vue année : 12 petits calendriers avec charge, échéances, jours fériés, congés et vacances. */
function YearView({ anchor, onPickDay, onPickMonth }) {
  const { state, idx, actions } = useStore();
  const { keep, keepGoal } = useFilter();
  const T = todayISO();
  const y = anchor.slice(0, 4);
  const prot = effectiveProtections(state);
  const due = deadlinesByDate(state, idx, keepGoal);
  const allDays = [];
  for (let d = `${y}-01-01`; d <= `${y}-12-31`; d = addDays(d, 1)) allDays.push(d);
  const hd = useHabitDays(allDays);
  const evs = useDatedEvents(`${y}-01-01`, `${y}-12-31`);
  const hol = useHolidayMap(anchor);
  const yh = habitTotal(hd, allDays);
  const load = {};
  const count = {};
  for (const t of state.tasks) {
    if (!t.date?.startsWith(y) || !keep(t)) continue;
    count[t.date] = (count[t.date] || 0) + 1;
    if (t.status !== 'done') load[t.date] = (load[t.date] || 0) + (t.estimatedMinutes || 0);
  }
  const yearTasks = Object.values(count).reduce((a, b) => a + b, 0);
  const yearLoad = Object.values(load).reduce((a, b) => a + b, 0);
  const yearDue = Object.keys(due).filter((d) => d.startsWith(y)).reduce((a, d) => a + due[d].length, 0);
  return (
    <div>
      <p className="mb-3 text-xs text-zinc-500">
        {yearTasks} tâche{yearTasks > 1 ? 's' : ''} en {y} · {fmtMinutes(yearLoad) || '0 min'} restantes · {yearDue} échéance{yearDue > 1 ? 's' : ''}{habitSummary(yh)} · touchez un jour pour l’ouvrir, un mois pour le voir en entier.
      </p>
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 2xl:grid-cols-4">
        {Array.from({ length: 12 }, (_, i) => {
          const m = `${y}-${String(i + 1).padStart(2, '0')}`;
          const days = monthGrid(`${m}-01`);
          let mTasks = 0;
          let mLoad = 0;
          for (const d of days) if (d.startsWith(m)) {
            mTasks += count[d] || 0;
            mLoad += load[d] || 0;
          }
          const mh = hd && habitTotal(hd, days.filter((d) => d.startsWith(m)));
          const mEv = days.filter((d) => d.startsWith(m)).reduce((a, d) => a + (evs[d]?.length || 0), 0);
          return (
            <Card key={m} className="p-2.5">
              <button type="button" onClick={() => onPickMonth(`${m}-01`)} className="mb-1.5 flex w-full items-baseline justify-between gap-2 px-0.5 text-left hover:text-indigo-600">
                <span className="text-sm font-semibold capitalize">{fmtDate(`${m}-01`, { month: 'long' })}</span>
                <span className="truncate text-[10px] tabular-nums text-zinc-400">
                  {[mEv ? `${mEv} évén.` : null, hd ? (mh.want ? `réussite ${mh.rate} %` : null) : mTasks ? `${mTasks} t. · ${fmtMinutes(mLoad) || '0 min'}` : null].filter(Boolean).join(' · ') || '—'}
                </span>
              </button>
              <div className="grid grid-cols-7 gap-0.5 text-center text-[10px]">
                {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, k) => (
                  <span key={k} className="text-[9px] font-medium text-zinc-400">{d}</span>
                ))}
                {days.map((d) => {
                  if (!d.startsWith(m)) return <span key={d} />;
                  const p = protectedIntervals(prot, d).find(([a, b]) => b - a >= 1440);
                  const dl = due[d] || [];
                  const lv = loadLevel(load[d] || 0);
                  const hr = hd?.[d];
                  const hl = hd ? habitLevel(hr) : 0;
                  const tip = [
                    fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' }),
                    count[d] ? `${count[d]} tâche${count[d] > 1 ? 's' : ''}${load[d] ? ` · ${fmtMinutes(load[d])} restantes` : ''}` : null,
                    p ? p[2].title : null,
                    hol[d] && hol[d] !== p?.[2].title ? `Jour férié : ${hol[d]}` : null,
                    ...dl.map((x) => `${x.kind} : ${x.title}`),
                    ...(evs[d] || []).map((h) => `${eventEmoji(h, state.settings.religion)} ${h.title}`),
                    habitTip(hr),
                  ].filter(Boolean).join('\n');
                  return (
                    <button
                      key={d}
                      type="button"
                      data-drop-date={d}
                      title={tip}
                      onClick={() => onPickDay(d)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        const id = e.dataTransfer.getData('text/task-id');
                        if (id) moveTask(state, actions, id, d);
                      }}
                      className={cx(
                        'relative flex aspect-square items-center justify-center rounded tabular-nums transition hover:ring-1 hover:ring-indigo-400',
                        hd ? HABIT_BG[hl] : LOAD_BG[lv],
                        !(hd ? hl : lv) && (p || hol[d] ? 'text-blue-700 dark:text-blue-400' : 'text-zinc-600 dark:text-zinc-300'),
                        d === T && 'font-bold ring-2 ring-indigo-600 dark:ring-indigo-400'
                      )}
                    >
                      {Number(d.slice(8))}
                      {(p || hol[d]) && <span className="absolute inset-x-1 bottom-0 h-[2px] rounded-full bg-blue-500" />}
                      {dl.length > 0 && <span className="absolute right-0 top-0 h-1.5 w-1.5 rounded-full bg-amber-500 ring-1 ring-white dark:ring-zinc-900" />}
                      {evs[d] && <span className="absolute left-0 top-0 h-1.5 w-1.5 rounded-full bg-pink-500 ring-1 ring-white dark:ring-zinc-900" />}
                    </button>
                  );
                })}
              </div>
            </Card>
          );
        })}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-zinc-500">
        {hd ? (
          <span className="flex flex-wrap items-center gap-1">
            Événements :
            {[1, 2, 3, 4].map((l) => (
              <span key={l} className={cx('inline-block h-3 w-3 rounded-sm', HABIT_BG[l])} />
            ))}
            <span>aucune faite · une partie · la moitié ou plus · toutes</span>
          </span>
        ) : (
          <span className="flex items-center gap-1">
            Charge :
            {[1, 2, 3].map((l) => (
              <span key={l} className={cx('inline-block h-3 w-3 rounded-sm', LOAD_BG[l])} />
            ))}
            <span>≤ 1 h · ≤ 3 h · plus</span>
          </span>
        )}
        <span className="flex items-center gap-1"><span className="inline-block h-[2px] w-3 rounded-full bg-blue-500" /> Férié ou congé</span>
        <span className="flex items-center gap-1"><span className="inline-block h-1.5 w-1.5 rounded-full bg-amber-500" /> Échéance</span>
        <span className="flex items-center gap-1"><span className="inline-block h-1.5 w-1.5 rounded-full bg-pink-500" /> Événement daté (anniversaire, échéance…)</span>
        <span className="flex items-center gap-1"><span className="inline-block h-3 w-3 rounded-sm ring-2 ring-indigo-600" /> Aujourd’hui</span>
      </div>
    </div>
  );
}

/** Panneau latéral : tâches à programmer et tâches en retard. */
function Backlog({ anchor }) {
  const goalColorOf = useGoalColor();
  const { state, idx, actions } = useStore();
  const { openModal } = useUI();
  const { keep } = useFilter();
  const T = todayISO();
  const unscheduled = state.tasks.filter((t) => !t.date && t.status !== 'done' && keep(t));
  const overdue = state.tasks.filter((t) => t.date && t.date < T && t.status !== 'done' && keep(t)).sort((a, b) => a.date.localeCompare(b.date));

  const Item = ({ t }) => {
    const goal = idx.goalById[t.goalId];
    return (
      <div
        draggable
        onDragStart={(e) => e.dataTransfer.setData('text/task-id', t.id)}
        {...touchDragProps(t.id, t.title)}
        className="cursor-grab select-none rounded-lg [-webkit-touch-callout:none] border border-zinc-200 bg-white p-2.5 active:cursor-grabbing dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="flex items-start gap-2">
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: goalColorOf(goal) }} />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-medium leading-snug">{t.title}</div>
            <div className="mt-0.5 truncate text-[11px] text-zinc-500">
              {goal?.title} · {fmtMinutes(t.estimatedMinutes)}
              {t.date && <span className="text-red-600 dark:text-red-400"> · prévu le {fmtDate(t.date)}</span>}
            </div>
          </div>
        </div>
        <div className="mt-2 flex flex-wrap gap-1 pl-4">
          <Button size="sm" variant="ghost" onClick={() => moveTask(state, actions, t.id, T)}>Aujourd'hui</Button>
          <Button size="sm" variant="ghost" onClick={() => moveTask(state, actions, t.id, addDays(T, 1))}>Demain</Button>
          <Button size="sm" variant="ghost" onClick={() => openModal('schedule', { taskId: t.id, date: anchor })}>
            <CalendarPlus className="h-3.5 w-3.5" /> Créneau…
          </Button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-5">
      <Card className="p-3">
        <h3 className="mb-2 flex items-center gap-2 px-1 text-sm font-semibold">
          <Inbox className="h-4 w-4 text-zinc-400" /> À programmer
          <span className="ml-auto rounded-full bg-zinc-100 px-2 text-xs tabular-nums text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">{unscheduled.length}</span>
        </h3>
        <p className="mb-3 px-1 text-[11px] text-zinc-500">Glissez une tâche sur un jour (au doigt : appui long puis glisser), ou planifiez-la en un clic.</p>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto">
          {unscheduled.map((t) => (
            <Item key={t.id} t={t} />
          ))}
          {!unscheduled.length && <p className="px-1 py-4 text-center text-xs text-zinc-400">Tout est planifié 👌</p>}
        </div>
      </Card>
      {overdue.length > 0 && (
        <Card className="border-red-200 p-3 dark:border-red-500/30">
          <h3 className="mb-3 flex items-center gap-2 px-1 text-sm font-semibold text-red-600 dark:text-red-400">
            <AlertTriangle className="h-4 w-4" /> En retard
            <span className="ml-auto text-xs tabular-nums">{overdue.length}</span>
          </h3>
          <Button size="sm" variant="primary" className="mb-3 w-full justify-center" onClick={() => openModal('reschedule')}>
            <CalendarClock className="h-3.5 w-3.5" /> Replanifier automatiquement
          </Button>
          <ShowMore className="space-y-2" items={overdue} render={(t) => <Item key={t.id} t={t} />} />
        </Card>
      )}
    </div>
  );
}

export default function Planner({ embedded = false }) {
  const { state, idx, actions } = useStore();
  const { openModal } = useUI();
  // Téléphone : ouvre sur la vue Jour (choix gardé le temps de la session) ; écran large : dernier choix mémorisé.
  const phone = isPhone();
  const [mode, setModeState] = useState(() => (phone ? sessionStorage.getItem(MODE_PHONE) || 'day' : localStorage.getItem('stepstime-planner-mode') || 'week'));
  const setMode = (m) => {
    if (phone) sessionStorage.setItem(MODE_PHONE, m);
    else localStorage.setItem('stepstime-planner-mode', m);
    setModeState(m);
  };
  const [showFilters, setShowFilters] = useState(false);
  const swipe = useRef(null);
  const onTouchStart = (e) => {
    const t = e.touches[0];
    swipe.current = e.touches.length === 1 && swipeAllowed(e.target, e.currentTarget) ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
  };
  const onTouchEnd = (e) => {
    const s0 = swipe.current;
    swipe.current = null;
    if (!s0 || isTouchDragging()) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s0.x;
    const dy = t.clientY - s0.y;
    if (Math.abs(dx) >= 70 && Math.abs(dx) > 2 * Math.abs(dy) && Date.now() - s0.at < 700) move(dx < 0 ? 1 : -1);
  };
  const [goalId, setGoalState] = useState(() => localStorage.getItem('stepstime-planner-goal') || '');
  const setGoal = (g) => {
    localStorage.setItem('stepstime-planner-goal', g);
    setGoalState(g);
  };
  // Objectif supprimé entre-temps : on revient à « tous ».
  const goalSel = goalId && goalId !== 'none' && !idx.goalById[goalId] ? '' : goalId;
  const filter = goalFilter(goalSel);
  const goals = state.goals.filter((g) => g.status !== 'done' || g.id === goalSel);
  const [habitSel, setHabitState] = useState(() => localStorage.getItem('stepstime-planner-habits') ?? 'all');
  const setHabit = (h) => {
    localStorage.setItem('stepstime-planner-habits', h);
    setHabitState(h);
  };
  const habits = (state.habits || []).filter((h) => !h.archived);
  const [commitSel, setCommitState] = useState(loadCommitSel);
  const setCommitSel = (v) => {
    localStorage.setItem(COMMIT_KEY, Array.isArray(v) ? JSON.stringify(v) : v);
    setCommitState(v);
  };
  const commitments = state.commitments || [];
  const [lastFill, setLastFill] = useState(null); // { count, title, when, undo }
  const habitCur = habitSel && habitSel !== 'all' && !habits.some((h) => h.id === habitSel) ? '' : habitSel;
  // Filtres qui s'écartent de l'affichage par défaut (objectifs : tous, événements : tous, obligatoires : toutes).
  const nFilters = (goalSel ? 1 : 0) + (habits.length && habitCur !== 'all' ? 1 : 0) + (commitments.length && commitSel !== 'all' ? 1 : 0);
  const [anchor, setAnchor] = useState(todayISO());
  const days = weekDays(anchor);
  const move = (n) =>
    setAnchor((a) => (mode === 'year' ? monthStart(a, 12 * n) : mode === 'month' ? monthStart(a, n) : addDays(a, n * (mode === 'day' ? 1 : 7))));
  const pickDay = (d) => {
    setAnchor(d);
    setMode('day');
  };
  // Choix de vue (#63) : Aujourd'hui, Demain, puis la semaine / le mois / l'année du jour affiché.
  const T0 = todayISO();
  const choice = mode === 'day' ? (anchor === T0 ? 'today' : anchor === addDays(T0, 1) ? 'tomorrow' : 'day') : mode;
  const pickChoice = (v) => {
    if (v === 'today' || v === 'tomorrow') return pickDay(v === 'today' ? T0 : addDays(T0, 1));
    // Semaine, mois, année : ceux qui contiennent le jour affiché (aujourd'hui en revenant d'une autre période).
    setMode(v);
  };

  // Dépôt d'une tâche glissée au doigt sur un jour.
  const stateRef = useRef(state);
  stateRef.current = state;
  useEffect(() => setTouchDropHandler((id, date) => moveTask(stateRef.current, actions, id, date)), [actions]);

  const title =
    mode === 'day'
      ? fmtDate(anchor, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
      : mode === 'month'
        ? fmtDate(anchor, { month: 'long', year: 'numeric' })
        : mode === 'year'
          ? anchor.slice(0, 4)
        : `${fmtDate(days[0], { day: 'numeric', month: 'short' })} – ${fmtDate(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {!embedded && <h1 className="hidden text-2xl font-bold tracking-tight sm:block">Planificateur</h1>}
          {embedded && <h2 className="hidden text-lg font-semibold tracking-tight sm:block">Planning</h2>}
          <p className="text-base font-semibold capitalize text-zinc-800 sm:mt-1 sm:text-sm sm:font-normal sm:text-zinc-500 dark:text-zinc-100 sm:dark:text-zinc-400">{title}</p>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Button size="sm" onClick={() => openModal('calendar')} title="Exporter vers Google Agenda">
            <CalendarSync className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Google Agenda</span>
          </Button>
          <div className="order-first flex w-full rounded-md border sm:order-none sm:inline-flex sm:w-auto border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900">
            {VIEW_CHOICES.map(({ v, l }) => (
              <button
                key={v}
                type="button"
                aria-pressed={choice === v}
                onClick={() => pickChoice(v)}
                className={cx(
                  'flex-auto whitespace-nowrap rounded px-1.5 py-1 text-[13px] font-medium transition sm:flex-none sm:px-3 sm:text-sm',
                  choice === v ? 'bg-indigo-600 text-white shadow-sm' : 'text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100'
                )}
              >
                {l}
              </button>
            ))}
          </div>
          <div className="flex items-center">
            <IconButton title="Précédent" data-drag-nav="-1" onClick={() => move(-1)}>
              <ChevronLeft />
            </IconButton>
            <Button size="sm" variant="ghost" onClick={() => setAnchor(todayISO())}>Aujourd'hui</Button>
            <IconButton title="Suivant" data-drag-nav="1" onClick={() => move(1)}>
              <ChevronRight />
            </IconButton>
          </div>
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            className={cx(
              'inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-sm font-medium sm:hidden',
              nFilters ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300' : 'border-zinc-200 bg-white text-zinc-700 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200'
            )}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> Filtres{nFilters ? ` (${nFilters})` : ''}
            <ChevronDown className={cx('h-3.5 w-3.5 transition-transform', showFilters && 'rotate-180')} />
          </button>
          <div className={cx('w-full flex-wrap items-center gap-2 sm:contents', showFilters ? 'flex' : 'hidden')}>
          <label className={cx('inline-flex min-w-0 flex-1 basis-40 items-center gap-1.5 rounded-md border px-2 py-1.5 text-sm sm:flex-none sm:basis-auto sm:py-1', goalSel ? 'border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-300' : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900')}>
            <Filter className="h-3.5 w-3.5 shrink-0" />
            <select
              aria-label="Filtrer par objectif"
              value={goalSel}
              onChange={(e) => setGoal(e.target.value)}
              className="w-full min-w-0 truncate bg-transparent text-sm outline-none sm:max-w-[11rem]"
            >
              <option value="">Tous les objectifs</option>
              {goals.map((g) => (
                <option key={g.id} value={g.id}>{g.title}</option>
              ))}
              <option value="none">Sans objectif</option>
            </select>
            {goalSel && (
              <button type="button" title="Retirer le filtre" onClick={() => setGoal('')} className="rounded p-0.5 hover:bg-indigo-100 dark:hover:bg-indigo-500/20">
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
          {habits.length > 0 && (
            <label className={cx('inline-flex min-w-0 flex-1 basis-40 items-center gap-1.5 rounded-md border px-2 py-1.5 text-sm sm:flex-none sm:basis-auto sm:py-1', habitCur ? 'border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300' : 'border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900')}>
              <Repeat2 className="h-3.5 w-3.5 shrink-0" />
              <select aria-label="Événements affichés" value={habitCur} onChange={(e) => setHabit(e.target.value)} className="w-full min-w-0 truncate bg-transparent text-base sm:text-sm outline-none sm:max-w-[11rem]">
                <option value="">Événements masqués</option>
                <option value="all">Tous les événements</option>
                {habits.map((h) => (
                  <option key={h.id} value={h.id}>{h.title}</option>
                ))}
              </select>
            </label>
          )}
          {commitments.length > 0 && <CommitPicker commitments={commitments} sel={commitSel} setSel={setCommitSel} />}
          </div>
          <Button
            variant="primary"
            className="hidden sm:inline-flex"
            onClick={() => openModal('task', { defaults: { date: anchor, startTime: '09:00' } })}
          >
            <Plus className="h-4 w-4" /> Tâche
          </Button>
        </div>
      </div>
      {goalSel && (
        <p className="-mt-3 text-xs text-indigo-700 dark:text-indigo-300">
          Filtre : seules les tâches {goalSel === 'none' ? 'sans objectif' : <>de « {idx.goalById[goalSel]?.title} »</>} sont affichées.
        </p>
      )}

      {lastFill && (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
          <CalendarCheck className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1 basis-56">
            {lastFill.count} tâche{lastFill.count > 1 ? 's' : ''} placée{lastFill.count > 1 ? 's' : ''} pendant « {lastFill.title} » {lastFill.when.replace(/\.$/, '')}.
          </span>
          <Button
            size="sm"
            onClick={() => {
              actions.undoSplit(lastFill.undo);
              setLastFill(null);
            }}
          >
            <Undo2 className="h-3.5 w-3.5" /> Annuler
          </Button>
          <IconButton title="Fermer" onClick={() => setLastFill(null)}>
            <X className="h-4 w-4" />
          </IconButton>
        </div>
      )}

      <FillCtx.Provider value={setLastFill}>
      <FilterCtx.Provider value={filter}>
      <HabitCtx.Provider value={habitCur}>
      <CommitCtx.Provider value={commitSel}>
        <div className="grid gap-6 xl:grid-cols-[1fr_300px]">
          <div className="min-w-0" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            {mode === 'day' ? (
              <>
                <DayStrip date={anchor} onPick={setAnchor} />
                <DayView date={anchor} />
              </>
            ) : mode === 'year' ? (
              <YearView
                anchor={anchor}
                onPickDay={pickDay}
                onPickMonth={(m) => {
                  setAnchor(m);
                  setMode('month');
                }}
              />
            ) : mode === 'month' ? (
              <MonthView anchor={anchor} onPickDay={pickDay} />
            ) : (
              <WeekView days={days} onPickDay={pickDay} />
            )}
          </div>
          <Backlog anchor={anchor} />
        </div>
      </CommitCtx.Provider>
      </HabitCtx.Provider>
      </FilterCtx.Provider>
      </FillCtx.Provider>
    </div>
  );
}
