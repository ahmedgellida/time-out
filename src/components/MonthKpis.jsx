import { useMemo } from 'react';
import { CalendarDays, CheckCircle2, Clock, Gauge, TrendingDown, TrendingUp } from 'lucide-react';
import { useStore } from '../store/store';
import { fmtMinutes, todayISO } from '../lib/dates';
import { addMonths, monthLabel, monthOf, monthStats } from '../lib/stats';
import { Card, cx } from './ui';

export function Kpi({ icon: Icon, label, value, sub, trend, wide }) {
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

const pctAccuracy = (a) => (a == null ? '—' : `${a >= 1 ? '+' : '−'}${Math.round(Math.abs(a - 1) * 100)} %`);

/** Indicateurs du mois en cours : temps investi, tâches terminées, écart aux estimations, jours actifs. */
export default function MonthKpis({ className }) {
  const { state, idx } = useStore();
  const T = todayISO();
  const ym = monthOf(T);
  const m = useMemo(() => monthStats(state, idx, ym, T), [state, idx, ym, T]);
  const prev = useMemo(() => monthStats(state, idx, addMonths(ym, -1), T), [state, idx, ym, T]);
  const delta = prev.total ? Math.round(((m.total - prev.total) / prev.total) * 100) : null;
  return (
    <div className={className}>
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Ce mois-ci · <span className="capitalize">{monthLabel(ym)}</span></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          icon={Clock}
          label="Temps investi"
          value={fmtMinutes(m.total) || '0 min'}
          sub={delta == null ? 'pas de mois précédent' : `${delta > 0 ? '+' : ''}${delta} % vs ${monthLabel(addMonths(ym, -1), true)}`}
          trend={delta == null || delta === 0 ? null : delta > 0 ? 'up' : 'down'}
        />
        <Kpi icon={CheckCircle2} label="Tâches terminées" value={m.tasksDone} sub={m.completion == null ? 'aucune tâche prévue' : `${m.completion} % des tâches prévues`} />
        <Kpi icon={Gauge} label="Écart aux estimations" value={pctAccuracy(m.accuracy)} sub={m.accuracy == null ? 'pas encore de données' : m.accuracy >= 1 ? 'plus long que prévu' : 'plus court que prévu'} />
        <Kpi icon={CalendarDays} label="Jours actifs" value={`${m.activeDays} / ${m.elapsedDays}`} sub={m.elapsedDays ? `${Math.round((m.activeDays / m.elapsedDays) * 100)} % des jours` : null} />
      </div>
    </div>
  );
}
