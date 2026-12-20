// Trajet calculé depuis la position actuelle (#70), sans clé d'API :
// géocodage OpenStreetMap (Nominatim) si le lien Google Maps ne donne pas la position,
// itinéraire en voiture OSRM (sans la circulation). Seuls la position et le lieu sont envoyés, au moment du calcul.
import { minToTime, timeToMin, todayISO } from './dates';
import { coordsOf, parseMapsShare } from './location';

const GEO_KEY = 'stepstime-geo-cache';
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(GEO_KEY)) || {};
  } catch {
    return {};
  }
};

/** Position connue d'un lieu sans réseau (lien Google Maps complet, coordonnées, cache) : « lat,lng » ou null. */
export function knownCoords(location, url) {
  return (url && parseMapsShare(url)?.coords) || coordsOf(location) || read()[String(location || '').trim().toLowerCase()] || null;
}

/** Position d'un lieu (géocodage OpenStreetMap si besoin, mis en cache sur l'appareil). */
export async function placeCoords(location, url) {
  const known = knownCoords(location, url);
  if (known) return known;
  const name = String(location || '').trim();
  if (!name || name === 'Lieu Google Maps') return null;
  const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=fr&q=${encodeURIComponent(name)}`);
  if (!res.ok) throw new Error('Recherche du lieu indisponible.');
  const [hit] = await res.json();
  if (!hit) return null;
  const c = `${Number(hit.lat).toFixed(5)},${Number(hit.lon).toFixed(5)}`;
  const cache = read();
  cache[name.toLowerCase()] = c;
  localStorage.setItem(GEO_KEY, JSON.stringify(cache));
  return c;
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

/** Position actuelle « lat,lng ». ask = false : seulement si l'autorisation est déjà accordée (aucune demande). */
export async function currentPosition(ask = true) {
  if (!navigator.geolocation) throw new Error('Position non disponible sur cet appareil.');
  if (!ask) {
    try {
      const p = await navigator.permissions?.query({ name: 'geolocation' });
      if (p && p.state !== 'granted') return null;
    } catch {
      /* navigateur sans l'API des autorisations : on tente */
    }
  }
  return new Promise((resolve, reject) =>
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(`${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}`),
      () => (ask ? reject(new Error('Position refusée ou introuvable.')) : resolve(null)),
      { enableHighAccuracy: false, timeout: 15000, maximumAge: 120000 }
    )
  );
}

/** Trajet depuis la position actuelle vers un lieu (minutes). */
export async function travelFromHere(location, url, ask = true) {
  const here = await currentPosition(ask);
  if (!here) return null;
  const dest = await placeCoords(location, url);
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
