import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CalendarClock, CalendarSync, CheckCircle2, X } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { assistItems } from '../lib/assist';
import { overdueTasks } from '../lib/reschedule';
import { minToTime, todayISO } from '../lib/dates';
import { closeAlerts, setAlertCounts, useAlerts } from '../lib/alertsBus';
import { showToast } from './Toast';
import { cx } from './ui';

// Alertes ignorées pour la journée (partagées entre la fenêtre et l'écran Aujourd'hui).
const KEY = 'stepstime-assist-dismissed';
const EV = 'stepstime-assist-dismissed';
const readDismissed = () => {
  try {
    const d = JSON.parse(localStorage.getItem(KEY)) || {};
    return d.day === todayISO() ? d.ids || [] : [];
  } catch {
    return [];
  }
};
export function dismissAssist(id) {
  const ids = [...readDismissed(), id];
  localStorage.setItem(KEY, JSON.stringify({ day: todayISO(), ids }));
  window.dispatchEvent(new Event(EV));
}

/** Heure courante rafraîchie toutes les 30 s. */
export function useNow() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const i = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(i);
  }, []);
  return now;
}

/**
 * Propositions de l'assistant non ignorées : { replan, advance }.
 * replan : trajets impossibles et tâches manquées (aussi des jours passés) ; advance : tâche à avancer.
 */
export function useAssist(now) {
  const { state, idx } = useStore();
  const [dismissed, setDismissed] = useState(readDismissed);
  useEffect(() => {
    const f = () => setDismissed(readDismissed());
    window.addEventListener(EV, f);
    return () => window.removeEventListener(EV, f);
  }, []);
  return useMemo(() => {
    const all = assistItems(state, idx, now, { lateMax: 6, allDays: true }).filter((x) => !dismissed.includes(x.id));
    return { replan: all.filter((x) => x.kind !== 'advance'), advance: all.find((x) => x.kind === 'advance') || null };
  }, [state, idx, now, dismissed]);
}

/** Déplace une tâche sur une proposition, avec « Annuler » dans le message. */
export function useMoveTask() {
  const { actions } = useStore();
  return (task, p) => {
    const before = { date: task.date, startTime: task.startTime, estimatedMinutes: task.estimatedMinutes };
    actions.scheduleTask(task.id, { date: p.date, startTime: minToTime(p.start), estimatedMinutes: task.estimatedMinutes });
    showToast(`« ${task.title} » déplacée ${p.date === todayISO() ? 'à' : 'au'} ${p.label}`, () => actions.scheduleTask(task.id, before));
  };
}

function Section({ title, badge, children }) {
  return (
    <section className="mt-5 first:mt-2">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-[19px] font-bold">{title}</h3>
        {badge}
      </div>
      {children}
    </section>
  );
}

/**
 * Centre d'alertes (refonte, décision 5) : fenêtre « Alertes du jour », ouverte par la cloche et par la ligne
 * « N tâches à replanifier » d'Aujourd'hui. « À replanifier » : propositions de l'assistant (horaires libres qui
 * tiennent compte des trajets et des activités). « À vérifier » : les bandeaux existants (children), montés une
 * seule fois ici car certains agissent seuls (replanification automatique…).
 * Les bandeaux restent montés sur Aujourd'hui (mountBanners) ou quand la fenêtre est ouverte ; leur nombre
 * alimente le point de la cloche.
 */
export default function AlertsCenter({ mountBanners, children }) {
  const { state, idx } = useStore();
  const { openModal } = useUI();
  const { open } = useAlerts();
  const now = useNow();
  const { replan } = useAssist(now);
  const move = useMoveTask();
  const late = useMemo(() => overdueTasks(state, idx, now).length, [state, idx, now]);
  const ref = useRef(null);
  const [checks, setChecks] = useState(0);
  const banners = mountBanners || open;

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => setChecks(el.childElementCount);
    update();
    const mo = new MutationObserver(update);
    mo.observe(el, { childList: true });
    return () => mo.disconnect();
  }, [banners]);
  useEffect(() => setAlertCounts({ checks, replan: replan.length }), [checks, replan.length]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && closeAlerts();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const empty = !replan.length && !checks;
  const replanAll = () => {
    closeAlerts();
    openModal('reschedule', { kind: 'late' });
  };

  return (
    <div className={open ? 'fixed inset-0 z-50 flex items-end justify-center sm:items-center' : 'hidden'} role={open ? 'dialog' : undefined} aria-modal={open || undefined} aria-label="Alertes du jour">
      {open && <button type="button" aria-label="Fermer" className="absolute inset-0 bg-zinc-900/40 backdrop-blur-[2px]" onClick={closeAlerts} />}
      <div className="alerts-sheet relative flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-[28px] bg-white pb-[max(env(safe-area-inset-bottom),12px)] shadow-xl sm:rounded-[28px] dark:bg-[#1D1E30]">
        <div className="mx-auto mt-2.5 h-1.5 w-11 rounded-full bg-zinc-300 dark:bg-zinc-600" aria-hidden="true" />
        <div className="flex items-center justify-between gap-3 px-5 pt-3 [@media(max-height:650px)]:px-3.5">
          <h2 className="text-[28px] font-bold leading-tight [@media(max-height:650px)]:text-[24px]">Alertes du jour</h2>
          <button type="button" onClick={closeAlerts} aria-label="Fermer" className="flex h-11 w-11 items-center justify-center rounded-full bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-3 [@media(max-height:650px)]:px-3.5">
          {replan.length > 0 && (
            <Section
              title="À replanifier"
              badge={<span className="rounded-full bg-[#FFEBE1] px-3 py-1 text-sm font-bold text-[#BC4B24] dark:bg-[#482E2E] dark:text-[#FFAB8B]">{replan.length} tâche{replan.length > 1 ? 's' : ''}</span>}
            >
              <ul className="divide-y divide-zinc-200 dark:divide-zinc-700/70">
                {replan.map((x) => {
                  const Icon = x.kind === 'conflict' ? AlertTriangle : CalendarClock;
                  return (
                    <li key={x.id} className="py-3">
                      <div className="flex items-start gap-3">
                        <span className={cx('flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl', x.kind === 'conflict' ? 'bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300' : 'bg-sky-50 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300')}>
                          <Icon className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[17px] font-bold">{x.task.title}</p>
                          <p className="text-sm text-zinc-500 dark:text-zinc-400">{x.kind === 'conflict' ? `${x.title} · ${x.text}` : x.when}</p>
                        </div>
                        <button type="button" onClick={() => dismissAssist(x.id)} aria-label={`Ignorer « ${x.task.title} » aujourd’hui`} className="-mr-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200">
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 pl-14">
                        {x.proposals.length ? (
                          x.proposals.map((p) => (
                            <button key={`${p.date}-${p.start}`} type="button" onClick={() => move(x.task, p)} className="min-h-[36px] rounded-full bg-indigo-50 px-3.5 text-sm font-bold text-indigo-700 hover:bg-indigo-100 dark:bg-[#332E5A] dark:text-[#B2A8FF]">
                              {p.label}
                            </button>
                          ))
                        ) : (
                          <span className="text-sm text-zinc-500">Aucun créneau libre assez long dans les 7 prochains jours.</span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            closeAlerts();
                            openModal('task', { task: x.task });
                          }}
                          className="min-h-[36px] rounded-full px-2 text-sm font-semibold text-zinc-600 underline-offset-2 hover:underline dark:text-zinc-300"
                        >
                          Autre horaire…
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Section>
          )}

          <div className={banners && checks ? '' : 'hidden'}>
            <Section title="À vérifier">
              <div ref={ref} className="space-y-3">
                {banners && children}
              </div>
            </Section>
          </div>

          {empty && (
            <div className="flex flex-col items-center py-10 text-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-600 dark:text-emerald-400" />
              <p className="mt-3 text-[17px] font-bold">Rien à signaler</p>
              <p className="text-sm text-zinc-500">Ta journée est à jour.</p>
            </div>
          )}
        </div>

        {late > 0 && (
          <div className="px-5 pt-2 [@media(max-height:650px)]:px-3.5">
            <button type="button" onClick={replanAll} className="flex h-[52px] w-full items-center justify-center gap-2 rounded-[18px] bg-indigo-600 text-[17px] font-bold text-white hover:bg-indigo-700 dark:bg-[#6C5AEE]">
              <CalendarSync className="h-5 w-5" /> Tout replanifier<span className="max-[360px]:hidden">&nbsp;automatiquement</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
