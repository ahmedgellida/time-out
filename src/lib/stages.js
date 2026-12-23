// Paliers de vie et objectifs annuels (maquettes 06).

/** Paliers franchis en tête (dans l'ordre où ils ont été franchis), puis les suivants dans l'ordre choisi. */
export function orderedStages(stages = []) {
  const passed = stages.filter((s) => s.passedAt).sort((a, b) => String(a.passedAt).localeCompare(String(b.passedAt)) || (a.order || 0) - (b.order || 0));
  const rest = stages.filter((s) => !s.passedAt).sort((a, b) => (a.order || 0) - (b.order || 0));
  return { passed, rest, all: [...passed, ...rest], current: rest[0] || null };
}

/** « Franchi », « Palier actuel », « Prochain palier », « Plus tard ». */
export function stageStatus(stage, { rest }) {
  if (stage.passedAt) return 'Franchi';
  const i = rest.findIndex((s) => s.id === stage.id);
  return i === 0 ? 'Palier actuel' : i === 1 ? 'Prochain palier' : 'Plus tard';
}

/** Année de l'objectif : choisie, sinon celle de son échéance. */
export const goalYear = (g) => Number(g.year) || Number(String(g.deadline || '').slice(0, 4)) || new Date().getFullYear();

/** Mode de suivi : quantité (cible chiffrée) ou étapes. */
export const isQuantity = (g) => g.track === 'quantity' && Number(g.target) > 0;

/** « 12 avis sur 20 », « 1 étape sur 3 », « 3 tâches sur 5 ». */
export function progressLabel(g, stats) {
  if (isQuantity(g)) return `${Number(g.count) || 0} ${g.unit || ''} sur ${g.target}`.replace(/\s+/g, ' ');
  if (stats?.milestonesTotal) return `${stats.milestonesDone} étape${stats.milestonesDone > 1 ? 's' : ''} sur ${stats.milestonesTotal}`;
  if (stats?.tasksTotal) return `${stats.tasksDone} tâche${stats.tasksDone > 1 ? 's' : ''} sur ${stats.tasksTotal}`;
  return `${stats?.progress ?? 0} %`;
}

/** Libellé du bouton d'ajout pour une quantité : « Ajouter 1 avis », « Ajouter 1 test » (le genre de l'unité n'est pas connu). */
export function addOneLabel(g) {
  const u = String(g.unit || '').trim();
  return u ? `Ajouter 1 ${u.replace(/([^iuo])s$/i, '$1')}` : 'Ajouter 1';
}
