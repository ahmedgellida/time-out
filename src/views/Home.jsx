import { useEffect, useMemo, useState } from 'react';
import { AlarmClock, ArrowRight, CalendarDays, CalendarPlus, ChevronRight, FastForward, AlertTriangle, Inbox } from 'lucide-react';
import { dayConflicts } from '../lib/conflicts';
import { useStore, useUI } from '../store/store';
import HeroCard from '../components/HeroCard';
import { useAssist, useMoveTask } from '../components/AlertsCenter';
import { openAlerts, useAlerts } from '../lib/alertsBus';
import { cx } from '../components/ui';
import { ContactRequestsBanner } from '../components/Contacts';
import { IncomingSharesList } from '../components/Share';
import { fmtDate, timeToMin, todayISO } from '../lib/dates';
import { habitsForDay, doneDates } from '../lib/habits';
import { clock, dayLabel, dur, isOpen, nextFreeSlot, nowMinutes, tasksForSlot } from '../lib/today';

const PERIODS = [
  [0, 720, 'Ma matinée'],
  [720, 1080, 'Mon après-midi'],
  [1080, 1440, 'Ma soirée'],
];

/** Écran « Aujourd'hui » (maquette 01) : prochain créneau libre, la demi-journée en cours, accès à « Mes tâches ». */
export default function Home() {
  const { state } = useStore();
  const { navigate, openModal } = useUI();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const i = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(i);
  }, []);
  const T = todayISO();
  const nowMin = nowMinutes(now);

  const slot = useMemo(() => nextFreeSlot(state, now), [state, now]);
  const conflicts = useMemo(() => dayConflicts(state, T), [state, T]);
  const suggestion = useMemo(() => (slot ? tasksForSlot(state, slot.minutes, slot.date)[0] || null : null), [state, slot]);

  // Éléments du jour : tâches à horaire et rendez-vous / événements à heure fixe (les activités obligatoires restent dans le Calendrier).
  const items = useMemo(() => {
    const hDone = doneDates(state.habitLogs);
    const tasks = state.tasks
      .filter((t) => t.date === T && t.startTime && t.status !== 'postponed')
      .map((t) => ({ kind: 'task', id: t.id, start: timeToMin(t.startTime), end: timeToMin(t.startTime) + (t.estimatedMinutes || 30), title: t.title, done: t.status === 'done', task: t }));
    const events = habitsForDay(state, T)
      .filter((h) => h.time)
      .map((h) => ({ kind: 'event', id: `h-${h.id}`, start: timeToMin(h.time), end: timeToMin(h.time) + (h.minutes || 30), title: h.title, done: Boolean(hDone[h.id]?.has(T)), habit: h }));
    return [...tasks, ...events].sort((a, b) => a.start - b.start);
  }, [state, T]);

  // Période affichée : la première, à partir de maintenant, qui a encore quelque chose (sinon la période en cours).
  const cur = PERIODS.findIndex(([a, b]) => nowMin >= a && nowMin < b);
  const remainingIn = ([a, b]) => items.filter((x) => x.end > Math.max(nowMin, a) && x.start < b);
  const slotToday = slot && slot.date === T ? slot : null;
  let pi = cur;
  for (let i = cur; i < PERIODS.length; i++) {
    if (remainingIn(PERIODS[i]).length || (slotToday && slotToday.start >= PERIODS[i][0] && slotToday.start < PERIODS[i][1])) {
      pi = i;
      break;
    }
  }
  const [pa, pb, ptitle] = PERIODS[pi];
  const shown = remainingIn(PERIODS[pi]);
  const later = items.filter((x) => x.start >= pb).length;
  // Tâches à programmer : celles du jour sans horaire d'abord, puis celles sans date.
  const toPlan = useMemo(() => {
    const open = state.tasks.filter((t) => isOpen(t) && !t.startTime && (t.date === T || !t.date));
    return [...open.filter((t) => t.date === T), ...open.filter((t) => !t.date)];
  }, [state.tasks, T]);

  // Le créneau libre est dans la grande carte (maquette E01) : la liste ne montre que les éléments du jour.
  const rows = shown.map((x) => ({ ...x, at: x.start }));

  const planSuggested = () => openModal('planSlot', { slot, taskId: suggestion?.id });

  // Refonte, décisions 4 et 5 : alertes regroupées, tâche à avancer dans la carte du créneau,
  // et « Ma journée » limitée à ce qui tient dans la hauteur de l'écran.
  const { replan, advance } = useAssist(now);
  const { checks } = useAlerts();
  const move = useMoveTask();
  const vh = useViewportHeight();
  const visible = rows.slice(0, (vh < 650 ? 2 : vh < 760 ? 3 : 4) - (toPlan.length ? 1 : 0) || 1);
  const planShown = toPlan.slice(0, vh < 650 ? 0 : vh < 900 && rows.length ? 1 : 2);
  // « Placer » : dans le prochain créneau libre si la tâche y tient, sinon la fiche pour choisir date et heure.
  const place = (t) => (slot && (t.estimatedMinutes || 0) > 0 && t.estimatedMinutes <= slot.minutes ? openModal('planSlot', { slot, taskId: t.id }) : openModal('task', { task: t }));
  const hiddenRows = rows.length - visible.length;

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-5 flex items-start justify-between gap-3 [@media(max-height:650px)]:mb-3">
        <div>
          <h1 className="text-[32px] font-bold leading-tight [@media(max-height:650px)]:text-[28px]">Aujourd’hui</h1>
          <p className="text-base text-zinc-500 first-letter:uppercase">{fmtDate(T, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        </div>
        <button
          type="button"
          onClick={() => navigate('calendar')}
          aria-label="Ouvrir le calendrier"
          title="Calendrier"
          className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
        >
          <CalendarDays className="h-6 w-6" />
        </button>
      </div>

      <ContactRequestsBanner />
      <IncomingSharesList />

      {slot ? (
        <HeroCard scene="lac" eyebrow={slot.date === T ? 'Prochain créneau libre' : `Prochain créneau libre · ${dayLabel(slot.date)}`} title={dur(slot.minutes)} big onClick={planSuggested}>
          <span className="block">De {clock(slot.start)} à {clock(slot.end)}</span>
          <span className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-indigo-600 px-4 py-2 text-[15px] font-bold text-white shadow-sm dark:bg-[#6C5AEE] [@media(max-height:650px)]:mt-1.5 [@media(max-height:650px)]:py-1 [@media(max-height:650px)]:text-[14px]">
            Planifier <ArrowRight className="h-4 w-4" />
          </span>
        </HeroCard>
      ) : (
        <HeroCard scene="lac" eyebrow="Prochain créneau libre" title="Semaine pleine">
          Aucun créneau d’au moins 15 min dans les 7 prochains jours.
        </HeroCard>
      )}
      {advance && advance.proposals[0] && (
        <div className="advance-strip -mt-4 flex items-center gap-3 rounded-b-[22px] bg-indigo-50 px-5 pb-3 pt-6 text-[15px] dark:bg-[#332E5A]">
          <FastForward className="h-5 w-5 shrink-0 text-indigo-600 dark:text-[#B2A8FF]" />
          <span className="min-w-0 flex-1 leading-snug">
            <span className="font-bold">{advance.title}</span> · {advance.text}
          </span>
          <button type="button" onClick={() => move(advance.task, advance.proposals[0])} className="min-h-[40px] shrink-0 rounded-full bg-indigo-600 px-4 text-sm font-bold text-white hover:bg-indigo-700 dark:bg-[#6C5AEE]">
            {advance.proposals[0].label}
          </button>
        </div>
      )}

      <section className="mt-7 [@media(max-height:650px)]:mt-4">
        <div className="flex items-center justify-between">
          <h2 className="text-[22px] font-bold [@media(max-height:650px)]:text-[19px]">{ptitle}</h2>
          <button type="button" onClick={() => navigate('tasks')} className="flex items-center gap-0.5 text-[15px] font-bold text-indigo-600 dark:text-indigo-400">
            Mes tâches <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {rows.length ? (
          <ol className="mt-3">
            {visible.map((r, i) => {
              const last = i === visible.length - 1;
              const live = r.start <= nowMin && nowMin < r.end && !r.done;
              return (
                <li key={r.id} className="relative grid grid-cols-[3.25rem_1.25rem_1fr] gap-x-3 pb-4 [@media(max-height:650px)]:pb-2.5">
                  <span className={cx('pt-0.5 text-[15px] font-bold tabular-nums', live ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-800 dark:text-zinc-200')}>
                    {String(Math.floor(r.at / 60)).padStart(2, '0')}:{String(r.at % 60).padStart(2, '0')}
                  </span>
                  <span className="relative flex justify-center">
                    {!last && <span className="absolute top-5 h-[calc(100%+0.25rem)] w-0.5 bg-indigo-100 dark:bg-indigo-500/25" aria-hidden="true" />}
                    <span className={cx('relative mt-1 flex h-4 w-4 items-center justify-center rounded-full border-2 bg-white dark:bg-zinc-900', r.done ? 'border-indigo-300' : 'border-indigo-600')}>
                      {(live || r.done) && <span className={cx('h-1.5 w-1.5 rounded-full', r.done ? 'bg-indigo-300' : 'bg-indigo-600')} />}
                    </span>
                  </span>
                    <button
                      type="button"
                      onClick={() => (r.kind === 'task' ? openModal('task', { task: r.task }) : openModal('habit', { habit: state.habits.find((h) => h.id === r.habit.id) || r.habit }))}
                      className="min-w-0 text-left"
                    >
                      <span className={cx('block truncate text-[17px] font-bold leading-snug', r.done && 'text-zinc-400 line-through')}>{r.title}</span>
                      <span className="block text-[15px] text-zinc-500">
                        {[live ? 'En cours' : r.done ? 'Terminé' : null, r.kind === 'event' && r.habit.location?.label, dur(r.end - r.start)].filter(Boolean).join(' · ')}
                      </span>
                      {!r.done && conflicts.get(r.kind === 'task' ? `t:${r.id}` : `h:${r.habit.id}`) && (
                        <span role="status" className="mt-1 flex items-start gap-1.5 rounded-md bg-red-50 px-2.5 py-1.5 text-[13px] text-red-700 dark:bg-red-500/10 dark:text-red-300">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> <span>{conflicts.get(r.kind === 'task' ? `t:${r.id}` : `h:${r.habit.id}`)}</span>
                        </span>
                      )}
                    </button>
                </li>
              );
            })}
          </ol>
        ) : (
          <p className="mt-3 rounded-[19px] bg-zinc-50 px-5 py-4 text-[15px] text-zinc-500 dark:bg-zinc-800/50">Rien de prévu pour le reste de la journée.</p>
        )}

        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[15px]">
          {(hiddenRows > 0 || (later > 0 && pi < PERIODS.length - 1)) && (
            <button type="button" onClick={() => navigate('calendar')} className="font-bold text-indigo-600 dark:text-indigo-400">
              Ensuite : {hiddenRows + (pi < PERIODS.length - 1 ? later : 0)} élément{hiddenRows + later > 1 ? 's' : ''} plus tard
            </button>
          )}
        </div>

        {toPlan.length > 0 && (
          <div className="to-plan mt-4 rounded-[22px] border border-indigo-100 bg-white p-4 shadow-sm dark:border-indigo-500/25 dark:bg-[#1D1E30] [@media(max-height:650px)]:mt-2 [@media(max-height:650px)]:p-3">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 max-[360px]:hidden shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-[#B2A8FF]">
                <Inbox className="h-5 w-5" />
              </span>
              <h3 className="keep-line min-w-0 flex-1 whitespace-nowrap text-[17px] font-bold">
                À programmer <span className="ml-1 rounded-full bg-indigo-600 px-2 py-0.5 align-middle text-[13px] text-white dark:bg-[#6C5AEE]">{toPlan.length}</span>
              </h3>
              <button type="button" onClick={() => navigate('tasks')} className="flex items-center gap-0.5 text-[14px] font-bold text-indigo-600 dark:text-indigo-400">
                <span className="max-[360px]:hidden">Tout voir</span> <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            {planShown.length > 0 && <ul className="mt-2 divide-y divide-zinc-100 dark:divide-zinc-800">
              {planShown.map((t) => (
                <li key={t.id} className="flex items-center gap-3 py-2.5 [@media(max-height:650px)]:py-1.5">
                  <button type="button" onClick={() => openModal('task', { task: t })} className="min-w-0 flex-1 text-left">
                    <span className="block text-[16px] font-semibold leading-snug">{t.title}</span>
                    <span className="block text-[14px] text-zinc-500">{[t.date === T ? 'Aujourd’hui · sans horaire' : 'Sans date', t.estimatedMinutes ? dur(t.estimatedMinutes) : null].filter(Boolean).join(' · ')}</span>
                  </button>
                  <button type="button" onClick={() => place(t)} className="flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-full bg-indigo-50 px-3.5 text-[14px] font-bold text-indigo-700 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-[#B2A8FF]">
                    <CalendarPlus className="h-4 w-4" /> Placer
                  </button>
                </li>
              ))}
            </ul>}
          </div>
        )}
      </section>

      {/* Décision 5 : une seule ligne ; elle ouvre « Alertes du jour » (comme la cloche). */}
      {replan.length > 0 ? (
        <button type="button" onClick={openAlerts} className="replan-line mt-4 flex min-h-[52px] [@media(max-height:650px)]:mt-2 [@media(max-height:650px)]:min-h-[46px] w-full items-center gap-3 rounded-[18px] bg-[#FFEBE1] px-4 text-left text-[16px] font-bold text-[#BC4B24] dark:bg-[#482E2E] dark:text-[#FFAB8B]">
          <AlarmClock className="h-5 w-5 shrink-0" />
          <span className="flex-1">{replan.length} tâche{replan.length > 1 ? 's' : ''} à replanifier</span>
          <ChevronRight className="h-5 w-5 shrink-0" />
        </button>
      ) : checks > 0 ? (
        <button type="button" onClick={openAlerts} className="replan-line mt-4 flex min-h-[48px] w-full items-center gap-3 rounded-[18px] bg-indigo-50 px-4 text-left text-[15px] font-bold text-indigo-700 dark:bg-[#332E5A] dark:text-[#B2A8FF]">
          <AlarmClock className="h-5 w-5 shrink-0" />
          <span className="flex-1">{checks} point{checks > 1 ? 's' : ''} à vérifier</span>
          <ChevronRight className="h-5 w-5 shrink-0" />
        </button>
      ) : null}
    </div>
  );
}

/** Hauteur visible de l'écran (rotation, clavier, barre du navigateur). */
function useViewportHeight() {
  const get = () => Math.round(window.visualViewport?.height || window.innerHeight || 800);
  const [h, setH] = useState(get);
  useEffect(() => {
    const f = () => setH(get());
    window.addEventListener('resize', f);
    window.visualViewport?.addEventListener('resize', f);
    return () => {
      window.removeEventListener('resize', f);
      window.visualViewport?.removeEventListener('resize', f);
    };
  }, []);
  return h;
}
