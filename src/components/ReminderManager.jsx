import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell, CalendarDays, Check, ClipboardCheck, Clock, Flag, Play, Repeat, X, Navigation } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { alarmInApp, dueReminders, unlockAlarmAudio, getLog, getReminderConfig, isNudgeKey, parseReminderKey, saveLog, setReminderConfig, systemNotify } from '../lib/reminders';
import { todayISO } from '../lib/dates';
import { noteDelivered, noteTick } from '../lib/missedAlerts';
import { Button, IconButton } from './ui';

const TICK = 20000;
const SNOOZE_MIN = 5;

/**
 * Vérifie les rappels toutes les 20 s (et au retour sur l'appli).
 * Appli au premier plan : rappel dans la page ; sinon : notification système.
 */
export default function ReminderManager() {
  const { state, idx, actions } = useStore();
  const { navigate, openModal } = useUI();
  const ref = useRef({ state, idx });
  ref.current = { state, idx };
  const [toasts, setToasts] = useState([]);

  const check = useCallback(() => {
    const cfg = getReminderConfig();
    if (!cfg.enabled) return;
    noteTick(ref.current.state);
    const log = getLog();
    const due = dueReminders(ref.current.state, ref.current.idx, cfg, log);
    if (!due.length) return;
    noteDelivered(due.map((r) => r.key));
    window.dispatchEvent(new Event('stepstime-alert-delivered'));
    for (const r of due) log[r.key] = 'sent';
    saveLog(log);
    // Bilan mensuel : une seule notification par mois sur cet appareil.
    // Échéances annoncées : mémorisées sur cet appareil (les clés qui ne sont plus d'actualité sont oubliées).
    const dl = due.find((r) => r.kind === 'deadline');
    if (dl) {
      const c = getReminderConfig();
      setReminderConfig({ ...c, deadlineNotified: [...new Set([...(c.deadlineNotified || []).slice(-200), ...dl.deadlineKeys])] });
    }
    const rep = due.find((r) => r.kind === 'report');
    if (rep) {
      const c = getReminderConfig();
      setReminderConfig({ ...c, reportNotified: rep.ym || c.reportNotified, yearNotified: rep.year || c.yearNotified });
    }
    const foreground = document.visibilityState === 'visible' && document.hasFocus();
    for (const r of due) {
      if (!foreground) systemNotify(r);
    }
    // Application à l'écran : son + vibration pour les tâches et habitudes (pas seulement un encadré).
    if (foreground && due.some((r) => ['task', 'habit', 'depart', 'event'].includes(r.kind))) alarmInApp(cfg);
    // Dans l'application, le bilan est déjà annoncé par son bandeau : pas de rappel en double.
    const toastable = due.filter((r) => r.kind !== 'report');
    setToasts((ts) => [...ts.filter((t) => !toastable.some((r) => r.key === t.key)), ...toastable]);
  }, []);

  // Safari (iPhone) ne joue un son qu'après un toucher : on débloque le carillon à chaque toucher
  // (iOS le suspend de nouveau quand l'application passe en arrière-plan).
  useEffect(() => {
    const unlock = () => unlockAlarmAudio();
    const evs = ['pointerdown', 'touchend', 'keydown'];
    evs.forEach((e) => window.addEventListener(e, unlock, { passive: true }));
    return () => evs.forEach((e) => window.removeEventListener(e, unlock));
  }, []);

  useEffect(() => {
    check();
    const id = setInterval(check, TICK);
    const onVis = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('focus', check);
    window.addEventListener('stepstime-reminders-changed', check);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('focus', check);
      window.removeEventListener('stepstime-reminders-changed', check);
    };
  }, [check]);

  // Retire les rappels de tâches terminées ou supprimées entre-temps.
  useEffect(() => {
    const today = todayISO();
    const doneHabit = (id) => (state.habitLogs || []).some((l) => l.habitId === id && l.date === today);
    setToasts((ts) =>
      ts.filter((t) =>
        t.kind === 'task'
          ? idx.taskById[t.taskId] && idx.taskById[t.taskId].status !== 'done'
          : t.kind === 'habit'
            ? !doneHabit(t.habitId)
            : t.kind === 'review'
              ? !(state.reviews || []).some((r) => r.weekStart === t.week)
              : true
      )
    );
  }, [idx, state.habitLogs, state.reviews]); // eslint-disable-line react-hooks/exhaustive-deps

  const dismiss = (key) => setToasts((ts) => ts.filter((t) => t.key !== key));
  const snooze = (key, minutes = SNOOZE_MIN) => {
    const log = getLog();
    log[key] = Date.now() + minutes * 60000;
    saveLog(log);
    dismiss(key);
  };

  // Boutons des notifications (public/sw.js) : message de l'application déjà ouverte, ou adresse
  // « ?act=start|done&key=… » quand la notification a ouvert l'application.
  const handleRef = useRef(null);
  handleRef.current = ({ act, key, minutes }) => {
    if (!key) return;
    if (act === 'snooze') {
      snooze(key, minutes || 10);
      return;
    }
    const r = parseReminderKey(key);
    if (!r) return;
    const st = ref.current.state;
    if (act === 'start' && r.kind === 'task') {
      const t = st.tasks.find((x) => x.id === r.id);
      if (t && t.status !== 'done' && st.activeTimer?.taskId !== t.id) actions.startTimer(t.id);
      navigate('today');
    }
    if (act === 'later' && r.kind === 'task') {
      navigate('today');
      if (st.tasks.some((x) => x.id === r.id)) openModal('later', { taskId: r.id });
    }
    if (act === 'done' && r.kind === 'task') {
      const t = st.tasks.find((x) => x.id === r.id);
      if (t && t.status !== 'done') actions.setTaskStatus(t.id, 'done');
      navigate('today');
    }
    if (act === 'done' && r.kind === 'habit') {
      const h = (st.habits || []).find((x) => x.id === r.id);
      const date = r.date || todayISO();
      const already = (st.habitLogs || []).some((l) => l.habitId === r.id && l.date === date);
      if (h && !already) actions.toggleHabit(h.id, date, h.minutes);
      navigate('habits');
    }
    dismiss(key.split('|snooze|')[0]);
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const act = params.get('act');
    if (act) {
      handleRef.current({ act, key: params.get('key') });
      window.history.replaceState(null, '', `${window.location.pathname}${window.location.hash}`);
    }
    const onMsg = (e) => e.data?.type === 'stepstime-notif' && handleRef.current(e.data);
    navigator.serviceWorker?.addEventListener('message', onMsg);
    return () => navigator.serviceWorker?.removeEventListener('message', onMsg);
  }, []);

  if (!toasts.length) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4 sm:items-end" style={{ top: 'calc(0.75rem + env(safe-area-inset-top))' }}>
      {toasts.slice(-3).map((t) => (
        <div
          key={t.key}
          role="alert"
          className="pointer-events-auto w-full max-w-sm rounded-xl border border-zinc-200 bg-white p-3 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
        >
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              {t.kind === 'task' ? (
                <Bell className="h-4 w-4" />
              ) : t.kind === 'habit' ? (
                <Repeat className="h-4 w-4" />
              ) : t.kind === 'review' ? (
                <ClipboardCheck className="h-4 w-4" />
              ) : t.kind === 'deadline' ? (
                <Flag className="h-4 w-4" />
              ) : (
                <CalendarDays className="h-4 w-4" />
              )}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{t.title}</p>
              <p className="text-xs text-zinc-500">{t.body}</p>
            </div>
            <IconButton title="Fermer" onClick={() => dismiss(t.key)}>
              <X className="h-4 w-4" />
            </IconButton>
          </div>
          <div className="mt-2 flex justify-end gap-2">
            {t.kind === 'depart' ? (
              <>
                <Button size="sm" onClick={() => snooze(t.key, 5)}>
                  <Clock className="h-3.5 w-3.5" /> +5 min
                </Button>
                {t.dirUrl && (
                  <a href={t.dirUrl} target="_blank" rel="noopener noreferrer" onClick={() => dismiss(t.key)} className="inline-flex items-center gap-1.5 rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700">
                    <Navigation className="h-3.5 w-3.5" /> Itinéraire
                  </a>
                )}
              </>
            ) : t.kind === 'deadline' || t.kind === 'holiday' || t.kind === 'event' || t.kind === 'conflict' ? (
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  if (t.kind === 'event') navigate('habits');
                  else if (t.kind === 'holiday') navigate(t.url?.includes('today') ? 'today' : 'habits');
                  else if (t.goalId) navigate('goal', t.goalId);
                  else navigate('today');
                  dismiss(t.key);
                }}
              >
                Voir
              </Button>
            ) : t.kind === 'review' ? (
              <>
                <Button size="sm" onClick={() => snooze(t.key, 60)}>
                  <Clock className="h-3.5 w-3.5" /> Dans 1 h
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    navigate('review');
                    dismiss(t.key);
                  }}
                >
                  <ClipboardCheck className="h-3.5 w-3.5" /> Faire la revue
                </Button>
              </>
            ) : t.kind === 'habit' ? (
              <>
                <Button size="sm" onClick={() => snooze(t.key)}>
                  <Clock className="h-3.5 w-3.5" /> +{SNOOZE_MIN} min
                </Button>
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    actions.toggleHabit(t.habitId, todayISO(), t.minutes);
                    dismiss(t.key);
                  }}
                >
                  <Check className="h-3.5 w-3.5" /> Fait
                </Button>
              </>
            ) : t.kind === 'task' ? (
              <>
                {isNudgeKey(t.key) ? (
                  <Button
                    size="sm"
                    onClick={() => {
                      openModal('later', { taskId: t.taskId });
                      dismiss(t.key);
                    }}
                  >
                    <CalendarDays className="h-3.5 w-3.5" /> Reporter
                  </Button>
                ) : (
                  <Button size="sm" onClick={() => snooze(t.key)}>
                    <Clock className="h-3.5 w-3.5" /> +{SNOOZE_MIN} min
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="primary"
                  onClick={() => {
                    actions.startTimer(t.taskId);
                    dismiss(t.key);
                  }}
                >
                  <Play className="h-3.5 w-3.5" /> Démarrer
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="primary"
                onClick={() => {
                  navigate('today');
                  dismiss(t.key);
                }}
              >
                Voir le planning
              </Button>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
