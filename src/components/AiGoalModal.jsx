import { useState } from 'react';
import { Flag, Loader2, Sparkles } from 'lucide-react';
import { useStore } from '../store/store';
import { AiError, noKeyError, getAiKey, getAiModel, getAiProvider, modelLabel, providerName, PROVIDERS, looksLikeKey, setAiKey, suggestGoalUpdate, suggestMilestoneTasks } from '../lib/ai';
import { effectiveProtections, weeklyCapacity } from '../lib/capacity';
import { effectiveHabits } from '../lib/habits';
import { fmtDate, fmtMinutes, todayISO } from '../lib/dates';
import { Button, Modal, cx, inputCls } from './ui';

const fmtUsd = (x) => (x == null ? '' : x < 0.01 ? '< 0,01 $' : `${x.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} $`);
const REC = { none: '', daily: ' · chaque jour', weekly: ' · chaque semaine' };

/** Liste de tâches proposées, chacune activable et à durée modifiable. */
function TaskList({ tasks, onChange }) {
  const set = (k, patch) => onChange(tasks.map((t, j) => (j === k ? { ...t, ...patch } : t)));
  return (
    <ul className="space-y-1">
      {tasks.map((t, k) => (
        <li key={k} className={cx('flex items-center gap-2 text-xs', t.off && 'opacity-50')}>
          <input type="checkbox" className="accent-indigo-600" checked={!t.off} onChange={(e) => set(k, { off: !e.target.checked })} aria-label={`Garder ${t.title}`} />
          <span className="min-w-0 flex-1 truncate" title={t.title}>
            {t.title}
            <span className="text-zinc-400">{REC[t.recurrence]}</span>
          </span>
          <input
            type="number"
            min="5"
            step="5"
            className={cx(inputCls, '!w-16 !py-0.5 text-xs')}
            value={t.minutes}
            onChange={(e) => set(k, { minutes: Math.max(5, Number(e.target.value) || 5) })}
            aria-label="Durée en minutes"
          />
          <span className="text-zinc-400">min</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * Assistant IA sur un objectif existant.
 * - sans milestoneId : compléter le plan (tâches à ajouter aux étapes existantes, nouvelles étapes, dates à revoir) ;
 * - avec milestoneId : proposer les tâches d'une étape, ou la redécouper (remplace les tâches restantes non commencées).
 */
export default function AiGoalModal({ goalId, milestoneId, onClose }) {
  const { state, idx, actions } = useStore();
  const goal = idx.goalById[goalId];
  const milestone = milestoneId ? idx.milestoneById[milestoneId] : null;
  const T = todayISO();
  const [instructions, setInstructions] = useState('');
  const [replace, setReplace] = useState(Boolean(milestone && milestone.targetDate < T && milestone.status !== 'done'));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [keyInput, setKeyInput] = useState('');
  const [plan, setPlan] = useState(null);
  if (!goal) return null;

  const msTasks = milestone ? idx.tasksByMilestone[milestone.id] || [] : [];
  const removable = msTasks.filter((t) => t.status !== 'done' && !(idx.actualByTask[t.id] > 0));

  const ask = async () => {
    if (!getAiKey()) return setError('nokey');
    setBusy(true);
    setError('');
    try {
      const cap = weeklyCapacity(state.commitments || [], state.settings, undefined, effectiveProtections(state), effectiveHabits(state));
      const ctx = { weeklyMinutes: cap.goalMin, instructions: instructions.trim(), replace };
      const provider = getAiProvider();
      const modelId = getAiModel(provider);
      if (milestone) {
        const r = await suggestMilestoneTasks(goal, milestone, idx, ctx, { provider, model: modelId });
        if (!r.tasks.length) throw new AiError('empty', 'Aucune tâche proposée : ajoutez des précisions et relancez.');
        setPlan({ ...r, modelId, provider, newDate: r.targetDate !== milestone.targetDate, replace });
      } else {
        const r = await suggestGoalUpdate(goal, idx, ctx, { provider, model: modelId });
        if (!r.milestones.length) throw new AiError('empty', "L'IA estime que le plan actuel suffit : rien à ajouter.");
        setPlan({
          ...r,
          modelId,
          provider,
          milestones: r.milestones.map((m) => ({ ...m, on: true, newDate: Boolean(m.milestoneId) && m.targetDate !== idx.milestoneById[m.milestoneId]?.targetDate })),
        });
      }
    } catch (e) {
      setError(e instanceof AiError && e.code === 'nokey' ? 'nokey' : e.message);
    }
    setBusy(false);
  };

  // Tâches ajoutées : ponctuelles « à programmer » ; répétées sur la fenêtre de l'étape.
  const addTasks = (tasks, msId, until, from) => {
    for (const t of tasks.filter((x) => !x.off))
      actions.addTask({
        goalId,
        milestoneId: msId,
        title: t.title,
        estimatedMinutes: t.minutes,
        recurrence: t.recurrence,
        date: t.recurrence === 'none' ? null : from <= until ? from : until,
        until: t.recurrence === 'none' ? null : until,
      });
  };
  const meta = { source: 'proposal', reason: 'Proposition de l’assistant IA' };

  const apply = () => {
    if (milestone) {
      if (plan.replace) for (const t of removable) actions.deleteTask(t.id);
      const until = plan.newDate ? plan.targetDate : milestone.targetDate;
      if (plan.newDate) actions.updateMilestone(milestone.id, { targetDate: plan.targetDate }, meta);
      addTasks(plan.tasks, milestone.id, until, T);
    } else {
      let order = (idx.milestonesByGoal[goalId] || []).length;
      for (const m of plan.milestones.filter((x) => x.on)) {
        if (m.milestoneId) {
          const cur = idx.milestoneById[m.milestoneId];
          if (m.newDate) actions.updateMilestone(m.milestoneId, { targetDate: m.targetDate }, meta);
          addTasks(m.tasks, m.milestoneId, m.newDate ? m.targetDate : cur.targetDate, T);
        } else {
          const id = actions.addMilestone({ goalId, title: m.title.trim(), targetDate: m.targetDate, order: order++ });
          addTasks(m.tasks, id, m.targetDate, T);
        }
      }
    }
    onClose();
  };

  const count = plan
    ? milestone
      ? plan.tasks.filter((t) => !t.off).length
      : plan.milestones.filter((m) => m.on).reduce((s, m) => s + m.tasks.filter((t) => !t.off).length, 0)
    : 0;

  return (
    <Modal
      open
      onClose={onClose}
      width="max-w-2xl"
      title={milestone ? `IA : étape « ${milestone.title} »` : `IA : compléter « ${goal.title} »`}
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          {plan ? (
            <Button variant="primary" onClick={apply} disabled={!count && !(plan.newDate || plan.milestones?.some((m) => m.on && (m.newDate || !m.milestoneId)))}>
              Appliquer{count ? ` (${count} tâche${count > 1 ? 's' : ''})` : ''}
            </Button>
          ) : (
            <Button variant="primary" onClick={ask} disabled={busy}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} {busy ? 'Réflexion…' : 'Proposer'}
            </Button>
          )}
        </>
      }
    >
      <div className="space-y-3 text-sm">
        {!plan && (
          <>
            <p className="text-zinc-500">
              {milestone
                ? "L'IA reçoit l'objectif, cette étape, ses tâches faites et restantes, et votre temps disponible. Elle propose les tâches manquantes et, si besoin, une nouvelle date."
                : "L'IA reçoit l'objectif, ses étapes, leur avancement et leurs tâches, et votre temps disponible. Elle propose ce qui manque : tâches à ajouter, nouvelles étapes, dates à revoir."}{' '}
              {PROVIDERS[getAiProvider()].server
                ? 'Avec l’IA Time-Out incluse (quota mensuel de votre compte).'
                : `Avec votre clé API (${providerName()}) : ${PROVIDERS[getAiProvider()].free ? 'offre gratuite, nombre de demandes limité' : 'coût à votre charge, en général quelques centimes'}.`}
            </p>
            {milestone && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
                <span>
                  Redécouper l'étape
                  <span className="block text-xs text-zinc-500">
                    Les {removable.length} tâche{removable.length > 1 ? 's' : ''} restante{removable.length > 1 ? 's' : ''} non commencée{removable.length > 1 ? 's' : ''} seront remplacées par la proposition
                    (les tâches faites ou avec du temps enregistré sont gardées).
                  </span>
                </span>
              </label>
            )}
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Précisions pour l'IA (facultatif)</span>
              <textarea
                rows={2}
                className={inputCls}
                value={instructions}
                maxLength={500}
                onChange={(e) => setInstructions(e.target.value)}
                placeholder="Ex. : je ne peux travailler que le week-end ; l'examen a été avancé ; je bloque sur la partie statistiques…"
              />
            </label>
          </>
        )}

        {error === 'nokey' && PROVIDERS[getAiProvider()].server ? (
          <p className="text-xs text-amber-700 dark:text-amber-400">{noKeyError().message}</p>
        ) : error === 'nokey' ? (
          <div className="space-y-1.5 text-xs">
            <p>
              Collez votre clé API {providerName()} (créée sur{' '}
              <a className="text-indigo-600 hover:underline dark:text-indigo-400" href={PROVIDERS[getAiProvider()].keyUrl} target="_blank" rel="noreferrer">
                {new URL(PROVIDERS[getAiProvider()].keyUrl).host}
              </a>
              ). Elle reste sur cet appareil.
            </p>
            <div className="flex gap-2">
              <input type="password" autoComplete="off" className={inputCls} placeholder="sk-ant-…" value={keyInput} onChange={(e) => setKeyInput(e.target.value)} />
              <Button
                size="sm"
                variant="primary"
                disabled={!looksLikeKey(keyInput)}
                onClick={() => {
                  setAiKey(keyInput);
                  setKeyInput('');
                  ask();
                }}
              >
                Enregistrer et proposer
              </Button>
            </div>
          </div>
        ) : (
          error && <p className="text-xs text-red-600">{error}</p>
        )}

        {plan && (
          <div className="space-y-2">
            {plan.summary && <p className="rounded-md bg-indigo-50 px-3 py-2 text-xs text-indigo-900 dark:bg-indigo-500/10 dark:text-indigo-200">{plan.summary}</p>}
            {milestone ? (
              <div className="space-y-2 rounded-md border border-zinc-200 p-2 dark:border-zinc-800">
                {plan.newDate && (
                  <label className="flex items-center gap-2 text-xs">
                    <input type="checkbox" className="accent-indigo-600" checked={plan.newDate} onChange={() => setPlan((p) => ({ ...p, newDate: false }))} />
                    Nouvelle date cible : {fmtDate(milestone.targetDate)} → <strong>{fmtDate(plan.targetDate)}</strong>
                  </label>
                )}
                {plan.replace && removable.length > 0 && (
                  <p className="text-xs text-amber-700 dark:text-amber-400">
                    {removable.length} tâche{removable.length > 1 ? 's' : ''} non commencée{removable.length > 1 ? 's' : ''} sera{removable.length > 1 ? 'ont' : ''} remplacée{removable.length > 1 ? 's' : ''}.
                  </p>
                )}
                <TaskList tasks={plan.tasks} onChange={(tasks) => setPlan((p) => ({ ...p, tasks }))} />
              </div>
            ) : (
              plan.milestones.map((m, i) => {
                const set = (patch) => setPlan((p) => ({ ...p, milestones: p.milestones.map((x, j) => (j === i ? { ...x, ...patch } : x)) }));
                const cur = m.milestoneId ? idx.milestoneById[m.milestoneId] : null;
                return (
                  <div key={i} className={cx('space-y-2 rounded-md border p-2', cur ? 'border-zinc-200 dark:border-zinc-800' : 'border-indigo-300 dark:border-indigo-500/40', !m.on && 'opacity-60')}>
                    <div className="flex items-center gap-2">
                      <input type="checkbox" className="accent-indigo-600" checked={m.on} onChange={(e) => set({ on: e.target.checked })} aria-label="Appliquer" />
                      <Flag className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                      {cur ? (
                        <span className="min-w-0 flex-1 truncate font-medium">{cur.title}</span>
                      ) : (
                        <input className={cx(inputCls, 'flex-1 !py-1')} value={m.title} onChange={(e) => set({ title: e.target.value })} aria-label="Titre de la nouvelle étape" />
                      )}
                      <span className={cx('shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase', cur ? 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800' : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300')}>
                        {cur ? 'existante' : 'nouvelle'}
                      </span>
                    </div>
                    <div className="pl-6 text-xs text-zinc-500">
                      {cur ? (
                        m.targetDate !== cur.targetDate ? (
                          <label className="flex items-center gap-2">
                            <input type="checkbox" className="accent-indigo-600" checked={m.newDate} onChange={(e) => set({ newDate: e.target.checked })} />
                            Nouvelle date : {fmtDate(cur.targetDate)} → <strong>{fmtDate(m.targetDate)}</strong>
                          </label>
                        ) : (
                          `Date cible inchangée : ${fmtDate(cur.targetDate)}`
                        )
                      ) : (
                        <label className="flex items-center gap-2">
                          Date cible
                          <input
                            type="date"
                            className={cx(inputCls, '!w-auto !py-0.5')}
                            value={m.targetDate}
                            min={T}
                            max={goal.deadline}
                            onChange={(e) => set({ targetDate: e.target.value || m.targetDate })}
                          />
                        </label>
                      )}
                    </div>
                    {m.tasks.length > 0 && (
                      <div className="pl-6">
                        <TaskList tasks={m.tasks} onChange={(tasks) => set({ tasks })} />
                      </div>
                    )}
                  </div>
                );
              })
            )}
            <p className="text-[11px] text-zinc-400">
              {count} tâche{count > 1 ? 's' : ''} à ajouter (~
              {fmtMinutes(
                (milestone ? plan.tasks : plan.milestones.filter((m) => m.on).flatMap((m) => m.tasks))
                  .filter((t) => !t.off && t.recurrence === 'none')
                  .reduce((s, t) => s + t.minutes, 0)
              )}{' '}
              ponctuelles) · coût : {plan.cost === 0 ? (plan.provider === 'timeout' ? 'inclus' : 'gratuit') : fmtUsd(plan.cost)} ({modelLabel(plan.model || plan.modelId, plan.provider)}) · les dates changées sont tracées dans l'historique des reports.
            </p>
            <Button size="sm" variant="ghost" onClick={() => setPlan(null)}>
              ← Modifier la demande
            </Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
