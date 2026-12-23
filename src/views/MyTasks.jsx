import { useMemo, useState } from 'react';
import { ArrowRight, CalendarDays, Check, ChevronRight, Plus } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import HeroCard from '../components/HeroCard';
import { BackButton } from './Ideas';
import { cx } from '../components/ui';
import { showToast } from '../components/Toast';
import { addDays, startOfWeek, todayISO } from '../lib/dates';
import { clock, clockOf, dayLabel, dur, isOpen, nextFreeSlot, tasksForSlot } from '../lib/today';

/** « Mes tâches » (maquette 04) : à planifier, planifiées, terminées. */
export default function MyTasks() {
  const { state, idx, actions } = useStore();
  const { openModal } = useUI();
  const [tab, setTab] = useState('todo');
  const T = todayISO();

  const open = state.tasks.filter(isOpen);
  const toPlan = open.filter((t) => !t.startTime || !t.date).sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || a.title.localeCompare(b.title));
  const planned = open.filter((t) => t.startTime && t.date).sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`));
  const done = useMemo(
    () => state.tasks.filter((t) => t.status === 'done' && t.doneAt && t.doneAt >= addDays(T, -60)).sort((a, b) => b.doneAt.localeCompare(a.doneAt) || (b.startTime || '').localeCompare(a.startTime || '')),
    [state.tasks, T]
  );
  const slot = useMemo(() => {
    const s = nextFreeSlot(state);
    return s && s.date === T ? s : null;
  }, [state, T]);
  const fits = slot ? tasksForSlot(state, slot.minutes, T).length : 0;

  const goalName = (t) => (t.goalId && idx.goalById[t.goalId]?.title) || '';
  const toggle = (t) => {
    const prev = t;
    actions.setTaskStatus(t.id, t.status === 'done' ? 'planned' : 'done');
    showToast(t.status === 'done' ? `« ${t.title} » rouverte` : `« ${t.title} » terminée`, () => actions.restoreTask(prev));
  };

  // Terminées : cette semaine (lundi → aujourd'hui), avec le détail aujourd'hui / hier.
  const monday = startOfWeek(T);
  const week = done.filter((t) => t.doneAt >= monday);
  const nToday = week.filter((t) => t.doneAt === T).length;
  const nYest = week.filter((t) => t.doneAt === addDays(T, -1)).length;
  const groups = [];
  for (const t of done) {
    const g = groups[groups.length - 1];
    if (g && g.date === t.doneAt) g.items.push(t);
    else groups.push({ date: t.doneAt, items: [t] });
  }

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center">
        <BackButton fallback="today" />
        <h1 className="text-lg font-bold">Mes tâches</h1>
        <button
          type="button"
          onClick={() => openModal('task', { defaults: {} })}
          aria-label="Nouvelle tâche"
          className="flex h-11 w-11 items-center justify-center justify-self-end rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300"
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-indigo-50/70 p-1 dark:bg-indigo-500/10" role="tablist">
        {[
          ['todo', `À faire · ${open.length}`],
          ['done', `Terminées · ${week.length}`],
        ].map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={cx('h-11 rounded-xl text-base font-bold transition', tab === k ? 'bg-indigo-600 text-white shadow-sm' : 'text-zinc-600 dark:text-zinc-300')}
          >
            {l}
          </button>
        ))}
      </div>

      {tab === 'todo' ? (
        <>
          {slot && (
            <HeroCard className="mt-5" motif="check" eyebrow={`Aujourd’hui · ${clock(slot.start)} – ${clock(slot.end)}`} title={`${dur(slot.minutes)} de libre`} onClick={() => openModal('planSlot', { slot })}>
              <span className="inline-flex items-center gap-2 font-bold">
                {fits ? `${fits} tâche${fits > 1 ? 's' : ''} possible${fits > 1 ? 's' : ''}` : 'Planifier une tâche'} <ArrowRight className="h-5 w-5" />
              </span>
            </HeroCard>
          )}

          <Section title="À planifier" empty="Toutes tes tâches ont un horaire.">
            {toPlan.map((t) => (
              <Row
                key={t.id}
                task={t}
                sub={[t.date ? (t.date < T ? `En retard · ${dayLabel(t.date)}` : dayLabel(t.date)) : null, goalName(t), t.estimatedMinutes ? dur(t.estimatedMinutes) : null].filter(Boolean).join(' · ')}
                onToggle={() => toggle(t)}
                onOpen={() => openModal('task', { task: t })}
                end={
                  <button
                    type="button"
                    onClick={() => openModal('schedule', { taskId: t.id, date: t.date || T })}
                    aria-label={`Choisir un horaire pour « ${t.title} »`}
                    title="Choisir un horaire"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300"
                  >
                    <CalendarDays className="h-5 w-5" />
                  </button>
                }
              />
            ))}
          </Section>

          <Section title="Planifiées" empty="Aucune tâche planifiée.">
            {planned.map((t) => (
              <Row
                key={t.id}
                task={t}
                sub={[`${t.date < T ? 'En retard · ' : ''}${dayLabel(t.date)} à ${clockOf(t.startTime)}`, t.estimatedMinutes ? dur(t.estimatedMinutes) : null].filter(Boolean).join(' · ')}
                onToggle={() => toggle(t)}
                onOpen={() => openModal('task', { task: t })}
                end={<ChevronRight className="h-5 w-5 shrink-0 text-indigo-500" />}
              />
            ))}
          </Section>
        </>
      ) : (
        <>
          <HeroCard className="mt-5" motif="check" eyebrow="Cette semaine" title={`${week.length} tâche${week.length > 1 ? 's' : ''} terminée${week.length > 1 ? 's' : ''}`}>
            {nToday} aujourd’hui et {nYest} hier
          </HeroCard>
          {groups.length ? (
            groups.map((g) => (
              <Section key={g.date} title={dayLabel(g.date)}>
                {g.items.map((t) => (
                  <Row key={t.id} task={t} sub={[t.startTime ? clockOf(t.startTime) : null, goalName(t)].filter(Boolean).join(' · ')} onToggle={() => toggle(t)} onOpen={() => openModal('task', { task: t })} />
                ))}
              </Section>
            ))
          ) : (
            <p className="mt-6 text-[15px] text-zinc-500">Aucune tâche terminée ces deux derniers mois.</p>
          )}
        </>
      )}
    </div>
  );
}

function Section({ title, empty, children }) {
  const has = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <section className="mt-7">
      <h2 className="text-[22px] font-bold">{title}</h2>
      {has ? <ul className="mt-1">{children}</ul> : empty ? <p className="mt-2 text-[15px] text-zinc-500">{empty}</p> : null}
    </section>
  );
}

function Row({ task, sub, onToggle, onOpen, end }) {
  const done = task.status === 'done';
  return (
    <li className="flex items-center gap-4 py-3">
      <button
        type="button"
        onClick={onToggle}
        aria-label={done ? `Rouvrir « ${task.title} »` : `Terminer « ${task.title} »`}
        className={cx('flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2', done ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-500/10')}
      >
        {done && <Check className="h-4 w-4" strokeWidth={3} />}
      </button>
      <div className="flex min-w-0 flex-1 items-center gap-3 border-b border-zinc-100 pb-3 pt-1 dark:border-zinc-800">
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
          <span className={cx('block truncate text-[17px] font-bold', done && 'font-medium text-zinc-500')}>{task.title}</span>
          {sub && <span className="block truncate text-[15px] text-zinc-500">{sub}</span>}
        </button>
        {end}
      </div>
    </li>
  );
}
