import { useState } from 'react';
import { useStore } from '../store/store';
import { reviewReminderOf } from '../lib/reviewReminder';
import { deadlineReminderOf } from '../lib/deadlines';
import { departureAlertOf } from '../lib/departures';
import { WEEKDAYS_LONG } from '../lib/constants';
import { AlertTriangle, Bell, BellOff, BellRing, Vibrate } from 'lucide-react';
import { alarmInApp, getReminderConfig, notifPermission, unlockAlarmAudio, notifSupported, setReminderConfig, systemNotify } from '../lib/reminders';
import { isIOS, isStandalone } from '../lib/install';
import { Button, Field, inputCls } from './ui';
import PushSection from './PushSection';
import AlertDiagnostic from './AlertDiagnostic';
import { disablePush } from '../lib/push';

/** Style des alertes (cet appareil) + marche à suivre pour la grande notification avec sonnerie. */
function AlertStyle({ cfg, save }) {
  const ios = isIOS();
  const Step = ({ children }) => <li className="pl-1">{children}</li>;
  const android = (
    <div>
      <p className="font-semibold text-zinc-700 dark:text-zinc-200">Android</p>
      <ol className="mt-1 list-decimal space-y-1 pl-4">
        <Step>Paramètres du téléphone → <b>Applications</b> → <b>Out-Time</b> (ou <b>Chrome</b> si Out-Time n’est pas installé) → <b>Notifications</b>.</Step>
        <Step>Touchez la catégorie des notifications de Out-Time (« Général » ou « Sites »).</Step>
        <Step>Activez <b>Afficher en haut de l’écran</b> (selon la marque : « Pop-up », « Notification flottante », « Contextuelle »), choisissez un <b>Son</b> (sonnerie) et activez le <b>Vibreur</b>.</Step>
        <Step>Activez aussi <b>Écran de verrouillage</b>, puis dans <b>Batterie</b> : « Sans restriction » (Out-Time et Chrome), sinon le téléphone en veille retarde les alertes.</Step>
        <Step>Samsung : Paramètres → Notifications → <b>Style des notifications contextuelles</b> → « Détaillé ».</Step>
      </ol>
    </div>
  );
  const iphone = (
    <div>
      <p className="font-semibold text-zinc-700 dark:text-zinc-200">iPhone (application installée sur l’écran d’accueil)</p>
      <ol className="mt-1 list-decimal space-y-1 pl-4">
        <Step>Réglages → <b>Notifications</b> → <b>Out-Time</b> → <b>Autoriser les notifications</b>.</Step>
        <Step>Cochez <b>Écran verrouillé</b>, <b>Centre de notifications</b> et <b>Bannières</b>, avec le style de bannière <b>Persistant</b> (elle reste en haut jusqu’à ce que vous la touchiez).</Step>
        <Step>Activez <b>Sons</b>. iOS utilise le son et la vibration des notifications du téléphone : on ne peut pas choisir une sonnerie pour une application web.</Step>
        <Step>Vérifiez qu’aucun mode <b>Concentration</b> (Ne pas déranger, Sommeil) ne bloque Out-Time.</Step>
      </ol>
    </div>
  );
  return (
    <div className="space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
      <div className="flex items-center gap-2 font-medium text-zinc-700 dark:text-zinc-200">
        <BellRing className="h-3.5 w-3.5" /> Style des alertes
      </div>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={cfg.alarm !== false} onChange={(e) => save({ alarm: e.target.checked })} />
        <span>
          <span className="font-medium text-zinc-700 dark:text-zinc-200">Alerte insistante</span>
          <span className="block text-zinc-500">Vibration longue, et le téléphone sonne et vibre à chaque rappel, même s’il en remplace un autre.</span>
        </span>
      </label>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={cfg.keep !== false} onChange={(e) => save({ keep: e.target.checked })} />
        <span>
          <span className="font-medium text-zinc-700 dark:text-zinc-200">Rester affichée jusqu’à ce que je la touche</span>
          <span className="block text-zinc-500">Pour les tâches et les événements (sur les appareils qui le permettent).</span>
        </span>
      </label>
      <SoundTest cfg={cfg} ios={ios} />
      <details open={ios} className="rounded-md border border-zinc-200 bg-white p-2.5 dark:border-zinc-700 dark:bg-zinc-900">
        <summary className="flex cursor-pointer items-center gap-1.5 font-medium text-indigo-700 dark:text-indigo-300">
          <Vibrate className="h-3.5 w-3.5" /> Grande notification en haut de l’écran, avec sonnerie : réglage du téléphone
        </summary>
        <div className="mt-2 space-y-3 text-zinc-600 dark:text-zinc-300">
          <p>
            L’affichage en haut de l’écran, la sonnerie et le vibreur se règlent dans le téléphone, une seule fois. Ensuite, touchez « Tester (application fermée) »
            ci-dessous et fermez Out-Time : l’alerte doit apparaître en haut, sonner et vibrer.
          </p>
          {ios ? (
            <>
              {iphone}
              {android}
            </>
          ) : (
            <>
              {android}
              {iphone}
            </>
          )}
        </div>
      </details>
    </div>
  );
}

/** Essai immédiat de l'alerte jouée quand Out-Time est ouvert (le toucher débloque aussi le son sur iPhone). */
function SoundTest({ cfg, ios }) {
  const [done, setDone] = useState(false);
  return (
    <div className="space-y-1.5">
      <Button
        size="sm"
        className="sound-test"
        onClick={() => {
          unlockAlarmAudio();
          alarmInApp(cfg);
          setDone(true);
        }}
      >
        <BellRing className="h-3.5 w-3.5" /> Tester le son et le vibreur
      </Button>
      {done && (
        <p className="text-zinc-500">
          {ios
            ? 'Vous devez entendre un carillon. Rien ? Montez le volume (boutons sur le côté). L’iPhone ne permet pas à une application web de vibrer longtemps : seuls de petits « tics » sont possibles quand Out-Time est ouvert. Application fermée, le son et la vibration viennent de Réglages → Notifications → Out-Time → Sons (voir ci-dessous).'
            : 'Vous devez entendre un carillon et sentir la vibration. Rien ? Montez le volume et vérifiez que le téléphone n’est pas en mode silencieux.'}
        </p>
      )}
    </div>
  );
}

/** Section « Rappels » des paramètres (réglages propres à cet appareil). */
/** Heures calmes : plage sans alertes complémentaires (ou sans aucune alerte avec « Silence total »). */
function QuietHours({ cfg, save }) {
  const on = cfg.quiet !== false;
  const sel = `${inputCls} !w-auto`;
  return (
    <div className="quiet-hours space-y-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
      <div className="flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2">
        <label className="flex min-w-0 flex-1 items-start gap-2">
          <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={on} onChange={(e) => save({ quiet: e.target.checked })} />
          <span className="text-zinc-500">
            <span className="font-medium text-zinc-700 dark:text-zinc-200">Heures calmes</span> : pas de rappel plus tôt, de relance, de fin de tâche ni de rappel des tâches sans heure
          </span>
        </label>
        <span className="flex items-center gap-1.5 max-sm:ml-6">
          <input type="time" aria-label="Début des heures calmes" className={sel} disabled={!on} value={cfg.quietFrom || '22:00'} onChange={(e) => e.target.value && save({ quietFrom: e.target.value })} />
          <span className="text-zinc-400">→</span>
          <input type="time" aria-label="Fin des heures calmes" className={sel} disabled={!on} value={cfg.quietTo || '07:00'} onChange={(e) => e.target.value && save({ quietTo: e.target.value })} />
        </span>
      </div>
      <label className="ml-6 flex items-start gap-2">
        <input type="checkbox" className="mt-0.5 accent-indigo-600" disabled={!on} checked={Boolean(cfg.quietStrict)} onChange={(e) => save({ quietStrict: e.target.checked })} />
        <span className="text-zinc-500">
          <span className="font-medium text-zinc-700 dark:text-zinc-200">Silence total</span> : aucune alerte, même pour une tâche ou un événement que vous avez placé à ces heures-là (sinon ses alertes de début restent actives)
        </span>
      </label>
    </div>
  );
}

/** Alertes complémentaires : plus tôt, relance, fin de tâche, tâches sans heure (chacune désactivable). */
function ExtraAlerts({ cfg, save }) {
  const times = cfg.untimedTimes || ['14:00', '18:00'];
  const setTime = (i, v) => save({ untimedTimes: times.map((x, j) => (j === i ? v : x)) });
  const row = 'flex flex-col gap-1.5 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-2';
  const sel = `${inputCls} !w-auto`;
  return (
    <div className="extra-alerts space-y-2.5 border-t border-zinc-200 pt-3 dark:border-zinc-700">
      <div className="font-medium text-zinc-700 dark:text-zinc-200">Alertes complémentaires</div>
      <div className={row}>
        <span className="min-w-0 flex-1 text-zinc-500">
          <span className="font-medium text-zinc-700 dark:text-zinc-200">Rappel plus tôt</span> : tâches et événements à heure fixe
        </span>
        <select className={`${sel} max-sm:self-start`} aria-label="Rappel plus tôt" value={Number(cfg.early) || 0} onChange={(e) => save({ early: Number(e.target.value) })}>
          <option value={0}>Non</option>
          <option value={30}>30 min avant</option>
          <option value={60}>1 h avant</option>
          <option value={120}>2 h avant</option>
          <option value={180}>3 h avant</option>
          <option value={1440}>La veille, même heure</option>
        </select>
      </div>
      <div className={row}>
        <label className="flex min-w-0 flex-1 items-start gap-2">
          <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={cfg.nudge !== false} onChange={(e) => save({ nudge: e.target.checked })} />
          <span className="text-zinc-500">
            <span className="font-medium text-zinc-700 dark:text-zinc-200">Relance si oubliée</span> : tant qu'elle n'est ni faite ni chronométrée après son heure
          </span>
        </label>
        <span className="flex flex-wrap items-center gap-1.5 max-sm:ml-6">
          <select className={sel} aria-label="Nombre de relances" disabled={cfg.nudge === false} value={Number(cfg.nudgeCount) || 5} onChange={(e) => save({ nudgeCount: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n} value={n}>{n === 1 ? '1 relance' : `${n} relances max`}</option>
            ))}
          </select>
          <select className={sel} aria-label="Intervalle des relances" disabled={cfg.nudge === false} value={Number(cfg.nudgeAfter) || 15} onChange={(e) => save({ nudgeAfter: Number(e.target.value) })}>
            {[10, 15, 30, 60].map((m) => (
              <option key={m} value={m}>{(Number(cfg.nudgeCount) || 5) > 1 ? `toutes les ${m < 60 ? `${m} min` : 'heures'}` : m < 60 ? `${m} min après` : '1 h après'}</option>
            ))}
          </select>
        </span>
      </div>
      <label className="flex items-start gap-2">
        <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={cfg.endAlert !== false} onChange={(e) => save({ endAlert: e.target.checked })} />
        <span className="text-zinc-500">
          <span className="font-medium text-zinc-700 dark:text-zinc-200">Fin de tâche</span> : quand la durée prévue est écoulée (« Terminée » ou +10 min)
        </span>
      </label>
      <div className={row}>
        <label className="flex min-w-0 flex-1 items-start gap-2">
          <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={cfg.untimed !== false} onChange={(e) => save({ untimed: e.target.checked })} />
          <span className="text-zinc-500">
            <span className="font-medium text-zinc-700 dark:text-zinc-200">Tâches sans heure</span> : rappel de celles du jour encore à faire
          </span>
        </label>
        <span className="flex items-center gap-1.5 max-sm:ml-6">
          {times.map((t, i) => (
            <input key={i} type="time" aria-label={`Rappel des tâches sans heure n° ${i + 1}`} className={sel} disabled={cfg.untimed === false} value={t} onChange={(e) => e.target.value && setTime(i, e.target.value)} />
          ))}
        </span>
      </div>
    </div>
  );
}

export default function ReminderSection() {
  const [cfg, setCfg] = useState(getReminderConfig);
  const [perm, setPerm] = useState(notifPermission);
  const [msg, setMsg] = useState('');
  const { state, actions } = useStore();
  const rr = reviewReminderOf(state.settings);
  const dr = deadlineReminderOf(state.settings);
  const da = departureAlertOf(state.settings);

  const save = (patch) => {
    const next = { ...cfg, ...patch };
    setCfg(next);
    setReminderConfig(next);
    window.dispatchEvent(new Event('stepstime-reminders-changed'));
  };

  const enable = async () => {
    let p = notifPermission();
    if (p === 'default') p = await Notification.requestPermission();
    setPerm(p);
    save({ enabled: true });
    setMsg(p === 'granted' ? 'Rappels activés sur cet appareil.' : "Rappels activés dans l'application seulement (notifications système refusées).");
  };

  const iosNeedsInstall = isIOS() && !isStandalone();

  return (
    <section>
      <h4 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-zinc-500">
        <Bell className="h-3.5 w-3.5" /> Rappels des tâches du jour
      </h4>
      <div className="space-y-3 rounded-lg bg-zinc-50 p-3 text-xs dark:bg-zinc-800/60">
        {cfg.enabled ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Prévenir avant la tâche">
                <select className={inputCls} value={cfg.lead} onChange={(e) => save({ lead: Number(e.target.value) })}>
                  {[0, 5, 10, 15, 30].map((m) => (
                    <option key={m} value={m}>
                      {m ? `${m} min avant` : "À l'heure"}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Résumé du matin">
                <div className="flex items-center gap-2">
                  <input type="checkbox" checked={cfg.morning} onChange={(e) => save({ morning: e.target.checked })} aria-label="Résumé du matin" />
                  <input type="time" className={inputCls} value={cfg.morningTime} disabled={!cfg.morning} onChange={(e) => e.target.value && save({ morningTime: e.target.value })} />
                </div>
              </Field>
              <Field label="Résumé du soir" hint="Fait, reste et programme de demain.">
                <div className="flex items-center gap-2">
                  <input type="checkbox" checked={cfg.evening !== false} onChange={(e) => save({ evening: e.target.checked })} aria-label="Résumé du soir" />
                  <input type="time" className={inputCls} value={cfg.eveningTime || '21:00'} disabled={cfg.evening === false} onChange={(e) => e.target.value && save({ eveningTime: e.target.value })} />
                </div>
              </Field>
            </div>
            <label className="flex items-start gap-2">
              <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={cfg.exact !== false} disabled={!cfg.lead} onChange={(e) => save({ exact: e.target.checked })} />
              <span className="text-zinc-500">
                <span className="font-medium text-zinc-700 dark:text-zinc-200">Deuxième alerte à l'heure exacte</span> : en plus de l'alerte {cfg.lead ? `${cfg.lead} min avant` : 'à l’heure'}, une
                nouvelle alerte quand la tâche ou l'événement commence (même application fermée).
              </span>
            </label>
            <QuietHours cfg={cfg} save={save} />
            <ExtraAlerts cfg={cfg} save={save} />
            <AlertStyle cfg={cfg} save={save} />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                onClick={async () => {
                  const ok = await systemNotify({ key: 'test', title: 'Out-Time : rappel de test', body: 'Les notifications fonctionnent sur cet appareil.' });
                  setMsg(ok ? 'Notification de test envoyée.' : "Notification impossible : autorisez-les dans le navigateur (icône à gauche de l'adresse).");
                }}
              >
                <Bell className="h-3.5 w-3.5" /> Tester
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  save({ enabled: false });
                  disablePush().catch(() => {});
                  setMsg('Rappels désactivés sur cet appareil.');
                }}
              >
                <BellOff className="h-3.5 w-3.5" /> Désactiver
              </Button>
            </div>
            <PushSection cfg={cfg} save={save} />
          </>
        ) : (
          <Button size="sm" variant="primary" onClick={enable} disabled={iosNeedsInstall}>
            <Bell className="h-3.5 w-3.5" /> Activer les rappels sur cet appareil
          </Button>
        )}

        {perm === 'denied' && (
          <p className="flex gap-1.5 text-amber-700 dark:text-amber-400">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
            Notifications bloquées : les rappels s'affichent seulement dans l'application. Autorisez-les dans les réglages du site pour les recevoir en arrière-plan.
          </p>
        )}
        {!notifSupported() && !iosNeedsInstall && <p className="text-amber-700 dark:text-amber-400">Ce navigateur ne gère pas les notifications : rappels dans l'application seulement.</p>}
        {iosNeedsInstall && <p className="text-amber-700 dark:text-amber-400">Sur iPhone, installez d'abord Out-Time sur l'écran d'accueil (Partager → Sur l'écran d'accueil), puis activez les rappels depuis l'application installée.</p>}
        {msg && <p className="text-indigo-600 dark:text-indigo-400">{msg}</p>}
        <AlertDiagnostic />
        <div className="flex flex-wrap items-start gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
          <input
            type="checkbox"
            className="mt-0.5 accent-indigo-600"
            checked={rr.enabled}
            onChange={(e) => actions.updateSettings({ reviewReminder: { ...rr, enabled: e.target.checked } })}
            aria-label="Rappel de revue hebdomadaire"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-zinc-700 dark:text-zinc-200">Rappel de revue hebdomadaire</span>
              <select
                className={inputCls + ' !w-auto'}
                value={rr.day}
                disabled={!rr.enabled}
                onChange={(e) => actions.updateSettings({ reviewReminder: { ...rr, day: Number(e.target.value) } })}
                aria-label="Jour du rappel"
              >
                {WEEKDAYS_LONG.map((d, i) => (
                  <option key={d} value={i}>
                    {d.toLowerCase()}
                  </option>
                ))}
              </select>
              <input
                type="time"
                className={inputCls + ' !w-auto'}
                value={rr.time}
                disabled={!rr.enabled}
                onChange={(e) => e.target.value && actions.updateSettings({ reviewReminder: { ...rr, time: e.target.value } })}
                aria-label="Heure du rappel"
              />
            </div>
            <span className="mt-1 block text-zinc-500">
              Si la revue de la semaine n'est pas enregistrée, un rappel arrive au jour et à l'heure choisis (puis une fois par jour jusqu'à dimanche) ; le lundi matin,
              rattrapage pour la semaine écoulée. Réglage commun à tous vos appareils ; la notification suit les rappels de cet appareil.
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-start gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
          <input
            type="checkbox"
            className="mt-0.5 accent-indigo-600"
            checked={dr.enabled}
            onChange={(e) => actions.updateSettings({ deadlineReminder: { ...dr, enabled: e.target.checked } })}
            aria-label="Rappel des échéances"
          />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-zinc-700 dark:text-zinc-200">Rappel des échéances</span>
              <select
                className={inputCls + ' !w-auto'}
                value={dr.days}
                disabled={!dr.enabled}
                onChange={(e) => actions.updateSettings({ deadlineReminder: { ...dr, days: Number(e.target.value) } })}
                aria-label="Délai du rappel"
              >
                {[1, 2, 3, 5, 7, 14].map((n) => (
                  <option key={n} value={n}>
                    {n} jour{n > 1 ? 's' : ''} avant
                  </option>
                ))}
              </select>
            </div>
            <span className="mt-1 block text-zinc-500">
              Étapes et objectifs non terminés : carte « Échéances » sur le tableau de bord, et notification à l'heure du résumé du matin quand une date approche, arrive ou
              est dépassée (une fois à chaque stade). Réglage commun à tous vos appareils.
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-start gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-medium text-zinc-700 dark:text-zinc-200">Alerte avant un départ</span>
              <select
                className={inputCls + ' !w-auto'}
                value={da.days}
                onChange={(e) => actions.updateSettings({ departureAlert: { ...da, days: Number(e.target.value) } })}
                aria-label="Délai de l'alerte avant un départ"
              >
                {[7, 14, 21, 30].map((n) => (
                  <option key={n} value={n}>
                    {n} jours avant
                  </option>
                ))}
              </select>
            </div>
            <span className="mt-1 block text-zinc-500">
              Périodes communes « tâches aussi » (page Événements) : bandeau quand une étape ou un objectif tombe pendant l'absence ou dans les {da.after} jours qui suivent le retour,
              avec proposition de date ; notification à J-7 et J-2 si le rappel des échéances est activé.
            </span>
          </div>
        </div>
        <label className="flex items-start gap-2 border-t border-zinc-200 pt-3 dark:border-zinc-700">
          <input
            type="checkbox"
            className="mt-0.5 accent-indigo-600"
            checked={state.settings.reportReminder !== false}
            onChange={(e) => actions.updateSettings({ reportReminder: e.target.checked })}
          />
          <span>
            <span className="font-medium text-zinc-700 dark:text-zinc-200">Rappel du bilan mensuel</span>
            <span className="block text-zinc-500">
              Du 1er au 7 du mois, un bandeau propose le bilan du mois écoulé jusqu'à ce que vous l'ouvriez ; avec les rappels activés, une notification est aussi envoyée
              une fois, à l'heure du résumé du matin. Réglage commun à tous vos appareils.
            </span>
          </span>
        </label>
        <p className="text-zinc-500">
          Un rappel par tâche planifiée et par événement avec une heure, et un résumé le matin. Sans les rappels application fermée, ils fonctionnent tant que Out-Time est ouvert (onglet ou application, même
          en arrière-plan). Réglage propre à chaque appareil.
        </p>
      </div>
    </section>
  );
}
