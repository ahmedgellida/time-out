// Out-Time : fonction d'envoi des notifications push (Supabase Edge Function « send-reminders »).
// Appelée chaque minute par public.push_dispatch() (pg_cron) avec les rappels arrivés à l'heure.
// Ne lit ni n'écrit la base : elle reçoit les rappels et les transmet aux navigateurs abonnés.
//
// Secrets à définir (Edge Functions → Secrets) : VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, CRON_SECRET.
// Déploiement : « Verify JWT » désactivé ; l'accès est protégé par l'en-tête x-cron-secret.

const env = (k: string) => (Deno.env.get(k) ?? '').trim();
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });

// Bibliothèque chargée au premier appel autorisé : une erreur de configuration est renvoyée
// en clair au lieu de faire planter la fonction.
// deno-lint-ignore no-explicit-any
let webpushReady: Promise<any> | null = null;
async function loadWebpush() {
  const { default: webpush } = await import('npm:web-push@3.6.7');
  webpush.setVapidDetails('https://ahmedgellida.github.io/time-out/', env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
  return webpush;
}

type Item = { tag: string; title: string; body?: string; url?: string; subscription: unknown };

Deno.serve(async (req) => {
  const secret = env('CRON_SECRET');
  if (!secret) return json({ error: 'Secret CRON_SECRET absent : ajoutez-le dans Edge Functions → Secrets.' }, 500);
  if (req.headers.get('x-cron-secret') !== secret) return json({ error: 'Accès refusé' }, 403);

  let webpush;
  try {
    webpush = await (webpushReady ??= loadWebpush());
  } catch (e) {
    webpushReady = null;
    return json({ error: 'Configuration VAPID invalide (VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY)', detail: String((e as Error)?.message ?? e) }, 500);
  }

  const { items = [] } = (await req.json().catch(() => ({}))) as { items?: Item[] };
  const results = await Promise.allSettled(
    items.map((it) =>
      webpush.sendNotification(
        it.subscription,
        JSON.stringify({ title: it.title, body: it.body ?? '', tag: it.tag, url: it.url ?? './#/planner' }),
        { TTL: 900, urgency: 'high' },
      )
    ),
  );
  const failed = results
    .map((r, i) => (r.status === 'rejected' ? { tag: items[i].tag, status: (r.reason as { statusCode?: number })?.statusCode ?? null } : null))
    .filter(Boolean);
  if (failed.length) console.log('Envois en échec', JSON.stringify(failed));
  return json({ ok: true, sent: results.length - failed.length, failed });
});
