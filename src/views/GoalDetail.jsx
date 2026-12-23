import { useState } from 'react';
import {
  ArrowLeft, CalendarClock, Check, CheckCircle2, ChevronDown, ChevronRight, ChevronUp, Clock, Flag, GripVertical,
  Flame, ListTodo, Pencil, Plus, Repeat, RotateCcw, Trash2, Sparkles
} from 'lucide-react';
import { doneDates, effectiveHabits, frequencyLabel, habitStats } from '../lib/habits';
import { CheckButton } from '../components/HabitCheck';
import { useStore, useUI } from '../store/store';
import { CATEGORIES, HEALTH, MILESTONE_STATUS, PRIORITIES } from '../lib/constants';
import { countdownLabel, fmtDate, fmtMinutes, todayISO } from '../lib/dates';
import { Badge, Button, Card, EmptyState, IconButton, ProgressBar, cx, inputCls } from '../components/ui';
import TaskRow from '../components/TaskRow';
import GoalHero from '../components/GoalHero';
import { Fold } from '../components/DayBilan';
import DateHistory from '../components/DateHistory';
import { postponeCount } from '../lib/dateChanges';

function Stat({ label, children, sub }) {
  return (
    <Card className="p-3 sm:p-4">
      <div className="text-xs font-medium text-zinc-500">{label}</div>
      <div className="mt-1.5 font-display text-lg sm:mt-2 sm:text-xl font-bold tabular-nums tracking-tight">{children}</div>
      {sub && <div className="mt-2">{sub}</div>}
    </Card>
  );
}

/** Tâches à faire d'abord (par date, sans date à la fin) ; terminées repliées sous un bouton. */
function TaskList({ tasks }) {
  const [showDone, setShowDone] = useState(false);
  const byDate = (a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.startTime || '').localeCompare(b.startTime || '');
  const open = tasks.filter((t) => t.status !== 'done').sort(byDate);
  const done = tasks.filter((t) => t.status === 'done').sort((a, b) => byDate(b, a));
  return (
    <>
      {open.map((t) => (
        <TaskRow key={t.id} task={t} />
      ))}
      {!open.length && done.length > 0 && <p className="px-1 text-xs text-emerald-700 dark:text-emerald-400">Toutes les tâches sont terminées.</p>}
      {done.length > 0 && (
        <button
          type="button"
          onClick={() => setShowDone((v) => !v)}
          aria-expanded={showDone}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-zinc-300 py-2 text-xs font-medium text-zinc-500 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800/50"
        >
          {showDone ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          {showDone ? 'Masquer les terminées' : `Afficher les terminées (${done.length})`}
        </button>
      )}
      {showDone &&
        done.map((t) => (
          <TaskRow key={t.id} task={t} />
        ))}
    </>
  );
}

function QuickAddTask({ goalId, milestoneId }) {
  const { actions } = useStore();
  const [title, setTitle] = useState('');
  const submit = (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    actions.addTask({ title: title.trim(), goalId, milestoneId, estimatedMinutes: 30 });
    setTitle('');
  };
  return (
    <form onSubmit={submit} className="flex items-center gap-2">
      <Plus className="ml-3 h-4 w-4 shrink-0 text-zinc-400" />
      <input
        className={cx(inputCls, 'border-dashed shadow-none')}
        placeholder="Ajouter une tâche puis Entrée (30 min par défaut)…"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
      />
    </form>
  );
}

/** Frise des étapes (stepper horizontal). */
/**
 * « Mon parcours » (charte Time-out) : étapes sur une ligne verticale. Terminées : rond mauve coché ;
 * en cours : anneau, ligne surlignée et prochaine tâche ; à venir : numéro et date cible.
 */
function Stepper({ milestones, stats, tasksByMilestone = {}, onSelect }) {
  const T = todayISO();
  const currentId = (milestones.find((m) => m.status === 'in_progress') || milestones.find((m) => m.status !== 'done'))?.id;
  const when = (d) => (d === T ? "Aujourd'hui" : fmtDate(d, { weekday: 'short', day: 'numeric', month: 'short' }));
  const sub = (m) => {
    const ts = tasksByMilestone[m.id] || [];
    if (m.status === 'done') {
      const last = ts.map((t) => t.doneAt).filter(Boolean).sort().pop();
      return last ? `Terminée le ${fmtDate(last, { day: 'numeric', month: 'long' })}` : 'Terminée';
    }
    if (m.id === currentId) {
      const next = ts
        .filter((t) => t.status !== 'done' && t.status !== 'postponed' && t.date)
        .sort((a, b) => `${a.date}${a.startTime || ''}`.localeCompare(`${b.date}${b.startTime || ''}`))[0];
      if (next) return `${next.title.trim() !== m.title.trim() ? `${next.title} · ` : ''}${when(next.date)}${next.startTime ? ` à ${next.startTime.replace(':', ' h ')}` : ''} · ${fmtMinutes(next.estimatedMinutes || 0)}`;
    }
    return m.targetDate ? `D'ici au ${fmtDate(m.targetDate, { day: 'numeric', month: 'long' })} · ${stats[m.id]?.progress ?? 0} %` : `${stats[m.id]?.progress ?? 0} %`;
  };
  return (
    <div>
      <h2 className="mb-2 text-base font-bold">Mon parcours</h2>
      <ol className="relative">
        {milestones.map((m, i) => {
          const done = m.status === 'done';
          const current = m.id === currentId;
          const last = i === milestones.length - 1;
          return (
            <li key={m.id} className="relative flex gap-3">
              {/* Ligne verticale vers l'étape suivante */}
              {!last && <span className={cx('absolute left-[13px] top-7 bottom-0 w-0.5', done ? 'bg-indigo-600 dark:bg-indigo-400' : 'bg-indigo-200 dark:bg-indigo-500/30')} aria-hidden="true" />}
              <span
                className={cx(
                  'relative z-10 mt-2 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-bold',
                  done
                    ? 'bg-indigo-600 text-white dark:bg-indigo-500'
                    : current
                      ? 'border-2 border-indigo-600 bg-white dark:border-indigo-400 dark:bg-zinc-900'
                      : 'border-2 border-indigo-200 bg-white text-zinc-500 dark:border-indigo-500/40 dark:bg-zinc-900'
                )}
                aria-hidden="true"
              >
                {done ? <Check className="h-4 w-4" strokeWidth={3} /> : current ? <span className="h-2.5 w-2.5 rounded-full bg-indigo-600 dark:bg-indigo-400" /> : i + 1}
              </span>
              <button
                type="button"
                onClick={() => onSelect(m.id)}
                className={cx(
                  'mb-2 min-w-0 flex-1 rounded-xl px-3 py-2 text-left transition hover:bg-indigo-50 dark:hover:bg-indigo-500/10',
                  current && 'bg-indigo-50 dark:bg-indigo-500/10'
                )}
                aria-current={current ? 'step' : undefined}
              >
                <div className={cx('truncate text-sm font-bold', current ? 'text-indigo-700 dark:text-indigo-300' : 'text-zinc-900 dark:text-zinc-100')}>
                  {m.title}
                  {done && <span className="sr-only"> (terminée)</span>}
                </div>
                <div className="truncate text-xs text-zinc-500">{sub(m)}</div>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function MilestoneCard({ m, index, count, expanded, onToggle, dnd, onMove }) {
  const { state, idx, actions } = useStore();
  const { openModal } = useUI();
  const s = idx.milestoneStats[m.id];
  const postponed = postponeCount(state, m.id);
  const tasks = idx.tasksByMilestone[m.id];
  const st = MILESTONE_STATUS[m.status];
  const overdue = m.status !== 'done' && m.targetDate && m.targetDate < todayISO();

  return (
    <div
      id={`ms-${m.id}`}
      draggable={dnd.armed === m.id}
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move';
        e.dataTransfer.setData('text/plain', m.id);
        dnd.setDragId(m.id);
      }}
      onDragEnd={dnd.reset}
      onDragOver={(e) => {
        if (!dnd.dragId) return;
        e.preventDefault();
        dnd.setOverId(m.id);
      }}
      onDrop={(e) => {
        e.preventDefault();
        dnd.drop(m.id);
      }}
      className={cx(
        'rounded-xl border bg-white transition dark:bg-zinc-900',
        dnd.overId === m.id && dnd.dragId !== m.id ? 'border-indigo-400 ring-2 ring-indigo-500/20' : 'border-zinc-200 dark:border-zinc-800',
        dnd.dragId === m.id && 'opacity-50'
      )}
    >
      {/* Téléphone : boutons d'action sur une seconde ligne, sous le titre. */}
      <div className="flex flex-wrap items-center gap-2 px-3 py-3 sm:flex-nowrap">
        <span
          className="hidden cursor-grab touch-none sm:inline text-zinc-300 hover:text-zinc-500 active:cursor-grabbing dark:text-zinc-600"
          title="Glisser pour réordonner"
          onMouseDown={() => dnd.setArmed(m.id)}
          onMouseUp={() => dnd.setArmed(null)}
        >
          <GripVertical className="h-4 w-4" />
        </span>
        <div className="flex flex-col">
          <button type="button" disabled={index === 0} onClick={() => onMove(-1)} className="text-zinc-400 hover:text-zinc-700 disabled:opacity-20 dark:hover:text-zinc-200" title="Monter">
            <ChevronUp className="h-3.5 w-3.5" />
          </button>
          <button type="button" disabled={index === count - 1} onClick={() => onMove(1)} className="text-zinc-400 hover:text-zinc-700 disabled:opacity-20 dark:hover:text-zinc-200" title="Descendre">
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
        <button type="button" onClick={onToggle} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span
            className={cx(
              'flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold',
              m.status === 'done' ? 'bg-emerald-500 text-white' : m.status === 'in_progress' ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800'
            )}
          >
            {m.status === 'done' ? <Check className="h-3.5 w-3.5" /> : index + 1}
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium">{m.title}</span>
              <Badge className={st.badge} dot={st.dot}>{st.label}</Badge>
            </div>
            <div className="mt-1.5 flex items-center gap-2 sm:hidden">
              <ProgressBar value={s.progress} size="sm" barClass={m.status === 'done' ? 'bg-emerald-500' : 'bg-indigo-500'} />
              <span className="shrink-0 text-xs font-semibold tabular-nums">{s.progress}%</span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
              <span className={cx('inline-flex items-center gap-1', overdue && 'font-medium text-red-600 dark:text-red-400')}>
                <CalendarClock className="h-3.5 w-3.5" /> {fmtDate(m.targetDate, { day: 'numeric', month: 'short', year: 'numeric' })}
              </span>
              {postponed > 0 && (
                <span className="font-medium text-amber-600 dark:text-amber-400" title="Voir l'historique des reports en bas de page">
                  reportée {postponed}×
                </span>
              )}
              <span className="inline-flex items-center gap-1">
                <ListTodo className="h-3.5 w-3.5" /> {s.tasksDone}/{s.tasksTotal} tâches
              </span>
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="h-3.5 w-3.5" /> {fmtMinutes(s.actual)} / {fmtMinutes(s.estimated)}
              </span>
            </div>
          </div>
          <div className="hidden w-32 sm:block">
            <div className="mb-1 text-right text-xs font-semibold tabular-nums">{s.progress}%</div>
            <ProgressBar value={s.progress} size="sm" barClass={m.status === 'done' ? 'bg-emerald-500' : 'bg-indigo-500'} />
          </div>
          {expanded ? <ChevronDown className="h-4 w-4 text-zinc-400" /> : <ChevronRight className="h-4 w-4 text-zinc-400" />}
        </button>
        <div className="flex w-full items-center justify-end gap-0.5 border-t border-zinc-100 pt-1 sm:w-auto sm:border-0 sm:pt-0 dark:border-zinc-800">
          {m.status !== 'done' ? (
            <IconButton title="Valider l'étape" onClick={() => actions.updateMilestone(m.id, { status: 'done' })}>
              <CheckCircle2 />
            </IconButton>
          ) : (
            <IconButton title="Rouvrir l'étape" onClick={() => actions.updateMilestone(m.id, { status: 'in_progress' })}>
              <RotateCcw />
            </IconButton>
          )}
          {m.status !== 'done' && (
            <IconButton
              title={m.targetDate < todayISO() ? "IA : redécouper l'étape en retard" : "IA : proposer les tâches de l'étape"}
              className={cx('hover:!text-indigo-600', (!tasks.length || m.targetDate < todayISO()) && 'text-indigo-500')}
              onClick={() => openModal('aiGoal', { goalId: m.goalId, milestoneId: m.id })}
            >
              <Sparkles />
            </IconButton>
          )}
          <IconButton title="Modifier l'étape" onClick={() => openModal('milestone', { milestone: m })}>
            <Pencil />
          </IconButton>
          <IconButton
            title="Supprimer l'étape"
            className="hover:!text-red-600"
            onClick={() =>
              window.confirm(`Supprimer l'étape « ${m.title} » ? Ses tâches seront rattachées directement à l'objectif.`) &&
              actions.deleteMilestone(m.id)
            }
          >
            <Trash2 />
          </IconButton>
        </div>
      </div>
      {expanded && (
        <div className="space-y-2 border-t border-zinc-100 bg-zinc-50/60 px-3 py-3 dark:border-zinc-800 dark:bg-zinc-950/40">
          {m.description && <p className="px-1 pb-1 text-xs text-zinc-500">{m.description}</p>}
          <TaskList tasks={tasks} />
          <QuickAddTask goalId={m.goalId} milestoneId={m.id} />
        </div>
      )}
    </div>
  );
}

export default function GoalDetail({ goalId }) {
  const { state, idx, actions } = useStore();
  const { navigate, openModal } = useUI();
  const goal = idx.goalById[goalId];
  const s = idx.goalStats[goalId];
  const T = todayISO();
  const linkedHabits = effectiveHabits(state).filter((h) => h.goalId === goalId);
  const habitDone = doneDates(state.habitLogs);
  const milestones = idx.milestonesByGoal[goalId];
  const directTasks = idx.directTasksByGoal[goalId];
  const [expanded, setExpanded] = useState(() => new Set(milestones.filter((m) => m.status === 'in_progress').map((m) => m.id)));

  // Glisser-déposer des étapes
  const [dragId, setDragId] = useState(null);
  const [overId, setOverId] = useState(null);
  const [armed, setArmed] = useState(null);
  const reorder = (fromId, toId) => {
    const ids = milestones.map((m) => m.id);
    const from = ids.indexOf(fromId);
    const to = ids.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return;
    ids.splice(to, 0, ids.splice(from, 1)[0]);
    actions.reorderMilestones(ids);
  };
  const dnd = {
    dragId, overId, armed, setDragId, setOverId, setArmed,
    reset: () => { setDragId(null); setOverId(null); setArmed(null); },
    drop: (targetId) => { if (dragId) reorder(dragId, targetId); setDragId(null); setOverId(null); setArmed(null); },
  };

  const toggle = (id) =>
    setExpanded((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const focusMilestone = (id) => {
    setExpanded((prev) => new Set(prev).add(id));
    setTimeout(() => document.getElementById(`ms-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50);
  };

  const cat = CATEGORIES[goal.category];
  const health = HEALTH[s.health];
  const quantity = goal.track === 'quantity';
  const timeRatio = s.estimated ? Math.round((s.actual / s.estimated) * 100) : 0;

  return (
    <div className="space-y-6">
      {/* En-tête des maquettes (03, 06), puis l'essentiel ; le reste est replié (décision 6). */}
      <GoalHero goal={goal} stats={s} />

      <h2 className="sr-only">{goal.title}</h2>

      {!quantity && milestones.length > 0 && (
        <Card className="p-5">
          <Stepper milestones={milestones} stats={idx.milestoneStats} tasksByMilestone={idx.tasksByMilestone} onSelect={focusMilestone} />
        </Card>
      )}

      {!quantity && (
        <section>
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">
                Étapes<span className="hidden font-normal text-zinc-500 sm:inline"> · glissez-déposez pour réordonner</span>
              </h2>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" onClick={() => setExpanded(new Set(expanded.size ? [] : milestones.map((m) => m.id)))}>
                  {expanded.size ? 'Tout replier' : 'Tout déplier'}
                </Button>
                <Button size="sm" variant="primary" onClick={() => openModal('milestone', { goalId })}>
                  <Plus className="h-3.5 w-3.5" /> Étape
                </Button>
              </div>
            </div>
            <div className="space-y-2">
              {milestones.map((m, i) => (
                <MilestoneCard
                  key={m.id}
                  m={m}
                  index={i}
                  count={milestones.length}
                  expanded={expanded.has(m.id)}
                  onToggle={() => toggle(m.id)}
                  dnd={dnd}
                  onMove={(dir) => reorder(m.id, milestones[i + dir].id)}
                />
              ))}
              {!milestones.length && (
                <EmptyState
                  icon={Flag}
                  title="Aucune étape"
                  text="Découpez votre objectif en étapes pour suivre sa progression."
                  action={<Button variant="primary" onClick={() => openModal('milestone', { goalId })}>Ajouter une étape</Button>}
                />
              )}
            </div>
          </section>
      )}

      <section>
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">
            <span className="sm:hidden">Tâches de l'objectif</span>
            <span className="hidden sm:inline">Tâches rattachées directement à l'objectif</span>{' '}
            <span className="font-normal text-zinc-500">({directTasks.filter((t) => t.status !== 'done').length} à faire / {directTasks.length})</span>
          </h2>
          <Button size="sm" onClick={() => openModal('task', { defaults: { goalId } })}>
            <Plus className="h-3.5 w-3.5" /> Tâche détaillée
          </Button>
        </div>
        <div className="space-y-2">
          <QuickAddTask goalId={goalId} milestoneId={null} />
          <TaskList tasks={directTasks} />
        </div>
      </section>

      {/* Décision 6 : le détail de l'ancienne version reste accessible, replié. */}
      <Fold id="goal-details" title="Plus de détails" hint="Chiffres, temps passé, événements liés, IA, historique">
        <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 max-w-3xl">
                  <div className="mb-2 flex flex-wrap gap-1.5">
                    <Badge className={cat?.badge}>{cat?.label}</Badge>
                    <Badge className={PRIORITIES[goal.priority]?.badge}>
                      <Flag className="h-3 w-3" /> Priorité {PRIORITIES[goal.priority]?.label.toLowerCase()}
                    </Badge>
                    <Badge className={health.badge}>{health.label}</Badge>
                  </div>
                  {goal.description && <p className="mt-1.5 text-sm text-zinc-500">{goal.description}</p>}
                </div>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                  {s.health !== 'done' && (
                    <Button className="max-sm:flex-1 max-sm:justify-center" onClick={() => openModal('aiGoal', { goalId: goal.id })} title="Proposer ce qui manque : tâches, nouvelles étapes, dates à revoir">
                      <Sparkles className="h-4 w-4 text-indigo-600 dark:text-indigo-400" /> <span className="whitespace-nowrap sm:hidden">Compléter (IA)</span>
                      <span className="hidden sm:inline">Compléter avec l'IA</span>
                    </Button>
                  )}
                  <Button
                    onClick={() => {
                      if (window.confirm(`Supprimer l'objectif « ${goal.title} » avec ses étapes, tâches et temps enregistrés ?`)) {
                        actions.deleteGoal(goal.id);
                        navigate('goals');
                      }
                    }}
                  >
                    <Trash2 className="h-4 w-4 text-red-500" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:gap-3 lg:grid-cols-4">
                <Stat label="Progression" sub={<ProgressBar value={s.progress} marker={s.health !== 'done' ? s.expected : undefined} />}>
                  {s.progress}%
                  <span className="ml-2 text-xs font-normal text-zinc-500">attendu {s.expected}%</span>
                </Stat>
                {!quantity && <Stat label="Étapes validées" sub={<span className="text-xs text-zinc-500">{s.tasksDone}/{s.tasksTotal} tâches terminées</span>}>
                  {s.milestonesDone}/{s.milestonesTotal}
                </Stat>}
                <Stat
                  label={`Temps passé / estimé${goal.estimateMode === 'manual' ? ' (manuel)' : ''}`}
                  sub={<ProgressBar value={timeRatio} barClass={timeRatio > 100 ? 'bg-amber-500' : 'bg-blue-500'} />}
                >
                  {fmtMinutes(s.actual)}
                  <span className="text-sm font-normal text-zinc-500"> / {fmtMinutes(s.estimated)}</span>
                  {s.habitTime > 0 && (
                    <span className="mt-0.5 block text-xs font-normal text-zinc-500">
                      + {fmtMinutes(s.habitTime)} d'événements = {fmtMinutes(s.invested)} investies
                    </span>
                  )}
                </Stat>
                <Stat
                  label="Échéance"
                  sub={<span className="text-xs text-zinc-500">du {fmtDate(goal.startDate)} au {fmtDate(goal.deadline, { day: 'numeric', month: 'short', year: 'numeric' })}</span>}
                >
                  <span className={cx(s.daysLeft < 0 && s.health !== 'done' && 'text-red-600 dark:text-red-400')}>
                    {s.health === 'done' ? 'Atteint 🎉' : countdownLabel(s.daysLeft)}
                  </span>
                </Stat>
              </div>

              {linkedHabits.length > 0 && (
                <Card className="p-4">
                  <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold">
                    <Repeat className="h-4 w-4 text-zinc-400" /> Événements liés
                    <span className="font-normal text-zinc-500">· {fmtMinutes(s.habitTime) || '0 min'} comptées dans cet objectif</span>
                  </h2>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {linkedHabits.map((h) => {
                      const hs = habitStats(h, habitDone[h.id], T);
                      const min = [...(habitDone[h.id] || [])].length * (h.minutes || 0);
                      return (
                        <div key={h.id} className={cx('flex items-center gap-3 rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-800', h.archived && 'opacity-60')}>
                          {!h.archived && hs.scheduledToday !== false && <CheckButton habit={h} date={T} done={hs.doneToday} size="sm" />}
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-sm font-medium">{h.title}</div>
                            <div className="truncate text-[11px] text-zinc-500">
                              {frequencyLabel(h)}
                              {h.countsForGoal === false ? ' · temps non compté' : min ? ` · ${fmtMinutes(min)} au total` : ''}
                            </div>
                          </div>
                          {hs.current > 0 && (
                            <span className="flex items-center gap-0.5 text-xs font-semibold tabular-nums text-amber-600 dark:text-amber-400">
                              <Flame className="h-3.5 w-3.5" />
                              {hs.current}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </Card>
              )}

          {quantity && milestones.length > 0 && (
    <section>
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <h2 className="text-sm font-semibold">
                        Étapes<span className="hidden font-normal text-zinc-500 sm:inline"> · glissez-déposez pour réordonner</span>
                      </h2>
                      <div className="flex gap-2">
                        <Button size="sm" variant="ghost" onClick={() => setExpanded(new Set(expanded.size ? [] : milestones.map((m) => m.id)))}>
                          {expanded.size ? 'Tout replier' : 'Tout déplier'}
                        </Button>
                        <Button size="sm" variant="primary" onClick={() => openModal('milestone', { goalId })}>
                          <Plus className="h-3.5 w-3.5" /> Étape
                        </Button>
                      </div>
                    </div>
                    <div className="space-y-2">
                      {milestones.map((m, i) => (
                        <MilestoneCard
                          key={m.id}
                          m={m}
                          index={i}
                          count={milestones.length}
                          expanded={expanded.has(m.id)}
                          onToggle={() => toggle(m.id)}
                          dnd={dnd}
                          onMove={(dir) => reorder(m.id, milestones[i + dir].id)}
                        />
                      ))}
                      {!milestones.length && (
                        <EmptyState
                          icon={Flag}
                          title="Aucune étape"
                          text="Découpez votre objectif en étapes pour suivre sa progression."
                          action={<Button variant="primary" onClick={() => openModal('milestone', { goalId })}>Ajouter une étape</Button>}
                        />
                      )}
                    </div>
                  </section>
          )}
              <DateHistory goalId={goalId} />

        </div>
      </Fold>
    </div>
  );
}
