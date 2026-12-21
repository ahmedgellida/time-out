import { useMemo, useState } from 'react';
import { CalendarDays, CheckCircle2, ChevronDown, Clock, Gauge, TrendingDown, TrendingUp } from 'lucide-react';
import { useStore } from '../store/store';
import { fmtMinutes, todayISO } from '../lib/dates';
import { addMonths, monthLabel, monthOf, monthStats } from '../lib/stats';
import { monthKpiDetails } from '../lib/shareDetails';
import { cx } from './ui';
import TileDetail from './TileDetail';

/** Case cliquable : ouvre le récapitulatif de ce qu'elle compte. */
function Kpi({ icon: Icon, label, value, sub, trend, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={active}
      className={cx(
        'rounded-xl border border-zinc-200 bg-white p-3 text-left shadow-sm transition hover:bg-zinc-50 active:scale-[0.98] sm:p-4 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:bg-zinc-800/70',
        active && 'ring-2 ring-indigo-500 dark:ring-indigo-400'
      )}
    >
      <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
          <Icon className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">{label}</span>
        <ChevronDown className={cx('h-3.5 w-3.5 shrink-0 transition-transform', active && 'rotate-180')} />
      </div>
      <div className="mt-2 font-display text-xl font-bold sm:mt-3 sm:text-2xl tabular-nums tracking-tight">{value}</div>
      {sub && (
        <div className="mt-1 flex items-center gap-1 text-xs text-zinc-500">
          {trend === 'up' && <TrendingUp className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />}
          {trend === 'down' && <TrendingDown className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />}
          {sub}
        </div>
      )}
    </button>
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
  const [open, setOpen] = useState(null);
  const details = useMemo(() => (open ? monthKpiDetails(state, idx, m) : null), [open, state, idx, m]);
  const tile = (key, label) => ({ label, active: open === key, onClick: () => setOpen(open === key ? null : key) });
  const LABELS = { invested: 'Temps investi', done: 'Tâches terminées', accuracy: 'Écart aux estimations', active: 'Jours actifs' };
  return (
    <div className={className}>
      <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">Ce mois-ci · <span className="capitalize">{monthLabel(ym)}</span></div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          icon={Clock}
          {...tile('invested', LABELS.invested)}
          value={fmtMinutes(m.total) || '0 min'}
          sub={delta == null ? 'pas de mois précédent' : `${delta > 0 ? '+' : ''}${delta} % vs ${monthLabel(addMonths(ym, -1), true)}`}
          trend={delta == null || delta === 0 ? null : delta > 0 ? 'up' : 'down'}
        />
        <Kpi icon={CheckCircle2} {...tile('done', LABELS.done)} value={m.tasksDone} sub={m.completion == null ? 'aucune tâche prévue' : `${m.completion} % des tâches prévues`} />
        <Kpi icon={Gauge} {...tile('accuracy', LABELS.accuracy)} value={pctAccuracy(m.accuracy)} sub={m.accuracy == null ? 'pas encore de données' : m.accuracy >= 1 ? 'plus long que prévu' : 'plus court que prévu'} />
        <Kpi icon={CalendarDays} {...tile('active', LABELS.active)} value={`${m.activeDays} / ${m.elapsedDays}`} sub={m.elapsedDays ? `${Math.round((m.activeDays / m.elapsedDays) * 100)} % des jours` : null} />
      </div>
      {open && <TileDetail title={LABELS[open]} detail={details?.[open]} onClose={() => setOpen(null)} />}
    </div>
  );
}
