import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, ChevronUp, Coffee, Pause, Play, Square, Timer, Watch, X } from 'lucide-react';
import { useStore } from '../store/store';
import { phaseMinutes, timerElapsed } from '../lib/calc';
import { fmtClock, fmtMinutes } from '../lib/dates';
import { Button, IconButton, ProgressBar, cx } from './ui';

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach((t) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = 880;
      o.connect(g);
      g.connect(ctx.destination);
      g.gain.setValueAtTime(0.0001, ctx.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + t + 0.2);
      o.start(ctx.currentTime + t);
      o.stop(ctx.currentTime + t + 0.22);
    });
  } catch {
    // Audio indisponible : on ignore silencieusement.
  }
}

/** Chronomètre flottant (mode libre ou Pomodoro) attaché à une tâche. */
export default function TimerWidget() {
  const { state, idx, actions } = useStore();
  const t = state.activeTimer;
  const [now, setNow] = useState(Date.now());
  const [collapsed, setCollapsed] = useState(false);
  const lastPhaseKey = useRef(null);
  // Hauteur du chronomètre publiée en variable CSS (--timer-h) : le bouton « + » se place au-dessus (#85).
  const ro = useRef(null);
  const boxRef = useCallback((node) => {
    ro.current?.disconnect();
    const root = document.documentElement;
    if (!node) return root.style.setProperty('--timer-h', '0px');
    const put = () => root.style.setProperty('--timer-h', `${Math.ceil(node.getBoundingClientRect().height)}px`);
    put();
    if (typeof ResizeObserver !== 'undefined') {
      ro.current = new ResizeObserver(put);
      ro.current.observe(node);
    }
  }, []);

  useEffect(() => {
    if (!t) return undefined;
    setNow(Date.now());
    const i = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(i);
  }, [t]);

  const task = t ? idx.taskById[t.taskId] : null;
  const elapsed = t ? timerElapsed(t, now) : 0;
  const isPomodoro = t?.mode === 'pomodoro';
  const phaseMs = isPomodoro ? phaseMinutes(t) * 60000 : 0;
  const display = isPomodoro ? phaseMs - elapsed : elapsed;

  // Fin de phase Pomodoro → enregistre le focus et enchaîne la pause (et inversement).
  useEffect(() => {
    if (!isPomodoro || !t.runningSince || elapsed < phaseMs) return;
    const key = `${t.phase}-${t.cycles}-${t.runningSince}`;
    if (lastPhaseKey.current === key) return;
    lastPhaseKey.current = key;
    beep();
    actions.completePhase();
  }, [elapsed, isPomodoro, phaseMs, t, actions]);

  useEffect(() => {
    if (!t || !task) {
      document.title = 'Out-Time — Objectifs & temps';
      return;
    }
    const label = isPomodoro ? (t.phase === 'focus' ? 'Focus' : 'Pause') : '⏱';
    document.title = `${fmtClock(display)} · ${label} · ${task.title}`;
  }, [t, task, display, isPomodoro]);

  if (!t || !task) return null;
  const goal = idx.goalById[task.goalId];
  const milestone = task.milestoneId ? idx.milestoneById[task.milestoneId] : null;
  const onBreak = isPomodoro && t.phase === 'break';
  const paused = !t.runningSince;
  const recorded = idx.actualByTask[task.id] || 0;

  return (
    <div ref={boxRef} className="fixed right-4 z-40 w-[calc(100%-2rem)] max-w-sm bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:bottom-[calc(1rem+env(safe-area-inset-bottom))]">
      <div
        className={cx(
          'overflow-hidden rounded-2xl border shadow-2xl backdrop-blur',
          onBreak
            ? 'border-emerald-200 bg-emerald-50/95 dark:border-emerald-500/30 dark:bg-emerald-950/90'
            : 'border-zinc-200 bg-white/95 dark:border-zinc-700 dark:bg-zinc-900/95'
        )}
      >
        <div className="flex items-center gap-2 px-4 pt-3">
          <span
            className={cx(
              'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold',
              onBreak
                ? 'bg-emerald-600 text-white'
                : isPomodoro
                  ? 'bg-rose-500 text-white'
                  : 'bg-indigo-600 text-white'
            )}
          >
            {onBreak ? <Coffee className="h-3 w-3" /> : isPomodoro ? <Timer className="h-3 w-3" /> : <Watch className="h-3 w-3" />}
            {onBreak ? 'Pause' : isPomodoro ? `Focus · cycle ${t.cycles + 1}` : 'Chronomètre'}
          </span>
          {paused && <span className="text-[11px] font-medium text-zinc-500">En pause</span>}
          <div className="ml-auto flex items-center">
            <IconButton title={collapsed ? 'Agrandir' : 'Réduire'} onClick={() => setCollapsed((c) => !c)}>
              {collapsed ? <ChevronUp /> : <ChevronDown />}
            </IconButton>
          </div>
        </div>

        <div className="px-4 pb-3 pt-1">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{task.title}</p>
              <p className="truncate text-xs text-zinc-500">
                {goal?.title}
                {milestone && ` › ${milestone.title}`}
              </p>
            </div>
            <span className={cx('font-mono text-3xl font-semibold tabular-nums tracking-tight', paused && 'opacity-50')}>
              {fmtClock(display)}
            </span>
          </div>

          {!collapsed && (
            <>
              {isPomodoro && (
                <ProgressBar
                  className="mt-3"
                  size="sm"
                  value={(elapsed / phaseMs) * 100}
                  barClass={onBreak ? 'bg-emerald-500' : 'bg-rose-500'}
                />
              )}
              <p className="mt-2 text-[11px] text-zinc-500">
                Déjà enregistré sur la tâche : <span className="font-medium tabular-nums">{fmtMinutes(recorded)}</span> /{' '}
                {fmtMinutes(task.estimatedMinutes)}
                {isPomodoro && ' · chaque cycle de focus terminé est enregistré automatiquement'}
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {paused ? (
                  <Button size="sm" variant="primary" onClick={actions.resumeTimer}>
                    <Play className="h-3.5 w-3.5" /> Reprendre
                  </Button>
                ) : (
                  <Button size="sm" onClick={actions.pauseTimer}>
                    <Pause className="h-3.5 w-3.5" /> Pause
                  </Button>
                )}
                {onBreak && (
                  <Button size="sm" onClick={actions.completePhase}>
                    Passer la pause
                  </Button>
                )}
                <Button size="sm" onClick={() => actions.stopTimer(true)} title="Arrêter et enregistrer le temps">
                  <Square className="h-3.5 w-3.5" /> Arrêter
                </Button>
                <Button size="sm" variant="success" onClick={() => actions.setTaskStatus(task.id, 'done')} title="Enregistrer et terminer la tâche">
                  <Check className="h-3.5 w-3.5" /> Terminer
                </Button>
                <IconButton
                  title="Annuler sans enregistrer"
                  className="ml-auto"
                  onClick={() => window.confirm('Annuler cette session sans enregistrer le temps ?') && actions.stopTimer(false)}
                >
                  <X />
                </IconButton>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
