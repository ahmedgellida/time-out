import { Fragment, useEffect, useMemo, useState } from 'react';
import { taskSpan } from '../lib/ics';
import { fmtDate } from '../lib/dates';
import { cx } from './ui';

/** Tâche planifiée (non terminée, avec date et heure) qui finit le plus tard, toutes dates confondues. */
export function lastPlannedTask(tasks = []) {
  let best = null;
  for (const t of tasks) {
    if (t.status === 'done' || t.status === 'postponed') continue;
    const span = taskSpan(t);
    if (span && (!best || span.end > best.end)) best = { task: t, ...span };
  }
  return best;
}

const pad = (n) => String(n).padStart(2, '0');
/** Ajoute n mois à une date (jour ramené à la fin du mois si besoin : 31 janv. + 1 mois → 28/29 févr.). */
function plusMonths(ms, n) {
  const d = new Date(ms);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  return d.getTime();
}

/** Temps restant découpé en mois (du calendrier), jours, heures, minutes et secondes. */
export function countdownParts(now, end) {
  if (end <= now) return [0, 0, 0, 0, 0];
  let months = 0;
  while (plusMonths(now, months + 12) <= end) months += 12;
  while (plusMonths(now, months + 1) <= end) months++;
  const sec = Math.floor((end - plusMonths(now, months)) / 1000);
  return [months, Math.floor(sec / 86400), Math.floor((sec % 86400) / 3600), Math.floor((sec % 3600) / 60), sec % 60];
}

const UNITS = ['mois', 'j', 'h', 'min', 's'];

/** Affichage « 00 : 00 : 00 : 00 : 00 » (mois : jours : heures : minutes : secondes), unité sous chaque nombre. */
function Digits({ values, dim }) {
  return (
    <div
      className={cx('mt-1.5 flex items-start font-mono font-bold tabular-nums', dim ? 'text-zinc-400' : 'text-emerald-600 dark:text-emerald-400')}
      aria-label={values ? values.map((v, i) => `${v} ${UNITS[i]}`).join(' ') : 'aucune tâche'}
    >
      {UNITS.map((u, i) => (
        <Fragment key={u}>
          {i > 0 && <span className="text-[15px] leading-6 opacity-60 sm:px-0.5 sm:text-xl sm:leading-7">:</span>}
          <span className="flex flex-col items-center">
            <span className="text-[15px] leading-6 sm:text-xl sm:leading-7">{values ? pad(values[i]) : '--'}</span>
            <span className="font-sans text-[9px] font-medium uppercase tracking-wide text-zinc-500">{u}</span>
          </span>
        </Fragment>
      ))}
    </div>
  );
}

/**
 * Compte à rebours « Out-Time » : temps restant, à la seconde, jusqu'à la fin de la dernière tâche planifiée
 * (toutes dates confondues, ou seulement le jour `date` si fourni).
 */
export default function TimeOutCountdown({ tasks, date, title = 'Out-Time' }) {
  const last = useMemo(() => lastPlannedTask(date ? (tasks || []).filter((t) => t.date === date) : tasks), [tasks, date]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const head = <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">{title}</span>;
  if (!last) {
    return (
      <div className="timeout-countdown">
        {head}
        <Digits dim />
        <div className="text-xs text-zinc-500">aucune tâche planifiée{date ? ' ce jour' : ''}</div>
      </div>
    );
  }
  const end = Math.ceil(last.end.getTime() / 1000) * 1000;
  const values = countdownParts(Math.floor(now / 1000) * 1000, end);
  const endLabel = `${fmtDate(last.task.date, { weekday: 'short', day: 'numeric', month: 'short' })} à ${pad(last.end.getHours())}:${pad(last.end.getMinutes())}`;
  return (
    <div className="timeout-countdown min-w-0" role="timer" title={`Jusqu'à la fin de la dernière tâche planifiée : « ${last.task.title} », ${endLabel}`}>
      {head}
      <Digits values={values} />
      <div className="mt-1 truncate text-xs text-zinc-500">fin {endLabel}</div>
    </div>
  );
}
