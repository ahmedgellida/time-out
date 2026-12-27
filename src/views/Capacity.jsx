import { useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Flag, Lock, Moon, Mountain, Pencil, Plus, ShieldCheck, Trash2 } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { COMMITMENT_TYPES, WEEKDAYS } from '../lib/constants';
import { commitmentIntervals, commitmentRangeLabel, commitmentWeeklyMinutes, effectiveProtections, weeklyCapacity } from '../lib/capacity';
import { goalYear, orderedStages, progressLabel, stageStatus } from '../lib/stages';
import GoalBar from '../components/GoalBar';
import { plannedTaskMinutes } from '../components/PlannedShare';
import { dayLabel, dur } from '../lib/today';
import { addDays, diffDays, fmtDate, fmtHours, fmtMinutes, minToTime, timeToMin, todayISO, weekDays } from '../lib/dates';
import { commitmentLoad } from '../lib/taskAnchor';
import { effectiveHabits } from '../lib/habits';
import { CITIES, PRAYERS, prayerTimes } from '../lib/prayer';
import { nextRamadan, ramadanOf } from '../lib/ramadan';
import { holidaysOf } from '../lib/holidays';
import { HolidaysEditor, SharedPeriodsSettings } from './Habits';
import { Button, Card, EmptyState, Field, IconButton, ProgressBar, SectionTitle, cx, inputCls } from '../components/ui';

/** Jours en clair : « Tous les jours », « Lun–Ven », « Week-end », « Lun–Jeu », sinon « Ven, Dim ». */
function daysLabel(days = []) {
  const d = [...new Set(days)].sort((a, b) => a - b);
  if (!d.length) return '';
  if (d.length === 7) return 'Tous les jours';
  if (d.join() === '5,6') return 'Week-end';
  const run = d.length >= 3 && d[d.length - 1] - d[0] === d.length - 1;
  return run ? `${WEEKDAYS[d[0]]}–${WEEKDAYS[d[d.length - 1]]}` : d.map((x) => WEEKDAYS[x]).join(', ');
}

const PROT_OPEN = 'stepstime-protections-open'; // section « Jours et plages protégés » dépliée quand elle est vide (cet appareil)

/** Frise 24 h : activités obligatoires, hors plage de planification et créneaux libres. */
function DayTimeline({ day, commitments, settings }) {
  const pct = (m) => `${(m / 1440) * 100}%`;
  const from = timeToMin(settings.dayStart);
  const to = timeToMin(settings.dayEnd);
  return (
    <div className="relative h-7 overflow-hidden rounded-md bg-zinc-100 dark:bg-zinc-800/70">
      <div className="absolute inset-y-0 left-0 bg-zinc-200/80 dark:bg-zinc-800" style={{ width: pct(from) }} title="Hors plage de planification" />
      <div className="absolute inset-y-0 right-0 bg-zinc-200/80 dark:bg-zinc-800" style={{ width: pct(1440 - to) }} title="Hors plage de planification" />
      {day.slots.map(([a, b]) => (
        <div
          key={`f${a}`}
          className="absolute inset-y-1 rounded-sm border border-emerald-400/70 bg-emerald-400/25 dark:border-emerald-500/50 dark:bg-emerald-500/20"
          style={{ left: pct(a), width: pct(b - a) }}
          title={`Libre : ${minToTime(a)} – ${minToTime(b)} (${fmtMinutes(b - a)})`}
        />
      ))}
      {(day.habits || []).map(([a, b, h]) => (
        <div
          key={`h${h.id}-${a}`}
          className="absolute inset-y-1 rounded-sm bg-amber-400/80 dark:bg-amber-500/70"
          style={{ left: pct(a), width: `max(3px, ${pct(b - a)})` }}
          title={`Événement : ${h.title} (${h.time}, ${fmtMinutes(h.minutes)})`}
        />
      ))}
      {(day.protected || []).map(([a, b, p]) => (
        <div
          key={`p${p.id}-${a}`}
          className="absolute inset-y-0 border-x border-indigo-400/60 text-indigo-500/70 dark:border-indigo-400/40 dark:text-indigo-400/50"
          style={{ left: pct(a), width: pct(b - a), background: 'repeating-linear-gradient(135deg, currentColor 0 2px, transparent 2px 7px)' }}
          title={`Protégé : ${p.title}${p.allDay ? ' (journée entière)' : ` ${p.start} – ${p.end}`}`}
        />
      ))}
      {[...commitmentIntervals(day.commitments || commitments, day.weekday), ...day.prayers].map(([a, b, c]) => (
        <div
          key={`${c.id}-${a}`}
          className={cx('absolute inset-y-0 border-x border-white/60 dark:border-zinc-900/60', COMMITMENT_TYPES[c.type]?.bar)}
          style={{ left: pct(a), width: `max(3px, ${pct(b - a)})` }}
          title={`${c.title} : ${c.start} – ${c.end}`}
        />
      ))}
    </div>
  );
}

/** Ramadan : dates estimées (décalables), créneaux shour / ftour / tarawih et horaire de travail continu. */
function RamadanCard({ settings, onChange }) {
  const r = ramadanOf(settings);
  const T = todayISO();
  const next = nextRamadan(settings, T);
  const num = (k) => (e) => onChange({ [k]: Math.max(0, Math.min(240, Number(e.target.value) || 0)) });
  const shift = (d) => {
    if (!next) return;
    const n = Math.max(-2, Math.min(2, (r.shift?.[next.id] || 0) + d));
    const s2 = { ...(r.shift || {}) };
    if (n) s2[next.id] = n;
    else delete s2[next.id];
    onChange({ shift: s2 });
  };
  const day = (iso) => fmtDate(iso, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const sample = next ? prayerTimes(next.from, settings.prayers?.city || 'marrakech') : null;
  return (
    <Card className="space-y-3 p-4">
      <SectionTitle
        icon={Moon}
        action={
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" className="accent-emerald-600" checked={Boolean(r.enabled)} onChange={(e) => onChange({ enabled: e.target.checked })} />
            Adapter pendant le Ramadan
          </label>
        }
      >
        Ramadan
      </SectionTitle>
      {next ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="min-w-0 flex-1">
            {T >= next.from ? 'En cours' : 'Prochain'} : du <b>{day(next.from)}</b> au <b>{day(next.to)}</b>
            <span className="text-xs text-zinc-500"> · {next.confirmed ? 'début confirmé' : next.shift ? `décalé de ${next.shift > 0 ? '+' : ''}${next.shift} j, à confirmer` : 'date estimée'}</span>
          </span>
          <span className="flex gap-1">
            {!next.confirmed && (
              <>
                <button type="button" className="rounded border border-zinc-200 px-1.5 text-xs dark:border-zinc-700" onClick={() => shift(-1)} title="Début un jour plus tôt">
                  −1 j
                </button>
                <button type="button" className="rounded border border-zinc-200 px-1.5 text-xs dark:border-zinc-700" onClick={() => shift(1)} title="Début un jour plus tard">
                  +1 j
                </button>
              </>
            )}
            <button
              type="button"
              className={cx('rounded border px-1.5 text-xs', next.confirmed ? 'border-emerald-300 text-emerald-700 dark:border-emerald-700 dark:text-emerald-300' : 'border-zinc-200 dark:border-zinc-700')}
              onClick={() => {
                const c = new Set(r.confirmed || []);
                if (c.has(next.id)) c.delete(next.id);
                else c.add(next.id);
                onChange({ confirmed: [...c] });
              }}
              title={next.confirmed ? 'Revenir à une date estimée' : 'Le début annoncé officiellement est celui-ci'}
            >
              {next.confirmed ? '✓ Confirmé' : 'Date confirmée'}
            </button>
          </span>
        </div>
      ) : (
        <p className="text-xs text-zinc-500">Ce navigateur ne sait pas calculer le calendrier hégirien.</p>
      )}
      {next && (
        <p className="-mt-1 text-[11px] text-zinc-500">
          {next.endConfirmed
            ? `Fin confirmée : Aïd al-Fitr confirmé le ${fmtDate(addDays(next.to, 1), { weekday: 'long', day: 'numeric', month: 'long' })}.`
            : `Aïd al-Fitr estimé le ${fmtDate(addDays(next.to, 1), { weekday: 'long', day: 'numeric', month: 'long' })} : il suit le décalage du début du Ramadan ; confirmez-le dans les jours fériés à l'annonce.`}
        </p>
      )}
      {r.enabled && (
        <>
          <div className="grid grid-cols-3 gap-2">
            <Field label="Shour (min avant l'aube)">
              <input type="number" min="0" step="5" className={inputCls} value={r.suhoor} onChange={num('suhoor')} />
            </Field>
            <Field label="Ftour (min)">
              <input type="number" min="0" step="5" className={inputCls} value={r.ftour} onChange={num('ftour')} />
            </Field>
            <Field label="Tarawih (min)">
              <input type="number" min="0" step="5" className={inputCls} value={r.tarawih} onChange={num('tarawih')} />
            </Field>
          </div>
          {sample && (
            <p className="text-[11px] text-zinc-500">
              Le 1er jour : shour {r.suhoor ? `${minToTime(timeToMin(sample.fajr) - r.suhoor)}–${sample.fajr}` : '—'} · ftour{' '}
              {r.ftour ? `${sample.maghrib}–${minToTime(timeToMin(sample.maghrib) + r.ftour)}` : '—'} · tarawih{' '}
              {r.tarawih ? `${sample.isha}–${minToTime(timeToMin(sample.isha) + r.tarawih)}` : '—'} (0 = ne rien réserver).
            </p>
          )}
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={Boolean(r.work)} onChange={(e) => onChange({ work: e.target.checked })} />
            Horaire de travail continu
            <input type="time" className={inputCls} style={{ width: '7rem' }} value={r.workStart} disabled={!r.work} onChange={(e) => onChange({ workStart: e.target.value })} />
            –
            <input type="time" className={inputCls} style={{ width: '7rem' }} value={r.workEnd} disabled={!r.work} onChange={(e) => onChange({ workEnd: e.target.value })} />
          </label>
          <label className="flex flex-wrap items-center gap-2 text-sm">
            <input type="checkbox" checked={Boolean(r.sleep)} onChange={(e) => onChange({ sleep: e.target.checked })} />
            Sommeil
            <input type="time" className={inputCls} style={{ width: '7rem' }} value={r.sleepStart} disabled={!r.sleep} onChange={(e) => onChange({ sleepStart: e.target.value })} />
            –
            <input type="time" className={inputCls} style={{ width: '7rem' }} value={r.sleepEnd} disabled={!r.sleep} onChange={(e) => onChange({ sleepEnd: e.target.value })} />
          </label>
          <p className="text-[11px] text-zinc-400">
            Le sommeil remplace les horaires de vos activités « Sommeil » (réveil du shour compris dans le créneau shour). Le travail remplace ceux des activités « Travail / études » pendant le mois (administration : 9 h – 15 h). La fin du mois suit la date de l'Aïd al-Fitr réglée dans les jours fériés.
          </p>
        </>
      )}
    </Card>
  );
}

/** Horaires de prière calculés automatiquement pour la ville choisie. */
function PrayerCard({ settings, days, onChange }) {
  const p = settings.prayers;
  const T = todayISO();
  const today = prayerTimes(T, p.city);
  return (
    <Card className="space-y-3 p-4">
      <SectionTitle
        icon={Moon}
        action={
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" className="accent-teal-600" checked={p.enabled} onChange={(e) => onChange({ enabled: e.target.checked })} />
            Bloquer les prières
          </label>
        }
      >
        Horaires de prière
      </SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Ville">
          <select className={inputCls} value={p.city} onChange={(e) => onChange({ city: e.target.value })}>
            {Object.entries(CITIES).map(([k, c]) => (
              <option key={k} value={k}>{c.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Durée bloquée (min)">
          <input type="number" min="5" step="5" className={inputCls} value={p.duration} onChange={(e) => onChange({ duration: Math.max(5, Number(e.target.value) || 15) })} />
        </Field>
      </div>
      <div>
        <div className="mb-1.5 text-xs font-medium text-zinc-500">Aujourd'hui · {fmtDate(T, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        <div className="grid grid-cols-3 gap-1.5 text-center sm:grid-cols-6">
          {[...PRAYERS.slice(0, 1), { key: 'sunrise', label: 'Chourouk' }, ...PRAYERS.slice(1)].map(({ key, label }) => (
            <div key={key} className={cx('rounded-md px-1 py-1.5', key === 'sunrise' ? 'bg-zinc-50 dark:bg-zinc-800/60' : 'bg-teal-50 dark:bg-teal-500/10')}>
              <div className="text-[10px] text-zinc-500">{label}</div>
              <div className="text-sm font-semibold tabular-nums">{today[key]}</div>
            </div>
          ))}
        </div>
      </div>
      <table className="w-full text-xs tabular-nums">
        <thead>
          <tr className="text-zinc-400">
            <th className="pb-1 text-left font-medium">Cette semaine</th>
            {PRAYERS.map((x) => (
              <th key={x.key} className="pb-1 text-right font-medium">{x.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((d) => {
            const t = prayerTimes(d.date, p.city);
            return (
              <tr key={d.date} className={cx(d.date === T && 'font-semibold text-teal-700 dark:text-teal-300')}>
                <td className="py-0.5 capitalize">{fmtDate(d.date, { weekday: 'short', day: 'numeric' })}</td>
                {PRAYERS.map((x) => (
                  <td key={x.key} className="py-0.5 text-right">{t[x.key]}</td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="text-[11px] text-zinc-400">
        Calcul local, méthode marocaine (Fajr 19°, Isha 17°) · heure légale GMT depuis le 20/09/2026 · écart possible de ± 2 min avec
        le calendrier officiel des Habous. Les horaires sont recalculés chaque jour dans le plan.
      </p>
    </Card>
  );
}

/** Résumé des réglages de planification (une ligne). */
export function planningSummary(settings) {
  return `${settings.dayStart}–${settings.dayEnd} · ${settings.allocationPct} % aux objectifs · fériés ${holidaysOf(settings).enabled ? 'oui' : 'non'} · prières ${settings.prayers?.enabled ? 'bloquées' : 'non bloquées'} · Ramadan ${ramadanOf(settings).enabled ? 'adapté' : 'non adapté'}`;
}

/** Réglages de planification (créneaux et capacité, prières, Ramadan), affichés dans Paramètres (#104). */
export function PlanningSettings() {
  const { state, actions } = useStore();
  const { settings } = state;
  const cap = weeklyCapacity(state.commitments || [], settings, undefined, effectiveProtections(state), effectiveHabits(state));
  const setSetting = (k, num) => (e) => actions.updateSettings({ [k]: num ? Math.max(0, Number(e.target.value) || 0) : e.target.value });
  return (
    <div className="planning-settings space-y-5">
          <div className="space-y-4">
            <h4 className="text-sm font-semibold">Créneaux et capacité</h4>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Planifier à partir de">
                <input type="time" className={inputCls} value={settings.dayStart} onChange={setSetting('dayStart')} />
              </Field>
              <Field label="Jusqu'à">
                <input type="time" className={inputCls} value={settings.dayEnd} onChange={setSetting('dayEnd')} />
              </Field>
              <Field label="Créneau minimal (min)">
                <input type="number" min="10" step="5" className={inputCls} value={settings.minSlot} onChange={setSetting('minSlot', true)} />
              </Field>
              <Field label="Session max (min)">
                <input type="number" min="15" step="5" className={inputCls} value={settings.sessionMax} onChange={setSetting('sessionMax', true)} />
              </Field>
              <Field label="Pause entre deux tâches (min)" hint="Laissée par « Remplir » entre deux tâches placées dans une activité ou un événement.">
                <input type="number" min="0" max="60" step="5" className={inputCls} value={settings.fillGap ?? 5} onChange={setSetting('fillGap', true)} />
              </Field>
              <label className="col-span-2 flex cursor-pointer items-start gap-2 rounded-md border border-zinc-200 px-3 py-2 text-sm dark:border-zinc-800">
                <input type="checkbox" className="mt-0.5 accent-indigo-600" checked={Boolean(settings.autoFill)} onChange={(e) => actions.updateSettings({ autoFill: e.target.checked })} />
                <span>
                  <span className="font-medium">Remplir automatiquement chaque matin</span>
                  <span className="block text-xs text-zinc-500">
                    À la première ouverture de la journée, les activités et événements qui ont l'option « Remplissage par des tâches élémentaires » reçoivent vos tâches à programmer (à partir de l'heure actuelle). Un bandeau permet d'annuler. Si les rappels sont activés, une notification du matin annonce les sessions prévues.
                  </span>
                </span>
              </label>
              {settings.autoFill && (
                <Field
                  label="Seulement avant (facultatif)"
                  className="col-span-2"
                  hint={settings.autoFillUntil ? `Ouverture après ${settings.autoFillUntil} : pas de remplissage ce jour-là.` : 'Vide : à la première ouverture, quelle que soit l’heure.'}
                >
                  <div className="flex items-center gap-2">
                    <input type="time" aria-label="Heure limite du remplissage automatique" className={inputCls} value={settings.autoFillUntil || ''} onChange={(e) => actions.updateSettings({ autoFillUntil: e.target.value || '' })} />
                    {settings.autoFillUntil && (
                      <Button size="sm" variant="ghost" onClick={() => actions.updateSettings({ autoFillUntil: '' })}>
                        Sans limite
                      </Button>
                    )}
                  </div>
                </Field>
              )}
            </div>
            <Field label={`Part du temps libre consacrée aux objectifs : ${settings.allocationPct} %`} hint="Le reste est préservé pour le repos, les imprévus et les loisirs.">
              <input
                type="range"
                min="10"
                max="100"
                step="5"
                className="w-full accent-indigo-600"
                value={settings.allocationPct}
                onChange={setSetting('allocationPct', true)}
              />
            </Field>
          </div>
      <ProtectionsSection />
      <div className="space-y-2">
        <h4 className="text-sm font-semibold">Vacances et voyages (périodes communes)</h4>
        <SharedPeriodsSettings />
      </div>
      <div className="space-y-2">
        <h4 className="text-sm font-semibold">Jours fériés</h4>
        <HolidaysEditor value={holidaysOf(settings)} onChange={(holidays) => actions.updateSettings({ holidays })} settings={settings} />
      </div>
      <PrayerCard settings={settings} days={cap.days} onChange={(patch) => actions.updateSettings({ prayers: { ...settings.prayers, ...patch } })} />
      <RamadanCard settings={settings} onChange={(patch) => actions.updateSettings({ ramadan: { ...ramadanOf(settings), ...patch } })} />
    </div>
  );
}

/** Jours et plages protégés (déplacés du Bilan vers Réglages › Planification). */
function ProtectionsSection() {
  const { state, actions } = useStore();
  const { openModal } = useUI();
  const protections = state.protections || [];
  const [protOpen, setProtOpen] = useState(() => localStorage.getItem(PROT_OPEN) === '1');
  const toggleProt = () => setProtOpen((o) => (localStorage.setItem(PROT_OPEN, o ? '0' : '1'), !o));
  const showProt = protections.length > 0 || protOpen;
  const T = todayISO();
  return (
    <div>
      <SectionTitle
        icon={ShieldCheck}
        action={
          <Button size="sm" onClick={() => openModal('protection')}>
            <Plus className="h-3.5 w-3.5" /> Protéger
          </Button>
        }
      >
        {protections.length ? (
          `Jours et plages protégés (${protections.length})`
        ) : (
          // Section vide : repliée sur une ligne (#93), dépliable.
          <button type="button" className="prot-toggle -my-1 flex items-center gap-1.5 py-1 text-left" aria-expanded={protOpen} onClick={toggleProt}>
            Jours et plages protégés (0)
            <ChevronDown className={cx('h-4 w-4 text-zinc-400 transition-transform', protOpen && 'rotate-180')} />
          </button>
        )}
      </SectionTitle>
      {!showProt && (
        <button type="button" onClick={toggleProt} className="prot-summary -mt-1 block w-full text-left text-xs text-zinc-500">
          Aucune plage protégée · <span className="font-medium text-indigo-600 dark:text-indigo-400">afficher</span>
        </button>
      )}
      {showProt && (<>
      <p className="-mt-1 mb-3 text-xs leading-relaxed text-zinc-500">
        Temps libre que vous réservez (repos, famille, congés) : ni le plan ni la replanification n'y placent de tâche.
      </p>
      {protections.length > 0 && (
        <Card className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {protections.map((p) => {
            const past = p.kind === 'dates' && (p.to || p.from) < T;
            return (
              <div key={p.id} className={cx('protection-row flex items-center gap-2.5 py-2 pl-3 pr-1 sm:pl-4', past && 'opacity-50')}>
                <span
                  className="w-1 shrink-0 self-stretch rounded-full text-indigo-500"
                  style={{ background: 'repeating-linear-gradient(135deg, currentColor 0 2px, transparent 2px 5px)' }}
                />
                <button type="button" className="min-w-0 flex-1 text-left" title="Modifier" onClick={() => openModal('protection', { protection: p })}>
                  <div className="truncate text-sm font-medium">{p.title}</div>
                  <div className="text-xs leading-snug text-zinc-500">
                    {[
                      p.allDay ? 'Journée entière' : `${p.start}–${p.end}${timeToMin(p.end) <= timeToMin(p.start) ? ' (+1 j)' : ''}`,
                      p.kind === 'weekly' && daysLabel(p.days),
                      p.kind === 'dates' && `${p.to && p.to !== p.from ? `du ${fmtDate(p.from, { day: 'numeric', month: 'short' })} au ${fmtDate(p.to, { day: 'numeric', month: 'short' })}` : `le ${fmtDate(p.from, { day: 'numeric', month: 'short' })}`}${past ? ' (passé)' : ''}`,
                    ].filter(Boolean).join(' · ')}
                  </div>
                </button>
                <IconButton title="Modifier" className="shrink-0" onClick={() => openModal('protection', { protection: p })}>
                  <Pencil />
                </IconButton>
                <IconButton
                  title="Supprimer"
                  className="-ml-1 shrink-0 hover:!text-red-600"
                  onClick={() => window.confirm(`Supprimer « ${p.title} » ?`) && actions.deleteProtection(p.id)}
                >
                  <Trash2 />
                </IconButton>
              </div>
            );
          })}
        </Card>
      )}
      </>)}
    </div>
  );
}

/** Délai restant jusqu'à une échéance : « 12 j restants », « ≈ 4 mois restants », « En retard de 3 j ». */
function delayLabel(deadline, today) {
  if (!deadline) return { text: 'Sans échéance', tone: 'muted' };
  const d = diffDays(today, deadline);
  const date = fmtDate(deadline, { day: 'numeric', month: 'short', year: 'numeric' });
  if (d < 0) return { text: `En retard de ${-d} j`, date, tone: 'late' };
  if (d === 0) return { text: "Échéance aujourd'hui", date, tone: 'soon' };
  if (d <= 60) return { text: `${d} j restant${d > 1 ? 's' : ''}`, date, tone: d <= 7 ? 'soon' : 'ok' };
  return { text: `≈ ${Math.round(d / 30.4)} mois restants`, date, tone: 'ok' };
}

const TONE = {
  late: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300',
  soon: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  ok: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300',
  done: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  muted: 'bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400',
};

function DelayPill({ d }) {
  return <span className={cx('shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold', TONE[d.tone])}>{d.text}</span>;
}

/** Chiffres du jour choisi : tâches prévues, part des heures planifiées (24 h), taux de réalisation. */
function DayStats({ date }) {
  const { state } = useStore();
  const s = useMemo(() => {
    const tasks = state.tasks.filter((t) => t.date === date && t.status !== 'postponed');
    const done = tasks.filter((t) => t.status === 'done').length;
    const cap = weeklyCapacity(state.commitments || [], state.settings, date, effectiveProtections(state), effectiveHabits(state));
    const day = cap.days.find((d) => d.date === date) || { busyMin: 0, habitMin: 0 };
    const planned = Math.min(1440, day.busyMin + day.habitMin + plannedTaskMinutes(state.tasks, date));
    return { total: tasks.length, done, open: tasks.length - done, planned, taskMin: plannedTaskMinutes(state.tasks, date) };
  }, [state, date]);
  const plannedPct = Math.round((s.planned / 1440) * 100);
  const rate = s.total ? Math.round((s.done / s.total) * 100) : 0;
  const tile = 'rounded-[19px] border border-zinc-200 bg-white px-3 py-3 dark:border-transparent dark:bg-zinc-800/50';
  return (
    <div className="day-stats grid grid-cols-3 gap-2">
      <div className={tile}>
        <div className="text-xs font-medium text-zinc-500">Tâches</div>
        <div className="mt-0.5 text-[26px] font-bold leading-tight tabular-nums">{s.total}</div>
        <div className="text-[11px] leading-snug text-zinc-500">{s.total ? [s.open && `${s.open} en cours`, s.done && `${s.done} terminée${s.done > 1 ? 's' : ''}`].filter(Boolean).join(' · ') : 'Aucune tâche'}</div>
      </div>
      <div className={tile}>
        <div className="text-xs font-medium text-zinc-500">Planifié</div>
        <div className="mt-0.5 text-[26px] font-bold leading-tight tabular-nums text-indigo-600 dark:text-indigo-400">{plannedPct} %</div>
        <div className="text-[11px] leading-snug text-zinc-500">{dur(s.planned)} sur 24 h{s.taskMin ? ` · tâches ${dur(s.taskMin)}` : ''}</div>
      </div>
      <div className={tile}>
        <div className="text-xs font-medium text-zinc-500">Réalisation</div>
        <div className={cx('mt-0.5 text-[26px] font-bold leading-tight tabular-nums', s.total && rate === 100 ? 'text-emerald-600 dark:text-emerald-400' : '')}>{s.total ? `${rate} %` : '—'}</div>
        <div className="text-[11px] leading-snug text-zinc-500">{s.total ? `${s.done} sur ${s.total} tâche${s.total > 1 ? 's' : ''}` : 'Rien à réaliser'}</div>
      </div>
    </div>
  );
}

/** Bilan (refonte du 27/12/2026) : activités obligatoires, puis paliers de vie et objectifs avec leur avancement et le délai restant. */
export default function Capacity() {
  const { state, actions, idx } = useStore();
  const { openModal, navigate } = useUI();
  const { commitments } = state;
  const T = todayISO();
  const wk = weekDays(T);
  const taskLoad = commitmentLoad(state, wk[0], wk[6]);
  const hasSleep = commitments.some((c) => c.type === 'sleep');
  const [date, setDate] = useState(T);
  const picker = useRef(null);
  const label = dayLabel(date);
  const long = fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long', year: date.slice(0, 4) !== T.slice(0, 4) ? 'numeric' : undefined });

  const isDone = (g) => g.status === 'done' || idx.goalStats[g.id]?.health === 'done';
  const goals = [...state.goals].sort(
    (a, b) => (isDone(a) ? 1 : 0) - (isDone(b) ? 1 : 0) || String(a.deadline || '9999').localeCompare(String(b.deadline || '9999'))
  );
  const activeCount = goals.filter((g) => !isDone(g)).length;
  const so = orderedStages(state.stages || []);
  const stageById = Object.fromEntries(so.all.map((s) => [s.id, s]));
  const stageRows = so.all.map((s) => {
    const linked = state.goals.filter((g) => g.stageId === s.id);
    const open = linked.filter((g) => !isDone(g));
    const progress = s.passedAt ? 100 : linked.length ? Math.round(linked.reduce((sum, g) => sum + Math.min(100, idx.goalStats[g.id]?.progress || 0), 0) / linked.length) : 0;
    const deadline = open.map((g) => g.deadline).filter(Boolean).sort().pop();
    const delay = s.passedAt
      ? { text: `Franchi le ${fmtDate(s.passedAt, { day: 'numeric', month: 'short', year: 'numeric' })}`, tone: 'done' }
      : linked.length && !open.length
        ? { text: 'Objectifs atteints', tone: 'done' }
        : delayLabel(deadline, T);
    return { s, linked, open, progress, delay };
  });

  return (
    <div className="mx-auto max-w-2xl space-y-7">
      <div>
        <div className="mb-4 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-[32px] font-bold leading-tight">Bilan</h1>
            <div className="flex items-center gap-1 text-base text-zinc-500">
              <button type="button" onClick={() => setDate(addDays(date, -1))} aria-label="Jour précédent" className="shrink-0 rounded-full p-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <ChevronLeft className="h-4 w-4" />
              </button>
              <span className="min-w-0 first-letter:uppercase">{['Aujourd’hui', 'Hier', 'Demain'].includes(label) ? `${label} · ${long}` : long}</span>
              <button type="button" onClick={() => setDate(addDays(date, 1))} aria-label="Jour suivant" className="shrink-0 rounded-full p-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
            {date !== T && (
              <button type="button" onClick={() => setDate(T)} className="mt-0.5 text-sm font-semibold text-indigo-600 dark:text-indigo-400">
                Revenir à aujourd’hui
              </button>
            )}
          </div>
          <div className="relative shrink-0">
            <span aria-hidden="true" className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
              <CalendarDays className="h-6 w-6" />
            </span>
            {/* Champ de date posé sur l'icône (invisible) : sur iPhone, seul un vrai toucher du champ ouvre le calendrier. */}
            <input
              ref={picker}
              type="date"
              value={date}
              onChange={(e) => e.target.value && setDate(e.target.value)}
              aria-label="Choisir le jour du bilan"
              title="Choisir un jour"
              className="day-picker absolute inset-0 z-10 h-full w-full cursor-pointer rounded-full opacity-0"
            />
          </div>
        </div>
        <DayStats date={date} />
      </div>

      {/* Activités obligatoires */}
      <section className="min-w-0">
        <SectionTitle
          icon={Lock}
          action={
            <Button size="sm" className="add-commitment" onClick={() => openModal('commitment')}>
              <Plus className="h-3.5 w-3.5" /> Ajouter
            </Button>
          }
        >
          Activités obligatoires ({commitments.length})
        </SectionTitle>
        {!hasSleep && (
          <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
            Aucune activité « Sommeil » n'est déclarée : seul le réglage de la plage de planification limite les créneaux nocturnes.
          </p>
        )}
        {commitments.length ? (
          <Card className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {commitments.map((c) => { const used = taskLoad[c.id] || 0; const wcap = commitmentWeeklyMinutes(c); return (
              <div key={c.id} className="commitment-row flex items-center gap-2.5 py-2 pl-3 pr-1 sm:pl-4">
                <span className={cx('w-1 shrink-0 self-stretch rounded-full', COMMITMENT_TYPES[c.type]?.bar)} />
                <button type="button" className="min-w-0 flex-1 text-left" title="Modifier" onClick={() => openModal('commitment', { commitment: c })}>
                  <div className="flex items-baseline gap-2">
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{c.title}</span>
                    <span className="shrink-0 text-sm font-semibold tabular-nums">{fmtHours(wcap)}</span>
                  </div>
                  <div className="text-xs leading-snug text-zinc-500">
                    {[COMMITMENT_TYPES[c.type]?.label, commitmentRangeLabel(c, '–'), daysLabel(c.days)].filter(Boolean).join(' · ')}
                  </div>
                  {used > 0 && (
                    <div className="mt-1 flex items-center gap-2 text-[11px] text-zinc-500" title="Tâches « à faire pendant » cette activité, semaine en cours">
                      <ProgressBar className="max-w-[8rem] flex-1" value={Math.min(100, Math.round((used / wcap) * 100))} />
                      <span className={cx('tabular-nums', used > wcap && 'font-medium text-red-600 dark:text-red-400')}>tâches {fmtMinutes(used)} / {fmtHours(wcap)}</span>
                    </div>
                  )}
                </button>
                <IconButton title="Modifier" className="shrink-0" onClick={() => openModal('commitment', { commitment: c })}>
                  <Pencil />
                </IconButton>
                <IconButton
                  title="Supprimer"
                  className="-ml-1 shrink-0 hover:!text-red-600"
                  onClick={() => window.confirm(`Supprimer « ${c.title} » ?`) && actions.deleteCommitment(c.id)}
                >
                  <Trash2 />
                </IconButton>
              </div>
            ); })}
          </Card>
        ) : (
          <EmptyState icon={Lock} title="Aucune activité obligatoire" text="Commencez par le sommeil et le travail : ce sont les plus grands blocs." />
        )}
      </section>

      {/* Paliers de vie */}
      <section className="min-w-0">
        <SectionTitle
          icon={Mountain}
          action={
            <Button size="sm" onClick={() => openModal('stage')}>
              <Plus className="h-3.5 w-3.5" /> Ajouter
            </Button>
          }
        >
          Paliers de vie ({so.all.length})
        </SectionTitle>
        {stageRows.length ? (
          <Card className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {stageRows.map(({ s, linked, open, progress, delay }) => (
              <button key={s.id} type="button" onClick={() => navigate('stage', s.id)} className="bilan-stage flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-zinc-50 sm:px-4 dark:hover:bg-zinc-800/40">
                <span className="min-w-0 flex-1">
                  <span className="flex items-start gap-2">
                    <span className="min-w-0 flex-1">
                      <span className="block text-[11px] font-semibold uppercase tracking-wide text-indigo-600 dark:text-indigo-400">{stageStatus(s, so)}</span>
                      <span className="block text-[15px] font-bold leading-snug">{s.title}</span>
                    </span>
                    <DelayPill d={delay} />
                  </span>
                  <span className="mt-2 flex items-center gap-2">
                    <ProgressBar className="flex-1" value={progress} />
                    <span className="w-12 shrink-0 whitespace-nowrap text-right text-sm font-semibold tabular-nums">{progress} %</span>
                  </span>
                  <span className="mt-1 block text-xs text-zinc-500">
                    {linked.length
                      ? `${linked.length} objectif${linked.length > 1 ? 's' : ''} lié${linked.length > 1 ? 's' : ''}${open.length && open.length < linked.length ? ` · ${linked.length - open.length} atteint${linked.length - open.length > 1 ? 's' : ''}` : ''}${delay.date ? ` · échéance ${delay.date}` : ''}`
                      : 'Aucun objectif lié'}
                  </span>
                </span>
                <ChevronRight className="h-5 w-5 shrink-0 text-zinc-400" />
              </button>
            ))}
          </Card>
        ) : (
          <EmptyState icon={Mountain} title="Aucun palier de vie" text="Un palier regroupe les objectifs d'une étape de ta vie." />
        )}
      </section>

      {/* Objectifs */}
      <section className="min-w-0">
        <SectionTitle
          icon={Flag}
          action={
            <Button size="sm" onClick={() => openModal('goal')}>
              <Plus className="h-3.5 w-3.5" /> Ajouter
            </Button>
          }
        >
          Objectifs ({activeCount} en cours)
        </SectionTitle>
        {goals.length ? (
          <Card className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {goals.map((g) => {
              const st = idx.goalStats[g.id];
              const done = isDone(g);
              const d = done ? { text: 'Atteint', tone: 'done' } : delayLabel(g.deadline, T);
              const stage = g.stageId ? stageById[g.stageId] : null;
              return (
                <button key={g.id} type="button" onClick={() => navigate('goal', g.id)} className={cx('bilan-goal flex w-full items-center gap-3 px-3 py-3 text-left hover:bg-zinc-50 sm:px-4 dark:hover:bg-zinc-800/40', done && 'opacity-60')}>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-start gap-2">
                      <span className="min-w-0 flex-1">
                        <span className="block text-[11px] font-semibold uppercase tracking-wide text-zinc-500">
                          Objectif {goalYear(g)}{stage ? ` · ${stage.title}` : ''}
                        </span>
                        <span className="block text-[15px] font-bold leading-snug">{g.title}</span>
                      </span>
                      <DelayPill d={d} />
                    </span>
                    <span className="mt-2 flex items-center gap-2">
                      <GoalBar goal={g} stats={st} className="flex-1" />
                      <span className="w-12 shrink-0 whitespace-nowrap text-right text-sm font-semibold tabular-nums">{Math.min(100, st?.progress || 0)} %</span>
                    </span>
                    <span className="mt-1 block text-xs text-zinc-500">
                      {progressLabel(g, st)}
                      {!done && d.date ? ` · échéance ${d.date}` : ''}
                      {!done && st && st.expected > st.progress + 15 ? ` · attendu ${st.expected} %` : ''}
                    </span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-zinc-400" />
                </button>
              );
            })}
          </Card>
        ) : (
          <EmptyState icon={Flag} title="Aucun objectif" text="Crée un objectif pour suivre son avancement ici." />
        )}
      </section>
    </div>
  );
}
