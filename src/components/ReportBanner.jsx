import { useEffect, useMemo, useState } from 'react';
import { FileText, X } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { pendingReport, pendingTitle, previousMonth } from '../lib/monthlyReport';
import { todayISO } from '../lib/dates';
import { Button, IconButton } from './ui';

const LATER_KEY = 'stepstime-report-later';

/**
 * Rappel des bilans : du 1er au 7, propose le bilan du mois écoulé (et en janvier celui de l'année)
 * tant qu'il n'a pas été ouvert. Ouvre aussi le bilan quand on arrive par la notification
 * (#/stats/report ou #/stats/report-year).
 */
export default function ReportBanner() {
  const { state, idx, actions } = useStore();
  const { route, navigate, openModal } = useUI();
  const [later, setLater] = useState(() => sessionStorage.getItem(LATER_KEY));
  const rep = useMemo(() => pendingReport(state, idx), [state, idx]);

  useEffect(() => {
    if (route.view !== 'stats' || !['report', 'report-year'].includes(route.goalId)) return;
    navigate('today'); // page Statistiques retirée du menu
    if (route.goalId === 'report-year') openModal('report', { kind: 'year', year: Number(todayISO().slice(0, 4)) - 1 });
    else openModal('report', { ym: previousMonth() });
  }, [route, navigate, openModal]);

  const key = rep ? `${rep.month?.ym || ''}|${rep.year?.year || ''}` : null;
  if (!rep || later === key) return null;

  const postpone = () => {
    sessionStorage.setItem(LATER_KEY, key);
    setLater(key);
  };
  const ignore = () =>
    actions.updateSettings({
      ...(rep.month ? { reportSeenMonth: rep.month.ym } : {}),
      ...(rep.year ? { reportSeenYear: rep.year.year } : {}),
    });
  const summary = (rep.year || rep.month).summary;

  return (
    <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-900 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200">
      <FileText className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 basis-56">
        <strong>{pendingTitle(rep)}.</strong> <span className="opacity-80">{rep.year ? `En ${rep.year.label} : ` : ''}{summary}.</span>
      </span>
      <Button size="sm" onClick={ignore} title="Ne plus proposer ces bilans">
        Ignorer
      </Button>
      {rep.month && (
        <Button size="sm" variant={rep.year ? 'secondary' : 'primary'} onClick={() => openModal('report', { ym: rep.month.ym })}>
          <FileText className="h-3.5 w-3.5" /> {rep.year ? <span className="capitalize">{rep.month.label}</span> : 'Voir le bilan'}
        </Button>
      )}
      {rep.year && (
        <Button size="sm" variant="primary" onClick={() => openModal('report', { kind: 'year', year: rep.year.year })}>
          <FileText className="h-3.5 w-3.5" /> Bilan {rep.year.label}
        </Button>
      )}
      <IconButton title="Plus tard" onClick={postpone}>
        <X />
      </IconButton>
    </div>
  );
}
