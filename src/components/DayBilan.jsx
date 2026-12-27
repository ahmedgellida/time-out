import { useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import HeroCard from './HeroCard';
import { cx } from './ui';
import { addDays, fmtDate, todayISO } from '../lib/dates';
import { dayGoalTime } from '../lib/bilan';
import { dayLabel, dur } from '../lib/today';

/** Durée « 1 h 30 », « 45 min », « 0 min ». */
const d = (m) => dur(Math.round(m));

/** Bilan du jour (maquette 01) : temps consacré à mes objectifs, détail par objectif. */
export default function DayBilan() {
  const { state, idx } = useStore();
  const { navigate } = useUI();
  const T = todayISO();
  const [date, setDate] = useState(T);
  const picker = useRef(null);
  const b = useMemo(() => dayGoalTime(state, idx, date), [state, idx, date]);
  const pct = b.planned ? Math.min(1, b.spent / b.planned) : b.spent ? 1 : 0;
  const label = dayLabel(date);
  const long = fmtDate(date, { weekday: 'long', day: 'numeric', month: 'long' });

  const openPicker = () => {
    const el = picker.current;
    if (!el) return;
    if (el.showPicker) el.showPicker();
    else el.click();
  };

  return (
    <section className="mx-auto max-w-xl">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[32px] font-bold leading-tight">Bilan</h1>
          <div className="flex items-center gap-1 text-base text-zinc-500">
            <button type="button" onClick={() => setDate(addDays(date, -1))} aria-label="Jour précédent" className="rounded-full p-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="first-letter:uppercase">{label === 'Aujourd’hui' || label === 'Hier' ? `${label} · ${long}` : long}</span>
            {date < T && (
              <button type="button" onClick={() => setDate(addDays(date, 1))} aria-label="Jour suivant" className="rounded-full p-0.5 hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
        <div className="relative">
          <button
            type="button"
            onClick={openPicker}
            tabIndex={-1}
            aria-hidden="true"
            aria-label="Choisir un jour"
            title="Choisir un jour"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
          >
            <CalendarDays className="h-6 w-6" />
          </button>
          {/* Champ de date posé sur le bouton (invisible) : sur iPhone, seul un vrai toucher du champ ouvre le calendrier. */}
          <input
            ref={picker}
            type="date"
            max={T}
            value={date}
            onChange={(e) => e.target.value && e.target.value <= T && setDate(e.target.value)}
            aria-label="Choisir le jour du bilan"
            className="day-picker absolute inset-0 z-10 h-full w-full cursor-pointer rounded-full opacity-0"
          />
        </div>
      </div>

      <HeroCard motif={{ ring: pct }} eyebrow="Temps consacré à mes objectifs" title={d(b.spent)} big>
        {b.planned ? `Sur ${d(b.planned)} prévue${(b.planned < 60 ? b.planned > 1 : b.planned >= 120) ? 's' : ''}` : 'Rien de prévu pour tes objectifs ce jour-là'}
      </HeroCard>

      <h2 className="mt-7 text-[22px] font-bold">Détail par objectif</h2>
      {b.goals.length ? (
        <ul className="mt-2">
          {b.goals.map(({ goal, spent, planned }) => {
            const p = planned ? Math.min(100, (spent / planned) * 100) : spent ? 100 : 0;
            return (
              <li key={goal.id}>
                <button type="button" onClick={() => navigate('goal', goal.id)} className="block w-full py-3 text-left">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate text-[17px] font-bold">{goal.title}</span>
                    <span className="shrink-0 text-[15px] font-bold text-indigo-600 dark:text-indigo-400">
                      {d(spent)} sur {d(planned)}
                    </span>
                  </span>
                  <span className="mt-2.5 block h-2.5 overflow-hidden rounded-full bg-indigo-50 dark:bg-indigo-500/15">
                    <span className="block h-full rounded-full bg-indigo-600" style={{ width: `${p}%` }} />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-2 rounded-[19px] bg-zinc-50 px-5 py-4 text-[15px] text-zinc-500 dark:bg-zinc-800/50">
          Aucun temps prévu ni passé sur un objectif {label === 'Aujourd’hui' ? 'aujourd’hui' : 'ce jour-là'}. Rattache tes tâches à un objectif pour suivre tes progrès ici.
        </p>
      )}
      <p className="mt-3 text-xs text-zinc-400">
        Temps consacré : chronomètre et temps saisis, sinon la durée estimée des tâches terminées. Temps prévu : tâches et habitudes de l’objectif prévues ce jour.
      </p>
    </section>
  );
}

/** Section repliable (état mémorisé sur l'appareil). */
export function Fold({ id, title, hint, children }) {
  const key = `stepstime-fold:${id}`;
  const [open, setOpen] = useState(() => localStorage.getItem(key) === '1');
  const toggle = () => {
    localStorage.setItem(key, open ? '0' : '1');
    setOpen(!open);
  };
  return (
    <section className="rounded-[19px] border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <button type="button" onClick={toggle} aria-expanded={open} className="flex w-full items-center gap-3 px-5 py-4 text-left">
        <span className="min-w-0 flex-1">
          <span className="block text-[17px] font-bold">{title}</span>
          {hint && <span className="block truncate text-sm text-zinc-500">{hint}</span>}
        </span>
        <ChevronDown className={cx('h-5 w-5 shrink-0 text-indigo-500 transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="border-t border-zinc-100 p-3 sm:p-4 dark:border-zinc-800">{children}</div>}
    </section>
  );
}
