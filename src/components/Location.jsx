import { useEffect, useMemo, useState } from 'react';
import { Car, Crosshair, History, Link2, MapPin, X } from 'lucide-react';
import { Field, cx, inputCls } from './ui';
import { TRAVEL_CHOICES, coordsOf, directionsUrl, embedUrl, knownPlaces, mapsUrl, parseMapsShare } from '../lib/location';
import { fmtMinutes, minToTime, timeToMin } from '../lib/dates';
import { geoAllowed, getLiveTravel, knownCoords, liveMinutes, liveMissing, liveSameAs, refreshLiveTravel, subscribeLiveTravel, travelFromHere, travelTargets } from '../lib/travel';
import { useStore } from '../store/store';
import MapPicker from './MapPicker';

export { mapsUrl };

/**
 * Champ « Lieu » des fiches tâche et événement (#64, #65) : le lieu se choisit dans Google Maps
 * (bouton « Placer sur la carte » ; collage d'un lien ou de coordonnées dans le champ) ; mini-carte du lieu.
 * onChange({ location, locationUrl }).
 * suggested = { label, places: [{ location, locationUrl }] } : lieux proposés en premier (lieux d'une activité obligatoire, #80).
 */
export function LocationField({ value, url, travel = 0, travelAuto = false, start = '', onChange, suggested = null }) {
  const [msg, setMsg] = useState('');
  const [picking, setPicking] = useState(false);
  // Nom du lieu choisi parmi les propositions : taper un autre nom ensuite = autre lieu, sans la position du premier (#80).
  const [chosen, setChosen] = useState(null);
  // Lien court (maps.app.goo.gl) : la position n'est pas dans le lien et ne peut pas être lue (#76).
  const short = Boolean(url && !parseMapsShare(url)?.coords);
  const [calc, setCalc] = useState({ busy: false, err: '' });
  const v = value || '';
  const { state } = useStore();
  // Lieux déjà utilisés (#66) : proposés quand le champ est vide, filtrés pendant la frappe.
  const typing = v && !url;
  const known = useMemo(() => (url ? [] : knownPlaces(state, typing ? v : '', 6)), [state.tasks, state.habits, v, url]); // eslint-disable-line react-hooks/exhaustive-deps
  const places = known.filter((p) => !(suggested?.places || []).some((x) => x.location.toLowerCase() === p.location.toLowerCase()));
  // Mini-carte : mise à jour après une courte pause dans la frappe.
  const [shown, setShown] = useState(() => embedUrl(v, url));
  useEffect(() => {
    const tm = setTimeout(() => setShown(embedUrl(v, url)), 700);
    return () => clearTimeout(tm);
  }, [v, url]);

  const apply = (text) => {
    const p = parseMapsShare(text);
    if (!p) return false;
    const keep = v && !parseMapsShare(v) ? v : '';
    onChange({ location: p.name || keep || (p.coords ? `Position ${p.coords.replace(',', ', ')}` : 'Lieu Google Maps'), locationUrl: p.url });
    if (!p.coords) {
      // Lien court (#77) : la carte s'ouvre aussitôt pour poser le repère.
      setMsg('Lien court : Google ne donne pas la position exacte. Placez le repère sur la carte.');
      setPicking(true);
    }
    else setMsg(p.name || keep ? 'Lieu Google Maps enregistré.' : 'Lien enregistré : vous pouvez renommer le lieu ci-dessus.');
    return true;
  };
  // Coordonnées collées (copiées d'un repère Google Maps) : position exacte, le nom du lieu est gardé (#78).
  const applyCoords = (text) => {
    const c = coordsOf(String(text || '').replace(/[()]/g, ''));
    if (!c) return false;
    onChange({ location: v && !parseMapsShare(v) && !coordsOf(v) ? v : `Position ${c.replace(',', ', ')}`, locationUrl: `https://www.google.com/maps/search/?api=1&query=${c}` });
    setMsg('Coordonnées enregistrées : position exacte du lieu.');
    return true;
  };

  const btn = 'inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800';

  return (
    <Field label="Lieu" hint={msg || (url ? undefined : 'Touchez « Placer sur la carte », cherchez le lieu, puis « Ajouter ce lieu » : le temps de trajet en dépend.')}>
      <div className="location-field space-y-2">
        <div className="relative">
          <MapPin className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            className={cx(inputCls, 'pl-8 pr-8')}
            value={v}
            maxLength={500}
            placeholder="Nom du lieu, ou collez un lien Google Maps"
            onPaste={(e) => {
              const text = e.clipboardData.getData('text');
              if (applyCoords(text) || apply(text)) e.preventDefault();
            }}
            onChange={(e) => {
              if (apply(e.target.value)) return;
              const keepUrl = e.target.value.trim() && !(chosen && e.target.value.trim().toLowerCase() !== chosen.toLowerCase());
              if (!keepUrl) setChosen(null);
              onChange({ location: e.target.value, locationUrl: keepUrl ? url || null : null });
            }}
          />
          {(v || url) && (
            <button type="button" title="Effacer le lieu" onClick={() => onChange({ location: '', locationUrl: null })} className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-600">
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        {suggested?.places?.length > 0 && (
          <div className="suggested-places flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
              <MapPin className="h-3 w-3" /> {suggested.label}
            </span>
            {suggested.places.map((p) => {
              const on = v.trim().toLowerCase() === p.location.toLowerCase();
              return (
                <button
                  key={p.location}
                  type="button"
                  onClick={() => {
                    onChange({ location: p.location, locationUrl: p.locationUrl });
                    setChosen(p.location);
                    setMsg(p.locationUrl ? '' : 'Ce lieu n’a pas encore de position : touchez « Placer sur la carte ».');
                  }}
                  className={cx(
                    'inline-flex max-w-[14rem] items-center gap-1 rounded-full border px-2.5 py-1 text-xs',
                    on ? 'border-indigo-500 bg-indigo-600 text-white' : 'border-indigo-200 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-500/10 dark:text-indigo-200'
                  )}
                >
                  <span className="truncate">{p.location}</span>
                </button>
              );
            })}
          </div>
        )}
        {places.length > 0 && (
          <div className="known-places flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-500">
              <History className="h-3 w-3" /> {typing ? 'Déjà utilisés :' : 'Lieux récents :'}
            </span>
            {places.map((p) => (
              <button
                key={p.location}
                type="button"
                onClick={() => {
                  onChange({ location: p.location, locationUrl: p.locationUrl });
                    setChosen(p.location);
                  setMsg('');
                }}
                title={p.locationUrl ? 'Lieu lié à Google Maps' : 'Lieu sans lien Google Maps'}
                className="inline-flex max-w-[14rem] items-center gap-1 rounded-full border border-zinc-200 bg-white px-2.5 py-1 text-xs text-zinc-700 hover:border-indigo-300 hover:bg-indigo-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-indigo-500/10"
              >
                <MapPin className={cx('h-3 w-3 shrink-0', p.locationUrl ? 'text-emerald-600' : 'text-zinc-400')} />
                <span className="truncate">{p.location}</span>
              </button>
            ))}
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => setPicking(true)} className={cx(btn, 'map-pick', short ? 'border-amber-400 text-amber-800 dark:text-amber-300' : 'border-indigo-200 text-indigo-700 dark:border-indigo-500/40 dark:text-indigo-300')} title="Poser le repère du lieu sur une carte">
            <Crosshair className="h-3.5 w-3.5" /> Placer sur la carte
          </button>
        </div>
        {picking && (
          <MapPicker
            name={v && !parseMapsShare(v) ? v : ''}
            start={knownCoords(v, url)}
            onClose={() => setPicking(false)}
            onPick={(c, found) => {
              setPicking(false);
              // Aucun nom saisi : on reprend celui du lieu trouvé par la recherche (#82).
              onChange({ location: v && !parseMapsShare(v) ? v : found || 'Lieu', locationUrl: `https://www.google.com/maps/search/?api=1&query=${c}` });
              setMsg('Repère enregistré : position exacte du lieu.');
            }}
          />
        )}
        {url && (
          <p className="location-linked flex min-w-0 items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
            <Link2 className="h-3.5 w-3.5 shrink-0" />
            <a href={url} target="_blank" rel="noopener noreferrer" className="truncate hover:underline">{short ? 'Lié à Google Maps' : 'Position enregistrée · voir dans Google Maps'}</a>
          </p>
        )}
        {short && (
          <p className="location-short text-xs text-amber-700 dark:text-amber-400">
            Lien court : sa position exacte n’est pas lisible, la carte ci-dessous est une estimation d’après le nom. Touchez « Placer sur la carte » pour que le temps de trajet soit juste.
          </p>
        )}
        {v.trim() && (
          <label className="travel-field flex flex-wrap items-center gap-2 text-sm">
            <span className="text-zinc-600 dark:text-zinc-300">Temps de trajet</span>
            <select
              className="rounded-md border border-zinc-200 bg-white px-2 py-1 text-base sm:text-sm dark:border-zinc-700 dark:bg-zinc-900"
              value={Number(travel) || 0}
              onChange={(e) => onChange({ travelMinutes: Number(e.target.value) || null, travelAuto: false })}
            >
              {[...new Set([...TRAVEL_CHOICES, Number(travel) || 0])].sort((x, y) => x - y).map((m) => (
                <option key={m} value={m}>{m ? fmtMinutes(m) : 'Aucun'}</option>
              ))}
            </select>
            <button
              type="button"
              disabled={calc.busy}
              onClick={async () => {
                setCalc({ busy: true, err: '' });
                try {
                  const m = await travelFromHere(v, url, true);
                  onChange({ travelMinutes: m, travelAuto: true });
                  setCalc({ busy: false, err: '' });
                } catch (e) {
                  setCalc({ busy: false, err: e.message || 'Calcul impossible.' });
                }
              }}
              className="travel-calc inline-flex items-center gap-1 rounded-md border border-indigo-200 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50 dark:border-indigo-500/40 dark:text-indigo-300"
            >
              <Car className="h-3.5 w-3.5" /> {calc.busy ? 'Calcul…' : 'Calculer depuis ma position'}
            </button>
            {calc.err && <span className="w-full text-xs text-red-600">{calc.err}</span>}
            {travelAuto && Number(travel) > 0 && (
              <span className="travel-auto w-full text-xs text-indigo-700 dark:text-indigo-300">
                Calculé depuis votre position (en voiture, sans la circulation) et recalculé tant que l’application est ouverte ; une tâche est repoussée si vous ne pouvez plus arriver à l’heure.
              </span>
            )}
            {Number(travel) > 0 && (
              <span className="w-full text-xs text-zinc-500">
                {start ? `Alerte « Partez maintenant » à ${minToTime((timeToMin(start) - Number(travel) + 1440) % 1440)}.` : 'Indiquez une heure de début pour recevoir l’alerte de départ.'}
              </span>
            )}
          </label>
        )}
        {shown && (
          <iframe
            title="Carte du lieu"
            src={shown}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            className="location-map h-40 w-full rounded-lg border border-zinc-200 dark:border-zinc-700"
          />
        )}
      </div>
    </Field>
  );
}

/** Lieu affiché sous une tâche ou un événement : touche = ouvrir le lieu dans Google Maps. */
export function LocationLink({ location, url, className }) {
  if (!location && !url) return null;
  const label = location || 'Lieu';
  return (
    <a
      href={mapsUrl(location, url)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={`Ouvrir « ${label} » dans Google Maps`}
      className={cx('location-link inline-flex min-w-0 items-center gap-1 text-zinc-500 hover:text-indigo-600 hover:underline dark:hover:text-indigo-400', className)}
    >
      <MapPin className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{label}</span>
    </a>
  );
}

/** Trajets en direct depuis la position actuelle (#71). */
export function useLiveTravel() {
  const [l, setL] = useState(getLiveTravel);
  useEffect(() => subscribeLiveTravel(setL), []);
  return l;
}

const hhmm = (ms) => new Date(ms).toTimeString().slice(0, 5);

/** « 🚗 12 min d'ici » : trajet en voiture depuis la position actuelle vers le lieu d'un élément. */
export function TravelBadge({ item, className }) {
  const l = useLiveTravel();
  const m = liveMinutes(item, l);
  if (m == null) {
    if (!liveMissing(item, l)) return null;
    return (
      <span className={cx('travel-missing inline-flex items-center gap-1 whitespace-nowrap text-amber-700 dark:text-amber-400', className)} title="Position du lieu inconnue : ouvrez la fiche et touchez « Placer sur la carte ».">
        <Car className="h-3.5 w-3.5 shrink-0" /> lieu à préciser
      </span>
    );
  }
  const same = liveSameAs(item, l);
  // Toucher le trajet ouvre l'itinéraire Google Maps : on voit la destination enregistrée (#75).
  const dir = directionsUrl(item.location, item.locationUrl);
  const link = dir ? { href: dir, target: '_blank', rel: 'noopener noreferrer', onClick: (e) => e.stopPropagation() } : {};
  const Tag = dir ? 'a' : 'span';
  const warn = same ? (
    <span className="travel-same inline-flex items-center gap-1 whitespace-nowrap text-amber-700 dark:text-amber-400" title={`Ce lieu est enregistré au même endroit que « ${same} ». Ouvrez la fiche et choisissez le bon lieu dans Google Maps.`}>
      même endroit que « {same} » ?
    </span>
  ) : null;
  if (m <= 2)
    return (
      <span className={cx('inline-flex flex-wrap items-center gap-x-2', className)}>
        <Tag {...link} className="travel-here hover:underline inline-flex items-center gap-1 whitespace-nowrap text-emerald-700 dark:text-emerald-400" title={`Vous êtes sur place (position vérifiée à ${hhmm(l.at)}).`}>
          <MapPin className="h-3.5 w-3.5 shrink-0" /> Vous y êtes
        </Tag>
        {warn}
      </span>
    );
  return (
    <span className={cx('inline-flex flex-wrap items-center gap-x-2', className)}>
    <Tag
      {...link}
      className="travel-badge hover:underline inline-flex items-center gap-1 whitespace-nowrap text-sky-700 dark:text-sky-300"
      title={`Trajet en voiture depuis votre position (sans la circulation), calculé à ${hhmm(l.at)} ; recalculé toutes les 5 min. Toucher : itinéraire dans Google Maps`}
    >
      <Car className="h-3.5 w-3.5 shrink-0" /> {fmtMinutes(m)} d’ici
    </Tag>
    {warn}
    </span>
  );
}

/** Invitation à autoriser la position pour afficher les trajets (seulement si des éléments ont un lieu). */
export function LiveTravelPrompt() {
  const { state } = useStore();
  const l = useLiveTravel();
  const [perm, setPerm] = useState('');
  const [hidden, setHidden] = useState(() => localStorage.getItem('stepstime-travel-prompt') === 'off');
  useEffect(() => {
    let st;
    navigator.permissions
      ?.query({ name: 'geolocation' })
      .then((p) => {
        st = p;
        setPerm(p.state);
        p.onchange = () => setPerm(p.state);
      })
      .catch(() => setPerm('prompt'));
    return () => {
      if (st) st.onchange = null;
    };
  }, []);
  const any = useMemo(() => travelTargets(state).length > 0, [state.tasks, state.habits]); // eslint-disable-line react-hooks/exhaustive-deps
  if (hidden || !any || perm !== 'prompt' || l.status === 'ok' || geoAllowed()) return null;
  return (
    <div className="travel-prompt flex flex-wrap items-center gap-2 rounded-lg border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-900 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-100">
      <Car className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 basis-48">Afficher le temps de trajet vers chaque lieu depuis votre position ?</span>
      <button type="button" onClick={() => refreshLiveTravel(state, true)} className="rounded-md bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-700">
        Autoriser ma position
      </button>
      <button
        type="button"
        onClick={() => {
          localStorage.setItem('stepstime-travel-prompt', 'off');
          setHidden(true);
        }}
        className="text-xs text-sky-700 hover:underline dark:text-sky-300"
      >
        Plus tard
      </button>
    </div>
  );
}
