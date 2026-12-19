import { useMemo, useState } from 'react';
import { AlertTriangle, CalendarCheck, ClipboardCheck, FlaskConical, Hourglass, Route, Sparkles, Clock, Plus, Target, TrendingDown, TrendingUp, Table2, BarChart3 } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useStore, useUI } from '../store/store';
import { byTime, minutesBetween, previousWeekRange, weekRange, weeklyBreakdown } from '../lib/calc';
import { addDays, fmtDate, fmtHours, fmtMinutes, startOfWeek, todayISO } from '../lib/dates';
import { weekdayOf } from '../lib/capacity';
import { isDemoId } from '../lib/seed';
import { chartTheme, goalColor } from '../lib/chartColors';
import { Button, Card, EmptyState, IconButton, ProgressBar, SectionTitle, ShowMore, cx } from '../components/ui';
import GoalCard from '../components/GoalCard';
import TaskRow from '../components/TaskRow';
import HabitCheck from '../components/HabitCheck';
import { MonthPriorities } from '../components/Priorities';
import DeadlineCard from '../components/Deadlines';
import { doneDates, habitsForDay } from '../lib/habits';

function Kpi({ icon: Icon, label, value, sub, tone = 'default', children }) {
  const tones = {
    default: 'text-indigo-600 bg-indigo-50 dark:bg-indigo-500/15 dark:text-indigo-300',
    danger: 'text-red-600 bg-red-50 dark:bg-red-500/10 dark:text-red-400',
    warning: 'text-amber-600 bg-amber-50 dark:bg-amber-500/10 dark:text-amber-400',
  };
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
        <span className={cx('flex h-7 w-7 items-center justify-center rounded-lg', tones[tone])}>
          <Icon className="h-4 w-4" />
        </span>
        {label}
      </div>
      <div className="mt-3 font-display text-2xl font-bold tabular-nums tracking-tight">{value}</div>
      {sub && <div className="mt-1 text-xs text-zinc-500">{sub}</div>}
      {children}
    </Card>
  );
}

function ChartTooltip({ active, payload, label, ct, formatLabel }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border px-3 py-2 text-xs shadow-lg" style={{ background: ct.tooltipBg, borderColor: ct.tooltipBorder, color: ct.text }}>
      <div className="mb-1 font-semibold">{formatLabel ? formatLabel(label) : label}</div>
      {payload.map((p) => (
        <div key={p.dataKey} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
          <span className="flex-1">{p.name}</span>
          <span className="font-medium tabular-nums">{fmtMinutes(p.value * 60)}</span>
        </div>
      ))}
    </div>
  );
}

export default function Dashboard() {
  const { state, idx, actions } = useStore();
  const { openModal, navigate } = useUI();
  const [showTable, setShowTable] = useState(false);
  const T = todayISO();
  const ct = chartTheme(state.theme);

  const stats = state.goals.map((g) => idx.goalStats[g.id]);
  const globalProgress = stats.length ? Math.round(stats.reduce((s, x) => s + x.progress, 0) / stats.length) : 0;
  const tasksDone = stats.reduce((s, x) => s + x.tasksDone, 0);
  const tasksTotal = stats.reduce((s, x) => s + x.tasksTotal, 0);
  const [ws, we] = weekRange(T);
  const [ps, pe] = previousWeekRange(T);
  const weekMin = minutesBetween(state, ws, we);
  const prevWeekMin = minutesBetween(state, ps, pe);
  const delta = weekMin - prevWeekMin;
  const late = state.goals.filter((g) => idx.goalStats[g.id].health === 'late');
  const atRisk = state.goals.filter((g) => idx.goalStats[g.id].health === 'at_risk');

  const todayTasks = state.tasks.filter((t) => t.date === T).sort(byTime);
  const todayHabits = habitsForDay(state, T);
  const habitDone = doneDates(state.habitLogs);
  const overdue = state.tasks.filter((t) => t.date && t.date < T && t.status !== 'done');

  const timeByGoal = useMemo(
    () =>
      state.goals.map((g) => ({
        id: g.id,
        name: g.title.length > 26 ? `${g.title.slice(0, 25)}…` : g.title,
        full: g.title,
        estime: +(idx.goalStats[g.id].estimated / 60).toFixed(2),
        reel: +(idx.goalStats[g.id].actual / 60).toFixed(2),
      })),
    [state.goals, idx]
  );
  const week = useMemo(
    () =>
      weeklyBreakdown(state, idx, T).map((row) => {
        const out = { date: row.date, total: row.total };
        for (const g of state.goals) out[g.id] = +((row[g.id] || 0) / 60).toFixed(2);
        return out;
      }),
    [state, idx, T]
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-medium capitalize text-zinc-500">{fmtDate(T, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight">Tableau de bord</h1>
        </div>
        <div className="flex gap-2">
          <Button onClick={() => openModal('task')}>
            <Plus className="h-4 w-4" /> Tâche
          </Button>
          <Button variant="primary" onClick={() => openModal('goal')}>
            <Plus className="h-4 w-4" /> Nouvel objectif
          </Button>
        </div>
      </div>

      {(() => {
        const wd = weekdayOf(T);
        const week = wd >= 4 ? startOfWeek(T) : wd <= 1 ? addDays(startOfWeek(T), -7) : null;
        if (!week || state.reviews.some((r) => r.weekStart === week)) return null;
        return (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
            <ClipboardCheck className="h-4 w-4 shrink-0" />
            <span className="flex-1">
              C'est le moment de faire la revue de {wd >= 4 ? 'cette semaine' : 'la semaine dernière'} : 15 minutes pour faire le point et ajuster le plan.
            </span>
            <Button size="sm" variant="primary" onClick={() => navigate('review')}>Faire la revue</Button>
          </div>
        );
      })()}

      {/* Premier lancement : guide de démarrage */}
      {state.goals.length === 0 && (
        <Card className="overflow-hidden">
          <div className="bg-gradient-to-br from-indigo-500 to-indigo-600 px-5 py-4 text-white">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Sparkles className="h-4 w-4" /> Bienvenue dans Time-Out
            </div>
            <p className="mt-1 text-sm text-indigo-100">Trois étapes pour transformer vos grands objectifs en un planning réaliste.</p>
          </div>
          <ol className="grid gap-px bg-zinc-100 md:grid-cols-3 dark:bg-zinc-800">
            {[
              { n: 1, icon: Hourglass, title: 'Vos activités obligatoires', text: 'Sommeil, travail, trajets, famille… pour connaître votre temps réellement disponible.', label: 'Solde-time', go: () => navigate('capacity') },
              { n: 2, icon: Target, title: 'Votre premier objectif', text: 'Une échéance, des étapes avec leurs dates cibles et des tâches avec une durée estimée.', label: 'Créer un objectif', go: () => openModal('goal'), primary: true },
              { n: 3, icon: Route, title: 'Le plan', text: 'Les tâches sont découpées en sessions et réparties dans vos créneaux libres.', label: 'Plan long terme', go: () => navigate('plan') },
            ].map((s) => (
              <li key={s.n} className="flex flex-col gap-2 bg-white p-4 dark:bg-zinc-900">
                <div className="flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-100 text-xs font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">{s.n}</span>
                  <s.icon className="h-4 w-4 text-zinc-400" />
                  <span className="text-sm font-semibold">{s.title}</span>
                </div>
                <p className="flex-1 text-xs text-zinc-500">{s.text}</p>
                <Button size="sm" variant={s.primary ? 'primary' : 'secondary'} className="self-start" onClick={s.go}>
                  {s.label}
                </Button>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap items-center gap-2 border-t border-zinc-100 px-5 py-3 text-xs text-zinc-500 dark:border-zinc-800">
            <FlaskConical className="h-3.5 w-3.5" />
            Envie de voir l'application remplie avant de commencer ?
            <Button size="sm" variant="ghost" onClick={actions.loadDemo}>Charger un exemple</Button>
            <span>(à retirer ensuite dans les Paramètres)</span>
          </div>
        </Card>
      )}

      {/* Données d'exemple encore présentes */}
      {state.goals.some((g) => isDemoId(g.id)) && state.goals.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-sm dark:border-zinc-800 dark:bg-zinc-900">
          <FlaskConical className="h-4 w-4 shrink-0 text-indigo-500" />
          <span className="flex-1">
            {state.goals.filter((g) => isDemoId(g.id)).length} objectif(s) d'exemple sont affichés. Retirez-les pour ne garder que les vôtres.
          </span>
          <Button
            size="sm"
            onClick={() =>
              window.confirm("Retirer les objectifs d'exemple (avec leurs étapes, tâches et temps) ? Vos propres objectifs sont conservés.") && actions.clearDemo()
            }
          >
            Retirer l'exemple
          </Button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi icon={Target} label="Taux d'achèvement global" value={`${globalProgress}%`} sub={`${tasksDone}/${tasksTotal} tâches terminées`}>
          <ProgressBar className="mt-3" size="sm" value={globalProgress} />
        </Kpi>
        <Kpi
          icon={Clock}
          label="Heures investies cette semaine"
          value={fmtHours(weekMin)}
          sub={
            <span className={cx('inline-flex items-center gap-1', delta >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-zinc-500')}>
              {delta >= 0 ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
              {delta >= 0 ? '+' : '−'}
              {fmtMinutes(Math.abs(delta))} vs semaine dernière
            </span>
          }
        />
        <Kpi
          icon={AlertTriangle}
          tone={late.length ? 'danger' : 'default'}
          label="Objectifs en retard"
          value={late.length}
          sub={late.length ? late.map((g) => g.title).join(', ') : 'Aucun objectif hors délai'}
        />
        <Kpi
          icon={AlertTriangle}
          tone={atRisk.length ? 'warning' : 'default'}
          label="Objectifs à risque"
          value={atRisk.length}
          sub={atRisk.length ? atRisk.map((g) => g.title).join(', ') : 'Progression conforme au calendrier'}
        />
      </div>

      {/* Échéances proches ou dépassées */}
      <DeadlineCard />

      {/* Priorités du mois */}
      {(state.goals.length > 0 || (state.priorities || []).length > 0) && <MonthPriorities />}

      {/* Objectifs */}
      <section>
        <SectionTitle
          icon={Target}
          action={
            <Button size="sm" variant="ghost" onClick={() => navigate('goals')}>
              Tout voir
            </Button>
          }
        >
          Objectifs actifs
        </SectionTitle>
        {state.goals.length ? (
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {state.goals.map((g) => (
              <GoalCard key={g.id} goal={g} />
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Target}
            title="Aucun objectif pour l'instant"
            text="Créez votre premier objectif et découpez-le en étapes."
            action={
              <Button variant="primary" onClick={() => openModal('goal')}>
                <Plus className="h-4 w-4" /> Créer un objectif
              </Button>
            }
          />
        )}
      </section>

      <div className="grid gap-6 xl:grid-cols-5">
        {/* Agenda du jour */}
        <section className="xl:col-span-3">
          <SectionTitle
            icon={CalendarCheck}
            action={
              <Button size="sm" variant="ghost" onClick={() => navigate('today')}>
                Planificateur
              </Button>
            }
          >
            Aujourd'hui · {todayTasks.length} tâche{todayTasks.length > 1 ? 's' : ''}
          </SectionTitle>
          <div className="space-y-2">
            {todayTasks.map((t) => (
              <TaskRow key={t.id} task={t} showGoal />
            ))}
            {!todayTasks.length && <EmptyState icon={CalendarCheck} title="Rien de prévu aujourd'hui" text="Programmez des tâches depuis le planificateur." />}
          </div>
          {todayHabits.length > 0 && (
            <div className="mt-5">
              <h3 className="mb-2 flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-zinc-500">
                <span>
                  Événements du jour · {todayHabits.filter((h) => habitDone[h.id]?.has(T)).length}/{todayHabits.length}
                </span>
                <button type="button" className="font-medium normal-case tracking-normal text-indigo-600 hover:underline dark:text-indigo-400" onClick={() => navigate('habits')}>
                  Tous
                </button>
              </h3>
              <div className="grid gap-2 sm:grid-cols-2">
                {todayHabits.map((h) => (
                  <HabitCheck key={h.id} habit={h} />
                ))}
              </div>
            </div>
          )}
          {overdue.length > 0 && (
            <div className="mt-5">
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-red-600 dark:text-red-400">
                En retard ({overdue.length})
              </h3>
              <ShowMore className="space-y-2" items={overdue} render={(t) => <TaskRow key={t.id} task={t} showGoal />} />
            </div>
          )}
        </section>

        {/* Graphiques */}
        <section className="space-y-6 xl:col-span-2">
          <Card className="p-4">
            <SectionTitle
              icon={BarChart3}
              action={
                <IconButton title={showTable ? 'Afficher le graphique' : 'Afficher le tableau'} onClick={() => setShowTable((v) => !v)}>
                  {showTable ? <BarChart3 /> : <Table2 />}
                </IconButton>
              }
            >
              Temps par objectif
            </SectionTitle>
            {showTable ? (
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-xs text-zinc-500">
                    <th className="pb-2 font-medium">Objectif</th>
                    <th className="pb-2 text-right font-medium">Estimé</th>
                    <th className="pb-2 text-right font-medium">Réel</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {timeByGoal.map((r) => (
                    <tr key={r.id}>
                      <td className="py-1.5 pr-2">{r.full}</td>
                      <td className="py-1.5 text-right tabular-nums">{fmtMinutes(r.estime * 60)}</td>
                      <td className="py-1.5 text-right tabular-nums">{fmtMinutes(r.reel * 60)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={timeByGoal} layout="vertical" margin={{ left: 0, right: 12, top: 4, bottom: 0 }} barGap={2} barCategoryGap="28%">
                    <CartesianGrid horizontal={false} stroke={ct.grid} />
                    <XAxis type="number" tick={{ fill: ct.axis, fontSize: 11 }} axisLine={false} tickLine={false} unit=" h" />
                    <YAxis type="category" dataKey="name" width={120} tick={{ fill: ct.text, fontSize: 11 }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: ct.cursor }} content={<ChartTooltip ct={ct} />} />
                    <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: 11, color: ct.text }} formatter={(v) => <span style={{ color: ct.text }}>{v}</span>} />
                    <Bar dataKey="estime" name="Estimé" fill={ct.estimate} radius={[0, 4, 4, 0]} maxBarSize={12} />
                    <Bar dataKey="reel" name="Réel" fill={ct.actual} radius={[0, 4, 4, 0]} maxBarSize={12} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </Card>

          <Card className="p-4">
            <SectionTitle icon={Clock}>Répartition du temps · cette semaine</SectionTitle>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={week} margin={{ left: -18, right: 4, top: 4, bottom: 0 }} barCategoryGap="30%">
                  <CartesianGrid vertical={false} stroke={ct.grid} />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(d) => fmtDate(d, { weekday: 'short' }).replace('.', '')}
                    tick={{ fill: ct.axis, fontSize: 11 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis tick={{ fill: ct.axis, fontSize: 11 }} axisLine={false} tickLine={false} unit="h" allowDecimals={false} />
                  <Tooltip
                    cursor={{ fill: ct.cursor }}
                    content={<ChartTooltip ct={ct} formatLabel={(d) => fmtDate(d, { weekday: 'long', day: 'numeric', month: 'short' })} />}
                  />
                  <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: 11, color: ct.text }} formatter={(v) => <span style={{ color: ct.text }}>{v}</span>} />
                  {state.goals.map((g, i) => (
                    <Bar
                      key={g.id}
                      dataKey={g.id}
                      name={g.title}
                      stackId="w"
                      fill={goalColor(state.goals, g.id, state.theme)}
                      stroke={ct.tooltipBg}
                      strokeWidth={2}
                      radius={i === state.goals.length - 1 ? [4, 4, 0, 0] : 0}
                      maxBarSize={28}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
            <p className="mt-2 text-xs text-zinc-500">
              Total semaine : <span className="font-medium text-zinc-700 dark:text-zinc-300">{fmtMinutes(weekMin)}</span>
            </p>
          </Card>
        </section>
      </div>
    </div>
  );
}
