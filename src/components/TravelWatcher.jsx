import { useEffect, useRef } from 'react';
import { useStore } from '../store/store';
import { timeToMin, todayISO } from '../lib/dates';
import { habitsForDay } from '../lib/habits';
import { shiftedStart, travelFromHere } from '../lib/travel';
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
      const soon = (time) => time && timeToMin(time) - n <= 180 && n - timeToMin(time) <= 60;
      const tasks = s.tasks.filter((t) => t.date === T && t.travelAuto && t.location && soon(t.startTime) && t.status !== 'done' && t.status !== 'postponed');
      const habits = habitsForDay(s, T).filter((h) => h.travelAuto && h.location && soon(h.time));
      if (!tasks.length && !habits.length) return;
      busy.current = true;
      try {
        for (const t of tasks) {
          const m = await travelFromHere(t.location, t.locationUrl, false).catch(() => null);
          if (!m) continue;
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
          const m = await travelFromHere(h.location, h.locationUrl, false).catch(() => null);
          if (m && Math.abs(m - (Number(h.travelMinutes) || 0)) >= 5) actions.updateHabit(h.id, { travelMinutes: m });
        }
      } finally {
        busy.current = false;
      }
    };
    const first = setTimeout(run, 4000);
    const i = setInterval(run, EVERY);
    const vis = () => document.visibilityState === 'visible' && run();
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearTimeout(first);
      clearInterval(i);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [actions]);
  return null;
}
