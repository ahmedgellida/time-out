import { useEffect, useRef } from 'react';
import { useStore } from '../store/store';
import { timeToMin, todayISO } from '../lib/dates';
import { habitsForDay } from '../lib/habits';
import { liveMinutes, refreshLiveTravel, roundUp5, shiftedStart, travelTargets } from '../lib/travel';
import { showToast } from './Toast';

const EVERY = 5 * 60000;
const nowMin = () => {
  const d = new Date();
  return d.getHours() * 60 + d.getMinutes();
};

/**
 * Trajets recalculés depuis la position actuelle (#70), tant que l'application est ouverte :
 * éléments du jour avec lieu et « trajet calculé », qui commencent dans les 3 heures.
 * Met à jour le temps de trajet (donc l'alerte de départ) et repousse une tâche si l'on ne peut plus arriver à l'heure.
 * Aucune demande d'autorisation ici : seulement si la position est déjà autorisée.
 */
export default function TravelWatcher() {
  const { state, idx, actions } = useStore();
  const ref = useRef({ state, idx });
  ref.current = { state, idx };
  const busy = useRef(false);

  useEffect(() => {
    const run = async () => {
      if (busy.current || document.visibilityState !== 'visible' || !navigator.onLine) return;
      const { state: s, idx: x } = ref.current;
      const T = todayISO();
      const n = nowMin();
      busy.current = true;
      try {
        // Trajets en direct vers tous les lieux du plan (#71), puis éléments en « trajet calculé » (#70).
        const l = await refreshLiveTravel(s, false);
        if (l.status !== 'ok') return;
        const soon = (time) => time && timeToMin(time) - n <= 180 && n - timeToMin(time) <= 60;
        const tasks = s.tasks.filter((t) => t.date === T && t.travelAuto && t.location && soon(t.startTime) && t.status !== 'done' && t.status !== 'postponed');
        const habits = habitsForDay(s, T).filter((h) => h.travelAuto && h.location && soon(h.time));
        for (const t of tasks) {
          const lm = liveMinutes(t, l);
          if (!lm) continue;
          const m = roundUp5(lm);
          const started = s.activeTimer?.taskId === t.id || (x.actualByTask?.[t.id] || 0) > 0;
          const next = shiftedStart(t, nowMin(), m, { today: T, started });
          const patch = {};
          if (Math.abs(m - (Number(t.travelMinutes) || 0)) >= 5) patch.travelMinutes = m;
          if (next && next !== t.startTime) patch.startTime = next;
          if (!Object.keys(patch).length) continue;
          const prev = { travelMinutes: t.travelMinutes ?? null, startTime: t.startTime };
          actions.updateTask(t.id, patch);
          if (patch.startTime)
            showToast(`« ${t.title} » repoussée à ${next} : ${m} min de trajet depuis votre position (début prévu ${prev.startTime}).`, () => actions.updateTask(t.id, { ...prev, noAutoShift: T }), 10000);
        }
        for (const h of habits) {
          const lm = liveMinutes(h, l);
          const m = lm && roundUp5(lm);
          if (m && Math.abs(m - (Number(h.travelMinutes) || 0)) >= 5) actions.updateHabit(h.id, { travelMinutes: m });
        }
      } finally {
        busy.current = false;
      }
    };
    const first = setTimeout(run, 2500);
    window.addEventListener('stepstime-travel-refresh', run);
    const i = setInterval(run, EVERY);
    const vis = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearTimeout(first);
      clearInterval(i);
      document.removeEventListener('visibilitychange', vis);
      window.removeEventListener('stepstime-travel-refresh', run);
    };
  }, [actions]);
  // Nouveau lieu ou lieu modifié : recalcul peu après (#71).
  const places = travelTargets(state)
    .map((x) => x.locationUrl || x.location)
    .sort()
    .join('|');
  useEffect(() => {
    if (!places) return undefined;
    const tm = setTimeout(() => window.dispatchEvent(new Event('stepstime-travel-refresh')), 1500);
    return () => clearTimeout(tm);
  }, [places]);
  return null;
}
