// Palette catégorielle (mauve #7942BC de la charte Time-out en tête), validée pour le daltonisme
// (écart entre voisines ≥ 10 en deutéranopie / protanopie, clair sur blanc et sombre sur #111827).
// Couleur attribuée selon l'ordre de l'objectif (jamais selon son rang dans un graphique) ;
// un 8e objectif et au-delà passent en « autre » (gris). Ambre et vert ont moins de 3:1 sur blanc :
// les graphiques gardent légende et libellés.
const LIGHT = ['#7942BC', '#10B981', '#E8590C', '#3B82F6', '#F59E0B', '#DB2777', '#0891B2'];
const DARK = ['#7F70EC', '#059669', '#EA580C', '#3B82F6', '#D97706', '#DB2777', '#0891B2'];

/** Couleurs de séries dans l'ordre fixe de la palette (pour des séries qui ne sont pas des objectifs). */
export const seriesColor = (i, theme) => (theme === 'dark' ? DARK : LIGHT)[i];

export const OTHER_COLOR = { light: '#9CA3B2', dark: '#6B7280' };

export function goalColor(goals, goalId, theme) {
  const i = goals.findIndex((g) => g.id === goalId);
  const pal = theme === 'dark' ? DARK : LIGHT;
  return i >= 0 && i < pal.length ? pal[i] : OTHER_COLOR[theme === 'dark' ? 'dark' : 'light'];
}

export const chartTheme = (theme) =>
  theme === 'dark'
    ? { grid: '#2E1F40', axis: '#6B7280', text: '#CDD2DD', tooltipBg: '#301C45', tooltipBorder: '#3F2E54', estimate: '#4B5563', actual: '#A97DE0', cursor: 'rgba(255,255,255,0.04)' }
    : { grid: '#F4EEFA', axis: '#A391B6', text: '#3F2E54', tooltipBg: '#ffffff', tooltipBorder: '#E9DDF5', estimate: '#D5C6E5', actual: '#7942BC', cursor: 'rgba(121,66,188,0.05)' };
