import { useMemo } from 'react';
import { ArrowUpDown, Check, ChevronRight, ListChecks, Plus } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import HeroCard from '../components/HeroCard';
import GoalBar from '../components/GoalBar';
import { Button, cx } from '../components/ui';
import { PRIORITIES } from '../lib/constants';
import { goalYear, orderedStages, progressLabel, stageStatus } from '../lib/stages';

/** Parcours des paliers : franchis (coche), actuel (mis en avant), suivants (numéro). */
export function StageTimeline({ stages, onOpen, highlightId, compact = false }) {
  const o = orderedStages(stages);
  return (
    <ol className="mt-2">
      {o.all.map((s, i) => {
        const passed = Boolean(s.passedAt);
        const current = o.current?.id === s.id;
        const last = i === o.all.length - 1;
        const strong = highlightId ? s.id === highlightId : current;
        return (
          <li key={s.id} className="relative flex items-stretch gap-4">
            {!last && <span className={cx('absolute left-[13px] top-8 h-[calc(100%-1rem)] w-0.5', passed ? 'bg-indigo-600' : 'bg-indigo-100 dark:bg-indigo-500/25')} aria-hidden="true" />}
            <span className="relative mt-3 flex h-7 w-7 shrink-0 items-center justify-center">
              {passed ? (
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-600 text-white">
                  <Check className="h-4 w-4" strokeWidth={3} />
                </span>
              ) : current ? (
                <span className="flex h-7 w-7 items-center justify-center rounded-full border-[3px] border-indigo-600 bg-white ring-4 ring-indigo-100 dark:bg-zinc-900 dark:ring-indigo-500/20">
                  <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
                </span>
              ) : (
                <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-indigo-200 bg-white text-xs font-bold text-indigo-500 dark:border-indigo-500/40 dark:bg-zinc-900">{i + 1}</span>
              )}
            </span>
            <button
              type="button"
              onClick={onOpen ? () => onOpen(s) : undefined}
              disabled={!onOpen}
              className={cx(
                'mb-2 flex min-w-0 flex-1 items-center gap-2 rounded-[19px] px-4 text-left',
                compact ? 'py-2' : 'py-3',
                strong ? 'bg-indigo-50 dark:bg-indigo-500/10' : ''
              )}
            >
              <span className="min-w-0 flex-1">
                <span className={cx('block text-[17px] font-bold leading-snug', strong ? 'text-indigo-600 dark:text-indigo-400' : passed ? 'text-zinc-700 dark:text-zinc-300' : '')}>{s.title}</span>
                {!compact && <span className="block text-[15px] text-zinc-500">{stageStatus(s, o)}</span>}
              </span>
              {onOpen && strong && <ChevronRight className="h-5 w-5 shrink-0 text-indigo-500" />}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

/** Onglet Objectifs (maquette 06) : objectif de l'année mis en avant, paliers de vie. */
export default function Goals() {
  const { state, idx } = useStore();
  const { navigate, openModal } = useUI();
  const year = new Date().getFullYear();
  const active = useMemo(() => state.goals.filter((g) => idx.goalStats[g.id]?.health !== 'done'), [state.goals, idx]);
  const sorted = useMemo(
    () =>
      [...active].sort(
        (a, b) =>
          (goalYear(a) === year ? 0 : 1) - (goalYear(b) === year ? 0 : 1) ||
          (PRIORITIES[b.priority]?.rank || 0) - (PRIORITIES[a.priority]?.rank || 0) ||
          String(a.deadline).localeCompare(String(b.deadline))
      ),
    [active, year]
  );
  const hero = sorted[0];
  const others = sorted.slice(1);
  const stages = state.stages || [];

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[32px] font-bold leading-tight">Objectifs</h1>
          <p className="text-base text-zinc-500">{active.length ? `${active.length} objectif${active.length > 1 ? 's' : ''} en cours` : 'Aucun objectif en cours'}</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('goalsYear')}
          aria-label="Mes objectifs par année"
          title="Mes objectifs"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
        >
          <ListChecks className="h-6 w-6" />
        </button>
      </div>

      {hero ? (
        <HeroCard scene="sommet" eyebrow={`En cours · ${goalYear(hero)}`} title={hero.title} onClick={() => navigate('goal', hero.id)}>
          <GoalBar goal={hero} stats={idx.goalStats[hero.id]} onScene className="mb-3 mt-1 max-w-[200px]" />
          <span className="font-bold">{progressLabel(hero, idx.goalStats[hero.id])}</span>
        </HeroCard>
      ) : (
        <HeroCard scene="sommet" eyebrow={`Objectif ${year}`} title="Choisis ton cap" onClick={() => openModal('goal')}>
          <span className="inline-flex items-center gap-2 font-bold">
            <Plus className="h-4 w-4" /> Créer un objectif
          </span>
        </HeroCard>
      )}

      {others.length > 0 && (
        <section className="mt-7">
          <h2 className="text-[22px] font-bold">Mes objectifs en cours</h2>
          <ul className="mt-3 space-y-2">
            {others.map((g) => {
              const st = idx.goalStats[g.id];
              return (
                <li key={g.id}>
                  <button
                    type="button"
                    onClick={() => navigate('goal', g.id)}
                    className="flex w-full items-center gap-3 rounded-[19px] border border-zinc-200 bg-white px-4 py-3 text-left hover:border-indigo-300 dark:border-zinc-800 dark:bg-zinc-900"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">Objectif {goalYear(g)}</span>
                      <span className="block truncate text-[17px] font-bold leading-snug">{g.title}</span>
                      <GoalBar goal={g} stats={st} className="mt-2" />
                      <span className="mt-1 block text-sm text-zinc-500">{progressLabel(g, st)}</span>
                    </span>
                    <ChevronRight className="h-5 w-5 shrink-0 text-zinc-400" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="mt-7">
        <div className="flex items-center justify-between">
          <h2 className="text-[22px] font-bold">Mes paliers de vie</h2>
          {stages.length > 1 && (
            <button
              type="button"
              onClick={() => openModal('stagesOrder')}
              aria-label="Changer l’ordre des paliers"
              title="Ordre des paliers"
              className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300"
            >
              <ArrowUpDown className="h-5 w-5" />
            </button>
          )}
        </div>
        {stages.length ? (
          <>
            <StageTimeline stages={stages} onOpen={(s) => navigate('stage', s.id)} />
            <Button size="sm" variant="ghost" className="mt-1" onClick={() => openModal('stage')}>
              <Plus className="h-4 w-4" /> Ajouter un palier
            </Button>
          </>
        ) : (
          <div className="mt-3 rounded-[19px] border border-dashed border-indigo-200 bg-indigo-50/40 px-5 py-6 text-center dark:border-indigo-500/30 dark:bg-indigo-500/5">
            <p className="text-[17px] font-bold">Une étape de vie, à ton rythme</p>
            <p className="mx-auto mt-1 max-w-xs text-[15px] text-zinc-500">Un palier ne dépend ni de l’âge ni d’une date : « Créer mon prototype », « Vivre de mes applications »…</p>
            <Button variant="primary" className="mt-4" onClick={() => openModal('stage')}>
              <Plus className="h-4 w-4" /> Ajouter mon premier palier
            </Button>
          </div>
        )}
      </section>

      <button type="button" onClick={() => navigate('goalsAll')} className="mt-8 text-sm font-medium text-zinc-500 underline-offset-2 hover:underline">
        Tous mes objectifs, avec recherche et filtres
      </button>
    </div>
  );
}
