import { anchorOf } from '../lib/taskAnchor';
import { fmtHours } from '../lib/dates';
import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Card, cx } from './ui';
import TileDetail from './TileDetail';

/** Minutes des tâches datées entre from et to, hors reportées et hors tâches rattachées (déjà comptées) (#110). */
export function plannedTaskMinutes(tasks = [], from, to = from) {
  return tasks
    .filter((t) => t.date && t.date >= from && t.date <= to && t.status !== 'postponed' && !['commitment', 'habit'].includes(anchorOf(t)))
    .reduce((n, t) => n + (Number(t.estimatedMinutes) || 0), 0);
}

/**
 * Part du temps déjà planifiée (#110, #112, #113) : activités obligatoires et prières, événements, tâches prévues ;
 * le reste est non planifié. Deux pourcentages en clair, une barre et une case par couleur.
 * total : 10080 min pour une semaine, 1440 pour un jour.
 * details (facultatif) : { busy, events, tasks, free } → chaque case devient un bouton qui ouvre son récapitulatif.
 */
export default function PlannedShare({ busyMin = 0, habitMin = 0, taskMin = 0, total = 10080, title, className, details, aside }) {
  const [open, setOpen] = useState(null);
  const W = total;
  const busy = Math.min(busyMin, W);
  const events = Math.min(habitMin, W - busy);
  const tasks = Math.min(taskMin, W - busy - events);
  const planned = busy + events + tasks;
  const pct = (m) => Math.round((m / W) * 100);
  const plannedPct = pct(planned);
  const parts = [
    { key: 'busy', label: 'Activités obligatoires', min: busy, bar: 'bg-zinc-400 dark:bg-zinc-500', ring: 'stroke-zinc-400 dark:stroke-zinc-500' },
    { key: 'events', label: 'Événements', min: events, bar: 'bg-emerald-500 dark:bg-emerald-400', ring: 'stroke-emerald-500 dark:stroke-emerald-400' },
    { key: 'tasks', label: 'Tâches prévues', min: tasks, bar: 'bg-indigo-600 dark:bg-indigo-400', ring: 'stroke-indigo-600 dark:stroke-indigo-400' },
    { key: 'free', label: 'Non planifié', min: W - planned, bar: 'bg-zinc-200 dark:bg-zinc-700' },
  ];
  return (
    <Card className={cx('planned-share px-4 py-3', className)}>
      {aside ? (
        // Côte à côte : temps planifié de la semaine | bloc complémentaire (compte à rebours Out-Time).
        <div className="grid grid-cols-2 gap-3">
          <div className="min-w-0">
            <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">{title}</span>
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <ShareRing parts={parts} W={W} pct={plannedPct} label={parts.map((p) => `${p.label} ${pct(p.min)} %`).join(', ')} />
              <div className="min-w-0 text-xs text-zinc-500">
                <div>planifié</div>
                <div className="font-semibold text-zinc-700 dark:text-zinc-200">{fmtHours(planned)}</div>
                <div className="mt-1">non planifié</div>
                <div className="font-semibold text-zinc-700 dark:text-zinc-200">{fmtHours(W - planned)}</div>
              </div>
            </div>
          </div>
          <div className="min-w-0 border-l border-zinc-200 pl-3 dark:border-zinc-800">{aside}</div>
        </div>
      ) : (
        <>
          <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">{title}</span>
          <div className="mt-1.5 grid grid-cols-2 gap-3">
            <div>
              <div className="text-2xl font-semibold tabular-nums tracking-tight">{plannedPct} %</div>
              <div className="text-xs text-zinc-500">planifié · {fmtHours(planned)}</div>
            </div>
            <div>
              <div className="text-2xl font-semibold tabular-nums tracking-tight text-zinc-500 dark:text-zinc-400">{100 - plannedPct} %</div>
              <div className="text-xs text-zinc-500">non planifié · {fmtHours(W - planned)}</div>
            </div>
          </div>
        </>
      )}
      <div className={cx('mt-2.5 flex h-2.5 gap-0.5 overflow-hidden rounded-full', aside && 'hidden')} role="img" aria-label={parts.map((p) => `${p.label} ${pct(p.min)} %`).join(', ')}>
        {parts.filter((p) => p.min > 0).map((p) => (
          <span key={p.key} className={cx('h-full first:rounded-l-full last:rounded-r-full', p.bar)} style={{ width: `${(p.min / W) * 100}%` }} title={`${p.label} : ${fmtHours(p.min)} (${pct(p.min)} %)`} />
        ))}
      </div>
      <div className="share-tiles mt-3 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {parts.map((p) => {
          const Tag = details ? 'button' : 'div';
          const active = open === p.key;
          return (
            <Tag
              key={p.key}
              {...(details ? { type: 'button', onClick: () => setOpen(active ? null : p.key), 'aria-expanded': active } : {})}
              className={cx(
                'share-tile rounded-lg bg-zinc-50 px-3 py-2 text-left dark:bg-zinc-800/60',
                details && 'transition hover:bg-zinc-100 active:scale-[0.98] dark:hover:bg-zinc-800',
                active && 'ring-2 ring-indigo-500 dark:ring-indigo-400'
              )}
            >
              <div className="flex items-center gap-1.5 text-xs text-zinc-500">
                <span className={cx('h-2 w-2 shrink-0 rounded-full', p.bar)} />
                <span className="min-w-0 flex-1 truncate">{p.label}</span>
                {details && <ChevronDown className={cx('h-3.5 w-3.5 shrink-0 transition-transform', active && 'rotate-180')} />}
              </div>
              <div className="mt-0.5 flex items-baseline gap-1.5">
                <span className="text-lg font-semibold tabular-nums">{fmtHours(p.min)}</span>
                <span className="text-xs tabular-nums text-zinc-500">{pct(p.min)} %</span>
              </div>
            </Tag>
          );
        })}
      </div>
      {details && open && <TileDetail title={parts.find((p) => p.key === open).label} detail={details[open]} onClose={() => setOpen(null)} />}
    </Card>
  );
}

/** Cercle du temps planifié : un arc par catégorie (activités, événements, tâches), le reste en fond ; % planifié au centre. */
function ShareRing({ parts, W, pct, label }) {
  const R = 40;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <svg viewBox="0 0 100 100" className="h-20 w-20 shrink-0 -rotate-90 sm:h-24 sm:w-24" role="img" aria-label={label}>
      <circle cx="50" cy="50" r={R} fill="none" strokeWidth="12" className="stroke-zinc-200 dark:stroke-zinc-700" />
      {parts
        .filter((p) => p.ring && p.min > 0)
        .map((p) => {
          const len = (p.min / W) * C;
          const arc = <circle key={p.key} cx="50" cy="50" r={R} fill="none" strokeWidth="12" className={p.ring} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} />;
          offset += len;
          return arc;
        })}
      <text x="50" y="50" transform="rotate(90 50 50)" textAnchor="middle" dominantBaseline="central" className="fill-zinc-900 text-[20px] font-bold dark:fill-zinc-100">
        {pct} %
      </text>
    </svg>
  );
}

/**
 * Petit anneau de répartition du jour (barre d'outils du calendrier) : un toucher affiche le détail
 * (activités obligatoires, événements, tâches prévues, non planifié).
 */
export function PlannedRing({ busyMin = 0, habitMin = 0, taskMin = 0, total = 1440, title = 'Temps planifié' }) {
  const [open, setOpen] = useState(false);
  const W = total;
  const busy = Math.min(busyMin, W);
  const events = Math.min(habitMin, W - busy);
  const tasks = Math.min(taskMin, W - busy - events);
  const planned = busy + events + tasks;
  const pct = (m) => Math.round((m / W) * 100);
  const parts = [
    { key: 'busy', label: 'Activités obligatoires', min: busy, bar: 'bg-zinc-400 dark:bg-zinc-500', ring: 'stroke-zinc-400 dark:stroke-zinc-500' },
    { key: 'events', label: 'Événements', min: events, bar: 'bg-emerald-500 dark:bg-emerald-400', ring: 'stroke-emerald-500 dark:stroke-emerald-400' },
    { key: 'tasks', label: 'Tâches prévues', min: tasks, bar: 'bg-indigo-600 dark:bg-indigo-400', ring: 'stroke-indigo-600 dark:stroke-indigo-400' },
    { key: 'free', label: 'Non planifié', min: W - planned, bar: 'bg-zinc-200 dark:bg-zinc-700' },
  ];
  const label = `${title} : ${pct(planned)} %. ${parts.map((p) => `${p.label} ${fmtHours(p.min)}`).join(', ')}`;
  const R = 40;
  const C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="planned-ring relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={label} title={label} className="flex h-11 w-11 items-center justify-center rounded-full">
        <svg viewBox="0 0 100 100" className="h-10 w-10 -rotate-90" aria-hidden="true">
          <circle cx="50" cy="50" r={R} fill="none" strokeWidth="14" className="stroke-zinc-200 dark:stroke-zinc-700" />
          {parts
            .filter((p) => p.ring && p.min > 0)
            .map((p) => {
              const len = (p.min / W) * C;
              const arc = <circle key={p.key} cx="50" cy="50" r={R} fill="none" strokeWidth="14" className={p.ring} strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-offset} />;
              offset += len;
              return arc;
            })}
          <text x="50" y="50" transform="rotate(90 50 50)" textAnchor="middle" dominantBaseline="central" className="fill-zinc-900 text-[26px] font-bold dark:fill-zinc-100">
            {pct(planned)}
          </text>
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 top-12 z-20 w-60 rounded-2xl border border-zinc-200 bg-white p-3 text-left shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
          <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">{title} · {pct(planned)} %</div>
          <ul className="space-y-1.5">
            {parts.map((p) => (
              <li key={p.key} className="flex items-center gap-2 text-sm">
                <span className={cx('h-2.5 w-2.5 shrink-0 rounded-full', p.bar)} />
                <span className="min-w-0 flex-1 truncate">{p.label}</span>
                <span className="tabular-nums font-semibold">{fmtHours(p.min)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
