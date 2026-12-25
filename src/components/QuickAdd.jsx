import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Clock, CornerDownLeft, Hourglass, Mic, Square, Zap } from 'lucide-react';
import { useStore } from '../store/store';
import { parseQuickAdd } from '../lib/quickAdd';
import { fmtDate, fmtMinutes, todayISO } from '../lib/dates';
import { haptic } from '../lib/haptic';
import { showToast } from './Toast';
import { cx } from './ui';

const Recognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;

const VOICE_ERRORS = {
  'not-allowed': 'Micro refusé : autorisez le micro pour Out-Time dans les réglages du téléphone ou du navigateur.',
  'service-not-allowed': 'Dictée indisponible ici : utilisez le micro du clavier.',
  'audio-capture': 'Aucun micro trouvé sur cet appareil.',
  network: 'La dictée a besoin d’internet : réessayez une fois connecté, ou utilisez le micro du clavier.',
  'no-speech': 'Rien entendu : touchez le micro et parlez juste après.',
  'language-not-supported': 'Dictée en français indisponible sur ce navigateur : utilisez le micro du clavier.',
};

/** Dictée vocale (fr-FR) : le texte reconnu s'affiche au fil de la parole, sans ajout automatique. */
export function useDictation(onText, onEnd) {
  const [listening, setListening] = useState(false);
  const rec = useRef(null);
  const cb = useRef(onText);
  cb.current = onText;
  const endCb = useRef(onEnd);
  endCb.current = onEnd;
  const finalText = useRef('');
  useEffect(() => () => rec.current?.abort(), []);
  const stop = () => rec.current?.stop();
  const start = (base) => {
    if (!Recognition || rec.current) return;
    const r = new Recognition();
    r.lang = 'fr-FR';
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    const prefix = base.trim() ? `${base.trim()} ` : '';
    finalText.current = '';
    r.onresult = (e) => {
      let said = '';
      for (let i = 0; i < e.results.length; i++) said += e.results[i][0].transcript;
      finalText.current = prefix + said.trim();
      cb.current(finalText.current);
    };
    r.onerror = (e) => {
      if (e.error !== 'aborted') showToast(VOICE_ERRORS[e.error] || 'La dictée s’est arrêtée : réessayez.', null, 6000);
    };
    r.onend = () => {
      rec.current = null;
      setListening(false);
      endCb.current?.(finalText.current); // fin de la dictée : texte final (remplissage automatique)
    };
    rec.current = r;
    try {
      r.start();
      setListening(true);
      haptic(15);
    } catch {
      rec.current = null;
      setListening(false);
    }
  };
  return { supported: Boolean(Recognition), listening, start, stop };
}

/** Saisie rapide : une phrase (« Appeler banque demain 10h 30min »), tapée ou dictée, devient une tâche. */
export default function QuickAdd({ defaultDate = todayISO(), className }) {
  const { actions } = useStore();
  const [text, setText] = useState('');
  const voice = useDictation(setText);
  const r = useMemo(() => parseQuickAdd(text), [text]);
  const date = r.date || defaultDate;
  const submit = (e) => {
    e.preventDefault();
    voice.stop();
    if (!r.title) return;
    const id = actions.addTask({ title: r.title, date, startTime: r.startTime, estimatedMinutes: r.estimatedMinutes || 30 });
    haptic();
    const when = date === todayISO() ? "aujourd'hui" : fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' });
    showToast(`« ${r.title} » ajoutée (${when}${r.startTime ? ` ${r.startTime}` : ''})`, () => actions.deleteTask(id));
    setText('');
  };
  const chip = 'inline-flex items-center gap-1 rounded-md bg-indigo-50 px-1.5 py-0.5 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300';
  return (
    <form onSubmit={submit} className={cx('rounded-xl border border-zinc-200 bg-white p-2 shadow-sm dark:border-zinc-800 dark:bg-zinc-900', className)}>
      <div className="flex items-center gap-2">
        <Zap className="ml-1 h-4 w-4 shrink-0 text-indigo-500" />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          enterKeyHint="done"
          aria-label="Saisie rapide d'une tâche"
          placeholder={voice.listening ? 'Parlez… ex. « Appeler la banque demain à 10 heures »' : 'Ex. : Appeler la banque demain 10h 30min'}
          className="min-w-0 flex-1 bg-transparent py-1.5 text-sm outline-none placeholder:text-zinc-400"
        />
        {voice.supported && (
          <button
            type="button"
            onClick={() => (voice.listening ? voice.stop() : voice.start(text))}
            aria-label={voice.listening ? 'Arrêter la dictée' : 'Dicter la tâche'}
            aria-pressed={voice.listening}
            title={voice.listening ? 'Arrêter la dictée' : 'Dicter la tâche'}
            className={cx(
              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
              voice.listening ? 'animate-pulse bg-rose-600 text-white' : 'text-zinc-500 hover:bg-zinc-100 hover:text-indigo-600 dark:hover:bg-zinc-800'
            )}
          >
            {voice.listening ? <Square className="h-3.5 w-3.5 fill-current" /> : <Mic className="h-4 w-4" />}
          </button>
        )}
        {text.trim() && (
          <button type="submit" disabled={!r.title} className="flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white disabled:opacity-40">
            Ajouter <CornerDownLeft className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      {text.trim() && (
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5 px-1 pb-0.5 text-[11px] text-zinc-500">
          <span className="min-w-0 truncate font-medium text-zinc-700 dark:text-zinc-200">{r.title || 'Titre ?'}</span>
          <span className={chip}>
            <CalendarDays className="h-3 w-3" />
            {date === todayISO() ? "Aujourd'hui" : fmtDate(date, { weekday: 'short', day: 'numeric', month: 'short' })}
          </span>
          {r.startTime && (
            <span className={chip}>
              <Clock className="h-3 w-3" />
              {r.startTime}
            </span>
          )}
          <span className={r.estimatedMinutes ? chip : 'inline-flex items-center gap-1'}>
            <Hourglass className="h-3 w-3" />
            {fmtMinutes(r.estimatedMinutes || 30)}
            {!r.estimatedMinutes && ' (par défaut)'}
          </span>
        </div>
      )}
    </form>
  );
}
