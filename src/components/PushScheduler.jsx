import { useEffect, useRef } from 'react';
import { useStore } from '../store/store';
import { refreshDevice, supabaseReady, syncPushSchedule } from '../lib/push';
import { subscribeStatus } from '../lib/sync';

/**
 * Tient à jour le programme des rappels serveur (application fermée) : à l'ouverture, 20 s après
 * une modification (3 s), en passant en arrière-plan, toutes les 30 min et quand les réglages de rappel changent. Ne rend rien.
 */
export default function PushScheduler() {
  const { state, idx } = useStore();
  const ref = useRef({ state, idx });
  ref.current = { state, idx };
  const timer = useRef(null);
  const running = useRef(false);

  const run = async () => {
    if (running.current || !supabaseReady() || navigator.onLine === false) return;
    running.current = true;
    try {
      await syncPushSchedule(ref.current.state, ref.current.idx);
      localStorage.removeItem('stepstime-push-error');
    } catch (e) {
      // Erreur gardée pour le diagnostic (#83) ; nouvel essai au prochain déclencheur.
      localStorage.setItem('stepstime-push-error', JSON.stringify({ at: new Date().toISOString(), message: e?.message || String(e) }));
    } finally {
      running.current = false;
      window.dispatchEvent(new Event('stepstime-push-status')); // voyant des alertes (#84)
    }
  };

  useEffect(() => {
    refreshDevice()
      .catch(() => {})
      .finally(run);
    const onCfg = () => refreshDevice().catch(() => {}).finally(run);
    window.addEventListener('stepstime-reminders-changed', onCfg);
    window.addEventListener('stepstime-push', run);
    // iPhone : l'application est suspendue dès qu'on la quitte. Le programme est donc envoyé tout de suite
    // quand elle passe en arrière-plan (sans attendre le délai après une modification) et à chaque retour (#83).
    const onVis = () => {
      if (document.visibilityState === 'hidden') {
        clearTimeout(timer.current);
        run();
      } else refreshDevice().catch(() => {}).finally(run);
    };
    document.addEventListener('visibilitychange', onVis);
    window.addEventListener('pagehide', run);
    const i = setInterval(run, 30 * 60000);
    let was = supabaseReady();
    const unsub = subscribeStatus(() => {
      const now = supabaseReady();
      if (now && !was) run();
      was = now;
    });
    return () => {
      window.removeEventListener('stepstime-reminders-changed', onCfg);
      window.removeEventListener('stepstime-push', run);
      document.removeEventListener('visibilitychange', onVis);
      window.removeEventListener('pagehide', run);
      clearInterval(i);
      unsub();
    };
  }, []);

  useEffect(() => {
    if (!supabaseReady()) return;
    clearTimeout(timer.current);
    timer.current = setTimeout(run, 3000); // court : l'application peut être fermée juste après la modification (#83)
    return () => clearTimeout(timer.current);
  }, [state]);

  return null;
}
