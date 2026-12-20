// Trajet calculé depuis la position actuelle (#70), sans clé d'API :
// géocodage OpenStreetMap (Nominatim) si le lien Google Maps ne donne pas la position,
// itinéraire en voiture OSRM (sans la circulation). Seuls la position et le lieu sont envoyés, au moment du calcul.
import { minToTime, timeToMin, todayISO } from './dates';
import { coordsOf, parseMapsShare } from './location';

const GEO_KEY = 'stepstime-geo-cache2'; // v2 (#72) : recherches limitées autour de la position
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(GEO_KEY)) || {};
  } catch {
    return {};
  }
};

/** Position connue d'un lieu sans réseau (lien Google Maps complet, coordonnées, cache) : « lat,lng » ou null. */
export function knownCoords(location, url) {
  const cached = read()[String(location || '').trim().toLowerCase()];
  return (url && parseMapsShare(url)?.coords) || coordsOf(location) || (cached && !cached.startsWith('!') ? cached : null);
}

/** Noms qui désignent un lieu personnel : introuvables sur une carte, il faut leur lien Google Maps. */
export const VAGUE = /^(ma |la |le |mon )?(maison|domicile|chez moi|home|bureau|travail|boulot|école|ecole|parents|famille)$/i;

/** Position d'un lieu (géocodage OpenStreetMap si besoin, mis en cache sur l'appareil). */
export async function placeCoords(location, url, near = null) {
  const known = knownCoords(location, url);
  if (known) return known;
  const name = String(location || '').trim();
  if (!name || name === 'Lieu Google Maps' || VAGUE.test(name)) return null;
  const key = name.toLowerCase();
  const cache = read();
  // Lieu non trouvé récemment : pas de nouvelle recherche pendant 24 h.
  if (cache[key]?.startsWith('!') && Date.now() - Number(cache[key].slice(1)) < 86400000) return null;
  // Recherche limitée à ~200 km autour de la position (#72) : « Maison » ne doit pas tomber sur un homonyme lointain.
  let box = '';
  if (near) {
    const [lat, lng] = near.split(',').map(Number);
    box = `&viewbox=${lng - 2},${lat + 2},${lng + 2},${lat - 2}&bounded=1`;
  }
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=fr${box}&q=${encodeURIComponent(name)}`);
  if (!res.ok) throw new Error('Recherche du lieu indisponible.');
  const [hit] = await res.json();
  cache[key] = hit ? `${Number(hit.lat).toFixed(5)},${Number(hit.lon).toFixed(5)}` : `!${Date.now()}`;
  localStorage.setItem(GEO_KEY, JSON.stringify(cache));
  return hit ? cache[key] : null;
}

/** Minutes arrondies aux 5 min supérieures (au moins 5). */
export const roundUp5 = (m) => Math.max(5, Math.ceil(m / 5) * 5);

const routeCache = new Map();
/** Durée en voiture entre deux positions « lat,lng » (minutes, arrondie aux 5 min). */
export async function routeMinutes(from, to) {
  const r3 = (c) => c.split(',').map((x) => Number(x).toFixed(3)).join(',');
  const id = `${r3(from)}>${r3(to)}`;
  const hit = routeCache.get(id);
  if (hit && Date.now() - hit.at < 10 * 60000) return hit.min;
  const [a, b] = from.split(',');
  const [c, d] = to.split(',');
  const res = await fetch(`https://router.project-osrm.org/route/v1/driving/${Number(b)},${Number(a)};${Number(d)},${Number(c)}?overview=false`);
  if (!res.ok) throw new Error('Calcul d’itinéraire indisponible.');
  const j = await res.json();
  if (j.code !== 'Ok' || !j.routes?.length) throw new Error('Aucun itinéraire en voiture trouvé.');
  const min = roundUp5(j.routes[0].duration / 60);
  routeCache.set(id, { min, at: Date.now() });
  return min;
}

const GEO_OK = 'stepstime-geo-ok';
/** La position a déjà été obtenue sur cet appareil (accord donné). */
export const geoAllowed = () => localStorage.getItem(GEO_OK) === '1';

/** Position actuelle « lat,lng ». ask = false : seulement si l'autorisation est déjà accordée (aucune demande). */
export async function currentPosition(ask = true) {
  if (!navigator.geolocation) throw new Error('Position non disponible sur cet appareil.');
  if (!ask) {
    try {
      const p = await navigator.permissions?.query({ name: 'geolocation' });
      // iPhone (application installée) : l'état peut rester « prompt » après un accord ; on se fie alors au dernier succès (#72).
      if (p && (p.state === 'denied' || (p.state === 'prompt' && !geoAllowed()))) return null;
    } catch {
      /* navigateur sans l'API des autorisations : on tente */
    }
  }
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (p) => {
        localStorage.setItem(GEO_OK, '1');
        resolve(`${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}`);
      },
      (e) => {
        if (e?.code === 1) localStorage.removeItem(GEO_OK); // refusée
        return ask ? reject(new Error('Position refusée ou introuvable.')) : resolve(null);
      },
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 120000 }
    )
  );
}

/** Trajet depuis la position actuelle vers un lieu (minutes). */
export async function travelFromHere(location, url, ask = true) {
  const here = await currentPosition(ask);
  if (!here) return null;
  const dest = await placeCoords(location, url, here);
  if (!dest) throw new Error('Lieu introuvable sur la carte : collez un lien Google Maps du lieu.');
  return routeMinutes(here, dest);
}

/**
 * Tâche à repousser (#70) : si en partant maintenant on arrive après son début, nouvelle heure de début
 * (arrivée arrondie aux 5 min). Seulement aujourd'hui, pour une tâche à faire, non commencée, dont le début
 * est dans les 3 prochaines heures (ou dépassé de moins d'1 h). Sinon null.
 */
export function shiftedStart(task, nowMin, travel, { today = todayISO(), started = false } = {}) {
  if (!task?.startTime || task.date !== today || started || !(travel > 0)) return null;
  if (task.status === 'done' || task.status === 'postponed' || task.sharedFrom || task.noAutoShift === today) return null; // « Annuler » : plus de décalage ce jour-là
  const start = timeToMin(task.startTime);
  if (start - nowMin > 180 || nowMin - start > 60) return null;
  const arrival = nowMin + travel;
  if (arrival <= start) return null;
  const next = Math.ceil(arrival / 5) * 5;
  return next < 1440 ? minToTime(next) : null;
}

// ── Temps de trajet en direct pour tous les lieux du plan (#71) ─────────────────────────────
const placeKey = (location, url) => url || `n:${String(location || '').trim().toLowerCase()}`;
let live = { here: null, at: 0, minutes: {}, missing: {}, same: {}, status: 'idle' }; // minutes : clé du lieu → minutes (voiture)
const subs = new Set();
const setLive = (p) => {
  live = { ...live, ...p };
  subs.forEach((f) => f(live));
};
export const getLiveTravel = () => live;
export function subscribeLiveTravel(f) {
  subs.add(f);
  return () => subs.delete(f);
}
/** Minutes de trajet depuis la position actuelle vers le lieu d'un élément (null si inconnu). */
/** Lieu introuvable sur la carte (nom trop vague) : il faut son lien Google Maps. */
export const liveMissing = (item, l = live) => Boolean(item?.location && l.missing?.[placeKey(item.location, item.locationUrl)]);
/** Autre lieu (nom différent) placé au même endroit, à ~100 m près (#74) : souvent « Ma position » touché ailleurs que sur place. */
export const liveSameAs = (item, l = live) => (item?.location ? l.same?.[placeKey(item.location, item.locationUrl)] || null : null);
/** Distance en mètres entre deux positions « lat,lng ». */
export function distanceM(a, b) {
  const [la1, lo1] = a.split(',').map(Number);
  const [la2, lo2] = b.split(',').map(Number);
  const r = Math.PI / 180;
  const x = (lo2 - lo1) * r * Math.cos(((la1 + la2) / 2) * r);
  const y = (la2 - la1) * r;
  return Math.sqrt(x * x + y * y) * 6371000;
}
/** Lieux de noms différents à moins de 150 m l'un de l'autre (#74, #75) : clé du lieu → nom de l'autre lieu. */
export function samePlaces(dests) {
  const out = {};
  for (const d of dests) {
    const other = dests.find((o) => o !== d && o.name.trim().toLowerCase() !== d.name.trim().toLowerCase() && distanceM(d.c, o.c) < 150);
    if (other) out[d.key] = other.name;
  }
  return out;
}
export const liveMinutes = (item, l = live) => (item?.location || item?.locationUrl ? l.minutes[placeKey(item.location, item.locationUrl)] ?? null : null);

/** Éléments du plan dont on affiche le trajet : tâches à faire (aujourd'hui et à venir, ou sans date) et événements actifs. */
export function travelTargets(state, today = todayISO()) {
  const out = [];
  for (const t of state.tasks || []) {
    if (!t.location || t.status === 'done' || t.status === 'postponed' || (t.date && t.date < today)) continue;
    out.push(t);
  }
  for (const h of state.habits || []) if (h.location && !h.archived) out.push(h);
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/**
 * Recalcule les trajets depuis la position actuelle vers tous les lieux du plan : une seule requête d'itinéraires
 * (OSRM « table ») ; les lieux sans position connue sont cherchés (OpenStreetMap, au plus 3 par passage, 1 par seconde).
 * ask = false : rien si la position n'est pas déjà autorisée.
 */
export async function refreshLiveTravel(state, ask = false) {
  const places = new Map();
  for (const x of travelTargets(state)) places.set(placeKey(x.location, x.locationUrl), { location: x.location, url: x.locationUrl });
  if (!places.size) return live;
  setLive({ status: 'busy' });
  try {
    const here = await currentPosition(ask);
    if (!here) return setLive({ status: 'off' }), live;
    const dests = [];
    const missing = {};
    let lookups = 0;
    for (const [key, p] of places) {
      let c = knownCoords(p.location, p.url);
      if (!c && lookups < 3) {
        if (lookups) await sleep(1100);
        lookups += 1;
        c = await placeCoords(p.location, p.url, here).catch(() => null);
      }
      if (c) dests.push({ key, c, name: p.location || '' });
      else missing[key] = true;
    }
    if (!dests.length) return setLive({ here, at: Date.now(), minutes: {}, missing, same: {}, status: 'ok' }), live;
    const ll = (c) => c.split(',').map(Number).reverse().join(',');
    const res = await fetch(`https://router.project-osrm.org/table/v1/driving/${[here, ...dests.map((d) => d.c)].map(ll).join(';')}?sources=0&annotations=duration`);
    if (!res.ok) throw new Error('Calcul d’itinéraire indisponible.');
    const j = await res.json();
    const row = j.durations?.[0] || [];
    const minutes = {};
    dests.forEach((d, i) => {
      const s = row[i + 1];
      if (s != null) minutes[d.key] = Math.max(1, Math.round(s / 60));
    });
    setLive({ here, at: Date.now(), minutes, missing, same: samePlaces(dests), status: 'ok' });
  } catch {
    setLive({ status: 'error' });
  }
  return live;
}
