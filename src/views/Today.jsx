import { useEffect, useMemo, useRef, useState } from 'react';
import { AlarmClock, CalendarPlus, Check, Clock, LayoutDashboard, Moon, Pause, Play, Repeat, Sun, Sunrise, Target, Route, ClipboardCheck, Plus, Car } from 'lucide-react';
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
import { LiveTravelPrompt, TravelBadge, useLiveTravel } from '../components/Location';
import { liveMinutes } from '../lib/travel';
import { systemNotify } from '../lib/reminders';
import { showToast } from '../components/Toast';

// « Me rappeler au départ » : la tâche suivante quitte le haut de page et revient à l'heure de départ
// (début − trajet actuel, recalculé avec la position). Mémorisé sur cet appareil.
const DEPART_KEY = 'stepstime-focus-depart';
const readDepart = () => {
  try {
    return JSON.parse(localStorage.getItem(DEPART_KEY) || 'null');
  } catch {
    return null;
  }
};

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
  const live = useLiveTravel();
  const travelOf = (t) => (t?.location ? liveMinutes(t, live) ?? (Number(t.travelMinutes) || null) : null);
  const [depart, setDepart] = useState(readDepart);
  const saveDepart = (v) => {
    if (v) localStorage.setItem(DEPART_KEY, JSON.stringify(v));
    else localStorage.removeItem(DEPART_KEY);
    setDepart(v);
  };
  const departTask = depart && depart.date === T ? idx.taskById[depart.taskId] : null;
  const departTravel = departTask && departTask.startTime === depart.startTime && isOpen(departTask) ? travelOf(departTask) : null;
  const departAt = departTravel != null ? timeToMin(departTask.startTime) - departTravel : null;
  const departWaiting = departAt != null && now < departAt;
  const departNow = departAt != null && now >= departAt && now < timeToMin(departTask.startTime);
  // À l'heure du départ : notification « Partez maintenant » (une seule fois).
  const notified = useRef(null);
  useEffect(() => {
    if (!departNow || notified.current === departTask.id) return;
    notified.current = departTask.id;
    systemNotify({
      key: `t:${departTask.id}:${departTask.startTime}:depart`,
      title: `🚗 Partez maintenant · ${departTask.title}`,
      body: [`Pour arriver à ${departTask.startTime}`, `${fmtMinutes(departTravel)} de trajet`, departTask.location && `📍 ${departTask.location}`].filter(Boolean).join(' · '),
    });
  }, [departNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const focusRaw = running
    ? { task: running, label: 'En cours', tone: 'indigo' }
    : current
      ? { task: current, label: `Maintenant · jusqu'à ${minToTime(endOf(current))}`, tone: 'indigo' }
      : next
        ? { task: next, label: `Ensuite · ${next.startTime} (dans ${fmtMinutes(timeToMin(next.startTime) - now)})`, tone: 'zinc' }
        : untimed.find(isOpen)
          ? { task: untimed.find(isOpen), label: "À faire aujourd'hui", tone: 'zinc' }
          : null;
  const focus = focusRaw && departTask && focusRaw.task.id === departTask.id && !running
    ? departWaiting
      ? null
      : departNow
        ? { ...focusRaw, label: `🚗 Partez maintenant · arrivée à ${departTask.startTime} (${fmtMinutes(departTravel)} de trajet)`, tone: 'indigo' }
        : focusRaw
    : focusRaw;
  // Bouton « Me rappeler au départ » : tâche du jour à horaire, avec lieu et trajet connu, départ encore à venir.
  const focusTravel = focus && !running && focus.task.date === T && focus.task.startTime ? travelOf(focus.task) : null;
  const canDepart = focusTravel != null && focusTravel > 2 && !departNow && timeToMin(focus.task.startTime) - focusTravel > now;
  const remindDepart = () => {
    const t = focus.task;
    const m = liveMinutes(t, live);
    // Trajet suivi automatiquement (sauf durée saisie à la main) : l'alerte du téléphone suit aussi la position.
    if (m != null && (!Number(t.travelMinutes) || t.travelAuto)) actions.updateTask(t.id, { travelMinutes: m, travelAuto: true });
    saveDepart({ taskId: t.id, date: T, startTime: t.startTime });
    showToast(`Rappel au départ vers ${minToTime(timeToMin(t.startTime) - focusTravel)} : « ${t.title} » reviendra en haut de page.`, () => saveDepart(null), 7000);
  };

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
          onLater={() => openModal('later', { taskId: focus.task.id })}
          onDepart={canDepart ? remindDepart : null}
          departAt={canDepart ? minToTime(timeToMin(focus.task.startTime) - focusTravel) : null}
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

/** Tâche en cours ou suivante (haut du calendrier), en version compacte : Démarrer, Reporter, Terminer. */
function FocusCard({ focus, goal, color, running, spent, onStart, onDone, onOpen, onLater, onDepart, departAt }) {
  const t = focus.task;
  return (
    <Card className="focus-card overflow-hidden border-l-4 px-3.5 py-2.5" style={{ borderLeftColor: color }}>
      <div className={cx('flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide', focus.tone === 'indigo' ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-500')}>
        {running && <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-indigo-500" />}
        <span className="truncate">{focus.label}</span>
      </div>
      <button type="button" onClick={onOpen} className="block w-full truncate text-left text-[15px] font-semibold leading-snug hover:underline">
        {t.title}
      </button>
      <div className="flex min-w-0 items-center gap-x-2 text-xs text-zinc-500">
        {goal && <span className="min-w-0 truncate">{goal.title}</span>}
        <span className="flex shrink-0 items-center gap-1">
          <Clock className="h-3 w-3" /> {fmtMinutes(t.estimatedMinutes)}
          {spent > 0 && ` · ${fmtMinutes(spent)} faites`}
        </span>
        {t.location && <TravelBadge item={t} />}
      </div>
      <div className="mt-2 flex items-center gap-1.5">
        {running ? (
          <span className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-indigo-50 px-3 text-xs font-medium text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300">
            <Pause className="h-3.5 w-3.5" /> Chronomètre en cours
          </span>
        ) : (
          <button type="button" onClick={onStart} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-indigo-600 px-3.5 text-sm font-semibold text-white hover:bg-indigo-700">
            <Play className="h-3.5 w-3.5" /> Démarrer
          </button>
        )}
        <button type="button" onClick={onLater} className="inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-zinc-100 px-3.5 text-sm font-semibold text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
          <AlarmClock className="h-3.5 w-3.5" /> Reporter
        </button>
        <button type="button" onClick={onDone} aria-label="Terminer" title="Terminer" className="ml-auto inline-flex h-9 w-9 items-center justify-center rounded-full border border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800">
          <Check className="h-4 w-4" />
        </button>
      </div>
      {onDepart && (
        <button type="button" onClick={onDepart} className="depart-btn mt-2 flex w-full items-center gap-2 rounded-xl bg-sky-50 px-3 py-2 text-left text-sm font-semibold text-sky-800 hover:bg-sky-100 dark:bg-sky-500/10 dark:text-sky-200 dark:hover:bg-sky-500/20">
          <Car className="h-4 w-4 shrink-0" />
          <span className="flex-1">Me rappeler au départ</span>
          <span className="shrink-0 text-xs font-medium tabular-nums opacity-80">vers {departAt}</span>
        </button>
      )}
    </Card>
  );
}
