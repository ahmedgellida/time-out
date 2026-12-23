// Données de démonstration chargées au premier lancement (dates relatives à aujourd'hui).
import { addDays, todayISO } from './dates';
import { DEFAULT_SETTINGS } from './constants';

export const SCHEMA_VERSION = 2;

/**
 * Semaine type d'exemple, volontairement neutre (jours : 0 = lundi … 6 = dimanche).
 * Chacun la remplace par ses propres activités dans « Solde-time » ; les prières sont
 * calculées automatiquement si l'option est activée (lib/prayer.js).
 */
// Horaires en heure légale locale. Identifiant de version utilisé par les migrations (store.jsx).
export const COMMITMENTS_VERSION = 'me-2026-12-gmt';

export function defaultCommitments() {
  const WEEK = [0, 1, 2, 3, 4];
  const ALL = [0, 1, 2, 3, 4, 5, 6];
  return [
    { title: 'Sommeil', type: 'sleep', days: ALL, start: '23:00', end: '07:00' },
    { title: 'Routine du matin', type: 'routine', days: ALL, start: '07:00', end: '07:45' },
    { title: 'Trajet aller', type: 'commute', days: WEEK, start: '08:15', end: '08:45' },
    { title: 'Travail', type: 'work', days: WEEK, start: '09:00', end: '17:00' },
    { title: 'Trajet retour', type: 'commute', days: WEEK, start: '17:15', end: '17:45' },
    { title: 'Dîner', type: 'meals', days: ALL, start: '19:30', end: '20:30' },
    { title: 'Déjeuner', type: 'meals', days: [5, 6], start: '12:30', end: '13:30' },
    { title: 'Tâches ménagères', type: 'family', days: [5], start: '10:00', end: '12:00' },
  ].map((c, i) => ({ id: `c_default_${i}`, ...c }));
}

let counter = 0;
const id = (p) => `${p}_${Date.now().toString(36)}_${(counter++).toString(36)}`;

/** Les éléments d'exemple ont des identifiants « g_… », « m_… », « t_… », « e_… » (ceux créés par l'utilisateur sont des UUID). */
export const isDemoId = (x) => /^[gmte]_/.test(String(x));

/** Objectifs d'exemple (portfolio, semi-marathon, certification) avec étapes, tâches et temps. */
export function createDemoData() {
  const s = createSeed(undefined, { demo: true });
  return { goals: s.goals, milestones: s.milestones, tasks: s.tasks, timeEntries: s.timeEntries };
}

/**
 * État initial. Par défaut, aucun objectif : l'utilisateur crée les siens.
 * { demo: true } ajoute les objectifs d'exemple.
 */
export function createSeed(theme, { demo = false } = {}) {
  const T = todayISO();
  const d = (n) => addDays(T, n);

  const goals = [];
  const milestones = [];
  const tasks = [];
  const timeEntries = [];

  const goal = (data) => {
    const g = { id: id('g'), estimateMode: 'auto', manualEstimateMinutes: 0, autoValidate: true, createdAt: data.startDate, ...data };
    goals.push(g);
    return g.id;
  };
  const step = (goalId, order, title, targetDate, status, description = '') => {
    const m = { id: id('m'), goalId, order, title, description, targetDate, status };
    milestones.push(m);
    return m.id;
  };
  /** spent : liste de [décalage en jours par rapport à aujourd'hui, minutes] */
  const task = (goalId, milestoneId, title, o = {}) => {
    const t = {
      id: id('t'), goalId, milestoneId, title, notes: o.notes || '',
      date: o.date ?? null, startTime: o.start ?? null, estimatedMinutes: o.est ?? 60,
      status: o.status || 'planned', recurrence: o.rec || 'none', spawnedNext: false, createdAt: d(-30),
    };
    tasks.push(t);
    for (const [offset, minutes] of o.spent || []) {
      timeEntries.push({ id: id('e'), taskId: t.id, date: d(offset), minutes, source: 'manual', note: '' });
    }
    return t.id;
  };

  // ── Objectif 1 : Portfolio (Travail) ─────────────────────────────
  const g1 = goal({
    title: 'Lancer mon portfolio de développeur',
    description: 'Mettre en ligne un site personnel présentant mes projets pour décrocher un nouveau poste.',
    category: 'work', priority: 'high', startDate: d(-21), deadline: d(24),
  });
  const g1m1 = step(g1, 0, 'Définir le contenu et la structure', d(-14), 'done');
  task(g1, g1m1, 'Lister les 6 projets à présenter', { date: d(-18), start: '09:00', est: 60, status: 'done', spent: [[-18, 70]] });
  task(g1, g1m1, 'Rédiger la bio et le pitch', { date: d(-16), start: '10:00', est: 90, status: 'done', spent: [[-16, 60], [-15, 40]] });
  task(g1, g1m1, "Esquisser l'arborescence du site", { date: d(-14), start: '14:00', est: 45, status: 'done', spent: [[-14, 40]] });

  const g1m2 = step(g1, 1, 'Maquettes UI', d(-5), 'done');
  task(g1, g1m2, 'Moodboard et palette de couleurs', { date: d(-11), start: '09:30', est: 60, status: 'done', spent: [[-11, 55]] });
  task(g1, g1m2, "Maquette de la page d'accueil (Figma)", { date: d(-8), start: '14:00', est: 120, status: 'done', spent: [[-8, 90], [-7, 60]] });
  task(g1, g1m2, 'Maquette des pages projets', { date: d(-5), start: '10:00', est: 120, status: 'done', spent: [[-5, 110]] });

  const g1m3 = step(g1, 2, 'Développement front-end', d(10), 'in_progress');
  task(g1, g1m3, 'Initialiser Next.js + Tailwind', { date: d(-2), start: '09:00', est: 90, status: 'done', spent: [[-2, 80]] });
  task(g1, g1m3, "Intégrer la page d'accueil", { date: T, start: '14:00', est: 90, status: 'in_progress', spent: [[-1, 45]] });
  task(g1, g1m3, 'Intégrer les pages projets', { date: d(1), start: '09:30', est: 120 });
  task(g1, g1m3, 'Formulaire de contact', { date: d(3), start: '10:00', est: 60 });
  task(g1, g1m3, 'Optimisation responsive & accessibilité', { est: 90 });

  const g1m4 = step(g1, 3, 'Mise en ligne & diffusion', d(24), 'todo');
  task(g1, g1m4, 'Configurer le domaine et le déploiement', { est: 60 });
  task(g1, g1m4, 'Publier un post LinkedIn de lancement', { est: 30 });
  task(g1, g1m4, 'Envoyer le portfolio à 10 recruteurs', { date: d(20), start: '11:00', est: 60 });

  task(g1, null, 'Mettre à jour le CV', { date: d(2), start: '16:00', est: 45 });

  // ── Objectif 2 : Semi-marathon (Santé) ───────────────────────────
  const g2 = goal({
    title: 'Courir un semi-marathon (21 km)',
    description: "Préparer progressivement mon corps pour boucler un semi-marathon en moins de 2 h.",
    category: 'health', priority: 'medium', startDate: d(-35), deadline: d(60),
  });
  const g2m1 = step(g2, 0, 'Bilan & équipement', d(-25), 'done');
  task(g2, g2m1, 'Visite médicale / certificat', { date: d(-30), start: '17:30', est: 60, status: 'done', spent: [[-30, 60]] });
  task(g2, g2m1, 'Acheter des chaussures de running', { date: d(-27), start: '11:00', est: 90, status: 'done', spent: [[-27, 75]] });

  const g2m2 = step(g2, 1, "Base d'endurance — 3 sorties / semaine", d(7), 'in_progress');
  task(g2, g2m2, 'Footing 30 min', { date: d(-3), start: '07:00', est: 35, status: 'done', spent: [[-3, 35]] });
  task(g2, g2m2, 'Footing 35 min', { date: d(-1), start: '07:00', est: 40, status: 'done', spent: [[-1, 40]] });
  task(g2, g2m2, 'Footing endurance 40 min', { date: T, start: '07:00', est: 45, rec: 'weekly' });
  task(g2, g2m2, 'Renforcement musculaire', { date: d(2), start: '18:30', est: 30, rec: 'weekly' });

  const g2m3 = step(g2, 2, 'Développer la vitesse', d(35), 'todo');
  task(g2, g2m3, 'Fractionné 8 × 400 m', { est: 50 });
  task(g2, g2m3, 'Sortie longue 15 km', { est: 100 });

  const g2m4 = step(g2, 3, 'Course & récupération', d(60), 'todo');
  task(g2, g2m4, "S'inscrire au semi-marathon de la ville", { est: 20 });
  task(g2, g2m4, 'Jour J : courir le semi-marathon', { date: d(60), start: '09:00', est: 150 });

  task(g2, null, 'Établir un plan nutrition', { est: 45 });

  // ── Objectif 3 : Certification (Apprentissage, long terme) ──────
  const g3 = goal({
    title: 'Obtenir la certification PMP',
    description: 'Certification en gestion de projet : 35 h de formation, révisions puis examen.',
    category: 'learning', priority: 'medium', startDate: d(-7), deadline: d(180),
  });
  const g3m1 = step(g3, 0, 'Formation obligatoire (35 h)', d(60), 'in_progress');
  task(g3, g3m1, 'Module 1 — Cadre et cycle de vie du projet', { est: 360, status: 'in_progress', spent: [[-4, 60], [-2, 45]] });
  task(g3, g3m1, 'Module 2 — Parties prenantes & gouvernance', { est: 420 });
  task(g3, g3m1, 'Module 3 — Planification, délais et coûts', { est: 480 });
  task(g3, g3m1, 'Module 4 — Risques et qualité', { est: 420 });
  task(g3, g3m1, 'Module 5 — Agilité & approches hybrides', { est: 420 });
  const g3m2 = step(g3, 1, 'Dossier de candidature', d(75), 'todo');
  task(g3, g3m2, "Rédiger la synthèse d'expérience projets", { est: 180 });
  task(g3, g3m2, 'Soumettre le dossier et payer les frais', { est: 45 });
  const g3m3 = step(g3, 2, 'Révisions & examens blancs', d(160), 'todo');
  task(g3, g3m3, 'Fiches de révision par domaine', { est: 600 });
  task(g3, g3m3, 'Banque de 600 questions', { est: 900 });
  task(g3, g3m3, 'Examen blanc complet n°1', { est: 240 });
  task(g3, g3m3, 'Examen blanc complet n°2', { est: 240 });
  step(g3, 3, "Passage de l'examen", d(180), 'todo');

  const prefersDark = typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches;

  return {
    version: SCHEMA_VERSION,
    theme: theme || (prefersDark ? 'dark' : 'light'),
    settings: { ...DEFAULT_SETTINGS },
    goals: demo ? goals : [],
    milestones: demo ? milestones : [],
    tasks: demo ? tasks : [],
    timeEntries: demo ? timeEntries : [],
    commitments: defaultCommitments(),
    reviews: [],
    protections: [],
    habits: [],
    habitLogs: [],
    priorities: [],
    dateChanges: [],
    ideas: [],
    stages: [],
    commitmentsVersion: COMMITMENTS_VERSION,
    activeTimer: null,
  };
}
