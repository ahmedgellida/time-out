import { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, Check, Clock, LayoutDashboard, Moon, Pause, Play, Repeat, Sun, Sunrise, Target, Route, ClipboardCheck, Plus } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { fmtDate, fmtMinutes, minToTime, timeToMin, todayISO } from '../lib/dates';
import { doneDates, habitsForDay } from '../lib/habits';
import { goalColor } from '../lib/chartColors';
import { MonthPriorities } from '../components/Priorities';
import DeadlineCard from '../components/Deadlines';
import { Button, Card, cx } from '../components/ui';
import { AccountChip, displayName } from '../components/Account';
import { ContactRequestsBanner } from '../components/Contacts';
import { IncomingSharesList } from '../components/Share';
import Planner from './Planner';
import { BackButton } from './Ideas';
import { LiveTravelPrompt, LocationLink, TravelBadge } from '../components/Location';

const isOpen = (t) => t.status !== 'done' && t.status !== 'postponed';
const nowMinutes = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

function greeting(min) {
  if (min < 12 * 60) return { text: 'Bonjour', icon: Sunrise };
  if (min < 18 * 60) return { text: 'Bon après-midi', icon: Sun };
  return { text: 'Bonsoir', icon: Moon };
}

/** Écran d'accueil « Plan » : ce qu'il y a à faire maintenant, puis la journée heure par heure. */
export default function Today({ calendar = false }) {
  const { state, idx, actions } = useStore();
  const { navigate, openModal } = useUI();
  const [now, setNow] = useState(nowMinutes);
  useEffect(() => {
    const i = setInterval(() => setNow(nowMinutes()), 30000);
    return () => clearInterval(i);
  }, []);

  const T = todayISO();
  const theme = state.theme === 'dark' ? 'dark' : 'light';
  const colorOf = (goalId) => goalColor(state.goals, goalId, theme);

  const tasks = useMemo(() => state.tasks.filter((t) => t.date === T && t.status !== 'postponed'), [state.tasks, T]);
  const timed = tasks.filter((t) => t.startTime).sort((a, b) => a.startTime.localeCompare(b.startTime));
  const untimed = tasks.filter((t) => !t.startTime);
  const habits = habitsForDay(state, T);
  const hDone = doneDates(state.habitLogs);
  const habitDone = (h) => hDone[h.id]?.has(T);

  const open = tasks.filter(isOpen);
  const leftMin = open.reduce((s, t) => s + Math.max(0, (t.estimatedMinutes || 0) - (idx.actualByTask[t.id] || 0)), 0);
  const habitsLeft = habits.filter((h) => !habitDone(h)).length;

  // Carte « maintenant » : chronomètre en cours, tâche en cours d'horaire, prochaine tâche, ou tâche sans horaire.
  const running = state.activeTimer ? idx.taskById[state.activeTimer.taskId] : null;
  const endOf = (t) => timeToMin(t.startTime) + (t.estimatedMinutes || 30);
  const current = timed.find((t) => isOpen(t) && timeToMin(t.startTime) <= now && now < endOf(t));
  const next = timed.find((t) => isOpen(t) && timeToMin(t.startTime) > now);
  const late = timed.filter((t) => isOpen(t) && endOf(t) <= now);
  const focus = running
    ? { task: running, label: 'En cours', tone: 'indigo' }
    : current
      ? { task: current, label: `Maintenant · jusqu'à ${minToTime(endOf(current))}`, tone: 'indigo' }
      : next
        ? { task: next, label: `Ensuite · ${next.startTime} (dans ${fmtMinutes(timeToMin(next.startTime) - now)})`, tone: 'zinc' }
        : untimed.find(isOpen)
          ? { task: untimed.find(isOpen), label: "À faire aujourd'hui", tone: 'zinc' }
          : null;

  const g = greeting(now);
  const userName = displayName(state.settings);
  const addTask = () => openModal('task', { defaults: { date: T } });

  return (
    <div className="space-y-4 sm:space-y-6">
      {calendar && (
        <div className="grid grid-cols-[1fr_auto_1fr] items-center">
          <BackButton fallback="today" />
          <h1 className="text-lg font-bold">Calendrier</h1>
          <button
            type="button"
            onClick={addTask}
            aria-label="Ajouter une tâche aujourd'hui"
            className="flex h-11 w-11 items-center justify-center justify-self-end rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300"
          >
            <Plus className="h-5 w-5" />
          </button>
        </div>
      )}
      <header className={calendar ? 'hidden' : undefined}>
        <div className="flex items-center justify-between gap-3">
          <h1 className="flex min-w-0 items-center gap-2 text-xl font-bold tracking-tight sm:text-2xl">
            <g.icon className="h-5 w-5 shrink-0 text-amber-500" aria-hidden="true" />
            <span className="truncate">
              {g.text}
              {userName ? `, ${userName}` : ''}
            </span>
          </h1>
          <AccountChip className="shrink-0 lg:hidden" />
        </div>
        <p className="mt-0.5 text-sm text-zinc-500 sm:mt-1">
          <span className="font-medium first-letter:uppercase sm:block">
            <span className="inline-block first-letter:uppercase">{fmtDate(T, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
          </span>
          <span className="sm:hidden"> · </span>
          {open.length ? `${open.length} tâche${open.length > 1 ? 's' : ''} · ${fmtMinutes(leftMin)} restantes` : tasks.length ? "Toutes les tâches du jour sont terminées" : 'Aucune tâche prévue'}
          {habits.length > 0 && ` · ${habitsLeft ? `${habitsLeft} événement${habitsLeft > 1 ? 's' : ''} à faire` : 'événements faits'}`}
        </p>
      </header>

      <ContactRequestsBanner />
      <IncomingSharesList />

      {/* Maintenant / ensuite */}
      {focus ? (
        <div className="max-w-3xl">
        <FocusCard
          focus={focus}
          goal={idx.goalById[focus.task.goalId]}
          color={colorOf(focus.task.goalId)}
          running={running?.id === focus.task.id}
          spent={idx.actualByTask[focus.task.id] || 0}
          onStart={() => actions.startTimer(focus.task.id)}
          onDone={() => actions.setTaskStatus(focus.task.id, 'done')}
          onOpen={() => openModal('task', { task: focus.task })}
        />
        </div>
      ) : null}

      {late.length > 0 && (
        <p className="-mt-2 text-xs text-amber-700 dark:text-amber-400">
          {late.length} tâche{late.length > 1 ? 's' : ''} de ce matin non terminée{late.length > 1 ? 's' : ''} : cochez-la{late.length > 1 ? 's' : ''} ou replanifiez-la{late.length > 1 ? 's' : ''} dans le planning ci-dessous.
        </p>
      )}

      {/* Planning : jour, semaine, mois, année (ancienne page Planning) */}
      <LiveTravelPrompt />
      <section id="planning" className="scroll-mt-4">
        <Planner embedded />
      </section>

      {/* Échéances et priorités */}
      <div className="max-w-3xl space-y-4 sm:space-y-6">
      <DeadlineCard />
      {(state.goals.length > 0 || (state.priorities || []).length > 0) && <MonthPriorities />}
      </div>

      <div className="flex flex-wrap gap-2 pt-2">
        <Button size="sm" variant="ghost" onClick={() => navigate('dashboard')}>
          <LayoutDashboard className="h-4 w-4" /> Vue d'ensemble
        </Button>
        <Button size="sm" variant="ghost" onClick={addTask}>
          <CalendarPlus className="h-4 w-4" /> Ajouter une tâche aujourd'hui
        </Button>
        <Button size="sm" variant="ghost" onClick={() => navigate('habits')}>
          <Repeat className="h-4 w-4" /> Mes événements
        </Button>
        <Button size="sm" variant="ghost" onClick={() => navigate('goals')}>
          <Target className="h-4 w-4" /> Mes objectifs
        </Button>
        <Button size="sm" variant="ghost" onClick={() => navigate('plan')}>
          <Route className="h-4 w-4" /> Plan long terme
        </Button>
        <Button size="sm" variant="ghost" onClick={() => navigate('review')}>
          <ClipboardCheck className="h-4 w-4" /> Revue hebdo
        </Button>
      </div>
    </div>
  );
}

function FocusCard({ focus, goal, color, running, spent, onStart, onDone, onOpen }) {
  const t = focus.task;
  return (
    <Card className="overflow-hidden">
      <div className="h-1" style={{ background: color }} />
      <div className="p-4 sm:p-5">
        <div className={cx('text-xs font-semibold uppercase tracking-wide', focus.tone === 'indigo' ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-500')}>
          {running && <span className="mr-1.5 inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-500" />}
          {focus.label}
        </div>
        <button type="button" onClick={onOpen} className="mt-0.5 block text-left text-base font-semibold leading-snug hover:underline sm:mt-1 sm:text-lg">
          {t.title}
        </button>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-zinc-500">
          {goal && (
            <span className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: color }} />
              {goal.title}
            </span>
          )}
          <span className="flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" /> {fmtMinutes(t.estimatedMinutes)}
            {spent > 0 && ` · ${fmtMinutes(spent)} faites`}
          </span>
          <LocationLink location={t.location} url={t.locationUrl} className="max-w-full" />
          {t.location && <TravelBadge item={t} />}
        </div>
        <div className="mt-3 flex flex-wrap gap-2 sm:mt-4">
          {!running && (
            <Button variant="primary" onClick={onStart}>
              <Play className="h-4 w-4" /> Démarrer
            </Button>
          )}
          {running && (
            <span className="inline-flex items-center gap-1.5 rounded-md bg-indigo-50 px-3 py-2 text-sm font-medium text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
              <Pause className="h-4 w-4" /> Chronomètre en cours (en bas de l'écran)
            </span>
          )}
          <Button onClick={onDone}>
            <Check className="h-4 w-4" /> Terminer
          </Button>
        </div>
      </div>
    </Card>
  );
}
