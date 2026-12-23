import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Check, ChevronDown, ChevronRight, Flag, Plus, X } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import HeroCard from '../components/HeroCard';
import GoalBar from '../components/GoalBar';
import { BackButton } from './Ideas';
import { cx } from '../components/ui';
import { fmtDate } from '../lib/dates';
import { goalYear, progressLabel } from '../lib/stages';

const YEAR_KEY = 'stepstime-goals-year';

/** « Mes objectifs » (maquette 06) : par année, en cours puis atteints. Changer d'année ne modifie aucune donnée. */
export default function GoalsYear() {
  const { state, idx } = useStore();
  const { navigate, openModal } = useUI();
  const now = new Date().getFullYear();
  const [year, setYear] = useState(() => Number(sessionStorage.getItem(YEAR_KEY)) || now);
  const [picking, setPicking] = useState(false);
  useEffect(() => sessionStorage.setItem(YEAR_KEY, String(year)), [year]);

  const years = useMemo(() => {
    const set = new Set([now - 1, now, now + 1, ...state.goals.map(goalYear)]);
    return [...set].sort((a, b) => a - b);
  }, [state.goals, now]);
  const goals = state.goals.filter((g) => goalYear(g) === year);
  const doneDate = (g) =>
    (idx.tasksByGoal?.[g.id] || [])
      .map((t) => t.doneAt)
      .filter(Boolean)
      .sort()
      .pop();
  const running = goals.filter((g) => idx.goalStats[g.id]?.health !== 'done').sort((a, b) => String(a.deadline).localeCompare(String(b.deadline)));
  const reached = goals.filter((g) => idx.goalStats[g.id]?.health === 'done');

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center">
        <BackButton fallback="goals" />
        <h1 className="text-lg font-bold">Mes objectifs</h1>
        <button
          type="button"
          onClick={() => openModal('goal', { defaults: { year } })}
          aria-label="Nouvel objectif"
          className="flex h-11 w-11 items-center justify-center justify-self-end rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300"
        >
          <Plus className="h-5 w-5" />
        </button>
      </div>

      <HeroCard motif="flag" onClick={() => setPicking(true)} title={null}>
        <span className="-mt-3 flex items-center gap-3 text-[48px] font-bold leading-none text-white">
          {year} <ChevronDown className="h-6 w-6" />
        </span>
        <span className="mt-3 block font-bold">
          {running.length} en cours · {reached.length} atteint{reached.length > 1 ? 's' : ''}
        </span>
      </HeroCard>

      <Group title="En cours" empty={`Aucun objectif en cours pour ${year}.`}>
        {running.map((g) => (
          <GoalLine key={g.id} goal={g} stats={idx.goalStats[g.id]} onOpen={() => navigate('goal', g.id)} />
        ))}
      </Group>
      <Group title="Atteints" empty={`Aucun objectif atteint en ${year} pour l’instant.`}>
        {reached.map((g) => (
          <GoalLine key={g.id} goal={g} stats={idx.goalStats[g.id]} reached sub={doneDate(g) ? fmtDate(doneDate(g), { day: 'numeric', month: 'short' }) : null} onOpen={() => navigate('goal', g.id)} />
        ))}
      </Group>

      {picking && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <button type="button" aria-label="Fermer" className="absolute inset-0 bg-zinc-950/40 backdrop-blur-[2px]" onClick={() => setPicking(false)} />
          <div role="dialog" aria-modal="true" aria-labelledby="year-title" className="safe-bottom relative w-full max-w-md rounded-t-[28px] bg-white px-6 pb-6 pt-3 shadow-2xl sm:rounded-[28px] dark:bg-zinc-900">
            <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-zinc-200 dark:bg-zinc-700 sm:hidden" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <h2 id="year-title" className="text-[26px] font-bold">
                Choisir une année
              </h2>
              <button type="button" onClick={() => setPicking(false)} aria-label="Fermer" className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                <X className="h-5 w-5" />
              </button>
            </div>
            <ul className="mt-3 space-y-1">
              {years.map((y) => (
                <li key={y}>
                  <button
                    type="button"
                    onClick={() => {
                      setYear(y);
                      setPicking(false);
                    }}
                    className={cx('flex w-full items-center gap-4 rounded-[19px] px-4 py-3.5 text-left text-[19px] font-bold', y === year ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-300' : '')}
                  >
                    <CalendarDays className="h-5 w-5 text-indigo-500" />
                    <span className="flex-1">{y}</span>
                    {y === year && <Check className="h-5 w-5" />}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

function Group({ title, empty, children }) {
  const has = Array.isArray(children) ? children.length > 0 : Boolean(children);
  return (
    <section className="mt-7">
      <h2 className="text-[22px] font-bold">{title}</h2>
      {has ? <ul className="mt-1">{children}</ul> : <p className="mt-2 text-[15px] text-zinc-500">{empty}</p>}
    </section>
  );
}

function GoalLine({ goal, stats, reached, sub, onOpen }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-4 py-3 text-left">
        <span className={cx('flex h-12 w-12 shrink-0 items-center justify-center rounded-full', reached ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300')}>
          {reached ? <Check className="h-6 w-6" strokeWidth={3} /> : <Flag className="h-6 w-6" />}
        </span>
        <span className="min-w-0 flex-1 border-b border-zinc-100 pb-4 dark:border-zinc-800">
          <span className="flex items-start gap-2">
            <span className="min-w-0 flex-1">
              <span className="block text-[17px] font-bold leading-snug">{goal.title}</span>
              <span className="block text-[15px] text-zinc-500">{[progressLabel(goal, stats), sub].filter(Boolean).join(' · ')}</span>
            </span>
            {!reached && <span className="pt-5 text-[15px] font-bold text-indigo-600 dark:text-indigo-400">{stats?.progress ?? 0} %</span>}
            <ChevronRight className="mt-1 h-5 w-5 shrink-0 text-indigo-500" />
          </span>
          {!reached && <GoalBar goal={goal} stats={stats} className="mt-3" />}
        </span>
      </button>
    </li>
  );
}
