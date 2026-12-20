// Lieux choisis dans Google Maps (#65) : lecture d'un lien partagé, liens et mini-carte, sans clé d'API.

const MAPS_RE = /https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|(?:www\.)?google\.[a-z.]+\/maps|maps\.google\.[a-z.]+)[^\s<>"']*/i;
const COORDS_RE = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;

/** Le texte contient-il un lien Google Maps ? */
export const hasMapsLink = (text) => MAPS_RE.test(String(text || ''));

const plus = (s) => {
  try {
    return decodeURIComponent(String(s).replace(/\+/g, ' ')).trim();
  } catch {
    return String(s).replace(/\+/g, ' ').trim();
  }
};

/** Coordonnées « lat, lng » d'un texte, sinon null. */
export function coordsOf(text) {
  const m = COORDS_RE.exec(String(text || ''));
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? `${lat},${lng}` : null;
}

/**
 * Lit un partage Google Maps (« Nom\nAdresse\nhttps://maps.app.goo.gl/… » ou un lien complet).
 * Renvoie { url, name, coords } ou null s'il n'y a pas de lien Google Maps.
 */
export function parseMapsShare(text) {
  const raw = String(text || '');
  const m = MAPS_RE.exec(raw);
  if (!m) return null;
  const url = m[0].replace(/[).,;]+$/, '');
  const lines = raw
    .replace(m[0], '\n')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let name = lines.slice(0, 2).join(', ');
  let coords = null;
  try {
    const u = new URL(url);
    const p = u.pathname;
    const d3 = /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(p + u.search);
    const at = /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(p);
    if (d3) coords = `${Number(d3[1])},${Number(d3[2])}`;
    // « @lat,lng » est le centre de la carte affichée : ce n'est le lieu que pour un lien /place/ (#75) ;
    // dans un lien de recherche, c'est souvent la position de l'utilisateur.
    else if (at && /\/place\//.test(p)) coords = `${Number(at[1])},${Number(at[2])}`;
    const place = /\/(?:place|search)\/([^/@]+)/.exec(p);
    const q = u.searchParams.get('q') || u.searchParams.get('query') || u.searchParams.get('destination');
    if (!coords && q && coordsOf(q)) coords = coordsOf(q);
    if (!name) {
      if (place && !coordsOf(plus(place[1]))) name = plus(place[1]);
      else if (q && !coordsOf(q)) name = plus(q);
    }
    if (!coords && place && coordsOf(plus(place[1]))) coords = coordsOf(plus(place[1]));
  } catch {
    /* lien illisible : on garde le lien tel quel */
  }
  return { url, name: name.slice(0, 200), coords };
}

/** Lien qui ouvre le lieu dans Google Maps (le lien choisi, sinon une recherche). */
export const mapsUrl = (location, url) =>
  url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location || '')}`;

/** Page Google Maps pour choisir un lieu (en partant du texte déjà saisi). */
export const pickUrl = (location) => {
  const q = String(location || '').trim();
  return q && !hasMapsLink(q) ? mapsUrl(q) : 'https://www.google.com/maps';
};

/** Mini-carte Google Maps intégrable (sans clé) : position du lien, sinon le nom. */
export function embedUrl(location, url) {
  const c = (url && parseMapsShare(url)?.coords) || coordsOf(location);
  const q = c || String(location || '').trim();
  return q ? `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=15&output=embed` : null;
}

const norm = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();

/**
 * Lieux déjà utilisés dans les tâches et les événements (#66) : [{ location, locationUrl, count }],
 * les plus fréquents puis les plus récents d'abord ; filtrés par le texte saisi (sans accents ni casse).
 */
export function knownPlaces(state, query = '', limit = 6) {
  const by = new Map();
  for (const x of [...(state.tasks || []), ...(state.habits || [])]) {
    const name = String(x.location || '').trim();
    if (!name) continue;
    const k = norm(name);
    const at = x.updatedAt || 0;
    const cur = by.get(k);
    if (!cur) by.set(k, { location: name, locationUrl: x.locationUrl || null, count: 1, at, urlAt: x.locationUrl ? at : -1 });
    else {
      cur.count += 1;
      if (at > cur.at) {
        cur.at = at;
        cur.location = name;
      }
      // Le lien Google Maps le plus récent l'emporte.
      if (x.locationUrl && at >= cur.urlAt) {
        cur.locationUrl = x.locationUrl;
        cur.urlAt = at;
      }
    }
  }
  const q = norm(query);
  return [...by.values()]
    .filter((p) => !q || (norm(p.location).includes(q) && norm(p.location) !== q))
    .sort((a, b) => b.count - a.count || b.at - a.at)
    .slice(0, limit)
    .map(({ location, locationUrl, count }) => ({ location, locationUrl, count }));
}

/** Itinéraire Google Maps vers le lieu (#67) : position du lien, sinon le nom, sinon le lien lui-même. */
export function directionsUrl(location, url) {
  const c = (url && parseMapsShare(url)?.coords) || coordsOf(location);
  const name = String(location || '').trim();
  const dest = c || (name && name !== 'Lieu Google Maps' ? name : '');
  if (!dest) return url || null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest)}`;
}

/** Temps de trajet proposés (minutes). */
export const TRAVEL_CHOICES = [0, 5, 10, 15, 20, 30, 45, 60, 90, 120];

// ── Lieux d'une activité obligatoire (#80) : [{ id, name, url }] ───────────────────────────
/** Lien Google Maps d'une position « lat,lng ». */
export const coordsUrl = (c) => `https://www.google.com/maps/search/?api=1&query=${c}`;

/** Lieux d'une activité obligatoire, au format des suggestions du champ Lieu. */
export const commitmentPlaces = (c) =>
  (c?.places || []).filter((p) => String(p.name || '').trim()).map((p) => ({ location: p.name.trim(), locationUrl: p.url || null }));

/**
 * Ajoute le lieu d'une tâche aux lieux d'une activité (même nom = même lieu ; un lien manquant est complété).
 * Renvoie la nouvelle liste, ou null si rien ne change.
 */
export function addPlaceTo(places = [], { location, locationUrl }, id = () => Math.random().toString(36).slice(2, 10)) {
  const name = String(location || '').trim();
  if (!name) return null;
  const i = places.findIndex((p) => norm(p.name) === norm(name));
  if (i < 0) return [...places, { id: id(), name, url: locationUrl || null }];
  if (locationUrl && places[i].url !== locationUrl) return places.map((p, k) => (k === i ? { ...p, url: locationUrl } : p));
  return null;
}
