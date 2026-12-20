import { useState } from 'react';
import { LocateFixed, MapPin } from 'lucide-react';
import { Field, cx, inputCls } from './ui';

/** Lien d'un lieu vers la carte (Google Maps ; sur iPhone, Plans peut aussi l'ouvrir). */
export const mapsUrl = (location) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;

/** Champ « Lieu » des fiches tâche et événement, avec « Ma position ». */
export function LocationField({ value, onChange }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const here = () => {
    if (!navigator.geolocation) return setErr('Position non disponible sur cet appareil.');
    setBusy(true);
    setErr('');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setBusy(false);
        onChange(`${p.coords.latitude.toFixed(5)}, ${p.coords.longitude.toFixed(5)}`);
      },
      () => {
        setBusy(false);
        setErr('Position refusée ou introuvable.');
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };
  const v = value || '';
  return (
    <Field label="Lieu" hint={err || undefined}>
      <div className="location-field flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <MapPin className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input className={cx(inputCls, 'pl-8')} value={v} onChange={(e) => onChange(e.target.value)} placeholder="Ex. : Bureau, Clinique Atlas, 12 rue…" maxLength={200} />
        </div>
        <button type="button" onClick={here} disabled={busy} title="Utiliser ma position actuelle" className="inline-flex shrink-0 items-center gap-1 rounded-md border border-zinc-200 px-2.5 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800">
          <LocateFixed className="h-3.5 w-3.5" /> {busy ? '…' : 'Ma position'}
        </button>
      </div>
      {v.trim() && (
        <a href={mapsUrl(v.trim())} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
          Voir sur la carte
        </a>
      )}
    </Field>
  );
}

/** Lieu affiché sous une tâche ou un événement : touche = ouvrir la carte. */
export function LocationLink({ location, className }) {
  if (!location) return null;
  return (
    <a
      href={mapsUrl(location)}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
      title={`Ouvrir « ${location} » sur la carte`}
      className={cx('location-link inline-flex min-w-0 items-center gap-1 text-zinc-500 hover:text-indigo-600 hover:underline dark:hover:text-indigo-400', className)}
    >
      <MapPin className="h-3.5 w-3.5 shrink-0" />
      <span className="truncate">{location}</span>
    </a>
  );
}
