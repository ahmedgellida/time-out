import { useCallback, useEffect, useMemo, useState } from 'react';
import { Moon, Sun, UserRound } from 'lucide-react';
import { UIContext, useStore } from './store/store';
import TopNav, { SyncIndicator } from './components/Sidebar';
import AlertsIndicator from './components/AlertsIndicator';
import InstallApp from './components/InstallApp';
import TimerWidget from './components/TimerWidget';
import BackupBanner from './components/BackupBanner';
import AutoFillBanner from './components/AutoFillBanner';
import SyncManager from './components/SyncManager';
import PushScheduler from './components/PushScheduler';
import ReminderManager from './components/ReminderManager';
import GoalFormModal from './components/GoalFormModal';
import MilestoneFormModal from './components/MilestoneFormModal';
import TaskFormModal from './components/TaskFormModal';
import ScheduleModal from './components/ScheduleModal';
import LaterModal from './components/LaterModal';
import TimeEntryModal from './components/TimeEntryModal';
import SettingsModal from './components/SettingsModal';
import CommitmentFormModal from './components/CommitmentFormModal';
import CalendarExportModal from './components/CalendarExportModal';
import RescheduleModal from './components/RescheduleModal';
import RescheduleBanner from './components/RescheduleBanner';
import ReportBanner from './components/ReportBanner';
import UpdateBanner from './components/UpdateBanner';
import ProtectionFormModal from './components/ProtectionFormModal';
import SplitModal from './components/SplitModal';
import EstimateModal from './components/EstimateModal';
import ReportModal from './components/ReportModal';
import PrioritiesModal from './components/Priorities';
import NewDateModal from './components/NewDateModal';
import DepartureModal from './components/DepartureModal';
import AiGoalModal from './components/AiGoalModal';
import DepartureBanner from './components/DepartureBanner';
import DateCheckBanner from './components/DateCheckBanner';
import AccountModal, { AuthReturn, ResetPasswordModal, captureAuthReturn, displayName } from './components/Account';
import NotSyncedBanner from './components/NotSyncedBanner';
import AlertsBanner from './components/AlertsBanner';
import LogoMark from './components/Logo';
import MissedAlertsBanner from './components/MissedAlertsBanner';
import Dashboard from './views/Dashboard';
import Today from './views/Today';
import AlertsCenter from './components/AlertsCenter';
import PullToSync from './components/PullToSync';
import Toast from './components/Toast';
import LockGate from './components/LockScreen';
import { ContactWatcher } from './components/Contacts';
import { ShareManager } from './components/Share';
import TravelWatcher from './components/TravelWatcher';
import { DeviceAutomation } from './components/DeviceExtras';
import { BottomNav, Fab } from './components/MobileNav';
import GoalsView from './views/GoalsView';
import GoalDetail from './views/GoalDetail';
import Capacity from './views/Capacity';
import LongPlan from './views/LongPlan';
import WeeklyReview from './views/WeeklyReview';
import Habits from './views/Habits';
import Stats from './views/Stats';
import HabitFormModal from './components/HabitFormModal';
import IdeaFormModal from './components/IdeaFormModal';
import AddMenu from './components/AddMenu';
import Ideas from './views/Ideas';
import Goals from './views/Goals';
import GoalsYear from './views/GoalsYear';
import StageDetail from './views/StageDetail';
import StagesOrder from './components/StagesOrder';
import StageFormModal from './components/StageFormModal';
import Home from './views/Home';
import MyTasks from './views/MyTasks';
import PlanSlotSheet from './components/PlanSlotSheet';
import IdeaDetail, { RefineIdea } from './views/IdeaDetail';

const MODALS = {
  account: AccountModal,
  resetPassword: ResetPasswordModal,
  goal: GoalFormModal,
  milestone: MilestoneFormModal,
  task: TaskFormModal,
  schedule: ScheduleModal,
  later: LaterModal,
  time: TimeEntryModal,
  settings: SettingsModal,
  commitment: CommitmentFormModal,
  calendar: CalendarExportModal,
  reschedule: RescheduleModal,
  protection: ProtectionFormModal,
  split: SplitModal,
  habit: HabitFormModal,
  estimate: EstimateModal,
  report: ReportModal,
  priorities: PrioritiesModal,
  newDates: NewDateModal,
  departure: DepartureModal,
  aiGoal: AiGoalModal,
  idea: IdeaFormModal,
  add: AddMenu,
  planSlot: PlanSlotSheet,
  stage: StageFormModal,
  stagesOrder: StagesOrder,
};

// Retour d'un lien reçu par e-mail (confirmation, mot de passe oublié, changement d'adresse) :
// on garde ce qu'il faut puis on nettoie l'adresse.
captureAuthReturn();

// Onglets du bas : l'en-tête montre le logo et le nom (décision 3).
const BRAND_VIEWS = ['today', 'ideas', 'goals', 'capacity'];
const VIEWS = ['today', 'calendar', 'tasks', 'ideas', 'idea', 'refine', 'dashboard', 'goals', 'goalsYear', 'goalsAll', 'stage', 'goal', 'planner', 'habits', 'capacity', 'plan', 'review', 'stats'];
const TITLES = {
  today: 'Aujourd’hui',
  calendar: 'Calendrier',
  tasks: 'Mes tâches',
  ideas: 'Idées',
  idea: 'Idée',
  refine: 'Affiner l’idée',
  dashboard: "Vue d'ensemble",
  goals: 'Objectifs',
  goalsYear: 'Mes objectifs',
  goalsAll: 'Tous mes objectifs',
  stage: 'Palier de vie',
  goal: 'Objectif',
  planner: 'Planning',
  habits: 'Événements',
  capacity: 'Bilan',
  plan: 'Plan long terme',
  review: 'Revue hebdo',
  stats: 'Statistiques',
};

// Navigation par hash : #/today (accueil), #/dashboard, #/goals, #/goal/<id>, #/today, #/capacity, #/plan
const parseHash = () => {
  const [, view = 'today', goalId = null] = window.location.hash.split('/');
  // Planning fusionné dans la page Plan (#60, #63) : les anciens liens #/planner y mènent.
  return { view: VIEWS.includes(view) && view !== 'planner' ? view : 'today', goalId };
};

export default function App() {
  const { state, idx, actions } = useStore();
  const [route, setRoute] = useState(parseHash);
  const [modal, setModal] = useState(null);

  useEffect(() => {
    const onHash = () => {
      setRoute(parseHash());
      window.scrollTo({ top: 0 }); // aussi avec le bouton Retour du téléphone
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((view, goalId = null) => {
    window.location.hash = goalId ? `/${view}/${goalId}` : `/${view}`;
    window.scrollTo({ top: 0 });
  }, []);
  const openModal = useCallback((type, props = {}) => setModal({ type, props }), []);
  const closeModal = useCallback(() => setModal(null), []);
  const ui = useMemo(() => ({ route, navigate, openModal, closeModal }), [route, navigate, openModal, closeModal]);

  const goalMissing = route.view === 'goal' && !idx.goalById[route.goalId];
  const ModalComponent = modal ? MODALS[modal.type] : null;

  return (
    <UIContext.Provider value={ui}>
      <div className="min-h-full">
        {/* Navigation : barre horizontale en haut sur ordinateur, onglets en bas sur téléphone (BottomNav). */}
        <TopNav />

        <main className="min-w-0">
          <header className="safe-top sticky top-0 z-30 flex items-center gap-2.5 max-[360px]:gap-1 max-[360px]:px-3 border-b border-zinc-200 bg-white/85 px-4 py-2.5 backdrop-blur lg:hidden dark:border-zinc-800 dark:bg-zinc-900/85">
            {/* Décision 3 : logo et nom (vers la vue d'ensemble) sur les onglets ; titre de la page ailleurs. */}
            {BRAND_VIEWS.includes(route.view) ? (
              <button type="button" onClick={() => navigate('dashboard')} className="flex min-w-0 flex-1 items-center gap-2 text-left" aria-label="Time-Out : vue d’ensemble">
                <LogoMark size="h-7 w-7" />
                <span className="keep-line truncate text-[19px] font-bold tracking-tight max-[360px]:text-[17px]">Time-Out</span>
              </button>
            ) : (
              <>
                <LogoMark size="h-6 w-6" />
                <span className="keep-line flex-1 truncate text-base font-semibold">{TITLES[route.view] || 'Time-Out'}</span>
              </>
            )}
            <SyncIndicator onClick={() => openModal('settings', { section: 'sync' })} />
            <button
              type="button"
              onClick={actions.toggleTheme}
              className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              aria-label={state.theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
              title={state.theme === 'dark' ? 'Mode clair' : 'Mode sombre'}
            >
              {state.theme === 'dark' ? <Sun className="h-5 w-5" /> : <Moon className="h-5 w-5" />}
            </button>
            <AlertsIndicator />
            <button
              type="button"
              onClick={() => openModal('settings')}
              className="ml-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[15px] font-bold text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-500/20 dark:text-indigo-200"
              aria-label="Réglages"
              title="Réglages"
            >
              {(displayName(state.settings) || '').trim().charAt(0).toUpperCase() || <UserRound className="h-5 w-5" />}
            </button>
          </header>

          <div className="mx-auto max-w-7xl px-4 pb-40 pt-5 max-[360px]:px-3.5 [@media(max-height:650px)]:pt-3 sm:px-6 lg:px-8 lg:pt-8">
            <div className="-mx-3 mb-2 max-w-sm lg:hidden">
              <InstallApp />
            </div>
            <UpdateBanner />
            <AutoFillBanner />
            {/* Refonte, décision 5 : les bandeaux d'alerte sont dans la fenêtre « Alertes du jour » (cloche, ligne d'Aujourd'hui). */}
            <AlertsCenter mountBanners={route.view === 'today'}>
              <AlertsBanner />
              <MissedAlertsBanner />
              <RescheduleBanner />
              <DepartureBanner />
              <DateCheckBanner />
              <NotSyncedBanner />
              <ReportBanner />
              <BackupBanner />
            </AlertsCenter>
            <div key={`${route.view}/${route.goalId || ''}`} className="page-enter">
            {route.view === 'today' && <Home />}
            {route.view === 'calendar' && <Today calendar />}
            {route.view === 'tasks' && <MyTasks />}
            {route.view === 'ideas' && <Ideas />}
            {route.view === 'idea' && <IdeaDetail ideaId={route.goalId} />}
            {route.view === 'refine' && <RefineIdea ideaId={route.goalId} />}
            {route.view === 'dashboard' && <Dashboard />}
            {route.view === 'goals' && <Goals />}
            {route.view === 'goalsYear' && <GoalsYear />}
            {route.view === 'goalsAll' && <GoalsView />}
            {route.view === 'stage' && <StageDetail stageId={route.goalId} />}
            {route.view === 'goal' && !goalMissing && <GoalDetail key={route.goalId} goalId={route.goalId} />}
            {route.view === 'goal' && goalMissing && <Goals />}
            {route.view === 'capacity' && <Capacity />}
            {route.view === 'plan' && <LongPlan />}
            {route.view === 'review' && <WeeklyReview />}
            {route.view === 'habits' && <Habits />}
            {route.view === 'stats' && <Stats />}
            </div>
          </div>
        </main>
      </div>

      <BottomNav />
      <Fab />
      <PullToSync />
      <Toast />
      <AuthReturn />
      <ContactWatcher />
      <ShareManager />
      <TravelWatcher />
      <LockGate />
      <DeviceAutomation />

      <SyncManager />
      <PushScheduler />
      <ReminderManager />
      <TimerWidget />
      {ModalComponent && <ModalComponent {...modal.props} onClose={closeModal} />}
    </UIContext.Provider>
  );
}
