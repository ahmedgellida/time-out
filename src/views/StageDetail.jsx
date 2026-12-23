import { Check, Flag, ChevronRight, Undo2 } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import HeroCard from '../components/HeroCard';
import { Button } from '../components/ui';
import { BackButton } from './Ideas';
import { StageTimeline } from './Goals';
import { showToast } from '../components/Toast';
import { orderedStages, stageStatus } from '../lib/stages';
import { todayISO } from '../lib/dates';

/** Fiche « Palier de vie » (maquette 03) : pour le franchir, mon parcours, objectifs liés, « Valider ce palier ». */
export default function StageDetail({ stageId }) {
  const { state, actions } = useStore();
  const { navigate, openModal } = useUI();
  const stages = state.stages || [];
  const stage = stages.find((s) => s.id === stageId);
  if (!stage)
    return (
      <div className="mx-auto max-w-xl">
        <BackButton fallback="goals" />
        <p className="mt-10 text-center text-zinc-500">Ce palier n’existe plus.</p>
      </div>
    );
  const o = orderedStages(stages);
  const pos = o.all.findIndex((s) => s.id === stage.id) + 1;
  const status = stageStatus(stage, o);
  const isCurrent = o.current?.id === stage.id;
  const goals = state.goals.filter((g) => g.stageId === stage.id);

  const validate = () => {
    actions.updateStage(stage.id, { passedAt: todayISO() });
    const next = o.rest[1];
    showToast(next ? `Palier franchi · palier actuel : « ${next.title} »` : 'Palier franchi : tous tes paliers sont franchis', () => actions.updateStage(stage.id, { passedAt: null }));
  };

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center">
        <BackButton fallback="goals" />
        <h1 className="text-lg font-bold">Palier de vie</h1>
        <button type="button" onClick={() => openModal('stage', { stage })} className="justify-self-end text-[15px] font-bold text-indigo-600 dark:text-indigo-400">
          Modifier
        </button>
      </div>

      <HeroCard motif="mountain" eyebrow={`Palier ${pos} sur ${o.all.length}`} title={stage.title}>
        <span className="inline-flex items-center gap-2">
          <Flag className="h-4 w-4" /> {status}
        </span>
      </HeroCard>

      {stage.howKnow && (
        <section className="mt-6">
          <h2 className="text-[22px] font-bold">Pour franchir ce palier</h2>
          <p className="mt-1 whitespace-pre-line text-base text-zinc-700 dark:text-zinc-300">{stage.howKnow}</p>
        </section>
      )}

      <section className="mt-6">
        <h2 className="text-[22px] font-bold">Mon parcours</h2>
        <StageTimeline stages={stages} highlightId={stage.id} compact onOpen={(s) => s.id !== stage.id && navigate('stage', s.id)} />
      </section>

      {goals.map((g) => (
        <button key={g.id} type="button" onClick={() => navigate('goal', g.id)} className="mt-3 flex w-full items-center gap-4 rounded-[19px] bg-indigo-50/70 px-4 py-4 text-left dark:bg-indigo-500/10">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-indigo-600 dark:bg-zinc-900 dark:text-indigo-300">
            <Flag className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-sm text-zinc-500">Objectif lié</span>
            <span className="block truncate text-[17px] font-bold">{g.title}</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-indigo-500" />
        </button>
      ))}

      <div className="mt-6">
        {stage.passedAt ? (
          <Button className="w-full !rounded-[15px] py-3" onClick={() => actions.updateStage(stage.id, { passedAt: null })}>
            <Undo2 className="h-4 w-4" /> Annuler la validation
          </Button>
        ) : isCurrent ? (
          <Button variant="primary" className="w-full !rounded-[15px] py-3" onClick={validate}>
            <Check className="h-4 w-4" /> Valider ce palier
          </Button>
        ) : (
          <p className="text-center text-sm text-zinc-500">Ce palier pourra être validé quand il deviendra ton palier actuel (ou change l’ordre des paliers).</p>
        )}
      </div>
    </div>
  );
}
