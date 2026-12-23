import { useEffect, useRef, useState } from 'react';
import { CalendarCheck, Undo2, X } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { todayISO } from '../lib/dates';
import { autoFillDay, autoFillOpen } from '../lib/taskAnchor';
import { Button, IconButton } from './ui';

/**
 * Remplissage automatique du matin (réglage settings.autoFill) : à la première ouverture de la journée,
 * les activités et événements qui ont l'option « Remplissage par des tâches élémentaires » reçoivent
 * les tâches à programmer, à partir de l'heure actuelle. Une seule fois par jour (settings.autoFillDate,
 * synchronisé entre appareils) ; bandeau avec « Annuler ».
 */
export default function AutoFillBanner() {
  const { state, actions } = useStore();
  const { navigate } = useUI();
  const [done, setDone] = useState(null); // { count, items, undo }
  const ref = useRef(state);
  ref.current = state;
  const T = todayISO();
  const on = Boolean(state.settings.autoFill);
  const last = state.settings.autoFillDate;

  useEffect(() => {
    if (!on || last === T) return;
    const run = () => {
      if (document.visibilityState !== 'visible') return;
      const s = ref.current;
      if (!s.settings.autoFill || s.settings.autoFillDate === T) return;
      const now = new Date();
      const from = Math.ceil((now.getHours() * 60 + now.getMinutes()) / 5) * 5;
      if (!autoFillOpen(s.settings, now.getHours() * 60 + now.getMinutes())) return; // après l'heure limite : rien aujourd'hui
      const plan = autoFillDay(s, T, { from });
      actions.updateSettings({ autoFillDate: T });
      const count = plan.moves.filter((m) => !m.left).length;
      if (!count) return;
      actions.applySplit({ updates: plan.updates, adds: plan.adds.map(({ splitOf, ...t }) => t) }); // eslint-disable-line no-unused-vars
      setDone({ count, items: plan.items, undo: plan.undo });
    };
    // Petit délai : laisse la synchronisation apporter le réglage d'un autre appareil.
    const id = setTimeout(run, 4000);
    document.addEventListener('visibilitychange', run);
    return () => {
      clearTimeout(id);
      document.removeEventListener('visibilitychange', run);
    };
  }, [on, last, T, actions]);

  if (!done) return null;
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-200">
      <CalendarCheck className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1 basis-56">
        Remplissage du matin : {done.count} tâche{done.count > 1 ? 's' : ''} élémentaire{done.count > 1 ? 's' : ''} placée{done.count > 1 ? 's' : ''} aujourd'hui
        {done.items.length ? ` (${done.items.map((x) => `${x.title} : ${x.count}`).join(', ')})` : ''}.
      </span>
      <Button size="sm" onClick={() => navigate('calendar')}>Voir le planning</Button>
      <Button
        size="sm"
        onClick={() => {
          actions.undoSplit(done.undo);
          setDone(null);
        }}
      >
        <Undo2 className="h-3.5 w-3.5" /> Annuler
      </Button>
      <IconButton title="Fermer" onClick={() => setDone(null)}>
        <X className="h-4 w-4" />
      </IconButton>
    </div>
  );
}
