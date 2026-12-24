// Centre d'alertes (refonte, décision 5) : état partagé entre la cloche de l'en-tête, la ligne
// « N tâches à replanifier » d'Aujourd'hui et la fenêtre « Alertes du jour ».
import { useSyncExternalStore } from 'react';

let snap = { open: false, checks: 0, replan: 0 };
const subs = new Set();
const emit = (patch) => {
  const next = { ...snap, ...patch };
  if (next.open === snap.open && next.checks === snap.checks && next.replan === snap.replan) return;
  snap = next;
  subs.forEach((f) => f());
};

export const openAlerts = () => emit({ open: true });
export const closeAlerts = () => emit({ open: false });
export const setAlertCounts = (counts) => emit(counts);

const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
export const useAlerts = () => useSyncExternalStore(subscribe, () => snap);
