import { useMemo, useState } from 'react';
import {
  BarChart3, CalendarDays, CheckCircle2, FileDown, ChevronLeft, ChevronRight, Clock, Flame, Gauge, Info, Lightbulb, Lock, Moon, Repeat, Table2, Target, TrendingDown, TrendingUp,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useStore, useUI } from '../store/store';
import { WEEKDAYS } from '../lib/constants';
import { commitmentCapacity, commitmentTimeStats, commitmentWeeklyReal, monthRange } from '../lib/taskAnchor';
import { addDays, fmtDate, fmtMinutes, parseISO, todayISO } from '../lib/dates';
import { OTHER_COLOR, chartTheme, goalColor, seriesColor } from '../lib/chartColors';
import { addMonths, monthInsights, monthLabel, monthOf, monthStats, monthTrend, ramadanReport } from '../lib/stats';
import { ramadanPeriods } from '../lib/ramadan';
import { Button, Card, IconButton, ProgressBar, SectionTitle, cx } from '../components/ui';

function Kpi({ icon: Icon, label, value, sub, trend, wide }) {
  return (
    <Card className={cx('p-3 sm:p-4', wide && 'max-lg:col-span-2')}>
      <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
          <Icon className="h-4 w-4" />
        </span>
        {label}
      </div>
      <div className="mt-2 font-display text-xl font-bold sm:mt-3 sm:text-2xl tabular-nums tracking-tight">{value}</div>
      {sub && (
        <div className="mt-1 flex items-center gap-1 text-xs text-zinc-500">
          {trend === 'up' && <TrendingUp className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />}
          {trend === 'down' && <TrendingDown className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />}
          {sub}
        </div>
      )}
    </Card>
  );
}

function TipIcon({ tone }) {
  if (tone === 'good') return <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />;
  if (tone === 'warning') return <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />;
  return <Info className="mt-0.5 h-4 w-4 shrink-0 text-indigo-500" />;
}

function ChartTooltip({ active, payload, label, ct, format }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border px-3 py-2 text-xs shadow-lg" style={{ background: ct.tooltipBg, borderColor: ct.tooltipBorder, color: ct.text }}>
      <div className="mb-1 font-semibold">{label}</div>
      {payload
        .filter((p) => p.value != null)
        .map((p) => (
          <div key={p.dataKey} className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-sm" style={{ background: p.color }} />
            <span className="flex-1">{p.name}</span>
            <span className="font-medium tabular-nums">{format(p.value)}</span>
          </div>
        ))}
    </div>
  );
}

// Téléphone : axes des mois raccourcis (« juil. » au lieu de « juil. 26 »).
const isPhone = () => typeof window !== 'undefined' && window.matchMedia?.('(max-width: 639px)').matches;
const shortMonth = (v) => (isPhone() ? String(v).split(' ')[0] : v);

const pctAccuracy = (a) => (a == null ? '—' : `${a >= 1 ? '+' : '−'}${Math.round(Math.abs(a - 1) * 100)} %`);

/** Calendrier du mois : intensité du temps investi par jour (une seule teinte, clair → foncé). */
function MonthHeatmap({ m }) {
  const T = todayISO();
  const offset = (parseISO(m.first).getDay() + 6) % 7;
  const max = Math.max(0, ...Object.values(m.byDay));
  const level = (min) => (!min ? 0 : min >= max * 0.75 ? 4 : min >= max * 0.5 ? 3 : min >= max * 0.25 ? 2 : 1);
  const cls = ['bg-zinc-100 dark:bg-zinc-800', 'bg-indigo-100 dark:bg-indigo-950', 'bg-indigo-300 dark:bg-indigo-800', 'bg-indigo-500 dark:bg-indigo-600', 'bg-indigo-700 dark:bg-indigo-400'];
  const cells = [...Array(offset).fill(null), ...Array.from({ length: m.days }, (_, i) => addDays(m.first, i))];
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-zinc-400">
        {WEEKDAYS.map((d) => (
          <span key={d}>{d}</span>
        ))}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((d, i) =>
          d ? (
            <div
              key={d}
              title={`${fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' })} : ${m.byDay[d] ? fmtMinutes(m.byDay[d]) : d > T ? 'à venir' : 'aucun temps'}`}
              className={cx(
                'flex aspect-square items-center justify-center rounded-md text-[10px] tabular-nums',
                d > T ? 'bg-transparent text-zinc-300 ring-1 ring-inset ring-zinc-100 dark:text-zinc-700 dark:ring-zinc-800' : cls[level(m.byDay[d])],
                level(m.byDay[d]) >= 3 ? 'text-white dark:text-zinc-950' : 'text-zinc-500',
                d === T && 'ring-2 ring-indigo-400'
              )}
            >
              {Number(d.slice(8))}
            </div>
          ) : (
            <span key={`e${i}`} />
          )
        )}
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-[10px] text-zinc-400">
        Moins
        {cls.map((c) => (
          <span key={c} className={cx('h-2.5 w-2.5 rounded-sm', c)} />
        ))}
        Plus
      </div>
    </div>
  );
}

/** Bilan du dernier Ramadan (en cours ou passé depuis moins d'un an), comparé au mois qui le précède. */
function RamadanStats({ state, idx, T }) {
  const period = ramadanPeriods(state.settings, T)
    .filter((p) => p.from <= T && p.to >= addDays(T, -365))
    .pop();
  const rep = useMemo(() => (period ? ramadanReport(state, idx, period, T) : null), [state, idx, period?.from, period?.to, T]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!rep) return null;
  const { cur, before } = rep;
  if (!cur.total && !cur.tasksDone && cur.habitRate == null && !before.total && !before.tasksDone) return null; // aucune donnée
  const ongoing = T <= period.to;
  const cmp = (a, b, fmt) => (b == null ? null : `avant : ${fmt(b)}`);
  const tiles = [
    { label: 'Temps investi par jour', value: fmtMinutes(rep.perDay) || '0 min', sub: cmp(rep.perDay, rep.perDayBefore, (x) => fmtMinutes(x) || '0 min') },
    { label: 'Tâches terminées', value: cur.tasksDone, sub: cmp(cur.tasksDone, before.tasksDone, String) },
    { label: 'Réussite des événements', value: cur.habitRate == null ? '—' : `${cur.habitRate} %`, sub: before.habitRate == null ? null : `avant : ${before.habitRate} %` },
    { label: 'Jours actifs', value: `${cur.activeDays} / ${cur.elapsedDays}`, sub: `avant : ${before.activeDays} / ${before.days}` },
  ];
  return (
    <Card className="p-4">
      <SectionTitle icon={Moon}>
        Bilan du Ramadan {period.hy} · {fmtDate(period.from, { day: 'numeric', month: 'short' })} → {fmtDate(period.to, { day: 'numeric', month: 'short', year: 'numeric' })}
        {ongoing && ' (en cours)'}
      </SectionTitle>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className="rounded-lg bg-zinc-50 p-3 dark:bg-zinc-800/60">
            <div className="text-xs text-zinc-500">{t.label}</div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{t.value}</div>
            {t.sub && <div className="text-[11px] text-zinc-500">{t.sub}</div>}
          </div>
        ))}
      </div>
      {rep.insights.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-zinc-600 dark:text-zinc-300">
          {rep.insights.map((x) => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[11px] text-zinc-400">Comparaison avec la même durée juste avant le Ramadan. Dates : réglage Ramadan de la page Solde-time.</p>
    </Card>
  );
}

export default function Stats() {
  const { state, idx } = useStore();
  const { openModal } = useUI();
  const T = todayISO();
  const current = monthOf(T);
  const [ym, setYm] = useState(current);
  const [tableA, setTableA] = useState(false);
  const [tableB, setTableB] = useState(false);
  const ct = chartTheme(state.theme);

  const m = useMemo(() => monthStats(state, idx, ym, T), [state, idx, ym, T]);
  const prev = useMemo(() => monthStats(state, idx, addMonths(ym, -1), T), [state, idx, ym, T]);
  const trend = useMemo(() => monthTrend(state, idx, ym, 6, T), [state, idx, ym, T]);
  const tips = monthInsights(m, prev, state, idx);
  const cstats = useMemo(() => commitmentTimeStats(state, ...monthRange(ym)), [state, ym]);
  const ccap = useMemo(() => commitmentCapacity(state, ...monthRange(ym)), [state.commitments, state.settings, ym]); // eslint-disable-line react-hooks/exhaustive-deps
  // Toutes les activités sauf le sommeil : part de leur temps occupée par des tâches (prévu) et réellement chronométrée.
  const commitRows = (state.commitments || [])
    .filter((c) => c.type !== 'sleep' && (ccap[c.id] || cstats[c.id]))
    .map((c) => ({ c, capacity: ccap[c.id] || 0, planned: 0, real: 0, tasks: 0, done: 0, ...cstats[c.id] }));
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const [tableC, setTableC] = useState(false);
  const weekly = useMemo(() => commitmentWeeklyReal(state, 8, T), [state, T]);
  // Couleur selon l'ordre de l'activité dans la liste (jamais selon son rang dans le graphique).
  const commitColor = Object.fromEntries((state.commitments || []).map((c, i) => [c.id, i < 7 ? seriesColor(i, state.theme) : OTHER_COLOR[state.theme === 'dark' ? 'dark' : 'light']]));
  const commitSeries = (state.commitments || []).map((c) => ({ id: c.id, name: c.title, fill: commitColor[c.id] })).filter((x) => weekly.ids.includes(x.id));

  // Séries du graphique : objectifs ayant du temps sur la période, dans l'ordre des objectifs (couleur stable).
  const trendGoals = state.goals.filter((g) => trend.some((r) => r[g.id]));
  const hasOther = trend.some((r) => r._other);
  const goalRows = [
    ...state.goals.filter((g) => m.byGoal[g.id] || m.doneByGoal[g.id]).map((g) => ({ id: g.id, title: g.title, color: goalColor(state.goals, g.id, state.theme), min: m.byGoal[g.id] || 0, done: m.doneByGoal[g.id] || 0 })),
    ...(m.byGoal._other ? [{ id: '_other', title: 'Sans objectif', color: OTHER_COLOR[state.theme === 'dark' ? 'dark' : 'light'], min: m.byGoal._other, done: 0 }] : []),
  ].sort((a, b) => b.min - a.min);

  return (
    <div className="space-y-4 sm:space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-sm:hidden">
          <h1 className="text-2xl font-bold tracking-tight">Statistiques</h1>
          <p className="mt-1 text-sm text-zinc-500">Bilan du mois et tendance sur 6 mois.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1 max-sm:w-full max-sm:gap-2">
          <Button size="sm" className="max-sm:order-2 max-sm:flex-1 max-sm:justify-center" onClick={() => openModal('report', { ym })} title="Aperçu et export PDF des bilans mensuel et annuel">
            <FileDown className="h-3.5 w-3.5" /> Bilans PDF
          </Button>
          <Button size="sm" className="mr-2 max-sm:order-3 max-sm:mr-0 max-sm:flex-1 max-sm:justify-center" onClick={() => openModal('estimate')} title="Ajuster les estimations selon le temps réellement passé">
            <Gauge className="h-3.5 w-3.5" /> Ajuster<span className="max-sm:hidden"> les estimations</span>
          </Button>
          <div className="flex items-center gap-1 max-sm:order-1 max-sm:w-full max-sm:justify-between max-sm:rounded-xl max-sm:border max-sm:border-zinc-200 max-sm:bg-white max-sm:px-1 max-sm:py-0.5 max-sm:dark:border-zinc-800 max-sm:dark:bg-zinc-900">
            <IconButton title="Mois précédent" onClick={() => setYm((x) => addMonths(x, -1))}>
              <ChevronLeft />
            </IconButton>
            <span className="stats-month w-36 text-center text-sm font-semibold capitalize">{monthLabel(ym)}</span>
            <IconButton title="Mois suivant" disabled={ym >= current} onClick={() => setYm((x) => addMonths(x, 1))}>
              <ChevronRight />
            </IconButton>
          </div>
        </div>
      </div>

      {/* Temps investi, tâches terminées, écart aux estimations et jours actifs : affichés dans Solde-time. */}
      <Kpi icon={Repeat} label="Événements" value={m.habitRate == null ? '—' : `${m.habitRate} %`} sub={m.habits.length ? `${m.habits.length} événement${m.habits.length > 1 ? 's' : ''} suivi${m.habits.length > 1 ? 's' : ''}` : 'aucun événement'} />

      {tips.length > 0 && (
        <Card className="p-4">
          <SectionTitle icon={Lightbulb}>Constats du mois</SectionTitle>
          <ul className="space-y-2 text-sm">
            {tips.map((t, i) => (
              <li key={i} className="flex gap-2">
                <TipIcon tone={t.tone} />
                <span className="flex-1">{t.text}</span>
                {t.action === 'estimate' && (
                  <Button size="sm" variant="ghost" className="-my-1 shrink-0" onClick={() => openModal('estimate')}>
                    Ajuster
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <RamadanStats state={state} idx={idx} T={T} />

      <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
        <Card className="p-4 xl:col-span-2">
          <SectionTitle
            icon={BarChart3}
            action={
              <IconButton title={tableA ? 'Afficher le graphique' : 'Afficher le tableau'} onClick={() => setTableA((v) => !v)}>
                {tableA ? <BarChart3 /> : <Table2 />}
              </IconButton>
            }
          >
            Temps investi par objectif · 6 mois
          </SectionTitle>
          {tableA ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-zinc-500">
                    <th className="py-1 pr-2 font-medium">Objectif</th>
                    {trend.map((r) => (
                      <th key={r.ym} className="px-1 py-1 text-right font-medium">
                        {r.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {[...trendGoals.map((g) => [g.id, g.title]), ...(hasOther ? [['_other', 'Sans objectif']] : [])].map(([id, title]) => (
                    <tr key={id} className="border-t border-zinc-100 dark:border-zinc-800">
                      <td className="max-w-40 truncate py-1 pr-2">{title}</td>
                      {trend.map((r) => (
                        <td key={r.ym} className="px-1 py-1 text-right">
                          {r[id] ? `${r[id].toLocaleString('fr-FR')} h` : '—'}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr className="border-t border-zinc-200 font-semibold dark:border-zinc-700">
                    <td className="py-1 pr-2">Total</td>
                    {trend.map((r) => (
                      <td key={r.ym} className="px-1 py-1 text-right">
                        {fmtMinutes(r.total) || '—'}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
          ) : trend.some((r) => r.total) ? (
            <div className="h-56 sm:h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={trend} margin={{ left: -18, right: 4, top: 4, bottom: 0 }} barCategoryGap="30%">
                  <CartesianGrid vertical={false} stroke={ct.grid} />
                  <XAxis dataKey="label" tickFormatter={shortMonth} tick={{ fill: ct.axis, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: ct.axis, fontSize: 11 }} axisLine={false} tickLine={false} unit="h" allowDecimals={false} />
                  <Tooltip cursor={{ fill: ct.cursor }} content={<ChartTooltip ct={ct} format={(v) => fmtMinutes(Math.round(v * 60))} />} />
                  <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: isPhone() ? 10 : 11, color: ct.text }} formatter={(v) => <span style={{ color: ct.text }}>{v}</span>} />
                  {[...trendGoals.map((g) => ({ id: g.id, name: g.title, fill: goalColor(state.goals, g.id, state.theme) })), ...(hasOther ? [{ id: '_other', name: 'Sans objectif', fill: OTHER_COLOR[state.theme === 'dark' ? 'dark' : 'light'] }] : [])].map((sr, i, arr) => (
                    <Bar key={sr.id} dataKey={sr.id} name={sr.name} stackId="m" fill={sr.fill} stroke={ct.tooltipBg} strokeWidth={2} radius={i === arr.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={36} isAnimationActive={false} />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-12 text-center text-sm text-zinc-400">Aucun temps enregistré sur ces 6 mois : lancez le chronomètre ou saisissez du temps sur vos tâches.</p>
          )}
        </Card>

        <Card className="p-4">
          <SectionTitle icon={CalendarDays}>Calendrier du mois</SectionTitle>
          <MonthHeatmap m={m} />
        </Card>
      </div>

      <div className="grid gap-4 sm:gap-6 xl:grid-cols-3">
        <Card className="p-4 xl:col-span-2">
          <SectionTitle
            icon={TrendingUp}
            action={
              <IconButton title={tableB ? 'Afficher le graphique' : 'Afficher le tableau'} onClick={() => setTableB((v) => !v)}>
                {tableB ? <BarChart3 /> : <Table2 />}
              </IconButton>
            }
          >
            Réalisation et événements · 6 mois
          </SectionTitle>
          {tableB ? (
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-zinc-500">
                  <th className="py-1 font-medium">Mois</th>
                  <th className="py-1 text-right font-medium">Tâches prévues terminées</th>
                  <th className="py-1 text-right font-medium">Réussite des événements</th>
                  <th className="py-1 text-right font-medium">Écart aux estimations</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {trend.map((r) => (
                  <tr key={r.ym} className="border-t border-zinc-100 dark:border-zinc-800">
                    <td className="py-1 capitalize">{monthLabel(r.ym)}</td>
                    <td className="py-1 text-right">{r.completion == null ? '—' : `${r.completion} %`}</td>
                    <td className="py-1 text-right">{r.habitRate == null ? '—' : `${r.habitRate} %`}</td>
                    <td className="py-1 text-right">{pctAccuracy(r.accuracy)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trend} margin={{ left: -18, right: 12, top: 8, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke={ct.grid} />
                  <XAxis dataKey="label" tickFormatter={shortMonth} tick={{ fill: ct.axis, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={{ fill: ct.axis, fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                  <ReferenceLine y={100} stroke={ct.axis} strokeDasharray="3 3" />
                  <Tooltip content={<ChartTooltip ct={ct} format={(v) => `${v} %`} />} />
                  <Legend iconType="plainline" iconSize={12} wrapperStyle={{ fontSize: isPhone() ? 10 : 11, color: ct.text }} formatter={(v) => <span style={{ color: ct.text }}>{v}</span>} />
                  <Line type="monotone" dataKey="completion" name="Tâches prévues terminées" stroke={seriesColor(0, state.theme)} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, fill: ct.tooltipBg }} activeDot={{ r: 5 }} connectNulls isAnimationActive={false} />
                  <Line type="monotone" dataKey="habitRate" name="Réussite des événements" stroke={seriesColor(1, state.theme)} strokeWidth={2} strokeDasharray="5 3" dot={{ r: 4, strokeWidth: 2, fill: ct.tooltipBg }} activeDot={{ r: 5 }} connectNulls isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
          <p className="mt-2 text-[11px] text-zinc-400">Mois en cours : seules les tâches déjà échues sont comptées.</p>
        </Card>

        <Card className="p-4">
          <SectionTitle icon={Target}>Par objectif · {monthLabel(ym)}</SectionTitle>
          {goalRows.length ? (
            <ul className="space-y-3 text-sm">
              {goalRows.map((g) => (
                <li key={g.id}>
                  <div className="flex items-center gap-2">
                    <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: g.color }} />
                    <span className="min-w-0 flex-1 truncate">{g.title}</span>
                    <span className="shrink-0 text-xs tabular-nums text-zinc-500">
                      {fmtMinutes(g.min) || '0 min'} · {g.done} terminée{g.done > 1 ? 's' : ''}
                    </span>
                  </div>
                  <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-200/70 dark:bg-zinc-800" title={`${m.total ? Math.round((g.min / m.total) * 100) : 0} % du temps du mois`}>
                    <div className="h-full rounded-full" style={{ width: `${m.total ? (g.min / m.total) * 100 : 0}%`, background: g.color }} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-zinc-500">Aucune activité ce mois-ci.</p>
          )}
        </Card>
      </div>

      {(commitRows.length > 0 || commitSeries.length > 0) && (
        <section className="space-y-3">
          <SectionTitle icon={Lock}>Temps passé pendant les activités obligatoires · {monthLabel(ym)}</SectionTitle>
          {commitSeries.length > 0 && (
            <Card className="p-4">
              <SectionTitle
                icon={BarChart3}
                action={
                  <IconButton title={tableC ? 'Afficher le graphique' : 'Afficher le tableau'} onClick={() => setTableC((v) => !v)}>
                    {tableC ? <BarChart3 /> : <Table2 />}
                  </IconButton>
                }
              >
                Semaine par semaine · 8 semaines (chronomètre)
              </SectionTitle>
              {tableC ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-zinc-500">
                        <th className="py-1 pr-2 font-medium">Activité</th>
                        {weekly.rows.map((r) => (
                          <th key={r.wk} className="px-1 py-1 text-right font-medium">{r.label}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="tabular-nums">
                      {commitSeries.map((sr) => (
                        <tr key={sr.id} className="border-t border-zinc-100 dark:border-zinc-800">
                          <td className="max-w-40 truncate py-1 pr-2">{sr.name}</td>
                          {weekly.rows.map((r) => (
                            <td key={r.wk} className="px-1 py-1 text-right">{r[sr.id] ? fmtMinutes(Math.round(r[sr.id] * 60)) : '—'}</td>
                          ))}
                        </tr>
                      ))}
                      <tr className="border-t border-zinc-200 font-semibold dark:border-zinc-700">
                        <td className="py-1 pr-2">Total</td>
                        {weekly.rows.map((r) => (
                          <td key={r.wk} className="px-1 py-1 text-right">{fmtMinutes(r.total) || '—'}</td>
                        ))}
                      </tr>
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="h-56">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={weekly.rows} margin={{ left: -18, right: 4, top: 4, bottom: 0 }} barCategoryGap="30%">
                      <CartesianGrid vertical={false} stroke={ct.grid} />
                      <XAxis dataKey="label" tick={{ fill: ct.axis, fontSize: 11 }} axisLine={false} tickLine={false} />
                      <YAxis tick={{ fill: ct.axis, fontSize: 11 }} axisLine={false} tickLine={false} unit="h" allowDecimals={false} />
                      <Tooltip cursor={{ fill: ct.cursor }} content={<ChartTooltip ct={ct} format={(v) => fmtMinutes(Math.round(v * 60))} />} />
                      {commitSeries.length > 1 && (
                        <Legend iconType="square" iconSize={8} wrapperStyle={{ fontSize: isPhone() ? 10 : 11, color: ct.text }} formatter={(v) => <span style={{ color: ct.text }}>{v}</span>} />
                      )}
                      {commitSeries.map((sr, i, arr) => (
                        <Bar key={sr.id} dataKey={sr.id} name={sr.name} stackId="c" fill={sr.fill} stroke={ct.tooltipBg} strokeWidth={2} radius={i === arr.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={36} isAnimationActive={false} />
                      ))}
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </Card>
          )}
          {commitRows.length > 0 && (
          <Card className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {commitRows.map(({ c, capacity, planned, real, tasks, done }) => (
              <div key={c.id} className="px-4 py-3 text-sm">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: commitColor[c.id] }} />
                  <span className="min-w-0 flex-1 truncate font-medium">{c.title}</span>
                  <span className="text-xs tabular-nums text-zinc-500">
                    {fmtMinutes(capacity) || '0 min'} dans le mois · {done}/{tasks} tâche{tasks > 1 ? 's' : ''} terminée{tasks > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-[4.5rem_1fr_3rem] items-center gap-x-2 gap-y-1.5 pl-5 text-xs">
                  <span className="text-zinc-500">Prévu</span>
                  <ProgressBar value={pct(planned, capacity)} size="sm" barClass="bg-zinc-400 dark:bg-zinc-500" />
                  <span className="text-right font-semibold tabular-nums" title={`${fmtMinutes(planned) || '0 min'} de tâches prévues`}>{pct(planned, capacity)} %</span>
                  <span className="text-zinc-500">Réel</span>
                  <ProgressBar value={pct(real, capacity)} size="sm" barClass="bg-indigo-500" />
                  <span className="text-right font-semibold tabular-nums" title={`${fmtMinutes(real) || '0 min'} chronométrées`}>{pct(real, capacity)} %</span>
                </div>
                <p className="mt-1 pl-5 text-[11px] tabular-nums text-zinc-400">
                  {fmtMinutes(planned) || '0 min'} de tâches prévues · {fmtMinutes(real) || '0 min'} chronométrées
                </p>
              </div>
            ))}
          </Card>
          )}
          <p className="text-[11px] text-zinc-400">Part du temps de chaque activité (sommeil exclu) occupée par des tâches « à faire pendant » : prévue (estimations) et réelle (chronomètre).</p>
        </section>
      )}

      {m.habits.length > 0 && (
        <section>
          <SectionTitle icon={Repeat}>Événements · {monthLabel(ym)}</SectionTitle>
          <Card className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {m.habits.map((x) => (
              <div key={x.habit.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0 basis-full truncate font-medium sm:basis-0 sm:flex-1">{x.habit.title}</span>
                <span className="text-xs tabular-nums text-zinc-500">
                  {x.hit} / {x.target || '—'} · {fmtMinutes(x.minutes) || '0 min'}
                </span>
                {x.best > 1 && (
                  <span className="flex items-center gap-0.5 text-xs font-semibold tabular-nums text-amber-600 dark:text-amber-400" title="Meilleure série du mois">
                    <Flame className="h-3.5 w-3.5" />
                    {x.best}
                  </span>
                )}
                <div className="min-w-16 flex-1 sm:w-28 sm:flex-none">
                  <ProgressBar value={x.rate ?? 0} size="sm" barClass={x.rate == null ? 'bg-zinc-300' : x.rate >= 80 ? 'bg-emerald-500' : x.rate >= 50 ? 'bg-amber-500' : 'bg-red-500'} />
                </div>
                <span className="w-10 text-right text-xs font-semibold tabular-nums">{x.rate == null ? '—' : `${x.rate} %`}</span>
              </div>
            ))}
          </Card>
        </section>
      )}
    </div>
  );
}
