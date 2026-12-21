import { useState } from 'react';
import { CalendarRange, ChevronDown, Clock, Hourglass, Lock, Moon, Pencil, Plus, ShieldCheck, Sparkles, Target, Trash2 } from 'lucide-react';
import { PROTECTION_PRESETS } from '../components/ProtectionFormModal';
import { useStore, useUI } from '../store/store';
import { COMMITMENT_TYPES, WEEKDAYS, WEEKDAYS_LONG } from '../lib/constants';
import { commitmentIntervals, commitmentRangeLabel, commitmentWeeklyMinutes, effectiveProtections, weeklyCapacity } from '../lib/capacity';
import { addDays, fmtDate, fmtHours, fmtMinutes, minToTime, timeToMin, todayISO, weekDays } from '../lib/dates';
import { commitmentLoad } from '../lib/taskAnchor';
import { effectiveHabits, pauseLabel } from '../lib/habits';
import { CITIES, PRAYERS, prayerTimes } from '../lib/prayer';
import { nextRamadan, ramadanOf } from '../lib/ramadan';
import { Badge, Button, Card, EmptyState, Field, IconButton, ProgressBar, SectionTitle, cx, inputCls } from '../components/ui';

const QUICK = [
  { title: 'Sommeil', type: 'sleep', days: [0, 1, 2, 3, 4, 5, 6], start: '23:00', end: '07:00' },
  { title: 'Travail', type: 'work', days: [0, 1, 2, 3, 4], start: '08:30', end: '17:30' },
  { title: 'Trajet', type: 'commute', days: [0, 1, 2, 3, 4], start: '07:45', end: '08:30' },
  { title: 'Repas', type: 'meals', days: [0, 1, 2, 3, 4, 5, 6], start: '12:30', end: '13:30' },
  { title: 'Temps en famille', type: 'family', days: [0, 1, 2, 3, 4, 5, 6], start: '19:30', end: '21:00' },
];

function Kpi({ icon: Icon, label, value, sub }) {
  return (
    <Card className="p-3 sm:p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-zinc-500">
        <Icon className="h-3.5 w-3.5 shrink-0" /> {label}
      </div>
      <div className="mt-1.5 text-xl font-semibold tabular-nums tracking-tight sm:mt-2 sm:text-2xl">{value}</div>
      {sub && <div className="mt-1 text-xs text-zinc-500 max-sm:line-clamp-2" title={sub}>{sub}</div>}
    </Card>
  );
}

/**
 * Téléphone : carte de réglage repliée en une ligne (titre + état), dépliée d'un geste.
 * Sur ordinateur, la carte est toujours affichée telle quelle.
 */
function PhoneFold({ icon: Icon, title, summary, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      {!open && (
        <button
          type="button"
          aria-expanded="false"
          onClick={() => setOpen(true)}
          className="phone-fold flex w-full items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left shadow-sm sm:hidden dark:border-zinc-800 dark:bg-zinc-900"
        >
          {Icon && <Icon className="h-4 w-4 shrink-0 text-zinc-400" />}
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-semibold">{title}</span>
            <span className="block truncate text-xs text-zinc-500">{summary}</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-zinc-400" />
        </button>
      )}
      <div className={cx(!open && 'max-sm:hidden')}>{children}</div>
      {open && (
        <button type="button" aria-expanded="true" onClick={() => setOpen(false)} className="mt-1 w-full py-1.5 text-center text-xs font-medium text-indigo-600 sm:hidden dark:text-indigo-400">
          Replier
        </button>
      )}
    </div>
  );
}

/**
 * Résumé de la semaine en une ligne (#94) : barre des 168 h (obligatoire, pour les objectifs, reste libre)
 * avec les valeurs en clair. Sur téléphone, « Détails » affiche les cartes de chiffres.
 */
function WeekSummary({ cap, open, onToggle }) {
  const W = 10080;
  const goal = Math.min(cap.goalMin, cap.freeMin);
  const parts = [
    { key: 'busy', label: 'Obligatoire', min: cap.busyMin, bar: 'bg-zinc-400 dark:bg-zinc-500' },
    { key: 'goal', label: 'Objectifs', min: goal, bar: 'bg-indigo-600 dark:bg-indigo-400' },
    { key: 'free', label: 'Reste libre', min: Math.max(0, cap.freeMin - goal), bar: 'bg-emerald-500/70 dark:bg-emerald-400/60' },
  ];
  return (
    <Card className="week-summary px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Cette semaine · 168 h</span>
        <button type="button" onClick={onToggle} aria-expanded={open} className="kpi-toggle flex items-center gap-0.5 text-xs font-medium text-indigo-600 sm:hidden dark:text-indigo-400">
          Détails <ChevronDown className={cx('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} />
        </button>
      </div>
      <div className="mt-2 flex h-2.5 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={parts.map((p) => `${p.label} ${fmtHours(p.min)}`).join(', ')}>
        {parts.filter((p) => p.min > 0).map((p) => (
          <span key={p.key} className={cx('h-full first:rounded-l-full last:rounded-r-full', p.bar)} style={{ width: `${(p.min / W) * 100}%` }} title={`${p.label} : ${fmtHours(p.min)}`} />
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-600 dark:text-zinc-300">
        {parts.map((p) => (
          <span key={p.key} className="flex items-center gap-1.5">
            <span className={cx('h-2 w-2 shrink-0 rounded-full', p.bar)} />
            {p.label} <span className="font-semibold tabular-nums text-zinc-900 dark:text-zinc-100">{fmtHours(p.min)}</span>
          </span>
        ))}
      </div>
    </Card>
  );
}

const PROT_OPEN = 'stepstime-protections-open'; // section « Jours et plages protégés » dépliée quand elle est vide (cet appareil)

/** Suggestions en pastilles qui passent à la ligne (pas de défilement caché sur téléphone). */
function QuickChips({ label, items, onPick, className }) {
  return (
    <div className={className}>
      <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-zinc-500">{label}</div>
      <div className="flex flex-wrap gap-2">
        {items.map((q) => (
          <button
            key={q.title}
            type="button"
            onClick={() => onPick(q)}
            className="inline-flex items-center gap-1 rounded-full border border-dashed border-zinc-300 px-3 py-1.5 text-xs font-medium text-zinc-700 transition hover:border-indigo-400 hover:bg-indigo-50 hover:text-indigo-700 dark:border-zinc-700 dark:text-zinc-300 dark:hover:border-indigo-500 dark:hover:bg-indigo-950/40 dark:hover:text-indigo-300"
          >
            <Plus className="h-3 w-3" /> {q.title}
          </button>
        ))}
      </div>
    </div>
  );
}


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

function ramadanSummary(settings) {
  const next = nextRamadan(settings, todayISO());
  const when = next ? `${todayISO() >= next.from ? 'en cours' : 'prochain'} : ${fmtDate(next.from, { day: 'numeric', month: 'short' })} → ${fmtDate(next.to, { day: 'numeric', month: 'short' })}` : '';
  return [ramadanOf(settings).enabled ? 'Planning adapté' : 'Non adapté', when].filter(Boolean).join(' · ');
}

export default function Capacity() {
  const { state, idx, actions } = useStore();
  const { openModal, navigate } = useUI();
  const { commitments, settings } = state;
  const protections = state.protections || [];
  const [protOpen, setProtOpen] = useState(() => localStorage.getItem(PROT_OPEN) === '1');
  const toggleProt = () => setProtOpen((o) => (localStorage.setItem(PROT_OPEN, o ? '0' : '1'), !o));
  const showProt = protections.length > 0 || protOpen;
  const [kpiOpen, setKpiOpen] = useState(false); // téléphone : détail des chiffres sous le résumé (#94)
  const sharedProt = effectiveProtections(state).filter((p) => p.shared && !p.holiday);
  const nextHoliday = effectiveProtections(state).filter((p) => p.holiday && p.to >= todayISO()).sort((a, b) => a.from.localeCompare(b.from))[0];
  const cap = weeklyCapacity(commitments, settings, undefined, effectiveProtections(state), effectiveHabits(state));
  const wk = weekDays(todayISO());
  const taskLoad = commitmentLoad(state, wk[0], wk[6]);
  const T = todayISO();
  const setSetting = (k, num) => (e) => actions.updateSettings({ [k]: num ? Math.max(0, Number(e.target.value) || 0) : e.target.value });

  // Charge hebdomadaire nécessaire pour tenir les échéances (travail restant / semaines restantes).
  const need = state.goals
    .filter((g) => idx.goalStats[g.id].health !== 'done')
    .map((g) => {
      const remaining = idx.tasksByGoal[g.id]
        .filter((t) => t.status !== 'done')
        .reduce((s, t) => s + Math.max(0, t.estimatedMinutes - (idx.actualByTask[t.id] || 0)), 0);
      const weeks = Math.max(1 / 7, (idx.goalStats[g.id].daysLeft + 1) / 7);
      return { goal: g, remaining, perWeek: Math.round(remaining / weeks) };
    });
  const needTotal = need.reduce((s, n) => s + n.perWeek, 0);
  const load = cap.goalMin ? Math.round((needTotal / cap.goalMin) * 100) : 0;
  const hasSleep = commitments.some((c) => c.type === 'sleep');

  return (
    <div className="space-y-5 sm:space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="max-w-2xl max-sm:hidden">
          <h1 className="text-2xl font-bold tracking-tight">Solde-time</h1>
          <p className="mt-1 text-sm text-zinc-500">
            Recensez vos activités obligatoires (sommeil, travail, trajets, repas, famille…). Le temps restant détermine la capacité réelle
            à consacrer à vos grands objectifs.
          </p>
        </div>
        <div className="flex gap-2 max-sm:w-full">
          <Button variant="primary" className="max-sm:flex-1 max-sm:justify-center" onClick={() => openModal('commitment')}>
            <Plus className="h-4 w-4" /> <span className="max-sm:hidden">Activité obligatoire</span><span className="sm:hidden">Activité</span>
          </Button>
          <Button className="max-sm:flex-1 max-sm:justify-center" onClick={() => navigate('plan')}>
            <Sparkles className="h-4 w-4" /> Générer le plan
          </Button>
        </div>
      </div>

      <WeekSummary cap={cap} open={kpiOpen} onToggle={() => setKpiOpen((o) => !o)} />

      <div className={cx('kpi-grid grid grid-cols-2 gap-3 lg:grid-cols-4', !kpiOpen && 'max-sm:hidden')}>
        <Kpi icon={Lock} label="Obligatoire / semaine" value={fmtHours(cap.busyMin)} sub={`${Math.round((cap.busyMin / 10080) * 100)} % des 168 h`} />
        <Kpi icon={Clock} label="Temps libre / semaine" value={fmtHours(cap.freeMin)} sub="24 h × 7 − activités obligatoires" />
        <Kpi
          icon={Hourglass}
          label="Libre exploitable"
          value={fmtHours(cap.plannableMin)}
          sub={`Créneaux ≥ ${settings.minSlot} min entre ${settings.dayStart} et ${settings.dayEnd}${cap.protectedMin ? ` · ${fmtHours(cap.protectedMin)} protégées cette semaine` : ''}${cap.habitMin ? ` · ${fmtHours(cap.habitMin)} d'événements` : ''}`}
        />
        <Kpi icon={Target} label="Disponible pour les objectifs" value={fmtHours(cap.goalMin)} sub={`${settings.allocationPct} % du libre exploitable`} />
      </div>

      {!hasSleep && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
          Aucune activité « Sommeil » n'est déclarée : seul le réglage de la plage de planification limite les créneaux nocturnes.
        </p>
      )}

      <div className="grid gap-5 sm:gap-6 xl:grid-cols-3">
        {/* Liste des activités */}
        <section className="min-w-0 xl:col-span-2">
          <SectionTitle icon={Lock}>Activités obligatoires ({commitments.length})</SectionTitle>
          {commitments.length ? (
            <Card className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {commitments.map((c) => { const used = taskLoad[c.id] || 0; const wcap = commitmentWeeklyMinutes(c); return (
                <div key={c.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3.5 py-3 sm:px-4 sm:py-2.5">
                  <span className={cx('h-8 w-1.5 shrink-0 rounded-full max-sm:self-start', COMMITMENT_TYPES[c.type]?.bar)} />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium">{c.title}</div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-zinc-500">
                      <Badge className={COMMITMENT_TYPES[c.type]?.badge}>{COMMITMENT_TYPES[c.type]?.label}</Badge>
                      <span className="tabular-nums">
                        {commitmentRangeLabel(c, ' – ')}
                      </span>
                    </div>
                    {used > 0 && (
                      <div className="mt-1.5 max-w-xs" title="Tâches « à faire pendant » cette activité, semaine en cours">
                        <div className="mb-0.5 text-[11px] text-zinc-500">
                          Tâches cette semaine : <span className={cx('font-medium tabular-nums', used > wcap ? 'text-red-600 dark:text-red-400' : 'text-zinc-700 dark:text-zinc-300')}>{fmtMinutes(used)}</span> sur {fmtHours(wcap)}
                        </div>
                        <ProgressBar value={Math.min(100, Math.round((used / wcap) * 100))} />
                      </div>
                    )}
                  </div>
                  <div className="order-last flex w-full gap-0.5 pl-[18px] sm:order-none sm:w-auto sm:pl-0">
                    {WEEKDAYS.map((d, i) => (
                      <span
                        key={d}
                        className={cx(
                          'flex h-6 items-center justify-center rounded text-[10px] font-medium max-sm:flex-1 sm:w-7',
                          c.days.includes(i) ? 'bg-indigo-600 text-white shadow-sm' : 'bg-zinc-100 text-zinc-400 dark:bg-zinc-800'
                        )}
                      >
                        {d.slice(0, 2)}
                      </span>
                    ))}
                  </div>
                  <span className="w-14 text-right text-sm font-medium tabular-nums max-sm:self-start max-sm:pt-1.5 sm:w-16">{fmtHours(commitmentWeeklyMinutes(c))}</span>
                  <div className="flex max-sm:-mr-2 max-sm:self-start">
                    <IconButton title="Modifier" onClick={() => openModal('commitment', { commitment: c })}>
                      <Pencil />
                    </IconButton>
                    <IconButton
                      title="Supprimer"
                      className="hover:!text-red-600"
                      onClick={() => window.confirm(`Supprimer « ${c.title} » ?`) && actions.deleteCommitment(c.id)}
                    >
                      <Trash2 />
                    </IconButton>
                  </div>
                </div>
              ); })}
            </Card>
          ) : (
            <EmptyState icon={Lock} title="Aucune activité obligatoire" text="Commencez par le sommeil et le travail : ce sont les plus grands blocs." />
          )}
          <QuickChips className="quick-commitments mt-3" label="Ajout rapide" items={QUICK} onPick={(q) => openModal('commitment', { defaults: q })} />

          {/* Jours et plages protégés */}
          <div className="mt-6 sm:mt-8">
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
                Aucune plage protégée{nextHoliday ? ' · jours fériés du Maroc pris en compte' : ''} · <span className="font-medium text-indigo-600 dark:text-indigo-400">afficher</span>
              </button>
            )}
            {showProt && (<>
            <p className="-mt-1 mb-3 text-xs leading-relaxed text-zinc-500">
              Temps libre que vous réservez (repos, famille, congés) : ni le plan ni la replanification n'y placent de tâche.
            </p>
            {(sharedProt.length > 0 || nextHoliday) && (
              <div className="shared-periods mb-3 rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
                <div className="flex items-center justify-between gap-2 border-b border-zinc-100 px-3.5 py-2 dark:border-zinc-800">
                  <span className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">Périodes communes</span>
                  <a href="#/habits" className="shrink-0 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
                    Modifier ›
                  </a>
                </div>
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {nextHoliday && (
                    <li className="flex items-center gap-3 px-3.5 py-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-950/50 dark:text-emerald-400">
                        <CalendarRange className="h-4 w-4" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">Jours fériés du Maroc</span>
                        <span className="block text-xs text-zinc-500">
                          Prochain : {nextHoliday.title}, {fmtDate(nextHoliday.from, { day: 'numeric', month: 'short' })}
                        </span>
                      </span>
                    </li>
                  )}
                  {sharedProt.map((p) => (
                    <li key={p.id} className="flex items-center gap-3 px-3.5 py-2.5">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/50 dark:text-blue-400">
                        <ShieldCheck className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 text-sm">{pauseLabel({ ...p, label: p.title })}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {protections.length > 0 && (
              <Card className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {protections.map((p) => {
                  const past = p.kind === 'dates' && (p.to || p.from) < T;
                  return (
                    <div key={p.id} className={cx('flex flex-wrap items-center gap-3 px-4 py-2.5', past && 'opacity-50')}>
                      <span
                        className="h-8 w-1.5 shrink-0 rounded-full text-indigo-500"
                        style={{ background: 'repeating-linear-gradient(135deg, currentColor 0 2px, transparent 2px 5px)' }}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-medium">{p.title}</div>
                        <div className="mt-0.5 text-xs tabular-nums text-zinc-500">
                          {p.allDay ? 'Journée entière' : `${p.start} – ${p.end}${timeToMin(p.end) <= timeToMin(p.start) ? ' (+1 j)' : ''}`}
                          {p.kind === 'dates' &&
                            ` · ${p.to && p.to !== p.from ? `du ${fmtDate(p.from)} au ${fmtDate(p.to)}` : `le ${fmtDate(p.from)}`}${past ? ' (passé)' : ''}`}
                        </div>
                      </div>
                      {p.kind === 'weekly' && (
                        <div className="order-last flex w-full gap-0.5 pl-[18px] sm:order-none sm:w-auto sm:pl-0">
                          {WEEKDAYS.map((d, i) => (
                            <span
                              key={d}
                              className={cx(
                                'flex h-6 w-7 items-center justify-center rounded text-[10px] font-medium',
                                p.days?.includes(i) ? 'bg-indigo-600 text-white' : 'bg-zinc-100 text-zinc-400 dark:bg-zinc-800'
                              )}
                            >
                              {d.slice(0, 2)}
                            </span>
                          ))}
                        </div>
                      )}
                      <div className="flex">
                        <IconButton title="Modifier" onClick={() => openModal('protection', { protection: p })}>
                          <Pencil />
                        </IconButton>
                        <IconButton
                          title="Supprimer"
                          className="hover:!text-red-600"
                          onClick={() => window.confirm(`Supprimer « ${p.title} » ?`) && actions.deleteProtection(p.id)}
                        >
                          <Trash2 />
                        </IconButton>
                      </div>
                    </div>
                  );
                })}
              </Card>
            )}
            <QuickChips className="protection-examples mt-3" label={protections.length ? 'Ajouter un exemple' : 'Exemples à protéger'} items={PROTECTION_PRESETS} onPick={(q) => openModal('protection', { defaults: q })} />
            </>)}
          </div>
        </section>

        {/* Réglages + besoin */}
        <section className="min-w-0 space-y-3 sm:space-y-6">
          <PhoneFold
            icon={Clock}
            title="Réglages de capacité"
            summary={`${settings.dayStart} – ${settings.dayEnd} · créneaux ≥ ${settings.minSlot} min · ${settings.allocationPct} % aux objectifs${settings.autoFill ? ' · remplissage auto' : ''}`}
          >
          <Card className="space-y-4 p-4">
            <SectionTitle>Réglages de capacité</SectionTitle>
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
          </Card>
          </PhoneFold>

          <PhoneFold
            icon={Moon}
            title="Horaires de prière"
            summary={`${CITIES[settings.prayers?.city]?.label || ''} · ${settings.prayers?.enabled ? `bloquées (${settings.prayers.duration ?? 15} min)` : 'non bloquées'}`}
          >
            <PrayerCard settings={settings} days={cap.days} onChange={(patch) => actions.updateSettings({ prayers: { ...settings.prayers, ...patch } })} />
          </PhoneFold>
          <PhoneFold icon={Moon} title="Ramadan" summary={ramadanSummary(settings)}>
            <RamadanCard settings={settings} onChange={(patch) => actions.updateSettings({ ramadan: { ...ramadanOf(settings), ...patch } })} />
          </PhoneFold>

          <Card className="p-4">
            <SectionTitle icon={Target}>Besoin pour tenir les échéances</SectionTitle>
            <ul className="space-y-2 text-sm">
              {need.map((n) => (
                <li key={n.goal.id} className="flex items-center justify-between gap-2">
                  <span className="min-w-0 truncate">{n.goal.title}</span>
                  <span className="shrink-0 tabular-nums text-zinc-500">{fmtHours(n.perWeek)}/sem</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 border-t border-zinc-100 pt-3 dark:border-zinc-800">
              <div className="mb-1.5 flex justify-between text-xs">
                <span className="text-zinc-500">Charge requise / capacité</span>
                <span className="font-semibold tabular-nums">
                  {fmtHours(needTotal)} / {fmtHours(cap.goalMin)} ({load} %)
                </span>
              </div>
              <ProgressBar value={load} barClass={load > 100 ? 'bg-red-500' : load > 85 ? 'bg-amber-500' : 'bg-emerald-500'} />
              <p className="mt-2 text-xs text-zinc-500">
                {load > 100
                  ? 'Surcharge : augmentez la part allouée, allégez des activités, repoussez une échéance ou réduisez le périmètre.'
                  : load > 85
                    ? 'Planning tendu : peu de marge pour les imprévus.'
                    : 'Capacité suffisante pour tenir les échéances actuelles.'}
              </p>
            </div>
          </Card>
        </section>
      </div>

      {/* Semaine type */}
      <section>
        <SectionTitle icon={CalendarRange}>Semaine type</SectionTitle>
        <Card className="p-4">
          <div className="mb-2 ml-24 mr-20 hidden justify-between text-[10px] tabular-nums text-zinc-400 sm:flex">
            {['00h', '03h', '06h', '09h', '12h', '15h', '18h', '21h', '24h'].map((h) => (
              <span key={h}>{h}</span>
            ))}
          </div>
          <div className="space-y-2">
            {cap.days.map((day) => (
              <div key={day.weekday} className="flex items-center gap-3">
                <span className="w-20 shrink-0 text-xs font-medium">{WEEKDAYS_LONG[day.weekday]}</span>
                <div className="min-w-0 flex-1">
                  <DayTimeline day={day} commitments={commitments} settings={settings} />
                </div>
                <span className="w-16 shrink-0 text-right text-xs tabular-nums">
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">{fmtHours(day.plannableMin)}</span>
                </span>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1.5 text-[11px] text-zinc-500">
            {Object.entries(COMMITMENT_TYPES)
              .filter(([k]) => cap.byType[k])
              .map(([k, v]) => (
                <span key={k} className="inline-flex items-center gap-1.5">
                  <span className={cx('h-2.5 w-2.5 rounded-sm', v.bar)} /> {v.label} · {fmtHours(cap.byType[k])}
                </span>
              ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm border border-emerald-400 bg-emerald-400/25" /> Libre exploitable
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm bg-zinc-200 dark:bg-zinc-700" /> Hors plage de planification
            </span>
          </div>
        </Card>
      </section>
    </div>
  );
}
