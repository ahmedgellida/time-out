import { useEffect, useMemo, useState } from 'react';
import { taskSpan } from '../lib/ics';
import { fmtDate } from '../lib/dates';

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

/** « 1 a 2 m 3 j 4 h 5 min 6 s » : années et mois du calendrier, puis jours, heures, minutes, secondes ; unités à 0 masquées. */
export function fmtCountdown(now, end) {
  if (end <= now) return '0 s';
  let months = 0;
  while (plusMonths(now, months + 12) <= end) months += 12;
  while (plusMonths(now, months + 1) <= end) months++;
  const sec = Math.floor((end - plusMonths(now, months)) / 1000);
  const parts = [
    [Math.floor(months / 12), 'a'],
    [months % 12, 'm'],
    [Math.floor(sec / 86400), 'j'],
    [Math.floor((sec % 86400) / 3600), 'h'],
    [Math.floor((sec % 3600) / 60), 'min'],
    [sec % 60, 's'],
  ].filter(([n]) => n > 0);
  return parts.length ? parts.map(([n, u]) => `${n} ${u}`).join(' ') : '0 s';
}

/** Compte à rebours « Time-Out » : temps restant, à la seconde, jusqu'à la fin de la dernière tâche planifiée. */
export default function TimeOutCountdown({ tasks }) {
  const last = useMemo(() => lastPlannedTask(tasks), [tasks]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const head = <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Time-Out</span>;
  if (!last) {
    return (
      <div className="timeout-countdown">
        {head}
        <div className="mt-1.5 font-mono text-xl font-semibold tabular-nums tracking-tight text-zinc-400 sm:text-2xl">--:--:--</div>
        <div className="text-xs text-zinc-500">aucune tâche planifiée</div>
      </div>
    );
  }
  const end = Math.ceil(last.end.getTime() / 1000) * 1000;
  const label = fmtCountdown(Math.floor(now / 1000) * 1000, end);
  const endLabel = `${fmtDate(last.task.date, { weekday: 'short', day: 'numeric', month: 'short' })} à ${pad(last.end.getHours())}:${pad(last.end.getMinutes())}`;
  return (
    <div className="timeout-countdown min-w-0" role="timer" title={`Jusqu'à la fin de la dernière tâche planifiée : « ${last.task.title} », ${endLabel}`}>
      {head}
      <div className="mt-1.5 text-xl font-semibold sm:text-2xl tabular-nums tracking-tight text-indigo-600 dark:text-indigo-400">{label}</div>
      <div className="truncate text-xs text-zinc-500">fin {endLabel}</div>
    </div>
  );
}
