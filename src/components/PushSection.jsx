import { useEffect, useState } from 'react';
import { CloudOff, RefreshCw, Send, Smartphone } from 'lucide-react';
import { currentSubscription, disablePush, enablePush, pushSupported, sendTestPush, supabaseReady } from '../lib/push';
import { Button } from './ui';

/** Bloc « Rappels même application fermée » (dans les réglages des rappels). */
export default function PushSection({ cfg, save }) {
  const [on, setOn] = useState(null); // null : vérification en cours
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    currentSubscription()
      .then((s) => setOn(Boolean(s)))
      .catch(() => setOn(false));
  }, []);

  const act = async (fn, okText) => {
    setBusy(true);
    setMsg('');
    try {
      await fn();
      setMsg(okText);
    } catch (e) {
      setMsg(e.message);
    } finally {
      setBusy(false);
    }
  };

  const ready = supabaseReady();

  return (
    <div className="space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
      <div className="flex items-center gap-2 font-medium text-zinc-700 dark:text-zinc-200">
        <Smartphone className="h-3.5 w-3.5" /> Rappels même application fermée
        {on && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">Actifs</span>}
      </div>
      {!pushSupported() ? (
        <p className="text-amber-700 dark:text-amber-400">Ce navigateur ne gère pas les notifications push. Sur iPhone : installez Out-Time sur l'écran d'accueil (iOS 16.4 ou plus).</p>
      ) : !ready ? (
        <p className="flex gap-1.5 text-zinc-500">
          <CloudOff className="h-3.5 w-3.5 shrink-0" /> Nécessite la synchronisation Supabase (section « Synchronisation PC ↔ téléphone »).
        </p>
      ) : (
        <>
          <p className="text-zinc-500">
            Le serveur Supabase envoie chaque rappel à son heure, même si Out-Time est fermé. Le programme des 3 prochains jours est mis à jour à chaque modification, depuis
            n'importe lequel de vos appareils.
          </p>
          <div className="flex flex-wrap gap-2">
            {on ? (
              <>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    act(async () => {
                      window.dispatchEvent(new Event('stepstime-push'));
                      await sendTestPush();
                    }, 'Test programmé : fermez Out-Time, la notification arrive dans la minute.')
                  }
                >
                  <Send className="h-3.5 w-3.5" /> Tester (application fermée)
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(async () => { await disablePush(); setOn(false); }, 'Rappels serveur désactivés sur cet appareil.')}>
                  Désactiver sur cet appareil
                </Button>
              </>
            ) : (
              <Button
                size="sm"
                variant="primary"
                disabled={busy || on === null}
                onClick={() =>
                  act(async () => {
                    await enablePush();
                    setOn(true);
                    window.dispatchEvent(new Event('stepstime-push'));
                  }, 'Rappels serveur activés sur cet appareil.')
                }
              >
                {busy ? <RefreshCw className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />} Activer sur cet appareil
              </Button>
            )}
          </div>
          <label className="flex items-start gap-2">
            <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={Boolean(cfg.pushDiscreet)} onChange={(e) => save({ pushDiscreet: e.target.checked })} />
            <span className="text-zinc-500">
              <span className="font-medium text-zinc-700 dark:text-zinc-200">Notifications discrètes</span> : le serveur ne reçoit pas les titres de vos tâches (« Une tâche
              commence bientôt »). Sinon, titres et horaires des 3 prochains jours sont stockés en clair dans votre projet Supabase, le temps de l'envoi.
            </span>
          </label>
        </>
      )}
      {msg && <p className="text-indigo-600 dark:text-indigo-400">{msg}</p>}
    </div>
  );
}
