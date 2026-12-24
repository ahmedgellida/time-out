import { CalendarDays, Check, ChevronRight, Lightbulb, Minus, Mountain, Plus, SquareCheckBig } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import HeroCard from './HeroCard';
import GoalBar from './GoalBar';
import { BackButton } from '../views/Ideas';
import { addOneLabel, goalYear, isQuantity, progressLabel } from '../lib/stages';
import { habitsForDay } from '../lib/habits';
import { clockOf, dayLabel } from '../lib/today';
import { todayISO } from '../lib/dates';
import { showToast } from './Toast';

/**
 * En-tête de la fiche objectif (maquettes 03 et 06) : année et mode de suivi, progression, « Pour avancer »
 * (tâches, rendez-vous, idées liés), palier de vie, et l'action principale : « Ajouter 1 avis » ou « Valider l'étape N ».
 */
export default function GoalHero({ goal, stats }) {
  const { state, idx, actions } = useStore();
  const { navigate, openModal } = useUI();
  const T = todayISO();
  const qty = isQuantity(goal);
  const stage = goal.stageId ? (state.stages || []).find((s) => s.id === goal.stageId) : null;
  const milestones = idx.milestonesByGoal[goal.id] || [];
  const nextStep = milestones.findIndex((m) => m.status !== 'done');

  // Pour avancer : prochaines tâches, rendez-vous du jour, idées liées (au plus 4 lignes).
  const tasks = (idx.tasksByGoal[goal.id] || [])
    .filter((t) => t.status !== 'done' && t.status !== 'postponed')
    .sort((a, b) => `${a.date || '9999'}${a.startTime || '99'}`.localeCompare(`${b.date || '9999'}${b.startTime || '99'}`))
    .slice(0, 2)
    .map((t) => ({ key: t.id, icon: SquareCheckBig, title: t.title, sub: `Tâche${t.date ? ` · ${dayLabel(t.date)}${t.startTime ? ` à ${clockOf(t.startTime)}` : ''}` : ''}`, open: () => openModal('task', { task: t }) }));
  const events = habitsForDay(state, T)
    .filter((h) => h.goalId === goal.id)
    .slice(0, 1)
    .map((h) => ({ key: `h${h.id}`, icon: CalendarDays, title: h.title, sub: `Rendez-vous · Aujourd’hui${h.time ? ` à ${clockOf(h.time)}` : ''}`, open: () => openModal('habit', { habit: state.habits.find((x) => x.id === h.id) || h }) }));
  const ideas = (state.ideas || [])
    .filter((i) => i.goalId === goal.id)
    .slice(0, 2)
    .map((i) => ({ key: i.id, icon: Lightbulb, title: i.title, sub: `Idée · ${(i.notes || []).length} note${(i.notes || []).length > 1 ? 's' : ''}`, open: () => navigate('idea', i.id) }));
  const ahead = [...tasks, ...events, ...ideas].slice(0, 4);

  const bump = (d) => {
    const count = Math.max(0, (Number(goal.count) || 0) + d);
    actions.updateGoal(goal.id, { count });
    if (d > 0 && count >= Number(goal.target) && (Number(goal.count) || 0) < Number(goal.target)) showToast('Objectif atteint, bravo !');
  };
  const validateStep = () => {
    const m = milestones[nextStep];
    if (!m) return;
    actions.updateMilestone(m.id, { status: 'done' });
    showToast(`Étape « ${m.title} » validée`, () => actions.updateMilestone(m.id, { status: m.status }));
  };

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center">
        <BackButton fallback="goals" />
        <h1 className="text-lg font-bold">Objectif</h1>
        <button type="button" onClick={() => openModal('goal', { goal })} className="justify-self-end text-[15px] font-bold text-indigo-600 dark:text-indigo-400">
          Modifier
        </button>
      </div>

      <HeroCard scene="sommet" eyebrow={`${goalYear(goal)} · ${qty ? 'Par quantité' : 'Par étapes'}`} title={goal.title}>
        <GoalBar goal={goal} stats={stats} onScene className="mb-3 mt-1 max-w-[200px]" />
        <span className="font-bold">{progressLabel(goal, stats)}</span>
      </HeroCard>

      {ahead.length > 0 && (
        <section className="mt-6">
          <h2 className="text-[22px] font-bold">Pour avancer</h2>
          <ul className="mt-1">
            {ahead.map(({ key, icon: Icon, title, sub, open }) => (
              <li key={key}>
                <button type="button" onClick={open} className="flex w-full items-center gap-4 py-3 text-left">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
                    <Icon className="h-6 w-6" />
                  </span>
                  <span className="flex min-w-0 flex-1 items-center gap-2 border-b border-zinc-100 pb-3 pt-1 dark:border-zinc-800">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[17px] font-bold">{title}</span>
                      <span className="block truncate text-[15px] text-zinc-500">{sub}</span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-indigo-500" />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {stage && (
        <button type="button" onClick={() => navigate('stage', stage.id)} className="mt-5 flex w-full items-center gap-4 rounded-[19px] bg-indigo-50/70 px-4 py-4 text-left dark:bg-indigo-500/10">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-indigo-600 dark:bg-zinc-900 dark:text-indigo-300">
            <Mountain className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-zinc-500">Palier de vie</span>
            <span className="block truncate text-[17px] font-bold">{stage.title}</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-indigo-500" />
        </button>
      )}

      {qty ? (
        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={() => bump(-1)}
            disabled={!(Number(goal.count) > 0)}
            aria-label="Retirer 1"
            className="flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-[15px] bg-indigo-50 text-indigo-600 disabled:opacity-40 dark:bg-indigo-500/15 dark:text-indigo-300"
          >
            <Minus className="h-5 w-5" />
          </button>
          <button type="button" onClick={() => bump(1)} className="flex h-[50px] flex-1 items-center justify-center gap-2 rounded-[15px] bg-indigo-600 text-base font-bold text-white hover:bg-indigo-500">
            <Plus className="h-5 w-5" /> {addOneLabel(goal)}
          </button>
        </div>
      ) : (
        nextStep >= 0 && (
          <button type="button" onClick={validateStep} className="mt-5 flex h-[50px] w-full items-center justify-center gap-2 rounded-[15px] bg-indigo-600 text-base font-bold text-white hover:bg-indigo-500">
            <Check className="h-5 w-5" /> Valider l’étape {nextStep + 1}
          </button>
        )
      )}
    </div>
  );
}
