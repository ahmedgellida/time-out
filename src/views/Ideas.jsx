import { useMemo, useRef, useState, useEffect } from 'react';
import { ArrowRight, ArrowUpLeft, ChevronLeft, ChevronRight, History, Lightbulb, Plus, Search, SearchX, X } from 'lucide-react';
import { useStore, useUI } from '../store/store';
import HeroCard from '../components/HeroCard';
import { Button, cx } from '../components/ui';
import { clearSearches, highlight, lastNote, recentSearches, rememberSearch, searchIdeas, touchedAt } from '../lib/ideas';
import { todayISO } from '../lib/dates';

/** Texte avec la recherche en violet. */
export function Marked({ text, query }) {
  return highlight(text, query).map((p, i) =>
    p.hit ? (
      <strong key={i} className="font-bold text-indigo-600 dark:text-indigo-400">
        {p.text}
      </strong>
    ) : (
      <span key={i}>{p.text}</span>
    )
  );
}

/** Ligne d'idée : pictogramme rond, titre, sous-titre, chevron. */
function IdeaRow({ idea, sub, query, onOpen }) {
  return (
    <li>
      <button type="button" onClick={onOpen} className="flex w-full items-start gap-4 py-4 text-left">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
          <Lightbulb className="h-6 w-6" />
        </span>
        <span className="min-w-0 flex-1 border-b border-zinc-100 pb-4 dark:border-zinc-800">
          <span className="block text-[17px] font-bold leading-snug text-zinc-900 dark:text-zinc-50">{query ? <Marked text={idea.title} query={query} /> : idea.title}</span>
          {sub && <span className="mt-0.5 line-clamp-3 block text-[15px] text-zinc-500">{query ? <Marked text={sub} query={query} /> : sub}</span>}
        </span>
        <ChevronRight className="mt-3 h-5 w-5 shrink-0 text-indigo-500" />
      </button>
    </li>
  );
}

function SearchPanel({ ideas, onClose, onOpen }) {
  const { openModal } = useUI();
  const [q, setQ] = useState('');
  const [recent, setRecent] = useState(recentSearches);
  const input = useRef(null);
  useEffect(() => input.current?.focus(), []);
  const results = useMemo(() => searchIdeas(ideas, q), [ideas, q]);
  const open = (idea) => {
    rememberSearch(q);
    onOpen(idea);
  };
  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-4 grid grid-cols-[1fr_auto_1fr] items-center">
        <button type="button" onClick={onClose} className="flex items-center gap-1 justify-self-start text-[15px] font-bold text-indigo-600 dark:text-indigo-400">
          <ChevronLeft className="h-5 w-5" /> Retour
        </button>
        <h1 className="text-lg font-bold">Recherche</h1>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          rememberSearch(q);
          setRecent(recentSearches());
          input.current?.blur();
        }}
        className="flex items-center gap-2 rounded-2xl border-2 border-indigo-300 bg-indigo-50/60 px-3.5 py-2.5 focus-within:border-indigo-500 dark:border-indigo-500/40 dark:bg-indigo-500/10"
      >
        <Search className="h-5 w-5 shrink-0 text-indigo-500" />
        <input
          ref={input}
          type="search"
          enterKeyHint="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Rechercher un titre ou une note"
          aria-label="Rechercher un titre ou une note"
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-zinc-400 [&::-webkit-search-cancel-button]:hidden"
        />
        {q && (
          <button type="button" onClick={() => setQ('')} aria-label="Effacer la recherche" className="rounded-full bg-zinc-500 p-0.5 text-white dark:bg-zinc-400">
            <X className="h-4 w-4" />
          </button>
        )}
      </form>

      {!q.trim() ? (
        recent.length > 0 && (
          <section className="mt-6">
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Recherches récentes</h2>
              <button
                type="button"
                onClick={() => {
                  clearSearches();
                  setRecent([]);
                }}
                className="text-[15px] font-bold text-indigo-600 dark:text-indigo-400"
              >
                Effacer
              </button>
            </div>
            <ul className="mt-1">
              {recent.map((r) => (
                <li key={r}>
                  <button type="button" onClick={() => setQ(r)} className="flex w-full items-center gap-4 py-3 text-left">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-indigo-500 dark:bg-indigo-500/15">
                      <History className="h-5 w-5" />
                    </span>
                    <span className="flex-1 border-b border-zinc-100 pb-3 pt-2 text-[17px] dark:border-zinc-800">{r}</span>
                    <ArrowUpLeft className="h-5 w-5 text-indigo-500" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )
      ) : results.length ? (
        <section className="mt-6">
          <h2 className="text-xl font-bold">
            {results.length} idée{results.length > 1 ? 's' : ''} trouvée{results.length > 1 ? 's' : ''}
          </h2>
          <ul className="mt-1">
            {results.map(({ idea, excerpt }) => (
              <IdeaRow key={idea.id} idea={idea} sub={excerpt} query={q} onOpen={() => open(idea)} />
            ))}
          </ul>
        </section>
      ) : (
        <div className="mt-12 flex flex-col items-center text-center">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-indigo-50 text-indigo-500 dark:bg-indigo-500/15">
            <SearchX className="h-8 w-8" />
          </span>
          <p className="mt-4 text-lg font-bold">Aucune idée pour « {q.trim()} »</p>
          <p className="mt-1 text-[15px] text-zinc-500">La recherche porte sur les titres et sur toutes les notes.</p>
          <Button variant="primary" className="mt-5" onClick={() => openModal('idea', { defaults: { title: q.trim() } })}>
            <Plus className="h-4 w-4" /> Noter cette idée
          </Button>
        </div>
      )}
    </div>
  );
}

/** Onglet Idées : idée à reprendre, autres idées, recherche. */
export default function Ideas() {
  const { state, idx } = useStore();
  const { navigate, openModal } = useUI();
  const [searching, setSearching] = useState(false);
  const ideas = state.ideas || [];
  const today = todayISO();

  // À reprendre : une idée dont le rappel est arrivé, sinon la plus récemment travaillée.
  const sorted = useMemo(() => [...ideas].sort((a, b) => touchedAt(b).localeCompare(touchedAt(a))), [ideas]);
  const due = sorted.filter((i) => i.remindOn && i.remindOn <= today).sort((a, b) => a.remindOn.localeCompare(b.remindOn))[0];
  const hero = due || sorted[0];
  const others = sorted.filter((i) => i !== hero);
  const goalTitle = (i) => (i.goalId && idx.goalById[i.goalId]?.title) || '';

  if (searching) return <SearchPanel ideas={ideas} onClose={() => setSearching(false)} onOpen={(i) => navigate('idea', i.id)} />;

  return (
    <div className="mx-auto max-w-xl">
      <div className="mb-5 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[32px] font-bold leading-tight">Idées</h1>
          <p className="text-base text-zinc-500">
            {ideas.length ? `${ideas.length} idée${ideas.length > 1 ? 's' : ''} à explorer` : 'Note une piste dès qu’elle te vient'}
          </p>
        </div>
        {ideas.length > 0 && (
          <button
            type="button"
            onClick={() => setSearching(true)}
            aria-label="Rechercher une idée"
            title="Rechercher"
            className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-100 dark:bg-indigo-500/15 dark:text-indigo-300"
          >
            <Search className="h-6 w-6" />
          </button>
        )}
      </div>

      {!hero ? (
        <div className="rounded-[19px] border border-dashed border-indigo-200 bg-indigo-50/40 px-6 py-10 text-center dark:border-indigo-500/30 dark:bg-indigo-500/5">
          <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white text-indigo-600 shadow-sm dark:bg-zinc-900">
            <Lightbulb className="h-8 w-8" />
          </span>
          <p className="mt-4 text-lg font-bold">Aucune idée pour l’instant</p>
          <p className="mx-auto mt-1 max-w-xs text-[15px] text-zinc-500">Une idée peut mûrir au fil du temps : note-la, puis enrichis-la quand tu veux.</p>
          <Button variant="primary" className="mt-5" onClick={() => openModal('idea')}>
            <Plus className="h-4 w-4" /> Noter une idée
          </Button>
        </div>
      ) : (
        <>
          <HeroCard motif="bulb" eyebrow={[due ? 'Rappel' : 'À reprendre', goalTitle(hero)].filter(Boolean).join(' · ')} title={null}>
            <button type="button" onClick={() => navigate('idea', hero.id)} className="-mt-3 block text-left text-[26px] font-bold leading-tight text-white">
              {hero.title}
            </button>
            <button type="button" onClick={() => navigate('refine', hero.id)} className="mt-3 inline-flex items-center gap-2 font-bold text-white">
              Affiner l’idée <ArrowRight className="h-5 w-5" />
            </button>
          </HeroCard>

          {others.length > 0 && (
            <section className="mt-7">
              <h2 className="text-[22px] font-bold">Autres idées</h2>
              <ul className="mt-1">
                {others.map((i) => (
                  <IdeaRow key={i.id} idea={i} sub={lastNote(i)?.text || (goalTitle(i) ? `Objectif : ${goalTitle(i)}` : 'Pas encore de note')} onOpen={() => navigate('idea', i.id)} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}

/** Bouton « Retour » : revient à l'écran d'origine (historique), sinon à la destination indiquée. */
export function BackButton({ fallback, label = 'Retour', className }) {
  const { navigate } = useUI();
  return (
    <button
      type="button"
      onClick={() => (window.history.length > 1 ? window.history.back() : navigate(fallback))}
      className={cx('flex items-center gap-1 justify-self-start text-[15px] font-bold text-indigo-600 dark:text-indigo-400', className)}
    >
      <ChevronLeft className="h-5 w-5" /> {label}
    </button>
  );
}
