import { useMemo, useState } from 'react';
import { useGoalColor } from '../lib/useGoalColor';
import { AlertTriangle, CalendarCheck, CalendarClock, CheckCircle2, Flag, Info, Sparkles, Undo2, Wand2 } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { CATEGORIES } from '../lib/constants';
import { effectiveProtections, weeklyCapacity } from '../lib/capacity';
import { HORIZONS, generatePlan, horizonOf, planToChanges } from '../lib/planner';
import { diffDays, fmtDate, fmtHours, fmtMinutes, minToTime, startOfWeek, timeToMin, todayISO } from '../lib/dates';
import { effectiveHabits } from '../lib/habits';
import { Badge, Button, Card, EmptyState, Field, SectionTitle, cx, inputCls } from '../components/ui';

function Dot({ goal }) {
  const goalColorOf = useGoalColor();
  return <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: goalColorOf(goal) }} />;
}

function Feasibility({ s }) {
  if (s.unplaced > 0) return <Badge className="bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/30"><AlertTriangle className="h-3 w-3" /> Capacité insuffisante</Badge>;
  if (!s.end) return <Badge className="bg-zinc-100 text-zinc-600 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:ring-zinc-700">Rien à planifier</Badge>;
  if (s.lateDays > 0) return <Badge className="bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30"><AlertTriangle className="h-3 w-3" /> {s.lateDays} j après l'échéance</Badge>;
  if (s.lateMilestones.length)
    return (
      <span title={s.lateMilestones.map((l) => `${l.milestone.title} : +${l.lateDays} j`).join('\n')}>
        <Badge className="bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30">
          <AlertTriangle className="h-3 w-3" /> {s.lateMilestones.length} étape(s) après leur date cible
        </Badge>
      </span>
    );
  return <Badge className="bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30"><CheckCircle2 className="h-3 w-3" /> Faisable ({-s.lateDays} j de marge)</Badge>;
}

/** Court terme : détail jour par jour avec créneaux. */
function ShortTerm({ items, idx }) {
  const byDay = groupBy(items, (p) => p.date);
  return (
    <div className="space-y-4">
      {[...byDay].map(([date, list]) => (
        <div key={date} className="grid gap-2 sm:grid-cols-[140px_1fr]">
          <div className="pt-2">
            <div className="text-sm font-semibold capitalize">{fmtDate(date, { weekday: 'long' })}</div>
            <div className="text-xs text-zinc-500">
              {fmtDate(date, { day: 'numeric', month: 'long' })} · {fmtMinutes(list.reduce((s, p) => s + p.minutes, 0))}
            </div>
          </div>
          <div className="space-y-1.5">
            {list.map((p, i) => {
              const goal = idx.goalById[p.goalId];
              const ms = p.milestoneId ? idx.milestoneById[p.milestoneId] : null;
              return (
                <div key={i} className="flex items-center gap-3 rounded-lg border border-zinc-200 bg-white px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900">
                  <span className="w-24 shrink-0 text-xs font-medium tabular-nums text-zinc-500">
                    {p.start} – {minToTime(timeToMin(p.start) + p.minutes)}
                  </span>
                  <Dot goal={goal} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">
                      {p.title}
                      {p.part && <span className="ml-1.5 text-xs font-normal text-zinc-400">session {p.part}</span>}
                    </div>
                    <div className="truncate text-xs text-zinc-500">
                      {goal?.title}
                      {ms && ` › ${ms.title}`}
                    </div>
                  </div>
                  {p.virtual && <Badge className="bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/30">nouvelle</Badge>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Moyen terme : semaine par semaine, tâches agrégées par objectif. */
function MediumTerm({ items, idx }) {
  const byWeek = groupBy(items, (p) => startOfWeek(p.date));
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {[...byWeek].map(([week, list]) => (
        <Card key={week} className="p-4">
          <div className="mb-3 flex items-baseline justify-between">
            <span className="text-sm font-semibold">Semaine du {fmtDate(week, { day: 'numeric', month: 'long' })}</span>
            <span className="text-xs tabular-nums text-zinc-500">{fmtHours(list.reduce((s, p) => s + p.minutes, 0))}</span>
          </div>
          <div className="space-y-3">
            {[...groupBy(list, (p) => p.goalId)].map(([goalId, gl]) => (
              <div key={goalId}>
                <div className="mb-1 flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-300">
                  <Dot goal={idx.goalById[goalId]} /> {idx.goalById[goalId]?.title}
                </div>
                <ul className="space-y-0.5 pl-4 text-xs">
                  {[...groupBy(gl, (p) => p.key)].map(([key, tl]) => (
                    <li key={key} className="flex justify-between gap-2">
                      <span className="truncate">{tl[0].title}</span>
                      <span className="shrink-0 tabular-nums text-zinc-500">
                        {tl.length} × · {fmtMinutes(tl.reduce((s, p) => s + p.minutes, 0))}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Card>
      ))}
    </div>
  );
}

/** Long terme : mois par mois, heures par objectif et étapes attendues. */
function LongTerm({ items, idx, plan, goals }) {
  const byMonth = groupBy(items, (p) => p.date.slice(0, 7));
  const msByMonth = {};
  for (const [mid, d] of Object.entries(plan.milestoneEnd)) (msByMonth[d.slice(0, 7)] ||= []).push({ m: idx.milestoneById[mid], d });
  const deadlines = {};
  for (const g of goals) (deadlines[g.deadline.slice(0, 7)] ||= []).push(g);
  const max = Math.max(1, ...[...byMonth.values()].map((l) => l.reduce((s, p) => s + p.minutes, 0)));
  return (
    <div className="space-y-3">
      {[...byMonth].map(([month, list]) => {
        const totalMin = list.reduce((s, p) => s + p.minutes, 0);
        const perGoal = [...groupBy(list, (p) => p.goalId)];
        return (
          <Card key={month} className="p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <span className="text-sm font-semibold capitalize">{fmtDate(`${month}-01`, { month: 'long', year: 'numeric' })}</span>
              <span className="text-xs tabular-nums text-zinc-500">{fmtHours(totalMin)} · {list.length} sessions</span>
            </div>
            <div className="mt-2 flex h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800" style={{ width: `${(totalMin / max) * 100}%` }}>
              {perGoal.map(([gid, gl]) => (
                <div
                  key={gid}
                  title={`${idx.goalById[gid]?.title} : ${fmtHours(gl.reduce((s, p) => s + p.minutes, 0))}`}
                  style={{ width: `${(gl.reduce((s, p) => s + p.minutes, 0) / totalMin) * 100}%`, background: CATEGORIES[idx.goalById[gid]?.category]?.color }}
                  className="border-r-2 border-white last:border-0 dark:border-zinc-900"
                />
              ))}
            </div>
            <div className="mt-3 grid gap-x-6 gap-y-1 text-xs sm:grid-cols-2">
              {perGoal.map(([gid, gl]) => (
                <div key={gid} className="flex items-center gap-2">
                  <Dot goal={idx.goalById[gid]} />
                  <span className="min-w-0 flex-1 truncate">{idx.goalById[gid]?.title}</span>
                  <span className="tabular-nums text-zinc-500">{fmtHours(gl.reduce((s, p) => s + p.minutes, 0))}</span>
                </div>
              ))}
            </div>
            {(msByMonth[month] || deadlines[month]) && (
              <div className="mt-3 space-y-1 border-t border-zinc-100 pt-2 text-xs dark:border-zinc-800">
                {(msByMonth[month] || []).map(({ m, d }) => (
                  <div key={m.id} className="flex items-center gap-2 text-zinc-600 dark:text-zinc-300">
                    <Flag className="h-3 w-3 text-indigo-500" /> Jalon « {m.title} » atteint vers le {fmtDate(d, { day: 'numeric', month: 'short' })}
                  </div>
                ))}
                {(deadlines[month] || []).map((g) => (
                  <div key={g.id} className="flex items-center gap-2 font-medium text-red-600 dark:text-red-400">
                    <CalendarCheck className="h-3 w-3" /> Échéance : {g.title} ({fmtDate(g.deadline, { day: 'numeric', month: 'short' })})
                  </div>
                ))}
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}

function groupBy(list, keyFn) {
  const m = new Map();
  for (const x of list) {
    const k = keyFn(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
}

export default function LongPlan() {
  const { state, idx, actions } = useStore();
  const { navigate, openModal } = useUI();
  const T = todayISO();
  const [opts, setOpts] = useState({ startDate: T, allocationPct: state.settings.allocationPct, sessionMax: state.settings.sessionMax, bufferPct: 15 });
  const [tab, setTab] = useState('short');
  const [backup, setBackup] = useState(null);
  const [applied, setApplied] = useState(null);

  const plan = useMemo(() => generatePlan(state, idx, opts), [state, idx, opts]);
  const cap = weeklyCapacity(state.commitments, { ...state.settings, ...opts }, undefined, effectiveProtections(state), effectiveHabits(state));

  // Numérotation des sessions d'une même tâche (1/n, 2/n…).
  const placements = useMemo(() => {
    const counts = {};
    for (const p of plan.placements) counts[p.key] = (counts[p.key] || 0) + 1;
    const seen = {};
    return plan.placements.map((p) => {
      seen[p.key] = (seen[p.key] || 0) + 1;
      return { ...p, part: counts[p.key] > 1 ? `${seen[p.key]}/${counts[p.key]}` : null };
    });
  }, [plan]);
  const byHorizon = { short: [], medium: [], long: [] };
  for (const p of placements) byHorizon[horizonOf(T, p.date)].push(p);
  const activeGoals = plan.goals.map((s) => s.goal);
  const needTotal = plan.goals.reduce((s, g) => s + g.needPerWeek, 0);

  const apply = () => {
    if (!window.confirm(`Programmer ${plan.placements.length} sessions dans le planificateur ? Les tâches longues seront découpées en sessions élémentaires.`)) return;
    setBackup(state);
    setApplied(plan.placements.length);
    actions.applyPlan(planToChanges(plan, idx));
  };
  const undo = () => {
    actions.importData(backup);
    setBackup(null);
    setApplied(null);
  };
  const set = (k, num) => (e) => setOpts((o) => ({ ...o, [k]: num ? Number(e.target.value) || 0 : e.target.value || T }));

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-bold tracking-tight">Plan à court, moyen et long terme</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Proposition générée à partir de votre temps disponible : le travail restant de chaque objectif est découpé en sessions
            élémentaires et étalé de façon à respecter la date cible de chaque étape puis l'échéance (moins une marge de sécurité).
            En cas de conflit, l'objectif le plus en retard sur son rythme et le plus prioritaire passe en premier.
          </p>
        </div>
        <Button onClick={() => navigate('capacity')}>Modifier les activités obligatoires</Button>
      </div>

      {applied != null && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" /> {applied} sessions programmées dans le planificateur.
          <Button size="sm" onClick={() => navigate('calendar')}>Voir le planificateur</Button>
          {backup && (
            <Button size="sm" variant="ghost" onClick={undo}>
              <Undo2 className="h-3.5 w-3.5" /> Annuler
            </Button>
          )}
        </div>
      )}

      {/* Paramètres */}
      <Card className="flex flex-wrap items-end gap-4 p-4">
        <Field label="Début du plan">
          <input type="date" className={inputCls} value={opts.startDate} min={T} onChange={set('startDate')} />
        </Field>
        <Field label={`Part du temps libre : ${opts.allocationPct} %`} className="w-56">
          <input type="range" min="10" max="100" step="5" className="w-full accent-indigo-600" value={opts.allocationPct} onChange={set('allocationPct', true)} />
        </Field>
        <Field label="Session élémentaire max">
          <select className={inputCls} value={opts.sessionMax} onChange={set('sessionMax', true)}>
            {[30, 45, 60, 90, 120].map((m) => (
              <option key={m} value={m}>{fmtMinutes(m)}</option>
            ))}
          </select>
        </Field>
        <Field label="Marge avant échéance">
          <select className={inputCls} value={opts.bufferPct} onChange={set('bufferPct', true)}>
            {[0, 10, 15, 20, 30].map((m) => (
              <option key={m} value={m}>{m} % du délai</option>
            ))}
          </select>
        </Field>
        <div className="ml-auto text-right text-xs text-zinc-500">
          <div>
            Capacité objectifs : <span className="font-semibold text-zinc-800 dark:text-zinc-200">{fmtHours(Math.round((cap.plannableMin * opts.allocationPct) / 100))}/sem</span>
          </div>
          <div>
            Charge requise : <span className="font-semibold text-zinc-800 dark:text-zinc-200">{fmtHours(needTotal)}/sem</span>
          </div>
        </div>
        <Button variant="primary" onClick={apply} disabled={!plan.placements.length}>
          <Wand2 className="h-4 w-4" /> Appliquer au planificateur ({plan.placements.length})
        </Button>
      </Card>

      {/* Synthèse par objectif */}
      <section>
        <SectionTitle
          icon={Sparkles}
          action={
            plan.goals.some((g) => g.lateDays > 0 || g.lateMilestones.length || g.unplaced > 0) && (
              <Button size="sm" onClick={() => openModal('newDates')} title="Calculer des dates réalistes selon votre temps disponible">
                <CalendarClock className="h-3.5 w-3.5" /> Proposer de nouvelles dates
              </Button>
            )
          }
        >
          Faisabilité par objectif
        </SectionTitle>
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="border-b border-zinc-100 text-left text-xs text-zinc-500 dark:border-zinc-800">
                <th className="px-4 py-2.5 font-medium">Objectif</th>
                <th className="px-2 py-2.5 text-right font-medium">À planifier</th>
                <th className="px-2 py-2.5 text-right font-medium">Déjà programmé</th>
                <th className="px-2 py-2.5 text-right font-medium">Rythme requis</th>
                <th className="px-2 py-2.5 text-right font-medium">Fin prévue</th>
                <th className="px-2 py-2.5 text-right font-medium">Échéance</th>
                <th className="px-4 py-2.5 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {plan.goals.map((s) => (
                <tr key={s.goal.id}>
                  <td className="px-4 py-2.5">
                    <button type="button" onClick={() => navigate('goal', s.goal.id)} className="flex items-center gap-2 text-left font-medium hover:text-indigo-600">
                      <Dot goal={s.goal} /> {s.goal.title}
                    </button>
                    <div className="pl-4 text-xs text-zinc-500">{s.sessions} sessions proposées</div>
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmtHours(s.remaining)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-zinc-500">{fmtHours(s.alreadyScheduled)}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmtHours(s.needPerWeek)}/sem</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{s.end ? fmtDate(s.end, { day: 'numeric', month: 'short', year: '2-digit' }) : '—'}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums">{fmtDate(s.goal.deadline, { day: 'numeric', month: 'short', year: '2-digit' })}</td>
                  <td className="px-4 py-2.5"><Feasibility s={s} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        <p className="mt-2 flex items-start gap-1.5 text-xs text-zinc-500">
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          Les tâches déjà programmées sont conservées et leur créneau est réservé. Les étapes sans tâche reçoivent une tâche élémentaire
          « Décomposer l'étape… » : relancez le plan après les avoir détaillées.
          {plan.unplacedTotal > 0 && ` ${fmtHours(plan.unplacedTotal)} n'ont pas pu être placées dans les 2 ans à venir.`}
        </p>
      </section>

      {/* Horizons */}
      <section>
        <div className="mb-4 flex flex-wrap gap-1 rounded-lg border border-zinc-200 bg-white p-1 dark:border-zinc-800 dark:bg-zinc-900">
          {Object.entries(HORIZONS).map(([k, h]) => (
            <button
              key={k}
              type="button"
              onClick={() => setTab(k)}
              className={cx(
                'flex-1 rounded-md px-3 py-2 text-left transition',
                tab === k ? 'bg-indigo-600 text-white shadow-sm' : 'hover:bg-zinc-50 dark:hover:bg-zinc-800'
              )}
            >
              <div className="text-sm font-semibold">{h.label}</div>
              <div className={cx('text-xs', tab === k ? 'opacity-70' : 'text-zinc-500')}>
                {h.hint} · {byHorizon[k].length} sessions · {fmtHours(byHorizon[k].reduce((s, p) => s + p.minutes, 0))}
              </div>
            </button>
          ))}
        </div>
        {byHorizon[tab].length === 0 ? (
          <EmptyState
            icon={CalendarCheck}
            title="Aucune session sur cet horizon"
            text={tab === 'short' ? 'Tout le travail est déjà programmé, ou aucun créneau libre n’est disponible.' : 'Le travail est absorbé avant cet horizon.'}
          />
        ) : tab === 'short' ? (
          <ShortTerm items={byHorizon.short} idx={idx} />
        ) : tab === 'medium' ? (
          <MediumTerm items={byHorizon.medium} idx={idx} />
        ) : (
          <LongTerm items={byHorizon.long} idx={idx} plan={plan} goals={activeGoals} />
        )}
        {tab !== 'long' && Object.keys(plan.milestoneEnd).length > 0 && (
          <Card className="mt-6 p-4">
            <SectionTitle icon={Flag}>Étapes : dates d'atteinte prévues</SectionTitle>
            <ul className="grid gap-x-6 gap-y-1.5 text-sm md:grid-cols-2">
              {Object.entries(plan.milestoneEnd)
                .sort((a, b) => a[1].localeCompare(b[1]))
                .map(([mid, d]) => {
                  const m = idx.milestoneById[mid];
                  const late = m.targetDate && d > m.targetDate;
                  return (
                    <li key={mid} className="flex items-center gap-2">
                      <Dot goal={idx.goalById[m.goalId]} />
                      <span className="min-w-0 flex-1 truncate">{m.title}</span>
                      <span className={cx('shrink-0 text-xs tabular-nums', late ? 'font-medium text-amber-600 dark:text-amber-400' : 'text-zinc-500')}>
                        {fmtDate(d, { day: 'numeric', month: 'short' })}
                        {late && ` (cible ${fmtDate(m.targetDate, { day: 'numeric', month: 'short' })}, +${diffDays(m.targetDate, d)} j)`}
                      </span>
                    </li>
                  );
                })}
            </ul>
          </Card>
        )}
      </section>
    </div>
  );
}

