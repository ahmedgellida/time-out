import { useEffect, useState } from 'react';
import { BellRing, X } from 'lucide-react';
import { useUI } from '../store/store';
import { getReminderConfig, notifPermission, notifSupported, setReminderConfig, systemNotify } from '../lib/reminders';
import { currentSubscription, enablePush, pushSupported, supabaseReady } from '../lib/push';
import { isIOS, isStandalone } from '../lib/install';
import { Button, IconButton } from './ui';

const LATER_KEY = 'stepstime-alerts-later'; // « Plus tard » : jusqu'à la prochaine ouverture
const HIDE_KEY = 'stepstime-alerts-hidden'; // « Ne plus afficher » : propre à cet appareil

/**
 * État des alertes sur cet appareil :
 *  'ios-install' : iPhone hors application installée (notifications impossibles) ;
 *  'off'         : rappels non activés ou notifications pas encore autorisées ;
 *  'denied'      : notifications bloquées dans le navigateur ;
 *  'closed'      : rappels actifs, mais pas « application fermée » alors que c'est possible (connecté à Supabase) ;
 *  'ok'          : tout est en place (ou rien de plus n'est possible ici).
 */
/** Partie immédiate de l'état (sans interroger l'abonnement push) : évite que le bandeau apparaisse après coup. */
export function alertsStatusNow() {
  if (isIOS() && !isStandalone()) return 'ios-install';
  if (!notifSupported()) return 'ok';
  const perm = notifPermission();
  if (perm === 'denied') return 'denied';
  if (!getReminderConfig().enabled || perm !== 'granted') return 'off';
  return 'ok';
}

export async function alertsStatus() {
  if (isIOS() && !isStandalone()) return 'ios-install';
  if (!notifSupported()) return 'ok';
  const perm = notifPermission();
  if (perm === 'denied') return 'denied';
  if (!getReminderConfig().enabled || perm !== 'granted') return 'off';
  if (pushSupported() && supabaseReady()) {
    const sub = await currentSubscription().catch(() => null);
    if (!sub) return 'closed';
  }
  return 'ok';
}

/** Active tout ce qui est possible sur cet appareil ; renvoie un message à afficher. */
export async function enableAlerts() {
  let p = notifPermission();
  if (p === 'default') p = await Notification.requestPermission();
  if (p !== 'granted') return { ok: false, text: 'Notifications refusées. Autorisez-les dans les réglages du navigateur pour ce site, puis réessayez.' };
  setReminderConfig({ ...getReminderConfig(), enabled: true });
  window.dispatchEvent(new Event('stepstime-reminders-changed'));
  let closed = false;
  let warn = '';
  if (pushSupported() && supabaseReady()) {
    try {
      await enablePush();
      window.dispatchEvent(new Event('stepstime-push'));
      closed = true;
    } catch (e) {
      warn = ` Alertes application fermée : ${e.message}`;
    }
  }
  await systemNotify({
    key: 'test',
    title: 'Out-Time : alertes activées',
    body: closed ? 'Vous serez prévenu de vos tâches et événements, même application fermée.' : 'Vous serez prévenu de vos tâches et événements quand Out-Time est ouvert.',
    url: './#/today',
  });
  return {
    ok: true,
    text: closed
      ? 'Alertes activées, y compris application fermée. Pour qu’elles s’affichent en grand en haut de l’écran avec sonnerie : Réglages ⚙ → Rappels → « Grande notification en haut de l’écran ».'
      : supabaseReady()
        ? `Alertes activées quand Out-Time est ouvert.${warn}`
        : 'Alertes activées quand Out-Time est ouvert. Pour les recevoir application fermée, connectez-vous (bouton « Se connecter »), puis revenez ici.',
    closed,
  };
}

/** Bandeau : les alertes ne sont pas activées sur cet appareil. Un bouton fait tout. */
export default function AlertsBanner() {
  const { openModal } = useUI();
  const [status, setStatus] = useState(alertsStatusNow);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDE_KEY) === '1' || sessionStorage.getItem(LATER_KEY) === '1');

  useEffect(() => {
    let live = true;
    const check = () => alertsStatus().then((s) => live && setStatus(s));
    check();
    window.addEventListener('stepstime-reminders-changed', check);
    window.addEventListener('stepstime-sync', check);
    window.addEventListener('focus', check);
    return () => {
      live = false;
      window.removeEventListener('stepstime-reminders-changed', check);
      window.removeEventListener('stepstime-sync', check);
      window.removeEventListener('focus', check);
    };
  }, []);

  if (hidden || !status || (status === 'ok' && !msg)) return null;
  const hide = (forever) => {
    if (forever) localStorage.setItem(HIDE_KEY, '1');
    else sessionStorage.setItem(LATER_KEY, '1');
    setHidden(true);
  };
  const go = async () => {
    setBusy(true);
    try {
      const r = await enableAlerts();
      setMsg(r.text);
      setStatus(await alertsStatus());
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const text = {
    'ios-install': 'Sur iPhone, les alertes ne marchent que dans l’application installée : Safari → Partager → « Sur l’écran d’accueil », puis ouvrez Out-Time depuis son icône.',
    off: 'Les alertes ne sont pas activées sur cet appareil : vous ne serez pas prévenu de vos tâches ni de vos événements.',
    denied:
      'Les notifications sont bloquées pour Out-Time. Débloquez-les : sur ordinateur, icône à gauche de l’adresse → Notifications → Autoriser ; sur Android, appui long sur l’icône de l’application → Infos → Notifications.',
    closed: 'Les alertes ne fonctionnent que lorsque Out-Time est ouvert. Activez-les aussi application fermée.',
    ok: '',
  }[status];

  return (
    <div className="mb-6 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-100">
      <div className="flex flex-wrap items-center gap-3">
        <BellRing className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 basis-56">{msg || text}</span>
        {(status === 'off' || status === 'closed') && (
          <Button size="sm" variant="primary" disabled={busy} onClick={go}>
            {busy ? 'Activation…' : status === 'closed' ? 'Activer application fermée' : 'Activer les alertes'}
          </Button>
        )}
        {status === 'denied' && (
          <Button size="sm" onClick={() => setStatus(null) || alertsStatus().then(setStatus)}>
            J’ai débloqué
          </Button>
        )}
        {status === 'ok' && msg && !supabaseReady() && (
          <Button size="sm" onClick={() => openModal('account')}>
            Se connecter
          </Button>
        )}
        {status !== 'ok' && (
          <Button size="sm" variant="ghost" onClick={() => hide(true)} title="Ne plus afficher sur cet appareil">
            Ne plus afficher
          </Button>
        )}
        <IconButton title="Fermer" onClick={() => (status === 'ok' ? setMsg('') : hide(false))}>
          <X />
        </IconButton>
      </div>
    </div>
  );
}
