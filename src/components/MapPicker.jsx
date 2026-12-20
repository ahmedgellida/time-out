// Placer un lieu sur une carte (#76) : carte OpenStreetMap (Leaflet, sans clé), repère fixe au centre.
// Utile quand Google Maps ne donne qu'un lien court (maps.app.goo.gl) dont la position n'est pas lisible.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { LocateFixed, MapPin, Search, X } from 'lucide-react';
import { VAGUE, geoAllowed, getLiveTravel } from '../lib/travel';
import { coordsOf } from '../lib/location';

const DEFAULT = [33.5731, -7.5898]; // Casablanca, si aucune position n'est connue
const toLL = (c) => (c ? c.split(',').map(Number) : null);

export default function MapPicker({ name = '', start = null, onPick, onClose }) {
  const box = useRef(null);
  const map = useRef(null);
  const [q, setQ] = useState(name);
  const [found, setFound] = useState(''); // nom du lieu trouvé par la recherche, proposé si aucun nom n'est saisi (#82)
  const [msg, setMsg] = useState(start ? 'Déplacez la carte pour mettre le repère sur le lieu exact.' : 'Google n’a pas donné la position de ce lieu : placez le repère sur le lieu exact.');

  useEffect(() => {
    const here = getLiveTravel().here;
    const center = toLL(start) || toLL(here) || DEFAULT;
    const m = L.map(box.current, { zoomControl: true, attributionControl: true }).setView(center, start ? 17 : here ? 15 : 12);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m);
    map.current = m;
    setTimeout(() => m.invalidateSize(), 150);
    if (start) return () => m.remove();
    // Aucun point connu (lien court, #77) : partir de la position actuelle, puis chercher le lieu par son nom autour.
    const near = new Promise((res) => {
      if (here || !geoAllowed() || !navigator.geolocation) return res();
      navigator.geolocation.getCurrentPosition(
        (p) => {
          if (map.current === m) m.setView([p.coords.latitude, p.coords.longitude], 15);
          res();
        },
        () => res(),
        { timeout: 8000, maximumAge: 120000 }
      );
    });
    // Noms personnels (« Bureau », « Maison ») : introuvables sur une carte, pas de recherche automatique.
    near.then(() => map.current === m && name.trim() && !VAGUE.test(name.trim()) && search(name));
    return () => m.remove();
  }, [start]);

  /** Recherche OpenStreetMap près du centre ; si le nom exact est introuvable, essaie avec moins de mots (« Bouskoura garrage » → « Bouskoura »). */
  const search = async (text = q) => {
    // Coordonnées collées (Google Maps : appui long sur la carte, puis toucher les coordonnées pour les copier) (#78).
    const c0 = coordsOf(String(text).replace(/[()]/g, ''));
    if (c0 && map.current) {
      map.current.setView(toLL(c0), 18);
      return setMsg('Repère placé sur les coordonnées collées : touchez « Ajouter ce lieu ».');
    }
    const words = String(text).trim().split(/\s+/).filter(Boolean);
    if (!words.length) return;
    setMsg('Recherche…');
    try {
      const c = map.current.getCenter();
      const vb = `&viewbox=${c.lng - 2},${c.lat + 2},${c.lng + 2},${c.lat - 2}&bounded=1`; // ~200 km autour du centre de la carte
      for (let n = words.length; n >= 1; n--) {
        const part = words.slice(0, n).join(' ');
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=fr${vb}&q=${encodeURIComponent(part)}`);
        const [hit] = res.ok ? await res.json() : [];
        if (!map.current) return;
        if (hit) {
          if (n === words.length) setFound(String(hit.name || hit.display_name || '').split(',')[0].trim());
          map.current.setView([Number(hit.lat), Number(hit.lon)], n === words.length ? 17 : 15);
          return setMsg(n === words.length ? 'Lieu trouvé : vérifiez, puis ajustez le repère si besoin.' : `« ${text} » introuvable tel quel : carte centrée sur « ${part} ». Déplacez la carte jusqu’au lieu exact.`);
        }
        if (n > 1) await new Promise((r) => setTimeout(r, 1100)); // 1 requête par seconde (règle OpenStreetMap)
      }
      setMsg('Lieu non trouvé : déplacez la carte vous-même jusqu’au lieu.');
    } catch {
      setMsg('Recherche indisponible : déplacez la carte vous-même.');
    }
  };
  const locate = () => {
    if (!navigator.geolocation) return setMsg('Position non disponible sur cet appareil.');
    navigator.geolocation.getCurrentPosition(
      (p) => map.current.setView([p.coords.latitude, p.coords.longitude], 17),
      () => setMsg('Position refusée ou introuvable.'),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };
  const pick = () => {
    const c = map.current.getCenter();
    onPick(`${c.lat.toFixed(5)},${c.lng.toFixed(5)}`, found);
  };

  return createPortal(
    <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()} className="map-picker fixed inset-0 z-[80] flex flex-col bg-white dark:bg-zinc-900" role="dialog" aria-label="Placer le lieu sur la carte">
      <div className="flex items-center gap-2 border-b border-zinc-200 p-2 dark:border-zinc-700" style={{ paddingTop: 'max(0.5rem, env(safe-area-inset-top))' }}>
        <button type="button" onClick={onClose} className="rounded p-1.5 text-zinc-500" title="Fermer">
          <X className="h-5 w-5" />
        </button>
        <form
          className="flex min-w-0 flex-1 items-center gap-1"
          onSubmit={(e) => {
            // Ne pas envoyer aussi le formulaire de la tâche (la carte est affichée dans ce formulaire) (#78).
            e.preventDefault();
            e.stopPropagation();
            // Fermer le clavier : les boutons du bas redeviennent visibles (#81).
            document.activeElement?.blur?.();
            // iPhone : après le clavier, la page peut rester décalée ; on la remet en haut (#82).
            setTimeout(() => window.scrollTo(0, 0), 300);
            search(q);
          }}
        >
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un lieu ou coller des coordonnées" className="min-w-0 flex-1 rounded-md border border-zinc-200 bg-white px-2 py-1.5 text-base sm:text-sm dark:border-zinc-700 dark:bg-zinc-800" />
          <button type="submit" className="rounded-md border border-zinc-200 p-1.5 dark:border-zinc-700" title="Chercher">
            <Search className="h-4 w-4" />
          </button>
        </form>
        <button type="button" onClick={locate} className="rounded-md border border-zinc-200 p-1.5 dark:border-zinc-700" title="Ma position">
          <LocateFixed className="h-4 w-4" />
        </button>
      </div>
      <div className="flex items-center gap-2 border-b border-zinc-200 bg-zinc-50 px-2 py-2 dark:border-zinc-700 dark:bg-zinc-800/60">
        <p className="map-picker-msg min-w-0 flex-1 text-xs text-zinc-600 dark:text-zinc-300">{msg}</p>
        <button type="button" onClick={pick} className="map-picker-ok shrink-0 rounded-md bg-indigo-600 px-3 py-2 text-sm font-semibold text-white shadow">
          Ajouter ce lieu
        </button>
      </div>
      <div className="relative flex-1">
        <div ref={box} className="absolute inset-0" />
        <MapPin className="pointer-events-none absolute left-1/2 top-1/2 z-[1000] h-9 w-9 -translate-x-1/2 -translate-y-full fill-red-500 text-red-700 drop-shadow" />
      </div>
    </div>,
    document.body
  );
}
