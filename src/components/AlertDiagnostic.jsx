import { useState } from 'react';
import { CheckCircle2, RefreshCw, Stethoscope, XCircle, AlertTriangle } from 'lucide-react';
import { useStore } from '../store/store';
import { addDays, todayISO } from '../lib/dates';
import { EXACT_SUFFIX, getReminderConfig, notifPermission, wantsExact } from '../lib/reminders';
import { currentSubscription, lastScheduleError, lastScheduleSync, pushDiagnostic, pushSupported, supabaseReady, syncPushSchedule } from '../lib/push';
import { Button } from './ui';

const hm = (iso) => (iso ? new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '');
const when = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  const day = d.toDateString() === new Date().toDateString() ? "aujourd'hui" : d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
  return `${day} à ${hm(iso)}`;
};
const minusLead = (date, time, lead) => {
  const [h, m] = time.split(':').map(Number);
  const d = new Date(`${date}T00:00:00`);
  d.setHours(h, m - (lead || 0), 0, 0);
  return d;
};

function Line({ ok, warn, children }) {
  const Icon = ok ? CheckCircle2 : warn ? AlertTriangle : XCircle;
  const color = ok ? 'text-emerald-600 dark:text-emerald-400' : warn ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400';
  return (
    <li className="flex gap-1.5">
      <Icon className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${color}`} />
      <span className="min-w-0">{children}</span>
    </li>
  );
}

/**
 * « Une alerte n'est pas arrivée ? » : état des rappels sur cet appareil et, pour chaque tâche à
 * heure fixe d'hier et d'aujourd'hui, si le serveur l'a programmée puis envoyée.
 */
export default function AlertDiagnostic() {
  const { state, idx } = useStore();
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = async (resync = false) => {
    setBusy(true);
    const cfg = getReminderConfig();
    const out = { cfg, perm: notifPermission(), push: pushSupported(), ready: supabaseReady(), sub: null, server: null, error: '' };
    try {
      out.sub = Boolean(await currentSubscription().catch(() => null));
      if (out.ready) {
        if (resync) await syncPushSchedule(state, idx);
        out.server = await pushDiagnostic();
      }
    } catch (e) {
      out.error = e.message;
    }
    out.synced = lastScheduleSync();
    out.syncError = lastScheduleError();
    setRes(out);
    setBusy(false);
  };

  // Tâches (et habitudes) à heure fixe d'hier et d'aujourd'hui, avec la trace serveur correspondante.
  const rows = () => {
    if (!res) return [];
    const today = todayISO();
    const days = [addDays(today, -1), today];
    const items = res.server?.items || [];
    const habitTime = Object.fromEntries((state.habits || []).map((h) => [h.id, h.time]));
    const out = [];
    for (const t of state.tasks) {
      if (!days.includes(t.date) || !t.startTime) continue;
      const keys = [`t:${t.id}:${t.startTime}`];
      if (t.habitId && habitTime[t.habitId] === t.startTime) keys.push(`h:${t.habitId}:${t.date}`);
      const base = { id: t.id, date: t.date, time: t.startTime, title: t.title, done: t.status === 'done' };
      const pre = { ...base, row: items.find((r) => keys.includes(r.key)), expected: minusLead(t.date, t.startTime, res.cfg.lead) };
      const exact = wantsExact(res.cfg) ? { ...base, row: items.find((r) => keys.some((k) => k + EXACT_SUFFIX === r.key)), expected: minusLead(t.date, t.startTime, 0) } : null;
      out.push({ ...pre, exact });
    }
    return out.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  };

  const status = (r) => {
    const now = Date.now();
    if (r.row?.sent_at) return { ok: true, text: `envoyée par le serveur ${when(r.row.sent_at)}` };
    if (r.row) return new Date(r.row.fire_at).getTime() > now ? { ok: true, text: `programmée pour ${when(r.row.fire_at)}` } : { warn: true, text: `programmée pour ${when(r.row.fire_at)}, pas encore envoyée` };
    if (r.expected.getTime() > now) return { warn: true, text: `pas encore programmée (alerte attendue ${when(r.expected.toISOString())})` };
    if (r.done) return { warn: true, text: 'terminée avant l’heure : pas d’alerte serveur' };
    return { text: `aucune trace sur le serveur (alerte attendue ${when(r.expected.toISOString())})` };
  };

  const s = res?.server;
  const mine = s?.devices.find((d) => d.id === s.deviceId);
  const list = rows();

  return (
    <details className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-700" onToggle={(e) => e.currentTarget.open && !res && run()}>
      <summary className="flex cursor-pointer items-center gap-2 font-medium text-zinc-700 dark:text-zinc-200">
        <Stethoscope className="h-3.5 w-3.5" /> Une alerte n'est pas arrivée ? Diagnostic
      </summary>
      <div className="mt-3 space-y-3">
        {!res ? (
          <p className="text-zinc-500">Vérification…</p>
        ) : (
          <>
            <ul className="space-y-1.5">
              <Line ok={res.perm === 'granted'}>
                Notifications {res.perm === 'granted' ? 'autorisées' : res.perm === 'denied' ? 'bloquées dans les réglages du navigateur/téléphone' : 'pas encore autorisées'} sur cet appareil
              </Line>
              <Line ok={res.cfg.enabled}>Rappels {res.cfg.enabled ? 'activés' : 'non activés'} sur cet appareil (application ouverte)</Line>
              <Line ok={!res.cfg.lead || wantsExact(res.cfg)} warn>
                Les alertes arrivent <b>{res.cfg.lead || 0} min avant</b> l'heure de la tâche{wantsExact(res.cfg) ? ', puis à l’heure exacte' : ''} (une tâche à 20:30 sonne à{' '}
                {minusLead(todayISO(), '20:30', res.cfg.lead).toTimeString().slice(0, 5)}
                {wantsExact(res.cfg) ? ' et à 20:30' : ''})
              </Line>
              <Line ok={res.ready}>{res.ready ? 'Synchronisation Supabase connectée' : 'Synchronisation Supabase non connectée : pas d’alerte quand l’application est fermée'}</Line>
              {res.ready && (
                <>
                  <Line ok={res.sub && Boolean(mine)}>
                    {!res.push
                      ? 'Ce navigateur ne gère pas les alertes application fermée'
                      : !res.sub
                        ? 'Alertes application fermée non activées sur cet appareil'
                        : mine
                          ? `Cet appareil est inscrit au serveur (${mine.label})`
                          : 'Abonnement présent mais appareil inconnu du serveur : désactivez puis réactivez les alertes'}
                  </Line>
                  {res.syncError && (
                    <Line ok={false}>
                      {`Dernier envoi du programme en échec ${when(res.syncError.at)} : ${res.syncError.message}`}
                    </Line>
                  )}
                  <Line ok={Boolean(res.synced)} warn>
                    {res.synced
                      ? `Programme envoyé au serveur depuis cet appareil ${when(res.synced.at)} (${res.synced.n} alerte${res.synced.n > 1 ? 's' : ''}, ${res.synced.devices} appareil${res.synced.devices > 1 ? 's' : ''})`
                      : 'Programme jamais envoyé depuis cet appareil'}
                  </Line>
                  {s && (
                    <Line ok={Boolean(s.lastSent) && Date.now() - new Date(s.lastSent).getTime() < 3 * 86400000} warn>
                      {s.lastSent ? `Dernière alerte envoyée par le serveur (tous appareils) : ${when(s.lastSent)}` : 'Le serveur n’a envoyé aucune alerte ces 3 derniers jours'}
                    </Line>
                  )}
                  {s && (
                    <li className="text-zinc-500">
                      Appareils inscrits : {s.devices.length ? s.devices.map((d) => `${d.label}${d.id === s.deviceId ? ' (celui-ci)' : ''}`).join(' · ') : 'aucun'}
                    </li>
                  )}
                </>
              )}
            </ul>
            {res.error && <p className="text-rose-600 dark:text-rose-400">{res.error}</p>}

            {res.ready && s && (
              <div>
                <p className="mb-1 font-medium text-zinc-700 dark:text-zinc-200">Tâches à heure fixe d'hier et d'aujourd'hui, sur cet appareil</p>
                {list.length ? (
                  <ul className="space-y-1">
                    {list.map((r) => {
                      const st = status(r);
                      const sx = r.exact && status(r.exact);
                      return (
                        <Line key={r.id} ok={st.ok && (!sx || sx.ok)} warn={(st.ok || st.warn) && (!sx || sx.ok || sx.warn)}>
                          <span className="font-medium">
                            {r.date === todayISO() ? '' : 'Hier '}
                            {r.time} · {r.title}
                          </span>{' '}
                          — {sx ? `avant : ${st.text} · à l'heure : ${sx.text}` : st.text}
                        </Line>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-zinc-500">Aucune tâche avec une heure de début hier ou aujourd'hui.</p>
                )}
                <p className="mt-1 text-zinc-500">
                  « Envoyée » mais rien vu : le téléphone l'a bloquée ou retardée (économie de batterie, notifications de l'application coupées). « Aucune trace » : aucun appareil
                  connecté n'a envoyé le programme à temps, ou le serveur n'a pas tourné.
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={busy} onClick={() => run(false)}>
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} /> Vérifier à nouveau
              </Button>
              {res.ready && (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(true)}>
                  Envoyer le programme maintenant
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </details>
  );
}
