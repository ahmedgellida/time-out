import { useState } from 'react';
import { Mic, Square, Trash2 } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import { Button, Field, Modal, cx, inputCls } from './ui';
import { useDictation } from './QuickAdd';
import { addDays, todayISO } from '../lib/dates';
import { showToast } from './Toast';

const REMIND = [
  { v: '', label: 'Jamais' },
  { v: '1', label: 'Demain' },
  { v: '3', label: 'Dans 3 jours' },
  { v: '7', label: 'Dans 7 jours' },
  { v: '14', label: 'Dans 14 jours' },
  { v: '30', label: 'Dans 1 mois' },
  { v: 'date', label: 'Choisir une date…' },
];

/** Micro dans l'angle d'un champ : touche pour dicter, touche encore pour arrêter. */
function MicButton({ voice, value, label, className }) {
  if (!voice.supported) return null;
  return (
    <button
      type="button"
      onClick={() => (voice.listening ? voice.stop() : voice.start(value))}
      aria-label={voice.listening ? 'Arrêter la dictée' : label}
      aria-pressed={voice.listening}
      title={voice.listening ? 'Arrêter la dictée' : label}
      className={cx(
        'absolute flex h-9 w-9 items-center justify-center rounded-full transition',
        voice.listening ? 'animate-pulse bg-rose-600 text-white' : 'bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300',
        className
      )}
    >
      {voice.listening ? <Square className="h-3.5 w-3.5 fill-current" /> : <Mic className="h-[18px] w-[18px]" />}
    </button>
  );
}

const Optional = () => <span className="float-right font-normal text-zinc-400">Facultatif</span>;

/** Nouvelle idée / modifier une idée : titre, premières notes, rappel et objectif facultatifs. */
export default function IdeaFormModal({ idea, defaults = {}, onClose }) {
  const { state, idx, actions } = useStore();
  const { navigate, route } = useUI();
  const editing = Boolean(idea);
  const [title, setTitle] = useState(idea?.title || defaults.title || '');
  const [firstNote, setFirstNote] = useState('');
  const [goalId, setGoalId] = useState(idea?.goalId || defaults.goalId || '');
  const [remind, setRemind] = useState(idea?.remindOn ? 'date' : '');
  const [remindOn, setRemindOn] = useState(idea?.remindOn || addDays(todayISO(), 7));
  const titleVoice = useDictation((t) => setTitle(t.slice(0, 160)));
  const noteVoice = useDictation(setFirstNote);
  const goals = state.goals.filter((g) => idx.goalStats[g.id]?.health !== 'done' || g.id === goalId);

  const dateOf = () => (remind === '' ? null : remind === 'date' ? remindOn || null : addDays(todayISO(), Number(remind)));
  const submit = (e) => {
    e?.preventDefault();
    if (!title.trim()) return;
    if (editing) {
      actions.updateIdea(idea.id, { title: title.trim(), goalId: goalId || null, remindOn: dateOf() });
      onClose();
      return;
    }
    const id = actions.addIdea({ title, firstNote, goalId, remindOn: dateOf() });
    onClose();
    showToast('Idée enregistrée');
    if (route.view === 'ideas' || route.view === 'idea' || route.view === 'refine') navigate('idea', id);
  };
  const remove = () => {
    if (!window.confirm(`Supprimer l’idée « ${idea.title} » et ses ${(idea.notes || []).length} note(s) ?`)) return;
    const copy = idea;
    actions.deleteIdea(idea.id);
    onClose();
    navigate('ideas');
    showToast('Idée supprimée', () => actions.restoreIdea(copy));
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={editing ? 'Modifier l’idée' : 'Nouvelle idée'}
      footer={
        <>
          {editing && (
            <Button variant="ghost" className="mr-auto text-red-600" onClick={remove}>
              <Trash2 className="h-4 w-4" /> Supprimer
            </Button>
          )}
          <Button onClick={onClose}>Annuler</Button>
          <Button variant="primary" disabled={!title.trim()} onClick={submit}>
            {editing ? 'Enregistrer' : 'Enregistrer l’idée'}
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Mon idée">
          <div className="relative">
            <input
              className={cx(inputCls, titleVoice.supported && '!pr-12')}
              value={title}
              maxLength={160}
              autoFocus={!editing}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={titleVoice.listening ? 'Parle, j’écris…' : 'Ex. : des séances de 10 minutes'}
            />
            <MicButton voice={titleVoice} value={title} label="Dicter l’idée" className="right-1.5 top-1/2 -translate-y-1/2" />
          </div>
        </Field>
        {!editing && (
          <Field label={<>Premières notes <Optional /></>}>
            <div className="relative">
              <textarea
                rows={4}
                className={cx(inputCls, noteVoice.supported && '!pr-12')}
                value={firstNote}
                onChange={(e) => setFirstNote(e.target.value)}
                placeholder={noteVoice.listening ? 'Parle, j’écris…' : 'Ce qui te vient maintenant : pour qui, pourquoi, comment…'}
              />
              <MicButton voice={noteVoice} value={firstNote} label="Dicter les notes" className="bottom-3 right-4" />
            </div>
          </Field>
        )}
        <div className="space-y-3 rounded-xl bg-zinc-50 p-3 dark:bg-zinc-800/50">
          <div className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
            Pour la suite <Optional />
          </div>
          <Field label="Me la rappeler">
            <div className="flex gap-2">
              <select className={inputCls} value={remind} onChange={(e) => setRemind(e.target.value)}>
                {REMIND.map((r) => (
                  <option key={r.v} value={r.v}>
                    {r.label}
                  </option>
                ))}
              </select>
              {remind === 'date' && <input type="date" className={inputCls} value={remindOn} min={todayISO()} onChange={(e) => setRemindOn(e.target.value)} />}
            </div>
          </Field>
          <Field label="Objectif">
            <select className={inputCls} value={goalId} onChange={(e) => setGoalId(e.target.value)}>
              <option value="">Aucun</option>
              {goals.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.title}
                </option>
              ))}
            </select>
          </Field>
          <p className="text-[11px] text-zinc-500">Le jour du rappel, l’idée passe en tête de l’onglet Idées.</p>
        </div>
      </form>
    </Modal>
  );
}
