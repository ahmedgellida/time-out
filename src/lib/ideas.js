// Idées : recherche dans les titres et les notes, recherches récentes, questions pour guider la réflexion.

/** Minuscules sans accents, pour comparer « seances » et « séances ». */
export const fold = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Notes de la plus récente à la plus ancienne. */
export const notesDesc = (idea) => [...(idea?.notes || [])].sort((a, b) => String(b.at).localeCompare(String(a.at)));
export const lastNote = (idea) => notesDesc(idea)[0] || null;
/** Dernière activité : dernière note, sinon création. */
export const touchedAt = (idea) => lastNote(idea)?.at || idea.createdAt || '';

/**
 * Idées dont le titre ou une note contient la recherche (sans tenir compte des accents ni des majuscules).
 * Renvoie [{ idea, field: 'title' | 'note', excerpt }] : l'extrait est la note trouvée (ou la dernière note).
 */
export function searchIdeas(ideas, query) {
  const q = fold(query).trim();
  if (!q) return [];
  const out = [];
  for (const idea of ideas) {
    const inTitle = fold(idea.title).includes(q);
    const note = notesDesc(idea).find((n) => fold(n.text).includes(q));
    if (inTitle || note) out.push({ idea, field: inTitle ? 'title' : 'note', excerpt: (note || lastNote(idea))?.text || '' });
  }
  return out.sort((a, b) => (a.field === b.field ? touchedAt(b.idea).localeCompare(touchedAt(a.idea)) : a.field === 'title' ? -1 : 1));
}

/** Découpe un texte en morceaux [{ text, hit }] pour mettre la recherche en évidence. */
export function highlight(text, query) {
  const t = String(text || '');
  const q = fold(query).trim();
  if (!q) return [{ text: t, hit: false }];
  const f = fold(t); // même longueur que t (les accents combinants sont retirés un par un : la longueur est conservée pour le français courant)
  if (f.length !== t.length) return [{ text: t, hit: false }];
  const parts = [];
  let i = 0;
  for (let j = f.indexOf(q); j >= 0; j = f.indexOf(q, j + q.length)) {
    if (j > i) parts.push({ text: t.slice(i, j), hit: false });
    parts.push({ text: t.slice(j, j + q.length), hit: true });
    i = j + q.length;
  }
  if (i < t.length) parts.push({ text: t.slice(i), hit: false });
  return parts;
}

// Recherches récentes : sur cet appareil seulement.
const RECENT_KEY = 'stepstime-idea-searches';
export function recentSearches() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]').slice(0, 5);
  } catch {
    return [];
  }
}
export function rememberSearch(q) {
  const v = String(q || '').trim();
  if (!v) return;
  const list = [v, ...recentSearches().filter((x) => fold(x) !== fold(v))].slice(0, 5);
  localStorage.setItem(RECENT_KEY, JSON.stringify(list));
}
export const clearSearches = () => localStorage.removeItem(RECENT_KEY);

/** Questions facultatives pour aider à affiner une idée (« Autre piste » passe à la suivante). */
export const PROMPTS = [
  'À qui pourrais-tu en parler ou la faire tester ?',
  'Quelle serait la toute première action, en moins de 15 minutes ?',
  'Qu’est-ce qui pourrait la rendre plus simple ?',
  'Qu’est-ce qui t’empêche d’avancer aujourd’hui ?',
  'À quoi saurais-tu que cette idée fonctionne ?',
  'Comment l’adapter si tu avais deux fois moins de temps ?',
];

/** « À l'instant », « Aujourd'hui », « Hier » ou « 5 mai ». */
export function noteWhen(at, now = new Date()) {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return '';
  if (now - d < 2 * 60 * 1000) return 'À l’instant';
  const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86400000);
  if (diff === 0) return 'Aujourd’hui';
  if (diff === 1) return 'Hier';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', ...(d.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}) });
}
