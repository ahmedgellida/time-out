// Voyant « Alertes application fermée » de l'en-tête (#84) : vert quand tout est en place pour recevoir
// les rappels Out-Time fermé, orange (ou rouge si bloquées) sinon, avec la raison.
import { useCallback, useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { openAlerts, useAlerts } from '../lib/alertsBus';
import { getReminderConfig, notifPermission, notifSupported } from '../lib/reminders';
import { currentSubscription, lastScheduleError, lastScheduleSync, pushSupported, supabaseReady } from '../lib/push';
import { isIOS, isStandalone } from '../lib/install';
import { cx } from './ui';

/**
 * État des alertes application fermée sur cet appareil :
 * { level: 'ok' | 'warn' | 'bad' | 'none', label, reason, fix: 'enable' | 'sync' | 'settings' }.
 * 'none' : impossible sur ce navigateur (pas de notifications push) : pas de voyant.
 */
export async function closedAlertsState() {
  if (isIOS() && !isStandalone()) return { level: 'warn', label: 'Alertes', reason: 'Installez Out-Time sur l’écran d’accueil (Partager › Sur l’écran d’accueil) pour recevoir les alertes.', fix: 'settings' };
  if (!notifSupported() || !pushSupported()) return { level: 'none' };
  const perm = notifPermission();
  if (perm === 'denied') return { level: 'bad', label: 'Bloquées', reason: 'Notifications bloquées : autorisez-les dans les réglages du téléphone (Notifications › Out-Time).', fix: 'settings' };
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
  const [st, setSt] = useState(null);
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

  const counts = useAlerts();
  const level = st?.level || 'none';
  // Point : alertes de l'appareil à régler, tâches à replanifier ou points à vérifier.
  const ok = (level === 'ok' || level === 'none') && !counts.replan && !counts.checks;
  const Icon = level === 'bad' ? BellOff : Bell;
  // Décision 5 : la cloche ouvre « Alertes du jour » (l'activation des alertes y figure dans « À vérifier »).
  const click = () => openAlerts();
  // Décision 3 : une cloche ; point ambre ou rouge si les alertes demandent une action sur cet appareil.
  const n = counts.replan + counts.checks;
  const label = n ? `Alertes du jour : ${n} point${n > 1 ? 's' : ''}` : 'Alertes du jour';
  return (
    <button
      type="button"
      onClick={click}
      title={label}
      aria-label={label}
      data-level={level}
      className="alerts-indicator relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
    >
      <Icon className="h-5 w-5" />
      {!ok && (
        <span
          className={cx(
            'absolute right-1.5 top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-white dark:ring-zinc-900',
            level === 'bad' || counts.replan ? 'bg-rose-500' : 'bg-[#FF835F]'
          )}
        />
      )}
    </button>
  );
}
