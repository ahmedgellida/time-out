import { useState } from 'react';
import { Bell, ChevronRight, Flag, Mic, Plus, RefreshCw, Square, Undo2 } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import HeroCard from '../components/HeroCard';
import { Button, cx } from '../components/ui';
import { BackButton } from './Ideas';
import { PROMPTS, lastNote, noteWhen, notesDesc } from '../lib/ideas';
import { useDictation } from '../components/QuickAdd';
import { fmtDate } from '../lib/dates';

// Dernière note ajoutée depuis « Affiner l'idée » : permet « Annuler l'ajout » sur la fiche (cette session seulement).
const UNDO_KEY = 'stepstime-idea-undo';
const readUndo = () => {
  try {
    return JSON.parse(sessionStorage.getItem(UNDO_KEY) || 'null');
  } catch {
    return null;
  }
};

function TopBar({ title, right }) {
  return (
    <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center">
      <BackButton fallback="ideas" />
      <h1 className="text-lg font-bold">{title}</h1>
      <div className="justify-self-end">{right}</div>
    </div>
  );
}

function Missing() {
  return (
    <div className="mx-auto max-w-xl">
      <TopBar title="Idée" />
      <p className="mt-10 text-center text-zinc-500">Cette idée n’existe plus.</p>
    </div>
  );
}

/** Carte « Objectif lié ». */
export function LinkedGoal({ goal }) {
  const { navigate } = useUI();
  if (!goal) return null;
  return (
    <button type="button" onClick={() => navigate('goal', goal.id)} className="mt-6 flex w-full items-center gap-4 rounded-[19px] bg-indigo-50/70 px-4 py-4 text-left dark:bg-indigo-500/10">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-white text-indigo-600 dark:bg-zinc-900 dark:text-indigo-300">
        <Flag className="h-6 w-6" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-zinc-500">Objectif lié</span>
        <span className="block truncate text-[17px] font-bold">{goal.title}</span>
      </span>
      <ChevronRight className="h-5 w-5 shrink-0 text-indigo-500" />
    </button>
  );
}

/** Fiche Idée : notes (la plus récente en tête), objectif lié, ajout de note. */
export default function IdeaDetail({ ideaId }) {
  const { state, idx, actions } = useStore();
  const { navigate, openModal } = useUI();
  const [undo, setUndo] = useState(readUndo);
  const idea = (state.ideas || []).find((i) => i.id === ideaId);
  if (!idea) return <Missing />;
  const goal = idea.goalId ? idx.goalById[idea.goalId] : null;
  const notes = notesDesc(idea);
  const canUndo = undo?.ideaId === idea.id && notes.some((n) => n.id === undo.noteId);

  return (
    <div className="mx-auto max-w-xl">
      <TopBar
        title="Idée"
        right={
          <button type="button" onClick={() => openModal('idea', { idea })} className="text-[15px] font-bold text-indigo-600 dark:text-indigo-400">
            Modifier
          </button>
        }
      />
      <HeroCard motif="bulb" eyebrow={['À explorer', goal?.title].filter(Boolean).join(' · ')} title={idea.title}>
        {idea.remindOn && (
          <span className="inline-flex items-center gap-2">
            <Bell className="h-4 w-4" /> Rappel le {fmtDate(idea.remindOn)}
          </span>
        )}
      </HeroCard>

      <section className="mt-7">
        <h2 className="text-[22px] font-bold">Mes notes</h2>
        {notes.length ? (
          <ol className="mt-3">
            {notes.map((n, i) => (
              <li key={n.id} className="relative flex gap-4 pb-5 last:pb-0">
                {i < notes.length - 1 && <span className="absolute left-[9px] top-6 h-full w-0.5 bg-indigo-100 dark:bg-indigo-500/20" aria-hidden="true" />}
                <span
                  className={cx(
                    'relative mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2',
                    i === 0 ? 'border-indigo-600 bg-white dark:bg-zinc-900' : 'border-indigo-200 bg-white dark:border-indigo-500/30 dark:bg-zinc-900'
                  )}
                >
                  {i === 0 && <span className="h-2 w-2 rounded-full bg-indigo-600" />}
                </span>
                <div className="min-w-0">
                  <div className={cx('text-[15px] font-bold', i === 0 ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-500')}>{noteWhen(n.at)}</div>
                  <p className="mt-0.5 whitespace-pre-line text-base leading-relaxed">{n.text}</p>
                </div>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-2 text-[15px] text-zinc-500">Pas encore de note. Ajoute une première réflexion pour faire mûrir cette idée.</p>
        )}
      </section>

      <LinkedGoal goal={goal} />

      <div className="mt-6 space-y-3">
        {canUndo && (
          <Button
            className="w-full !rounded-[15px] py-3"
            onClick={() => {
              actions.removeIdeaNote(idea.id, undo.noteId);
              sessionStorage.removeItem(UNDO_KEY);
              setUndo(null);
            }}
          >
            <Undo2 className="h-4 w-4" /> Annuler l’ajout
          </Button>
        )}
        <Button variant="primary" className="w-full !rounded-[15px] py-3" onClick={() => navigate('refine', idea.id)}>
          <Plus className="h-4 w-4" /> Ajouter une note
        </Button>
      </div>
    </div>
  );
}

/** « Affiner l'idée » : dernière note, question facultative, nouvelle note (l'historique est conservé). */
export function RefineIdea({ ideaId }) {
  const { state, idx, actions } = useStore();
  const { navigate } = useUI();
  const [text, setText] = useState('');
  const [p, setP] = useState(() => Math.floor(Math.random() * PROMPTS.length));
  const voice = useDictation(setText);
  const idea = (state.ideas || []).find((i) => i.id === ideaId);
  if (!idea) return <Missing />;
  const goal = idea.goalId ? idx.goalById[idea.goalId] : null;
  const last = lastNote(idea);
  const count = (idea.notes || []).length;

  const save = () => {
    voice.stop();
    if (!text.trim()) return;
    const noteId = actions.addIdeaNote(idea.id, text);
    sessionStorage.setItem(UNDO_KEY, JSON.stringify({ ideaId: idea.id, noteId }));
    // Remplace « Affiner » par la fiche : « Retour » ramène ensuite à l'écran d'origine.
    window.location.replace(`#/idea/${idea.id}`);
  };

  return (
    <div className="mx-auto max-w-xl">
      <TopBar title="Affiner l’idée" />
      <HeroCard motif="bulb" compact eyebrow={goal?.title || 'Idée'} title={idea.title} />

      {last && (
        <section className="mt-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[22px] font-bold">Dernière note</h2>
            {count > 1 && (
              <button type="button" onClick={() => navigate('idea', idea.id)} className="flex items-center gap-0.5 text-[15px] font-bold text-indigo-600 dark:text-indigo-400">
                Voir les {count} notes <ChevronRight className="h-4 w-4" />
              </button>
            )}
          </div>
          <p className="mt-1 line-clamp-4 whitespace-pre-line text-base text-zinc-700 dark:text-zinc-300">{last.text}</p>
        </section>
      )}

      <div className="mt-5 rounded-[19px] bg-indigo-50/70 px-5 py-4 dark:bg-indigo-500/10">
        <div className="flex items-center justify-between">
          <span className="text-[15px] font-bold text-indigo-600 dark:text-indigo-400">Pour t’aider</span>
          <button type="button" onClick={() => setP((x) => (x + 1) % PROMPTS.length)} className="flex items-center gap-1.5 text-[15px] font-bold text-indigo-600 dark:text-indigo-400">
            <RefreshCw className="h-4 w-4" /> Autre piste
          </button>
        </div>
        <p className="mt-1.5 text-[17px] font-bold leading-snug">{PROMPTS[p]}</p>
        <p className="mt-1 text-xs text-zinc-500">Facultatif : tu peux écrire directement ta note.</p>
      </div>

      <section className="mt-6">
        <div className="flex items-center justify-between">
          <h2 className="text-[22px] font-bold">Nouvelle note</h2>
          {voice.supported && (
            <button
              type="button"
              onClick={() => (voice.listening ? voice.stop() : voice.start(text))}
              aria-label={voice.listening ? 'Arrêter la dictée' : 'Dicter la note'}
              title={voice.listening ? 'Arrêter la dictée' : 'Dicter la note'}
              className={cx('flex h-10 w-10 items-center justify-center rounded-full', voice.listening ? 'animate-pulse bg-rose-600 text-white' : 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15')}
            >
              {voice.listening ? <Square className="h-4 w-4 fill-current" /> : <Mic className="h-5 w-5" />}
            </button>
          )}
        </div>
        <textarea
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Écris ce que tu veux ajouter…"
          aria-label="Nouvelle note"
          className="mt-2 w-full resize-y rounded-[19px] border-2 border-indigo-100 bg-white px-4 py-3 text-base outline-none placeholder:text-zinc-400 focus:border-indigo-500 dark:border-indigo-500/30 dark:bg-zinc-900"
        />
      </section>

      <Button variant="primary" disabled={!text.trim()} className="mt-5 w-full !rounded-[15px] py-3" onClick={save}>
        Enregistrer la note
      </Button>
    </div>
  );
}
