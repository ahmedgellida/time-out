// Éditeurs d'horaires d'une activité obligatoire : journée coupée (pause), horaires par jour,
// horaire d'été, semaines alternées A / B et dates précises (#87–#91). Modèle : lib/commitmentSchedule.js.
import { CalendarDays, Plus, Sun, X } from 'lucide-react';
import { WEEKDAYS } from '../lib/constants';
import { addDays, timeToMin, todayISO } from '../lib/dates';
import { isWeekB, validPause } from '../lib/commitmentSchedule';
import { uid } from '../store/store';
import { Button, cx, inputCls } from './ui';

const timeCls = cx(inputCls, 'text-base sm:text-sm');
const DEFAULT_PAUSE = { start: '12:00', end: '14:00' };

/** Horaire d'un jour dans l'éditeur (valeurs par défaut comprises). */
export function dayHoursOf(v, d) {
  const o = v.hours?.[d];
  return {
    start: o?.start || v.start,
    end: o?.end || v.end,
    pause: o && 'pause' in o ? o.pause : v._pause ? v.pause || DEFAULT_PAUSE : null,
  };
}

/** Valeurs de l'éditeur → { ok: { start, end, pause, hours } } ou { error }. `label` préfixe les messages. */
export function normalizeHours(v, days, label = '') {
  if (!v.start || !v.end || v.start === v.end) return { error: `${label}L'heure de fin doit différer de l'heure de début.` };
  let pause = null;
  if (v._pause) {
    pause = validPause(v.pause || DEFAULT_PAUSE, v);
    if (!pause) return { error: `${label}La pause doit être comprise dans l'horaire (et l'horaire ne pas passer minuit).` };
  }
  const hours = {};
  if (v._perDay) {
    for (const d of days) {
      const h = dayHoursOf(v, d);
      if (!h.start || !h.end || h.start === h.end) return { error: `${label}${WEEKDAYS[d]} : l'heure de fin doit différer de l'heure de début.` };
      const hp = h.pause ? validPause(h.pause, h) : null;
      if (h.pause && !hp) return { error: `${label}${WEEKDAYS[d]} : la pause doit être comprise dans l'horaire.` };
      if (h.start !== v.start || h.end !== v.end || JSON.stringify(hp) !== JSON.stringify(pause)) hours[d] = { start: h.start, end: h.end, pause: hp };
    }
  }
  return { ok: { start: v.start, end: v.end, pause, hours } };
}

/** Champs d'édition à partir d'un horaire enregistré. */
export const hoursEditState = (h, perDay) => ({ ...h, _pause: Boolean(h?.pause), _perDay: perDay });

const Check = ({ checked, onChange, className, children }) => (
  <label className="flex cursor-pointer items-center gap-2 text-sm">
    <input type="checkbox" className={cx('accent-indigo-600', className)} checked={checked} onChange={(e) => onChange(e.target.checked)} />
    {children}
  </label>
);

function TimeRange({ start, end, onStart, onEnd, label, className }) {
  return (
    <div className={cx('flex min-w-0 flex-1 items-center gap-1.5', className)}>
      <input type="time" aria-label={`${label} début`} className={cx(timeCls, 'range-start')} value={start || ''} onChange={(e) => onStart(e.target.value)} />
      <span className="text-zinc-400">–</span>
      <input type="time" aria-label={`${label} fin`} className={cx(timeCls, 'range-end')} value={end || ''} onChange={(e) => onEnd(e.target.value)} />
    </div>
  );
}

/** Horaire (début, fin), pause et horaires par jour. `onChange(patch)`. */
export function HoursEditor({ value: v, onChange, days, name = '' }) {
  const overnight = v.start && v.end && timeToMin(v.end) <= timeToMin(v.start);
  const setDay = (d, patch) => onChange({ hours: { ...(v.hours || {}), [d]: { ...dayHoursOf(v, d), ...patch } } });
  const sorted = [...new Set(days)].sort((a, b) => a - b);
  return (
    <div className="hours-editor space-y-2">
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">{v._perDay ? 'Début (par défaut)' : 'Début'}</span>
          <input type="time" required className={cx(timeCls, 'main-start')} value={v.start || ''} onChange={(e) => onChange({ start: e.target.value })} />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">{v._perDay ? 'Fin (par défaut)' : 'Fin'}</span>
          <input type="time" required className={cx(timeCls, 'main-end')} value={v.end || ''} onChange={(e) => onChange({ end: e.target.value })} />
          {overnight && <span className="mt-1 block text-xs text-zinc-500">Se termine le lendemain</span>}
        </label>
      </div>
      <Check className="has-pause" checked={Boolean(v._pause)} onChange={(on) => onChange({ _pause: on, pause: v.pause || DEFAULT_PAUSE })}>
        <span className="font-medium">Journée coupée (pause)</span>
      </Check>
      {v._pause && (
        <div className="flex items-center gap-2 pl-6">
          <span className="w-12 shrink-0 text-xs text-zinc-500">Pause</span>
          <TimeRange
            label={`${name}Pause`}
            className="pause-range"
            start={(v.pause || DEFAULT_PAUSE).start}
            end={(v.pause || DEFAULT_PAUSE).end}
            onStart={(x) => onChange({ pause: { ...(v.pause || DEFAULT_PAUSE), start: x } })}
            onEnd={(x) => onChange({ pause: { ...(v.pause || DEFAULT_PAUSE), end: x } })}
          />
        </div>
      )}
      <Check className="per-day" checked={Boolean(v._perDay)} onChange={(on) => onChange({ _perDay: on })}>
        <span className="font-medium">Horaires différents selon les jours</span>
      </Check>
      {v._perDay && (
        <div className="space-y-2 rounded-md border border-zinc-200 p-2 dark:border-zinc-800">
          {sorted.length === 0 && <p className="text-xs text-zinc-500">Choisissez d’abord les jours.</p>}
          {sorted.map((d) => {
            const h = dayHoursOf(v, d);
            const def = { start: v.start, end: v.end, pause: v._pause ? v.pause || DEFAULT_PAUSE : null };
            const changed = h.start !== def.start || h.end !== def.end || JSON.stringify(h.pause) !== JSON.stringify(def.pause);
            return (
              <div key={d} className="day-hour-row space-y-1">
                <div className="flex items-center gap-2">
                  <span className={cx('w-10 shrink-0 text-xs font-medium', changed ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-600 dark:text-zinc-400')}>{WEEKDAYS[d]}</span>
                  <TimeRange label={`${name}${WEEKDAYS[d]}`} start={h.start} end={h.end} onStart={(x) => setDay(d, { start: x })} onEnd={(x) => setDay(d, { end: x })} />
                  {timeToMin(h.end) <= timeToMin(h.start) && <span className="shrink-0 text-[11px] text-zinc-500">+1 j</span>}
                </div>
                <div className="flex items-center gap-2 pl-12">
                  <label className="flex shrink-0 cursor-pointer items-center gap-1 text-xs text-zinc-500">
                    <input type="checkbox" className="day-pause accent-indigo-600" checked={Boolean(h.pause)} onChange={(e) => setDay(d, { pause: e.target.checked ? h.pause || v.pause || DEFAULT_PAUSE : null })} />
                    Pause
                  </label>
                  {h.pause && (
                    <TimeRange label={`${name}${WEEKDAYS[d]} pause`} start={h.pause.start} end={h.pause.end} onStart={(x) => setDay(d, { pause: { ...h.pause, start: x } })} onEnd={(x) => setDay(d, { pause: { ...h.pause, end: x } })} />
                  )}
                </div>
              </div>
            );
          })}
          <p className="text-xs text-zinc-500">Les jours non modifiés gardent l’horaire par défaut ci-dessus.</p>
        </div>
      )}
    </div>
  );
}

const Y = () => todayISO().slice(0, 4);
const mdInput = (md) => (md ? `${Y()}-${md}` : '');

/** Horaire d'été : période chaque année (du … au …) avec son propre horaire. */
export function SummerEditor({ value, onChange, days }) {
  const s = value || {};
  const set = (patch) => onChange({ ...s, ...patch });
  return (
    <div className="summer space-y-2 rounded-md border border-zinc-200 px-3 py-2 dark:border-zinc-800">
      <Check className="summer-on" checked={Boolean(s.enabled)} onChange={(on) => set({ enabled: on })}>
        <Sun className="h-4 w-4 text-amber-500" />
        <span className="font-medium">Horaire d’été</span>
      </Check>
      {s.enabled && (
        <>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500">Du (chaque année)</span>
              <input type="date" className={cx(timeCls, 'summer-from')} value={mdInput(s.from)} onChange={(e) => e.target.value && set({ from: e.target.value.slice(5) })} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-zinc-500">Au</span>
              <input type="date" className={cx(timeCls, 'summer-to')} value={mdInput(s.to)} onChange={(e) => e.target.value && set({ to: e.target.value.slice(5) })} />
            </label>
          </div>
          <HoursEditor value={s} onChange={set} days={days} name="Été " />
          <p className="text-xs text-zinc-500">Le reste de l’année, l’horaire habituel (hiver) s’applique. Le changement se fait tout seul aux dates choisies.</p>
        </>
      )}
    </div>
  );
}

const mondayOf = (iso) => addDays(iso, -((new Date(`${iso}T12:00:00Z`).getUTCDay() + 6) % 7));

/** Semaines alternées : la semaine B a ses propres jours. */
export function AltWeeksEditor({ value, onChange }) {
  const a = value || {};
  const today = todayISO();
  const ref = a.ref || mondayOf(today);
  const nowB = isWeekB(ref, today);
  const set = (patch) => onChange({ ref, days: [], ...a, ...patch });
  const toggle = (d) => {
    const ds = a.days || [];
    set({ days: ds.includes(d) ? ds.filter((x) => x !== d) : [...ds, d].sort((x, y) => x - y) });
  };
  return (
    <div className="alt-weeks space-y-2 rounded-md border border-zinc-200 px-3 py-2 dark:border-zinc-800">
      <Check className="alt-on" checked={Boolean(a.enabled)} onChange={(on) => set({ enabled: on })}>
        <span className="font-medium">Semaines alternées (A / B)</span>
      </Check>
      {a.enabled && (
        <>
          <p className="text-xs text-zinc-500">Semaine A : les jours choisis plus haut. Semaine B (une semaine sur deux) :</p>
          <div className="flex gap-1">
            {WEEKDAYS.map((d, i) => (
              <button
                key={d}
                type="button"
                onClick={() => toggle(i)}
                className={cx(
                  'week-b-day h-8 flex-1 rounded-md text-xs font-medium ring-1 ring-inset transition',
                  (a.days || []).includes(i) ? 'bg-violet-600 text-white ring-violet-600' : 'text-zinc-600 ring-zinc-200 hover:bg-zinc-50 dark:text-zinc-300 dark:ring-zinc-700 dark:hover:bg-zinc-800'
                )}
              >
                {d}
              </button>
            ))}
          </div>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-zinc-600 dark:text-zinc-400">Cette semaine est la semaine</span>
            <select className={cx(inputCls, 'week-now w-auto text-base sm:text-sm')} value={nowB ? 'B' : 'A'} onChange={(e) => set({ ref: e.target.value === 'A' ? mondayOf(today) : addDays(mondayOf(today), -7) })}>
              <option value="A">A</option>
              <option value="B">B</option>
            </select>
          </label>
        </>
      )}
    </div>
  );
}

/** Dates précises : pas d'activité, ou horaire spécial ce jour-là. Liste [{ id, date, off, start, end }]. */
export function ExceptionsEditor({ value = [], onChange, start, end }) {
  const set = (id, patch) => onChange(value.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  return (
    <div className="exceptions space-y-2 rounded-md border border-zinc-200 px-3 py-2 dark:border-zinc-800">
      <div className="flex items-center gap-2 text-sm font-medium">
        <CalendarDays className="h-4 w-4 text-zinc-500" /> Dates précises
      </div>
      {value.length === 0 && <p className="text-xs text-zinc-500">Un jour où l’activité n’a pas lieu, ou a un horaire spécial (ex. samedi de permanence), sans changer la semaine type.</p>}
      {value.map((x) => (
        <div key={x.id} className="exception-row space-y-1.5 rounded-md bg-zinc-50 p-2 dark:bg-zinc-800/50">
          <div className="flex items-center gap-2">
            <input type="date" className={cx(timeCls, 'ex-date min-w-0 flex-1')} value={x.date || ''} onChange={(e) => set(x.id, { date: e.target.value })} />
            <button type="button" title="Retirer cette date" onClick={() => onChange(value.filter((y) => y.id !== x.id))} className="rounded p-1.5 text-zinc-400 hover:text-red-600">
              <X className="h-4 w-4" />
            </button>
          </div>
          <select className={cx(inputCls, 'ex-kind text-base sm:text-sm')} value={x.off ? 'off' : 'on'} onChange={(e) => set(x.id, { off: e.target.value === 'off', start: x.start || start, end: x.end || end })}>
            <option value="off">Pas d’activité ce jour-là</option>
            <option value="on">Horaire spécial ce jour-là</option>
          </select>
          {!x.off && <TimeRange label="Date précise" start={x.start} end={x.end} onStart={(t) => set(x.id, { start: t })} onEnd={(t) => set(x.id, { end: t })} />}
        </div>
      ))}
      <Button size="sm" variant="ghost" className="add-exception" onClick={() => onChange([...value, { id: uid(), date: todayISO(), off: true, start, end }])}>
        <Plus className="h-4 w-4" /> Ajouter une date
      </Button>
    </div>
  );
}

/** Liste de l'éditeur → objet enregistré { 'AAAA-MM-JJ': { off } | { start, end } } ou { error }. */
export function normalizeExceptions(list = []) {
  const out = {};
  for (const x of list) {
    if (!x.date) return { error: 'Date précise : choisissez la date.' };
    if (out[x.date]) return { error: `Date précise : le ${x.date} est indiqué deux fois.` };
    if (x.off) out[x.date] = { off: true };
    else {
      if (!x.start || !x.end || x.start === x.end) return { error: `Date précise du ${x.date} : l'heure de fin doit différer de l'heure de début.` };
      out[x.date] = { start: x.start, end: x.end };
    }
  }
  return { ok: out };
}
export const exceptionsEditList = (obj) =>
  Object.entries(obj || {})
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, x]) => ({ id: uid(), date, off: Boolean(x.off), start: x.start, end: x.end }));
