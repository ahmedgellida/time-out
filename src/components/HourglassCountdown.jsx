import { useEffect, useMemo, useState } from 'react';
import { taskSpan } from '../lib/ics';
import { fmtDate, parseISO, todayISO, weekDays } from '../lib/dates';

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
function fmtCountdown(sec) {
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return `${d ? `${d} j ` : ''}${pad(h)}:${pad(m)}:${pad(s)}`;
}

/**
 * Sablier qui se vide jusqu'à la fin de la dernière tâche planifiée, avec compte à rebours à la seconde.
 * Le sablier est plein le jour de création de la tâche (à défaut, le lundi de la semaine) et vide à sa fin.
 */
export default function HourglassCountdown({ tasks }) {
  const last = useMemo(() => lastPlannedTask(tasks), [tasks]);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  if (!last) {
    return (
      <div className="flex items-center gap-2 text-right text-[11px] text-zinc-500" title="Aucune tâche planifiée avec une date et une heure">
        <Glass frac={0} running={false} />
        <span>aucune tâche
          <br />planifiée</span>
      </div>
    );
  }

  const end = last.end.getTime();
  const created = last.task.createdAt ? parseISO(last.task.createdAt).getTime() : NaN;
  const start = Number.isFinite(created) && created < Math.min(now, end) ? created : parseISO(weekDays(todayISO())[0]).getTime();
  const remainingSec = Math.max(0, Math.ceil((end - now) / 1000));
  const frac = end <= start ? 0 : Math.min(1, Math.max(0, (end - now) / (end - start)));
  const endLabel = `${fmtDate(last.task.date, { weekday: 'short', day: 'numeric', month: 'short' })} à ${pad(last.end.getHours())}:${pad(last.end.getMinutes())}`;

  return (
    <div
      className="hourglass-countdown flex shrink-0 items-center gap-2"
      title={`Jusqu'à la fin de la dernière tâche planifiée : « ${last.task.title} », ${endLabel}`}
      role="timer"
      aria-label={`${remainingSec} secondes restantes jusqu'à la fin de « ${last.task.title} »`}
    >
      <div className="text-right leading-tight">
        <div className="font-mono text-sm font-semibold tabular-nums">{fmtCountdown(remainingSec)}</div>
        <div className="text-[10px] tabular-nums text-zinc-500">{remainingSec.toLocaleString('fr-FR')} s</div>
        <div className="max-w-[9rem] truncate text-[10px] text-zinc-500">fin {endLabel}</div>
      </div>
      <Glass frac={frac} running={remainingSec > 0} />
    </div>
  );
}

/** Dessin du sablier : frac = part du sable encore en haut (1 plein → 0 vide). */
function Glass({ frac, running }) {
  const H = 22; // hauteur d'une ampoule
  const top = H * frac;
  const bottom = H * (1 - frac);
  return (
    <svg viewBox="0 0 40 60" className="h-12 w-8 shrink-0" aria-hidden="true">
      <defs>
        <clipPath id="hg-top">
          <path d="M9 6 H31 C31 18 22 24 21 30 H19 C18 24 9 18 9 6 Z" />
        </clipPath>
        <clipPath id="hg-bottom">
          <path d="M19 30 H21 C22 36 31 42 31 54 H9 C9 42 18 36 19 30 Z" />
        </clipPath>
      </defs>
      <rect x="9" y={30 - top} width="22" height={top} className="fill-amber-400 dark:fill-amber-300" clipPath="url(#hg-top)" />
      <rect x="9" y={54 - bottom} width="22" height={bottom} className="fill-amber-400 dark:fill-amber-300" clipPath="url(#hg-bottom)" />
      {running && frac > 0 && (
        <line x1="20" y1="30" x2="20" y2={54 - bottom} strokeWidth="1.2" strokeDasharray="2 2" className="stroke-amber-400 dark:stroke-amber-300">
          <animate attributeName="stroke-dashoffset" from="4" to="0" dur="0.4s" repeatCount="indefinite" />
        </line>
      )}
      <path d="M9 6 H31 C31 18 22 24 21 30 C22 36 31 42 31 54 H9 C9 42 18 36 19 30 C18 24 9 18 9 6 Z" fill="none" strokeWidth="1.5" className="stroke-zinc-400 dark:stroke-zinc-500" />
      <rect x="5" y="2" width="30" height="4" rx="1.5" className="fill-indigo-600 dark:fill-indigo-400" />
      <rect x="5" y="54" width="30" height="4" rx="1.5" className="fill-indigo-600 dark:fill-indigo-400" />
    </svg>
  );
}
