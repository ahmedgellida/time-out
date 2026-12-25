import { useMemo, useState } from 'react';
import { CalendarDays, Download, ExternalLink } from 'lucide-react';
import { useStore } from '../store/store';
import { PERIODS, buildICS, downloadICS, exportablePeriods, exportableTasks } from '../lib/ics';
import { fmtDate, fmtMinutes } from '../lib/dates';
import { Button, Field, Modal, inputCls } from './ui';

const PREF_KEY = 'stepstime-ics-prefs';
const loadPrefs = () => {
  try {
    return { days: 30, lead: 5, allDay: false, ...JSON.parse(localStorage.getItem(PREF_KEY)) };
  } catch {
    return { days: 30, lead: 5, allDay: false };
  }
};

const GCAL_CREATE = 'https://calendar.google.com/calendar/u/0/r/settings/createcalendar';
const GCAL_IMPORT = 'https://calendar.google.com/calendar/u/0/r/settings/export';

/** Export des tâches planifiées vers Google Agenda (fichier .ics à importer). */
export default function CalendarExportModal({ onClose }) {
  const { state, idx } = useStore();
  const [p, setP] = useState(loadPrefs);
  const [done, setDone] = useState(false);
  const set = (patch) => {
    const next = { ...p, ...patch };
    setP(next);
    localStorage.setItem(PREF_KEY, JSON.stringify(next));
  };

  const tasks = useMemo(() => exportableTasks(state, p), [state, p]);
  const periods = useMemo(() => exportablePeriods(state, p), [state, p]);
  const minutes = tasks.reduce((s, t) => s + (t.estimatedMinutes || 0), 0);
  const noTime = useMemo(() => exportableTasks(state, { ...p, allDay: true }).length - exportableTasks(state, { ...p, allDay: false }).length, [state, p]);

  const download = () => {
    downloadICS(buildICS(state, idx, p).text);
    setDone(true);
  };

  const step = 'flex gap-2';
  const num = 'flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300';
  const link = 'inline-flex items-center gap-0.5 font-medium text-indigo-600 hover:underline dark:text-indigo-400';

  return (
    <Modal
      open
      onClose={onClose}
      title="Exporter vers Google Agenda"
      width="max-w-lg"
      footer={
        <>
          <Button onClick={onClose}>Fermer</Button>
          <Button variant="primary" onClick={download} disabled={!tasks.length && !(p.periods && periods.length)}>
            <Download className="h-4 w-4" /> Télécharger le fichier (.ics)
          </Button>
        </>
      }
    >
      <div className="space-y-4 text-sm">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Période">
            <select className={inputCls} value={p.days} onChange={(e) => set({ days: Number(e.target.value) })}>
              {PERIODS.map((x) => (
                <option key={x.value} value={x.value}>
                  {x.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Alarme dans le fichier" hint="Outlook, Apple. Google : voir étape 3.">
            <select className={inputCls} value={p.lead} onChange={(e) => set({ lead: Number(e.target.value) })}>
              <option value={-1}>Aucune</option>
              {[0, 5, 10, 15, 30].map((m) => (
                <option key={m} value={m}>
                  {m ? `${m} min avant` : "À l'heure"}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <input type="checkbox" checked={p.allDay} onChange={(e) => set({ allDay: e.target.checked })} />
          Inclure les tâches sans heure, en événements « journée entière » ({noTime} concernée{noTime > 1 ? 's' : ''})
        </label>
        <label className="flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
          <input type="checkbox" checked={Boolean(p.periods)} onChange={(e) => set({ periods: e.target.checked })} />
          Inclure les jours fériés, vacances, Ramadan et périodes communes ({periods.length} sur la période, en journée entière « disponible »)
        </label>

        <div className="flex items-center gap-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs dark:bg-zinc-800/60">
          <CalendarDays className="h-4 w-4 text-indigo-500" />
          {tasks.length ? (
            <span>
              <b>{tasks.length}</b> tâche{tasks.length > 1 ? 's' : ''} non terminée{tasks.length > 1 ? 's' : ''} · {fmtMinutes(minutes)}
              {` · à partir du ${fmtDate(tasks[0].date)}`}
            </span>
          ) : (
            <span>Aucune tâche planifiée avec une heure sur cette période : générez le plan ou planifiez des tâches.</span>
          )}
        </div>
        {done && <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">Fichier téléchargé : importez-le dans Google Agenda (étape 2).</p>}

        <ol className="space-y-2.5 text-xs text-zinc-600 dark:text-zinc-400">
          <li className={step}>
            <span className={num}>1</span>
            <span>
              Première fois : créez un agenda <b>« Out-Time »</b> séparé de votre agenda principal.{' '}
              <a className={link} href={GCAL_CREATE} target="_blank" rel="noreferrer">
                Créer l'agenda <ExternalLink className="h-3 w-3" />
              </a>
            </span>
          </li>
          <li className={step}>
            <span className={num}>2</span>
            <span>
              Sur ordinateur, <b>Importer</b> le fichier téléchargé en choisissant l'agenda « Out-Time » (l'appli Google Agenda du téléphone ne sait pas importer).{' '}
              <a className={link} href={GCAL_IMPORT} target="_blank" rel="noreferrer">
                Ouvrir l'import <ExternalLink className="h-3 w-3" />
              </a>
            </span>
          </li>
          <li className={step}>
            <span className={num}>3</span>
            <span>
              Google Agenda ignore généralement les alarmes des fichiers importés : dans les paramètres de l'agenda « Out-Time », réglez{' '}
              <b>Notifications par défaut → 5 minutes avant</b>. Les rappels arrivent alors sur le téléphone, même Out-Time fermé.
            </span>
          </li>
          <li className={step}>
            <span className={num}>4</span>
            <span>
              Après une replanification, exportez et importez à nouveau : chaque tâche garde le même identifiant, donc elle est en principe mise à jour sans doublon. Les tâches
              supprimées ou terminées dans Out-Time ne sont pas retirées de l'agenda ; pour repartir de zéro, supprimez l'agenda « Out-Time », recréez-le puis importez.
            </span>
          </li>
        </ol>
        <p className="text-[11px] text-zinc-400">Pour une seule tâche : bouton « Ajouter à Google Agenda » sur la ligne de la tâche (fonctionne aussi sur téléphone).</p>
      </div>
    </Modal>
  );
}
