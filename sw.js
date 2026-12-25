// Service worker : l'application fonctionne hors connexion.
// Stratégie « réseau d'abord » pour la page (les mises à jour arrivent dès qu'on est en ligne),
// avec repli sur le cache hors connexion ; « cache d'abord » pour les icônes et le manifeste.
const CACHE = 'stepstime-v12';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png', './icon-maskable-512.png', './apple-touch-icon.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== 'stepstime-prefs').map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      // Sans le cache HTTP (10 min sur GitHub Pages) : une nouvelle version s'affiche dès la réouverture.
      fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' })
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }
  e.respondWith(caches.match(req).then((hit) => hit || fetch(req)));
});

// ── Notifications : boutons d'action ─────────────────────────────────
// Tâche : « Démarrer » (lance le chronomètre) et « +10 min » ; habitude : « Fait » et « +10 min ».
const SUPABASE_URL = 'https://tnurudebdhfxnaeiwdfx.supabase.co';
const SUPABASE_KEY = 'sb_publishable_PEOI4Hr3kTUlW8YqeLNdbg__6mMYg_P';
const SNOOZE_MIN = 10;

/** Clé de base d'un rappel (sans le suffixe d'un report « |snooze|… »). */
const baseKey = (tag) => String(tag || '').split('|snooze|')[0];

function actionsFor(key) {
  if (/:depart:\d+$/.test(key)) return [{ action: 'route', title: '🧭 Itinéraire' }, { action: 'snooze', title: `+${SNOOZE_MIN} min` }];
  if (key.startsWith('t:') && /:relance\d*$/.test(key)) return [{ action: 'start', title: '▶ Démarrer' }, { action: 'later', title: '⏰ Reporter' }];
  if (key.startsWith('t:') && key.endsWith(':fin')) return [{ action: 'done', title: '✓ Terminée' }, { action: 'snooze', title: `+${SNOOZE_MIN} min` }];
  if (key.startsWith('t:')) return [{ action: 'start', title: '▶ Démarrer' }, { action: 'snooze', title: `+${SNOOZE_MIN} min` }];
  if (key.startsWith('h:')) return [{ action: 'done', title: '✓ Fait' }, { action: 'snooze', title: `+${SNOOZE_MIN} min` }];
  return [];
}

/** Sépare l'adresse et la signature « ?n=<appareil>.<signature> » ajoutée par le serveur. */
function splitUrl(raw) {
  const u = new URL(raw || './#/planner', self.registration.scope);
  const n = u.searchParams.get('n');
  u.searchParams.delete('n');
  const [device, sig] = n ? n.split('.') : [];
  return { url: u.href, device: device || null, sig: sig || null };
}

// Style des alertes choisi dans Out-Time (Réglages → Rappels), copié par la page dans le cache :
// alarm = vibration longue et nouvelle alerte à chaque rappel ; keep = reste affichée jusqu'au toucher.
async function notifPrefs() {
  try {
    const res = await (await caches.open('stepstime-prefs')).match('./__notif-prefs');
    if (res) return { alarm: true, keep: true, ...(await res.json()) };
  } catch {
    /* style par défaut */
  }
  return { alarm: true, keep: true };
}
function notifStyle(key, p) {
  const timed = key.startsWith('t:') || key.startsWith('h:') || key.startsWith('test');
  return {
    vibrate: p.alarm ? [600, 200, 600, 200, 600, 200, 1000] : [200, 100, 200],
    renotify: Boolean(p.alarm && key),
    requireInteraction: Boolean(p.keep && timed),
    silent: false,
  };
}

// Rappel envoyé par le serveur (application fermée). Si Out-Time est affiché à l'écran, le rappel
// apparaît déjà dans l'application : pas de notification en double (sauf rappel de test).
self.addEventListener('push', (e) => {
  let d = {};
  try {
    d = e.data ? e.data.json() : {};
  } catch {
    d = { title: 'Out-Time', body: e.data ? e.data.text() : '' };
  }
  const rowKey = String(d.tag || '');
  const key = baseKey(rowKey);
  const { url, device, sig } = splitUrl(d.url);
  e.waitUntil(
    Promise.all([self.clients.matchAll({ type: 'window', includeUncontrolled: true }), notifPrefs()]).then(([list, prefs]) => {
      // Rappels locaux actifs sur cet appareil + Out-Time à l'écran : l'application sonne déjà.
      // iPhone : toujours afficher (#83). Safari peut croire l'application à l'écran alors qu'elle est suspendue,
      // et une notification push non affichée peut faire annuler l'abonnement par iOS.
      const ios = /iPhone|iPad|iPod/.test(self.navigator.userAgent) || (/Macintosh/.test(self.navigator.userAgent) && self.navigator.maxTouchPoints > 1);
      const onScreen = list.some((c) => c.visibilityState === 'visible' && c.focused);
      if (!ios && onScreen && prefs.local !== false && !key.startsWith('test:')) return undefined;
      return self.registration.showNotification(d.title || 'Out-Time', {
        body: d.body || '',
        tag: key || undefined,
        icon: './icon-192.png',
        badge: './icon-192.png',
        actions: actionsFor(key),
        timestamp: Date.now(),
        ...notifStyle(key, prefs),
        data: { url, key, rowKey, device, sig },
      });
    })
  );
});

async function snoozeOnServer(data) {
  if (!data.device || !data.sig) return;
  try {
    await fetch(`${SUPABASE_URL}/rest/v1/rpc/push_snooze`, {
      method: 'POST',
      headers: { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_device: data.device, p_key: data.rowKey, p_sig: data.sig, p_minutes: SNOOZE_MIN }),
    });
  } catch {
    /* hors ligne : le rappel local (application ouverte) prend le relais */
  }
}

// Clic sur un rappel ou sur l'un de ses boutons.
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const data = e.notification.data || {};
  // Toucher une relance de tâche (iPhone : pas de boutons) ouvre le choix « Reporter ».
  const act = e.action || (/^t:.*:relance\d*$/.test(baseKey(data.key)) ? 'later' : '');
  e.waitUntil(
    (async () => {
      const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const client = list.find((c) => c.url.startsWith(self.registration.scope));
      // Alerte de départ : ouvre l'itinéraire Google Maps (liens Google Maps uniquement).
      const go = new URL(data.url || './', self.registration.scope).searchParams.get('go');
      if (go && act !== 'snooze' && /^https:\/\/(?:www\.google\.[a-z.]+\/maps|maps\.app\.goo\.gl\/|maps\.google\.[a-z.]+\/)/.test(go)) return self.clients.openWindow(go);
      if (act === 'snooze') {
        await snoozeOnServer(data);
        // Rappel local (application ouverte en arrière-plan) : reporté aussi.
        list.forEach((c) => c.postMessage({ type: 'stepstime-notif', act: 'snooze', key: data.key, minutes: SNOOZE_MIN }));
        return undefined;
      }
      if (act === 'start' || act === 'done' || act === 'later') {
        if (client) {
          client.postMessage({ type: 'stepstime-notif', act, key: data.key });
          return client.focus();
        }
        const target = new URL(`./?act=${act}&key=${encodeURIComponent(data.key || '')}#/${act === 'done' && !String(data.key || '').startsWith('t:') ? 'habits' : 'planner'}`, self.registration.scope).href;
        return self.clients.openWindow(target);
      }
      const url = new URL(data.url || './', self.registration.scope).href;
      if (client) return client.focus().then((c) => c.navigate?.(url) ?? c);
      return self.clients.openWindow(url);
    })()
  );
});
