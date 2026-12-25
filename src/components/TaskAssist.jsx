import { useState } from 'react';
import { Loader2, Mic, Sparkles, Square, Wand2 } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { AiError, getAiKey, getAiProvider, providerName, suggestTasksFromText } from '../lib/ai';
import { parseQuickAdd } from '../lib/quickAdd';
import { fmtDate, fmtMinutes, todayISO } from '../lib/dates';
import { useDictation } from './QuickAdd';
import { showToast } from './Toast';
import { Button, cx } from './ui';

const whenLabel = (t) =>
  [t.date ? (t.date === todayISO() ? "aujourd'hui" : fmtDate(t.date, { weekday: 'short', day: 'numeric', month: 'short' })) : 'à programmer', t.startTime, fmtMinutes(t.estimatedMinutes)]
    .filter(Boolean)
    .join(' · ');

/**
 * Saisie assistée d'une nouvelle tâche : texte tapé ou dicté.
 * - « Remplir » (ou fin de la dictée) : lecture locale de la phrase (date, heure, durée), sans IA.
 * - « IA » : le modèle choisi dans Paramètres comprend une ou plusieurs tâches ; une seule remplit le formulaire,
 *   plusieurs sont proposées en liste à ajouter d'un coup.
 */
export default function TaskAssist({ onFill, onAddedMany, defaults = {} }) {
  const { state, idx, actions } = useStore();
  const { openModal } = useUI();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [many, setMany] = useState(null); // tâches proposées par l'IA (plusieurs)
  const [open, setOpen] = useState(false); // carte repliée « Dicter la tâche » tant qu'on ne l'utilise pas
  const hasAi = Boolean(getAiKey());

  const fillLocal = (s) => {
    const r = parseQuickAdd(s);
    if (!r.title) return;
    onFill({ title: r.title, ...(r.date ? { date: r.date } : {}), ...(r.startTime ? { startTime: r.startTime } : {}), ...(r.estimatedMinutes ? { estimatedMinutes: r.estimatedMinutes } : {}) });
  };
  const voice = useDictation(setText, (s) => s && fillLocal(s));

  const goals = state.goals.filter((g) => idx.goalStats[g.id]?.health !== 'done').map((g) => ({ id: g.id, title: g.title }));
  const askAi = async () => {
    voice.stop();
    if (!text.trim()) return;
    setBusy(true);
    setError('');
    setMany(null);
    try {
      const { tasks } = await suggestTasksFromText(text, goals);
      if (tasks.length === 1) {
        const t = tasks[0];
        onFill({ title: t.title, date: t.date || defaults.date || null, startTime: t.startTime, estimatedMinutes: t.estimatedMinutes, ...(t.goalId ? { goalId: t.goalId, milestoneId: null } : {}), ...(t.notes ? { notes: t.notes } : {}) });
      } else {
        setMany(tasks.map((t) => ({ ...t, date: t.date || defaults.date || null, keep: true })));
      }
    } catch (e) {
      setError(e instanceof AiError ? e.message : 'L’IA n’a pas pu répondre : réessayez.');
    } finally {
      setBusy(false);
    }
  };

  const addMany = () => {
    const list = many.filter((t) => t.keep);
    for (const t of list) {
      actions.addTask({ title: t.title, notes: t.notes || '', goalId: t.goalId || null, milestoneId: null, date: t.date, startTime: t.date ? t.startTime : null, estimatedMinutes: t.estimatedMinutes, recurrence: 'none', status: 'planned' });
    }
    showToast(`${list.length} tâche${list.length > 1 ? 's' : ''} ajoutée${list.length > 1 ? 's' : ''}`);
    onAddedMany?.();
  };

  if (!open && !many) {
    return (
      <div className="task-assist flex items-center gap-3 rounded-2xl bg-indigo-50 px-4 py-3 [@media(max-height:650px)]:py-2 dark:bg-indigo-500/15">
        <Sparkles className="h-5 w-5 shrink-0 text-indigo-600 dark:text-indigo-300" />
        <button type="button" onClick={() => setOpen(true)} className="min-w-0 flex-1 text-left">
          <span className="block text-[15px] font-semibold text-indigo-600 dark:text-indigo-300">Dicter la tâche</span>
          <span className="block text-sm text-zinc-700 dark:text-zinc-300 [@media(max-height:650px)]:hidden">Titre, date et durée à la voix.</span>
        </button>
        <button
          type="button"
          onClick={() => { setOpen(true); if (voice.supported) voice.start(text); }}
          aria-label="Dicter la tâche"
          title="Dicter la tâche"
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white hover:bg-indigo-700"
        >
          <Mic className="h-5 w-5" />
        </button>
      </div>
    );
  }

  return (
    <div className="task-assist rounded-lg border border-indigo-200 bg-indigo-50/50 p-2.5 dark:border-indigo-500/30 dark:bg-indigo-500/5">
      <div className="flex items-start gap-2">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={2}
          aria-label="Décrire ou dicter la tâche"
          placeholder={voice.listening ? 'Parlez… ex. « Appeler la banque demain à 10 heures pendant 30 minutes »' : 'Dictez ou décrivez : « Appeler la banque demain 10h 30min, puis préparer la réunion jeudi 15h »'}
          className="min-w-0 flex-1 resize-none rounded-md border border-zinc-200 bg-white px-2.5 py-1.5 text-sm outline-none placeholder:text-zinc-400 focus:border-indigo-400 dark:border-zinc-700 dark:bg-zinc-900"
        />
        {voice.supported && (
          <button
            type="button"
            onClick={() => (voice.listening ? voice.stop() : voice.start(text))}
            aria-label={voice.listening ? 'Arrêter la dictée' : 'Dicter la tâche'}
            aria-pressed={voice.listening}
            title={voice.listening ? 'Arrêter la dictée' : 'Dicter la tâche'}
            className={cx(
              'flex h-10 w-10 shrink-0 items-center justify-center rounded-full',
              voice.listening ? 'animate-pulse bg-rose-600 text-white' : 'bg-indigo-600 text-white hover:bg-indigo-700'
            )}
          >
            {voice.listening ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
          </button>
        )}
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button size="sm" disabled={!text.trim() || busy} onClick={() => fillLocal(text)} title="Remplir le formulaire à partir de la phrase (sans IA)">
          <Wand2 className="h-3.5 w-3.5" /> Remplir
        </Button>
        {hasAi ? (
          <Button size="sm" variant="primary" disabled={!text.trim() || busy} onClick={askAi} title={`Comprendre la ou les tâches avec ${providerName()}`}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} {busy ? 'L’IA réfléchit…' : 'Saisir par IA'}
          </Button>
        ) : (
          <button
            type="button"
            className="text-xs text-indigo-600 underline dark:text-indigo-400"
            onClick={() => openModal('settings', { section: getAiProvider() === 'timeout' ? 'account' : 'ai' })}
          >
            {getAiProvider() === 'timeout' ? 'Activer la saisie par IA (connexion au compte)' : 'Activer la saisie par IA (clé API)'}
          </button>
        )}
        <span className="text-[11px] text-zinc-500">{voice.supported ? 'Micro : le formulaire se remplit à la fin de la dictée.' : 'Astuce : utilisez le micro du clavier pour dicter.'}</span>
      </div>
      {error && <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p>}
      {many && (
        <div className="mt-3 rounded-md border border-zinc-200 bg-white p-2 dark:border-zinc-700 dark:bg-zinc-900">
          <div className="mb-1 text-xs font-semibold text-zinc-600 dark:text-zinc-300">{many.length} tâches comprises</div>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {many.map((t, i) => (
              <li key={i} className="flex items-start gap-2 py-1.5 text-sm">
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={t.keep}
                  onChange={(e) => setMany((m) => m.map((x, j) => (j === i ? { ...x, keep: e.target.checked } : x)))}
                  aria-label={`Garder « ${t.title} »`}
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate">{t.title}</div>
                  <div className="truncate text-xs text-zinc-500">
                    {whenLabel(t)}
                    {t.goalId && idx.goalById[t.goalId] ? ` · ${idx.goalById[t.goalId].title}` : ''}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-2 flex justify-end gap-2">
            <Button size="sm" onClick={() => setMany(null)}>
              Annuler
            </Button>
            <Button size="sm" variant="primary" disabled={!many.some((t) => t.keep)} onClick={addMany}>
              Ajouter {many.filter((t) => t.keep).length} tâche{many.filter((t) => t.keep).length > 1 ? 's' : ''}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
