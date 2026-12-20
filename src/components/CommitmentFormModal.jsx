import { useState } from 'react';
import { useStore } from '../store/store';
import { COMMITMENT_TYPES, WEEKDAYS } from '../lib/constants';
import { commitmentWeeklyMinutes, hasDayHours } from '../lib/capacity';
import { fmtMinutes, timeToMin } from '../lib/dates';
import { Button, Field, Modal, cx, inputCls } from './ui';
import { Crosshair, MapPin, Plus, X } from 'lucide-react';
import MapPicker from './MapPicker';
import { coordsUrl, parseMapsShare } from '../lib/location';
import { uid } from '../store/store';

const PRESETS = [
  ['Lun–Ven', [0, 1, 2, 3, 4]],
  ['Week-end', [5, 6]],
  ['Tous les jours', [0, 1, 2, 3, 4, 5, 6]],
];

export default function CommitmentFormModal({ commitment, defaults = {}, onClose }) {
  const { state, actions } = useStore();
  const editing = Boolean(commitment);
  const [form, setForm] = useState(
    commitment || { title: '', type: 'work', days: [0, 1, 2, 3, 4], start: '09:00', end: '17:00', ...defaults }
  );
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(null); // id du lieu placé sur la carte
  const places = form.places || [];
  const setPlace = (id, patch) => setForm((f) => ({ ...f, places: (f.places || []).map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggleDay = (d) =>
    setForm((f) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort() }));
  const overnight = form.start && form.end && timeToMin(form.end) <= timeToMin(form.start);
  // Horaires selon les jours (#87) : form.hours[jour] = { start, end } ; perDay affiche une ligne par jour choisi.
  const [perDay, setPerDay] = useState(() => hasDayHours(commitment));
  const dayHours = (d) => ({ start: form.hours?.[d]?.start || form.start, end: form.hours?.[d]?.end || form.end });
  const setDayHour = (d, k, v) => setForm((f) => ({ ...f, hours: { ...(f.hours || {}), [d]: { ...dayHours(d), [k]: v } } }));

  const submit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return setError('Le libellé est obligatoire.');
    if (!form.days.length) return setError('Sélectionnez au moins un jour.');
    if (form.start === form.end) return setError("L'heure de fin doit différer de l'heure de début.");
    const hours = {};
    if (perDay) {
      for (const d of form.days) {
        const h = dayHours(d);
        if (!h.start || !h.end || h.start === h.end) return setError(`${WEEKDAYS[d]} : l'heure de fin doit différer de l'heure de début.`);
        if (h.start !== form.start || h.end !== form.end) hours[d] = h;
      }
    }
    // Lieux (#80) : un lieu sans nom mais placé sur la carte reçoit un nom par défaut ; les lignes vides sont retirées.
    const kept = places.filter((p) => String(p.name || '').trim() || p.url).map((p, i) => ({ ...p, name: String(p.name || '').trim() || `Lieu ${i + 1}` }));
    const names = kept.map((p) => p.name.toLowerCase());
    if (new Set(names).size !== names.length) return setError('Deux lieux portent le même nom : renommez-en un.');
    const data = { title: form.title.trim(), type: form.type, days: form.days, start: form.start, end: form.end, fill: form.type !== 'sleep' && form.fill !== false, skipHolidays: Boolean(form.skipHolidays), hours, places: kept };
    if (editing) {
      actions.updateCommitment(commitment.id, data);
      // Lieu renommé ou replacé : les tâches de l'activité qui l'utilisent suivent.
      for (const old of commitment.places || []) {
        const now = kept.find((p) => p.id === old.id);
        if (!now || (now.name === old.name && (now.url || null) === (old.url || null))) continue;
        for (const t of state.tasks || []) {
          if (t.commitmentId === commitment.id && t.status !== 'done' && String(t.location || '').trim().toLowerCase() === old.name.toLowerCase())
            actions.updateTask(t.id, { location: now.name, locationUrl: now.url || null });
        }
      }
    }
    else actions.addCommitment(data);
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? "Modifier l'activité obligatoire" : 'Nouvelle activité obligatoire'}
      width="max-w-md"
      footer={
        <>
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" type="submit" form="commitment-form">
            {editing ? 'Enregistrer' : 'Ajouter'}
          </Button>
        </>
      }
    >
      <form id="commitment-form" onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Libellé" className="col-span-2">
            <input autoFocus className={inputCls} value={form.title} onChange={set('title')} placeholder="Ex. : Travail, Sommeil, Trajet…" />
          </Field>
          <Field label="Type" className="col-span-2">
            <select className={inputCls} value={form.type} onChange={set('type')}>
              {Object.entries(COMMITMENT_TYPES).filter(([, v]) => !v.internal).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </Field>
          <Field label={perDay ? 'Début (par défaut)' : 'Début'}>
            <input type="time" required className={inputCls} value={form.start} onChange={set('start')} />
          </Field>
          <Field label={perDay ? 'Fin (par défaut)' : 'Fin'} hint={overnight ? 'Se termine le lendemain' : undefined}>
            <input type="time" required className={inputCls} value={form.end} onChange={set('end')} />
          </Field>
        </div>
        <div>
          <div className="mb-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400">Jours</div>
          <div className="flex gap-1">
            {WEEKDAYS.map((d, i) => (
              <button
                key={d}
                type="button"
                onClick={() => toggleDay(i)}
                className={cx(
                  'h-8 flex-1 rounded-md text-xs font-medium ring-1 ring-inset transition',
                  form.days.includes(i)
                    ? 'bg-indigo-600 text-white ring-indigo-600'
                    : 'text-zinc-600 ring-zinc-200 hover:bg-zinc-50 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800'
                )}
              >
                {d}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {PRESETS.map(([l, days]) => (
              <Button key={l} size="sm" variant="ghost" onClick={() => setForm((f) => ({ ...f, days }))}>
                {l}
              </Button>
            ))}
          </div>
        </div>
        <div className="day-hours space-y-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" className="per-day accent-indigo-600" checked={perDay} onChange={(e) => setPerDay(e.target.checked)} />
            <span className="font-medium">Horaires différents selon les jours</span>
          </label>
          {perDay && (
            <div className="space-y-1.5 rounded-md border border-zinc-200 p-2 dark:border-zinc-800">
              {form.days.length === 0 && <p className="text-xs text-zinc-500">Choisissez d’abord les jours.</p>}
              {[...form.days].sort((a, b) => a - b).map((d) => {
                const h = dayHours(d);
                const changed = h.start !== form.start || h.end !== form.end;
                return (
                  <div key={d} className="day-hour-row flex items-center gap-2">
                    <span className={cx('w-10 shrink-0 text-xs font-medium', changed ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-600 dark:text-zinc-400')}>{WEEKDAYS[d]}</span>
                    <input type="time" aria-label={`${WEEKDAYS[d]} début`} className={cx(inputCls, 'day-start text-base sm:text-sm')} value={h.start} onChange={(e) => setDayHour(d, 'start', e.target.value)} />
                    <span className="text-zinc-400">–</span>
                    <input type="time" aria-label={`${WEEKDAYS[d]} fin`} className={cx(inputCls, 'day-end text-base sm:text-sm')} value={h.end} onChange={(e) => setDayHour(d, 'end', e.target.value)} />
                    {timeToMin(h.end) <= timeToMin(h.start) && <span className="shrink-0 text-[11px] text-zinc-500">+1 j</span>}
                  </div>
                );
              })}
              <p className="text-xs text-zinc-500">Les jours non modifiés gardent l’horaire par défaut ci-dessus.</p>
            </div>
          )}
        </div>
        {form.days.length > 0 && form.start !== form.end && (
          <p className="rounded-md bg-zinc-50 px-3 py-2 text-sm dark:bg-zinc-800/60">
            Soit <span className="font-semibold">{fmtMinutes(commitmentWeeklyMinutes({ ...form, hours: perDay ? form.hours : {} }))}</span> par semaine.
          </p>
        )}
        <label className="skip-holidays flex cursor-pointer items-start gap-2 rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
          <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={Boolean(form.skipHolidays)} onChange={(e) => setForm((f) => ({ ...f, skipHolidays: e.target.checked }))} />
          <span>
            <span className="font-medium">Ne pas programmer les jours fériés</span>
            <span className="block text-xs text-zinc-500">Les jours fériés du Maroc (et les ponts si vous les avez activés dans Réglages), cette activité est suspendue : son créneau redevient libre pour vos tâches.</span>
          </span>
        </label>
        {form.type !== 'sleep' ? (
          <label className="flex cursor-pointer items-start gap-2 rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
            <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={form.fill !== false} onChange={(e) => setForm((f) => ({ ...f, fill: e.target.checked }))} />
            <span>
              <span className="font-medium">Remplissage par des tâches élémentaires</span>
              <span className="block text-xs text-zinc-500">« Remplir » peut placer pendant cette activité des sessions courtes de vos tâches à programmer (découpées selon la session max).</span>
            </span>
          </label>
        ) : (
          <p className="text-xs text-zinc-500">Le sommeil n'est jamais rempli par des tâches.</p>
        )}
        <div className="commitment-places space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400">
            <MapPin className="h-3.5 w-3.5" /> Lieux (facultatif)
          </div>
          {places.length === 0 && <p className="text-xs text-zinc-500">Ajoutez les lieux où se déroule cette activité : ils seront proposés dans ses tâches. Le lieu choisi dans une tâche de l’activité est aussi ajouté ici.</p>}
          {places.map((p) => {
            const placed = Boolean(p.url && parseMapsShare(p.url)?.coords);
            return (
              <div key={p.id} className="place-row flex items-center gap-1.5">
                <input className={cx(inputCls, 'min-w-0 flex-1')} value={p.name} placeholder="Nom du lieu (ex. : Bureau, Usine…)" maxLength={80} onChange={(e) => setPlace(p.id, { name: e.target.value })} />
                <button
                  type="button"
                  onClick={() => setPicking(p.id)}
                  title={placed ? 'Position enregistrée : modifier sur la carte' : 'Placer ce lieu sur la carte'}
                  className={cx('place-map inline-flex shrink-0 items-center gap-1 rounded-md border px-2 py-1.5 text-xs font-medium', placed ? 'border-emerald-300 text-emerald-700 dark:text-emerald-400' : 'border-amber-300 text-amber-700 dark:text-amber-400')}
                >
                  <Crosshair className="h-3.5 w-3.5" /> {placed ? 'Placé' : 'Carte'}
                </button>
                <button type="button" title="Retirer ce lieu" onClick={() => setForm((f) => ({ ...f, places: (f.places || []).filter((x) => x.id !== p.id) }))} className="rounded p-1.5 text-zinc-400 hover:text-red-600">
                  <X className="h-4 w-4" />
                </button>
              </div>
            );
          })}
          <Button size="sm" variant="ghost" className="add-place" onClick={() => setForm((f) => ({ ...f, places: [...(f.places || []), { id: uid(), name: '', url: null }] }))}>
            <Plus className="h-3.5 w-3.5" /> Ajouter un lieu
          </Button>
          {picking && (
            <MapPicker
              name={places.find((p) => p.id === picking)?.name || ''}
              start={parseMapsShare(places.find((p) => p.id === picking)?.url || '')?.coords || null}
              onClose={() => setPicking(null)}
              onPick={(c, found) => {
                const cur = places.find((p) => p.id === picking);
                setPlace(picking, { url: coordsUrl(c), ...(!String(cur?.name || '').trim() && found ? { name: found } : {}) });
                setPicking(null);
              }}
            />
          )}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>
    </Modal>
  );
}
