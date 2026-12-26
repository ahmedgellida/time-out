import { useState } from 'react';
import { useStore } from '../store/store';
import { COMMITMENT_TYPES, WEEKDAYS } from '../lib/constants';
import { commitmentWeeklyMinutes, hasDayHours } from '../lib/capacity';
import { fmtMinutes, minToTime, timeToMin } from '../lib/dates';
import { AltWeeksEditor, ExceptionsEditor, HoursEditor, SummerEditor, exceptionsEditList, hoursEditState, normalizeExceptions, normalizeHours } from './CommitmentHours';
import { Button, Field, Modal, cx, inputCls } from './ui';
import { ChevronRight, Crosshair, MapPin, Plus, SlidersHorizontal, Trash2, X } from 'lucide-react';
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
  const [form, setForm] = useState(() => {
    const c = commitment || { title: '', type: 'work', days: [0, 1, 2, 3, 4], start: '09:00', end: '17:00', ...defaults };
    return {
      ...c,
      ...hoursEditState(c, hasDayHours(c)),
      summer: c.summer ? hoursEditState(c.summer, hasDayHours({ ...c.summer, days: c.days })) : { enabled: false, from: '07-01', to: '08-31', start: '08:00', end: '15:00' },
      altWeeks: c.altWeeks || { enabled: false },
      _exceptions: exceptionsEditList(c.exceptions),
    };
  });
  const [error, setError] = useState('');
  const [view, setView] = useState('main'); // 'main' | 'options'
  const [tab, setTab] = useState('calendar');
  const [picking, setPicking] = useState(null); // id du lieu placé sur la carte
  const places = form.places || [];
  const setPlace = (id, patch) => setForm((f) => ({ ...f, places: (f.places || []).map((p) => (p.id === id ? { ...p, ...patch } : p)) }));
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const toggleDay = (d) =>
    setForm((f) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d].sort() }));
  const patch = (p) => setForm((f) => ({ ...f, ...p }));
  // Jours pour lesquels on règle un horaire : ceux de la semaine A et ceux de la semaine B.
  const allDays = [...new Set([...form.days, ...(form.altWeeks?.enabled ? form.altWeeks.days || [] : [])])];
  const weekly = normalizeHours(form, form.days).ok;

  const submit = (e) => {
    e.preventDefault();
    if (!form.title.trim()) return setError('Le libellé est obligatoire.');
    if (!form.days.length) return setError('Sélectionnez au moins un jour.');
    const main = normalizeHours(form, allDays);
    if (main.error) return setError(main.error);
    let summer = null;
    if (form.summer?.enabled) {
      const r = normalizeHours(form.summer, allDays, 'Été : ');
      if (r.error) return setError(r.error);
      if (!form.summer.from || !form.summer.to) return setError('Été : choisissez les dates de début et de fin.');
      summer = { enabled: true, from: form.summer.from, to: form.summer.to, ...r.ok };
    }
    if (form.altWeeks?.enabled && !(form.altWeeks.days || []).length) return setError('Semaine B : choisissez au moins un jour.');
    const altWeeks = form.altWeeks?.enabled ? { enabled: true, ref: form.altWeeks.ref, days: form.altWeeks.days } : null;
    const ex = normalizeExceptions(form._exceptions);
    if (ex.error) return setError(ex.error);
    // Lieux (#80) : un lieu sans nom mais placé sur la carte reçoit un nom par défaut ; les lignes vides sont retirées.
    const kept = places.filter((p) => String(p.name || '').trim() || p.url).map((p, i) => ({ ...p, name: String(p.name || '').trim() || `Lieu ${i + 1}` }));
    const names = kept.map((p) => p.name.toLowerCase());
    if (new Set(names).size !== names.length) return setError('Deux lieux portent le même nom : renommez-en un.');
    const data = { title: form.title.trim(), type: form.type, days: form.days, ...main.ok, fill: form.type !== 'sleep' && form.fill !== false, skipHolidays: Boolean(form.skipHolidays), summer, altWeeks, exceptions: ex.ok, places: kept, travelBefore: Math.max(0, Math.round(Number(form.travelBefore) || 0)), travelAfter: Math.max(0, Math.round(Number(form.travelAfter) || 0)) };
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

  const segCls = (on) => cx('min-h-[40px] flex-1 rounded-xl px-3 py-2 text-sm font-semibold transition', on ? 'bg-white text-indigo-600 shadow-sm dark:bg-zinc-800 dark:text-indigo-300' : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200');
  const showTravel = form.type !== 'sleep' && form.type !== 'commute';
  const nEx = (form._exceptions || []).length;
  const nPlaces = places.filter((p) => String(p.name || '').trim() || p.url).length;
  const optionBits = [
    form.summer?.enabled && 'été',
    form.altWeeks?.enabled && 'semaines A/B',
    nEx && `${nEx} exception${nEx > 1 ? 's' : ''}`,
    form.skipHolidays && 'jours fériés',
    showTravel && (Number(form.travelBefore) > 0 || Number(form.travelAfter) > 0) && 'trajet',
    nPlaces && `${nPlaces} lieu${nPlaces > 1 ? 'x' : ''}`,
  ].filter(Boolean);
  const optionsSummary = optionBits.length ? optionBits.join(', ') : 'Été, exceptions, lieux…';
  const TABS = [['calendar', 'Calendrier'], ['places', showTravel ? 'Lieux et trajet' : 'Lieux']];
  const deleteBtn = editing && actions.deleteCommitment && (
    <Button
      variant="ghost"
      className="mr-auto !px-2.5 !text-red-600 hover:!bg-red-50 dark:!text-red-400 dark:hover:!bg-red-500/10"
      onClick={() => {
        if (!window.confirm(`Supprimer l’activité obligatoire « ${commitment.title} » ?`)) return;
        actions.deleteCommitment(commitment.id);
        onClose();
      }}
    >
      <Trash2 className="h-4 w-4" /> <span className="max-sm:sr-only">Supprimer</span>
    </Button>
  );

  if (view === 'options') {
    return (
      <Modal
        open
        onClose={onClose}
        title="Options de l’activité"
        width="max-w-md"
        footer={
          <Button variant="primary" type="button" className="flex-1 justify-center !py-2.5" onClick={() => setView('main')}>
            ✓ Valider les options
          </Button>
        }
      >
        <div className="space-y-4">
          <div role="tablist" aria-label="Options" className="flex gap-1 rounded-2xl bg-zinc-100 p-1 dark:bg-zinc-950">
            {TABS.map(([k, l]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} className={segCls(tab === k)} onClick={() => setTab(k)}>{l}</button>
            ))}
          </div>
          {tab === 'calendar' && (
            <>
              <SummerEditor value={form.summer} onChange={(summer) => patch({ summer })} days={allDays} />
              <AltWeeksEditor value={form.altWeeks} onChange={(altWeeks) => patch({ altWeeks })} />
              <ExceptionsEditor value={form._exceptions} onChange={(_exceptions) => patch({ _exceptions })} start={form.start} end={form.end} />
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
            </>
          )}
          {tab === 'places' && (
            <>
              {showTravel && (
                <div className="commitment-travel rounded-md border border-zinc-200 p-3 dark:border-zinc-800">
                  <p className="text-sm font-medium">Temps de trajet (facultatif)</p>
                  <p className="mb-2 text-xs text-zinc-500">Ce temps n’est pas libre : aucune tâche ne vous sera proposée pendant le trajet.</p>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Pour s’y rendre (min)">
                      <input type="number" min="0" max="240" step="5" inputMode="numeric" className={inputCls} value={form.travelBefore || ''} placeholder="0" onChange={set('travelBefore')} />
                    </Field>
                    <Field label="Pour rentrer (min)">
                      <input type="number" min="0" max="240" step="5" inputMode="numeric" className={inputCls} value={form.travelAfter || ''} placeholder="0" onChange={set('travelAfter')} />
                    </Field>
                  </div>
                  {Number(form.travelBefore) > 0 && /^\d\d:\d\d$/.test(form.start || '') && (
                    <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300">Départ vers {minToTime(((timeToMin(form.start) - Number(form.travelBefore)) % 1440 + 1440) % 1440)} pour commencer à {form.start}.</p>
                  )}
                </div>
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
            </>
          )}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? "Modifier l'activité obligatoire" : 'Nouvelle activité obligatoire'}
      width="max-w-md"
      footer={
        <>
          {deleteBtn}
          <Button variant="primary" type="submit" form="commitment-form" className="flex-1 justify-center !py-2.5">
            {!editing && <Plus className="h-4 w-4" />}
            {editing ? 'Enregistrer' : 'Créer l’activité'}
          </Button>
        </>
      }
    >
      <form id="commitment-form" onSubmit={submit} className="space-y-4 [@media(max-height:650px)]:space-y-3">
        <Field label="Libellé">
          <input autoFocus={!editing} className={inputCls} value={form.title} onChange={set('title')} placeholder="Ex. : Travail, Sommeil, Trajet…" />
        </Field>
        <div>
          <span className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">Type</span>
          <div role="radiogroup" aria-label="Type" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {Object.entries(COMMITMENT_TYPES).filter(([, v]) => !v.internal).map(([k, v]) => (
              <button
                key={k}
                type="button"
                role="radio"
                aria-checked={form.type === k}
                onClick={() => setForm((f) => ({ ...f, type: k }))}
                className={cx(
                  'shrink-0 whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium transition',
                  form.type === k ? 'bg-indigo-600 text-white shadow-sm' : 'bg-zinc-100 text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700'
                )}
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-600 dark:text-zinc-400">Jours</span>
            <span className="flex gap-1">
              {PRESETS.map(([l, days]) => (
                <button key={l} type="button" onClick={() => setForm((f) => ({ ...f, days }))} className="whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-300 dark:hover:bg-indigo-500/10">
                  {l}
                </button>
              ))}
            </span>
          </div>
          <div className="flex gap-1 rounded-2xl bg-zinc-100 p-1 dark:bg-zinc-950">
            {WEEKDAYS.map((d, i) => (
              <button
                key={d}
                type="button"
                aria-pressed={form.days.includes(i)}
                onClick={() => toggleDay(i)}
                className={cx(
                  'h-9 min-w-0 flex-1 rounded-xl text-xs font-semibold transition',
                  form.days.includes(i) ? 'bg-indigo-600 text-white shadow-sm' : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200'
                )}
              >
                {d}
              </button>
            ))}
          </div>
        </div>
        <HoursEditor value={form} onChange={patch} days={allDays} />
        {weekly && form.days.length > 0 && (
          <p className="rounded-md bg-zinc-50 px-3 py-2 text-sm dark:bg-zinc-800/60">
            Soit <span className="font-semibold">{fmtMinutes(commitmentWeeklyMinutes({ ...weekly, days: form.days }))}</span> par semaine{form.summer?.enabled || form.altWeeks?.enabled ? ' (semaine type, hors été)' : ''}.
          </p>
        )}
        <button type="button" onClick={() => setView('options')} className="flex w-full items-center gap-3 rounded-xl py-1 text-left">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
            <SlidersHorizontal className="h-5 w-5" />
          </span>
          <span className="shrink-0 text-[15px] font-semibold">Plus d’options</span>
          <span className="min-w-0 flex-1 text-right text-sm text-zinc-500 max-[380px]:text-transparent max-[380px]:text-[0px]">{optionsSummary}</span>
          <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400" />
        </button>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </form>
    </Modal>
  );
}
