// Voyant « Alertes application fermée » de l'en-tête (#84) : vert quand tout est en place pour recevoir
// les rappels Time-Out fermé, orange (ou rouge si bloquées) sinon, avec la raison.
import { useCallback, useEffect, useState } from 'react';
import { BellOff, BellRing } from 'lucide-react';
import { useUI } from '../store/store';
import { getReminderConfig, notifPermission, notifSupported } from '../lib/reminders';
import { currentSubscription, lastScheduleError, lastScheduleSync, pushSupported, supabaseReady } from '../lib/push';
import { isIOS, isStandalone } from '../lib/install';
import { enableAlerts } from './AlertsBanner';
import { cx } from './ui';

/**
 * État des alertes application fermée sur cet appareil :
 * { level: 'ok' | 'warn' | 'bad' | 'none', label, reason, fix: 'enable' | 'sync' | 'settings' }.
 * 'none' : impossible sur ce navigateur (pas de notifications push) : pas de voyant.
 */
export async function closedAlertsState() {
  if (isIOS() && !isStandalone()) return { level: 'warn', label: 'Alertes', reason: 'Installez Time-Out sur l’écran d’accueil (Partager › Sur l’écran d’accueil) pour recevoir les alertes.', fix: 'settings' };
  if (!notifSupported() || !pushSupported()) return { level: 'none' };
  const perm = notifPermission();
  if (perm === 'denied') return { level: 'bad', label: 'Bloquées', reason: 'Notifications bloquées : autorisez-les dans les réglages du téléphone (Notifications › Time-Out).', fix: 'settings' };
  if (!getReminderConfig().enabled || perm !== 'granted') return { level: 'warn', label: 'À activer', reason: 'Alertes non activées sur cet appareil : touchez pour les activer.', fix: 'enable' };
  if (!supabaseReady()) return { level: 'warn', label: 'App ouverte', reason: 'Alertes seulement application ouverte : connectez la synchronisation pour les recevoir application fermée.', fix: 'sync' };
  const sub = await currentSubscription().catch(() => null);
  if (!sub) return { level: 'warn', label: 'À réactiver', reason: 'Abonnement aux notifications perdu : touchez pour réactiver les alertes application fermée.', fix: 'enable' };
  const err = lastScheduleError();
  const sync = lastScheduleSync();
  if (err && (!sync || err.at > sync.at)) return { level: 'warn', label: 'À vérifier', reason: `Envoi des rappels au serveur en échec : ${err.message}`, fix: 'settings' };
  if (sync && sync.mine === false) return { level: 'warn', label: 'À réactiver', reason: 'Cet appareil n’est plus enregistré sur le serveur : touchez pour réactiver les alertes.', fix: 'enable' };
  if (!sync) return { level: 'warn', label: 'En cours', reason: 'Envoi des rappels au serveur en cours…', fix: 'settings' };
  const at = new Date(sync.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  return { level: 'ok', label: 'OK', reason: `Alertes application fermée : OK (${sync.n} rappel${sync.n > 1 ? 's' : ''} programmé${sync.n > 1 ? 's' : ''}, mis à jour à ${at}).`, fix: 'settings' };
}

export default function AlertsIndicator() {
  const { openModal } = useUI();
  const [st, setSt] = useState(null);
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(() => {
    closedAlertsState().then(setSt).catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const onVis = () => document.visibilityState === 'visible' && refresh();
    const evs = ['stepstime-push-status', 'stepstime-push', 'stepstime-reminders-changed'];
    evs.forEach((e) => window.addEventListener(e, refresh));
    document.addEventListener('visibilitychange', onVis);
    const i = setInterval(refresh, 60000);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, refresh));
      document.removeEventListener('visibilitychange', onVis);
      clearInterval(i);
    };
  }, [refresh]);

  if (!st || st.level === 'none') return null;
  const ok = st.level === 'ok';
  const Icon = ok ? BellRing : BellOff;
  const click = async () => {
    if (st.fix === 'enable') {
      // Toucher = geste de l'utilisateur : l'iPhone accepte alors le réabonnement.
      setBusy(true);
      try {
        await enableAlerts();
      } finally {
        setBusy(false);
        refresh();
      }
      return;
    }
    openModal('settings', { section: st.fix === 'sync' ? 'sync' : 'reminders' });
  };
  return (
    <button
      type="button"
      onClick={click}
      disabled={busy}
      title={st.reason}
      aria-label={st.reason}
      className={cx(
        'alerts-indicator flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold ring-1 ring-inset',
        ok && 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30',
        st.level === 'warn' && 'bg-amber-50 text-amber-700 ring-amber-300 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30',
        st.level === 'bad' && 'bg-rose-50 text-rose-700 ring-rose-300 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30'
      )}
      data-level={st.level}
    >
      <Icon className={cx('h-3.5 w-3.5', busy && 'animate-pulse')} />
      <span>{busy ? '…' : st.label}</span>
    </button>
  );
}
