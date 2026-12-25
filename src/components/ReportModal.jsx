import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, FileDown } from 'lucide-react';
import MonthlyReport from './MonthlyReport';
import AnnualReport from './AnnualReport';
import { addMonths, monthLabel, monthOf } from '../lib/stats';
import { previousMonth } from '../lib/monthlyReport';
import { useStore } from '../store/store';
import { PriorityEditor } from './Priorities';
import { prioritiesOf } from '../lib/priorities';
import { todayISO } from '../lib/dates';
import { Button, IconButton, Modal, cx } from './ui';

/**
 * Aperçu des bilans (mensuel ou annuel) et export PDF.
 * L'export utilise l'impression du navigateur (« Enregistrer au format PDF ») : aucune
 * bibliothèque, graphiques vectoriels nets ; le titre du document devient le nom du fichier.
 */
export default function ReportModal({ kind: initialKind = 'month', ym: initialYm, year: initialYear, onClose }) {
  const T = todayISO();
  const currentYm = monthOf(T);
  const currentYear = Number(T.slice(0, 4));
  const [kind, setKind] = useState(initialKind);
  const [ym, setYm] = useState(initialYm || currentYm);
  const [year, setYear] = useState(initialYear || Number((initialYm || currentYm).slice(0, 4)));
  const savedTitle = useRef(null);
  const { state, actions } = useStore();

  // Ouvrir le bilan du mois (ou de l'année) écoulé vaut lecture : son rappel s'arrête (sur tous les appareils).
  useEffect(() => {
    if (kind === 'month' && ym === previousMonth() && (state.settings.reportSeenMonth || '') < ym) actions.updateSettings({ reportSeenMonth: ym });
    if (kind === 'year' && year === currentYear - 1 && (state.settings.reportSeenYear || 0) < year) actions.updateSettings({ reportSeenYear: year });
  }, [kind, ym, year]); // eslint-disable-line react-hooks/exhaustive-deps

  // Remet la page dans son état normal après l'impression (ou à la fermeture de la fenêtre).
  useEffect(() => {
    const restore = () => {
      document.body.classList.remove('printing-report');
      if (savedTitle.current != null) document.title = savedTitle.current;
      savedTitle.current = null;
    };
    window.addEventListener('afterprint', restore);
    return () => {
      window.removeEventListener('afterprint', restore);
      restore();
    };
  }, []);

  const exportPdf = () => {
    if (savedTitle.current == null) savedTitle.current = document.title;
    // Le titre du document devient le nom de fichier proposé pour le PDF.
    document.title = kind === 'year' ? `Out-Time – Bilan annuel ${year}` : `Out-Time – Bilan ${monthLabel(ym)}`;
    document.body.classList.add('printing-report');
    requestAnimationFrame(() => requestAnimationFrame(() => window.print()));
  };

  const report = kind === 'year' ? <AnnualReport year={year} /> : <MonthlyReport ym={ym} />;
  const nav =
    kind === 'year'
      ? { label: `Année ${year}`, prev: () => setYear((x) => x - 1), next: () => setYear((x) => x + 1), atEnd: year >= currentYear }
      : { label: monthLabel(ym), prev: () => setYm((x) => addMonths(x, -1)), next: () => setYm((x) => addMonths(x, 1)), atEnd: ym >= currentYm };

  return (
    <Modal
      open
      onClose={onClose}
      title={kind === 'year' ? 'Bilan annuel' : 'Bilan mensuel'}
      width="max-w-4xl"
      footer={
        <>
          <span className="mr-auto hidden text-xs text-zinc-500 sm:block">Dans la fenêtre d'impression, choisissez « Enregistrer au format PDF ».</span>
          <Button onClick={onClose}>Fermer</Button>
          <Button variant="primary" onClick={exportPdf}>
            <FileDown className="h-4 w-4" /> Exporter en PDF
          </Button>
        </>
      }
    >
      <div className="mb-3 flex flex-wrap items-center justify-center gap-3">
        <div className="inline-flex rounded-lg bg-zinc-100 p-0.5 text-xs font-medium dark:bg-zinc-800" role="tablist">
          {[
            ['month', 'Mensuel'],
            ['year', 'Annuel'],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => {
                if (k === 'year' && kind === 'month') setYear(Number(ym.slice(0, 4)));
                setKind(k);
              }}
              className={cx('rounded-md px-3 py-1', kind === k ? 'bg-white shadow-sm dark:bg-zinc-700' : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200')}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <IconButton title={kind === 'year' ? 'Année précédente' : 'Mois précédent'} onClick={nav.prev}>
            <ChevronLeft />
          </IconButton>
          <span className="w-40 text-center text-sm font-semibold capitalize">{nav.label}</span>
          <IconButton title={kind === 'year' ? 'Année suivante' : 'Mois suivant'} disabled={nav.atEnd} onClick={nav.next}>
            <ChevronRight />
          </IconButton>
        </div>
      </div>
      {/* Priorités du mois suivant : à fixer en relisant le bilan */}
      {kind === 'month' && addMonths(ym, 1) >= currentYm && (
        <details className="mb-3 rounded-lg border border-zinc-200 px-3 py-2 dark:border-zinc-800" open={prioritiesOf(state, addMonths(ym, 1)).length === 0}>
          <summary className="cursor-pointer select-none text-sm font-semibold">
            Priorités de {monthLabel(addMonths(ym, 1))}
            <span className="ml-2 font-normal text-zinc-500">
              {prioritiesOf(state, addMonths(ym, 1)).length ? `${prioritiesOf(state, addMonths(ym, 1)).length} fixée${prioritiesOf(state, addMonths(ym, 1)).length > 1 ? 's' : ''} · imprimée${prioritiesOf(state, addMonths(ym, 1)).length > 1 ? 's' : ''} dans ce bilan` : 'à fixer à partir de ce bilan'}
            </span>
          </summary>
          <div className="mt-3">
            <PriorityEditor ym={addMonths(ym, 1)} />
          </div>
        </details>
      )}
      {/* Aperçu : feuille blanche, quel que soit le thème */}
      <div className="max-h-[62vh] overflow-auto rounded-lg bg-zinc-200 p-3 dark:bg-zinc-800">
        <div className="mx-auto w-fit rounded bg-white p-6 shadow">{report}</div>
      </div>
      {/* Exemplaire destiné à l'impression : invisible à l'écran, seul visible sur la page imprimée. */}
      {createPortal(<div id="print-report">{report}</div>, document.body)}
    </Modal>
  );
}
