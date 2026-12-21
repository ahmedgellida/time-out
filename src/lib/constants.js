// Libellés, couleurs et classes Tailwind (écrites en toutes lettres pour être détectées au build).

export const CATEGORIES = {
  work: { label: 'Travail', color: '#5B4CE6', badge: 'bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/30' },
  personal: { label: 'Personnel', color: '#DB2777', badge: 'bg-pink-50 text-pink-700 ring-pink-200 dark:bg-pink-500/10 dark:text-pink-300 dark:ring-pink-500/30' },
  finance: { label: 'Finance', color: '#3B82F6', badge: 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/30' },
  health: { label: 'Santé', color: '#10B981', badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30' },
  learning: { label: 'Apprentissage', color: '#F59E0B', badge: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30' },
};

export const PRIORITIES = {
  low: { label: 'Basse', rank: 0, badge: 'bg-zinc-100 text-zinc-600 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:ring-zinc-700' },
  medium: { label: 'Moyenne', rank: 1, badge: 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/30' },
  high: { label: 'Haute', rank: 2, badge: 'bg-orange-50 text-orange-700 ring-orange-200 dark:bg-orange-500/10 dark:text-orange-300 dark:ring-orange-500/30' },
  critical: { label: 'Critique', rank: 3, badge: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/30' },
};

export const MILESTONE_STATUS = {
  todo: { label: 'À faire', badge: 'bg-zinc-100 text-zinc-600 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-400 dark:ring-zinc-700', dot: 'bg-zinc-300 dark:bg-zinc-600' },
  in_progress: { label: 'En cours', badge: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30', dot: 'bg-amber-400' },
  done: { label: 'Terminée', badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30', dot: 'bg-emerald-500' },
};

export const TASK_STATUS = {
  planned: { label: 'Planifiée', badge: 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/30', dot: 'bg-blue-500' },
  in_progress: { label: 'En cours', badge: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30', dot: 'bg-amber-400' },
  done: { label: 'Terminée', badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30', dot: 'bg-emerald-500' },
  postponed: { label: 'Reportée', badge: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30', dot: 'bg-rose-500' },
};

export const RECURRENCE = {
  none: { label: 'Aucune' },
  daily: { label: 'Quotidienne', days: 1 },
  weekly: { label: 'Hebdomadaire', days: 7 },
};

export const HEALTH = {
  on_track: { label: 'Dans les temps', badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30', bar: 'bg-emerald-500' },
  at_risk: { label: 'À risque', badge: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30', bar: 'bg-amber-500' },
  late: { label: 'En retard', badge: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/30', bar: 'bg-red-500' },
  done: { label: 'Atteint', badge: 'bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/30', bar: 'bg-indigo-500' },
};

export const DEFAULT_SETTINGS = {
  userName: '', // nom d'utilisateur affiché (synchronisé)
  religion: '', // religion du profil (lib/feasts.js) : fêtes proposées dans la catégorie « Religieux » ; '' = pas encore renseignée
  habitPauses: [], // périodes communes sans habitudes (vacances, voyage…) : { from, to, label, yearly }
  holidays: { enabled: false, habits: true, tasks: true, off: [], shift: {}, bridges: false, confirmed: [], eve: true, eveTime: '19:00' }, // jours fériés, ponts (lib/holidays.js)
  ramadan: { enabled: false, shift: {}, confirmed: [], work: false, workStart: '09:00', workEnd: '15:00', sleep: false, sleepStart: '23:30', sleepEnd: '08:00', suhoor: 30, ftour: 45, tarawih: 60 }, // Ramadan (lib/ramadan.js)
  focusMin: 25, breakMin: 5, longBreakMin: 15,
  // Capacité & plan
  dayStart: '06:00', // plage horaire où des sessions peuvent être placées
  dayEnd: '23:00',
  allocationPct: 60, // part du temps libre consacrée aux objectifs
  minSlot: 30, // créneau libre minimal pris en compte (min)
  sessionMax: 60, // durée maximale d'une session élémentaire (min)
  fillGap: 5, // pause (min) laissée par « Remplir » entre deux tâches placées
  autoFill: false, // remplir automatiquement chaque matin les activités / événements qui ont l'option
  autoFillUntil: '', // heure limite (« HH:MM ») ; vide : toute la journée
  autoFillDate: null, // dernier jour rempli automatiquement (une fois par jour, tous appareils)
  autoEstimate: false, // ajuster les estimations chaque semaine selon le temps réel
  estimateAdjustedAt: null,
  autoSplit: false, // découper automatiquement les tâches trop longues
  deadlineReminder: { enabled: true, days: 3 }, // rappel des échéances d'étapes et d'objectifs (jours avant)
  reviewReminder: { enabled: true, day: 6, time: '19:00' }, // rappel de revue : jour (0 = lundi … 6 = dimanche) et heure
  reportReminder: true, // rappel du bilan mensuel (1er → 7 du mois)
  reportSeenMonth: null, // dernier mois dont le bilan a été ouvert (AAAA-MM)
  reportSeenYear: null, // dernière année dont le bilan annuel a été ouvert
  reschedule: 'ask', // tâches en retard : 'ask' (proposer), 'auto' (à l'ouverture), 'off'
  // Horaires de prière calculés automatiquement (bloqués dans le temps disponible et le plan)
  prayers: { enabled: false, city: 'casablanca', duration: 15 },
  // Sauvegarde automatique dans un dossier synchronisé par Google Drive
  backup: { enabled: true, intervalDays: 7, keep: 8 },
};

export const WEEKDAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
export const WEEKDAYS_LONG = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

// Types d'activités obligatoires (contraintes fixes de l'emploi du temps).
export const COMMITMENT_TYPES = {
  sleep: { label: 'Sommeil', bar: 'bg-slate-400 dark:bg-slate-500', badge: 'bg-slate-100 text-slate-700 ring-slate-200 dark:bg-slate-500/10 dark:text-slate-300 dark:ring-slate-500/30' },
  work: { label: 'Travail / études', bar: 'bg-indigo-400 dark:bg-indigo-500', badge: 'bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/30' },
  commute: { label: 'Transport', bar: 'bg-blue-400 dark:bg-blue-500', badge: 'bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-500/10 dark:text-blue-300 dark:ring-blue-500/30' },
  meals: { label: 'Repas', bar: 'bg-amber-400 dark:bg-amber-500', badge: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30' },
  family: { label: 'Famille & foyer', bar: 'bg-rose-400 dark:bg-rose-500', badge: 'bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/10 dark:text-rose-300 dark:ring-rose-500/30' },
  routine: { label: 'Routine & soins', bar: 'bg-indigo-400 dark:bg-indigo-500', badge: 'bg-indigo-50 text-indigo-700 ring-indigo-200 dark:bg-indigo-500/10 dark:text-indigo-300 dark:ring-indigo-500/30' },
  ramadan: { label: 'Ramadan (shour, ftour, tarawih)', internal: true, bar: 'bg-emerald-500 dark:bg-emerald-400', badge: 'bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-300 dark:ring-emerald-500/30' },
  prayer: { label: 'Prière', bar: 'bg-teal-500 dark:bg-teal-400', badge: 'bg-teal-50 text-teal-700 ring-teal-200 dark:bg-teal-500/10 dark:text-teal-300 dark:ring-teal-500/30' },
  other: { label: 'Autre', bar: 'bg-zinc-400 dark:bg-zinc-500', badge: 'bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:ring-zinc-700' },
};
