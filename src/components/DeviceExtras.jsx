import { useEffect, useRef, useState } from 'react';
import { BellRing, Palette } from 'lucide-react';
import { useStore } from '../store/store';
import { DAY_NOTICE_KEY, clearDayNotice, dayNoticeOn, showDayNotice } from '../lib/dayNotice';
import { Field, inputCls } from './ui';

const MODE_KEY = 'stepstime-theme-mode';
export const themeMode = () => localStorage.getItem(MODE_KEY) || 'manual';
const DARK_FROM = 19 * 60; // thème « selon l'heure » : sombre de 19:00 à 07:00
const DARK_TO = 7 * 60;

/** Thème automatique (comme l'appareil, ou selon l'heure) et notification « Ma journée » : tâches de fond. */
export function DeviceAutomation() {
  const { state, actions } = useStore();
  const [mode, setMode] = useState(themeMode);
  useEffect(() => {
    const upd = () => setMode(themeMode());
    window.addEventListener('stepstime-theme-mode', upd);
    window.addEventListener('storage', upd);
    return () => {
      window.removeEventListener('stepstime-theme-mode', upd);
      window.removeEventListener('storage', upd);
    };
  }, []);
  useEffect(() => {
    if (mode === 'manual') return undefined;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const d = new Date();
      const m = d.getHours() * 60 + d.getMinutes();
      const dark = mode === 'system' ? mq.matches : m >= DARK_FROM || m < DARK_TO;
      actions.setTheme(dark ? 'dark' : 'light');
    };
    apply();
    mq.addEventListener?.('change', apply);
    const id = setInterval(apply, 60000);
    document.addEventListener('visibilitychange', apply);
    return () => {
      mq.removeEventListener?.('change', apply);
      clearInterval(id);
      document.removeEventListener('visibilitychange', apply);
    };
  }, [mode, actions]);

  // « Ma journée » : mise à jour en quittant l'application, et toutes les 5 min pendant qu'elle est ouverte.
  const tasksRef = useRef(state.tasks);
  tasksRef.current = state.tasks;
  useEffect(() => {
    const run = () => dayNoticeOn() && showDayNotice(tasksRef.current).catch(() => {});
    const onVis = () => document.visibilityState === 'hidden' && run();
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', run);
    const id = setInterval(run, 5 * 60000);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', run);
      clearInterval(id);
    };
  }, []);
  return null;
}

/** Réglages de cet appareil : thème automatique, notification « Ma journée ». */
export function DeviceSection() {
  const { state } = useStore();
  const [mode, setModeState] = useState(themeMode);
  const [notice, setNotice] = useState(dayNoticeOn);
  const [msg, setMsg] = useState('');
  const setMode = (m) => {
    localStorage.setItem(MODE_KEY, m);
    setModeState(m);
    window.dispatchEvent(new Event('stepstime-theme-mode'));
  };
  const toggleNotice = async (on) => {
    setMsg('');
    if (!on) {
      localStorage.removeItem(DAY_NOTICE_KEY);
      setNotice(false);
      clearDayNotice().catch(() => {});
      return;
    }
    if (typeof Notification === 'undefined') {
      setMsg("Ce navigateur n'affiche pas de notifications. Sur iPhone : ouvrez Out-Time depuis son icône sur l'écran d'accueil.");
      return;
    }
    const perm = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    if (perm !== 'granted') {
      setMsg('Notifications refusées : autorisez-les dans les réglages du téléphone (Notifications › Out-Time).');
      return;
    }
    localStorage.setItem(DAY_NOTICE_KEY, '1');
    setNotice(true);
    const shown = await showDayNotice(state.tasks, { force: true }).catch(() => false);
    setMsg(shown ? 'Notification affichée : elle se met à jour chaque fois que vous quittez l’application.' : '');
  };
  return (
    <section>
      <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
        <Palette className="h-3.5 w-3.5" /> Cet appareil
      </h4>
      <div className="space-y-3 rounded-lg bg-zinc-50 p-3 dark:bg-zinc-800/60">
        <Field label="Thème" hint={mode === 'time' ? 'Sombre de 19:00 à 07:00, clair le reste de la journée.' : mode === 'system' ? 'Suit le mode clair / sombre réglé sur le téléphone ou l’ordinateur.' : 'Bouton soleil / lune en haut de l’écran.'}>
          <select className={inputCls} value={mode} onChange={(e) => setMode(e.target.value)}>
            <option value="manual">Manuel (bouton soleil / lune)</option>
            <option value="system">Comme l'appareil</option>
            <option value="time">Selon l'heure (sombre le soir)</option>
          </select>
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-indigo-600" checked={notice} onChange={(e) => toggleNotice(e.target.checked)} />
          <span>
            <span className="flex items-center gap-1.5 font-medium">
              <BellRing className="h-3.5 w-3.5" /> Notification « Ma journée »
            </span>
            <span className="block text-[11px] text-zinc-500">
              Prochaine tâche et temps restant, visibles sur l'écran verrouillé ; mise à jour quand vous quittez l'application, sans son.
            </span>
          </span>
        </label>
        {msg && <p className="text-xs text-indigo-700 dark:text-indigo-300">{msg}</p>}
      </div>
    </section>
  );
}
