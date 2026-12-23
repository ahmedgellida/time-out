import { useEffect, useRef, useState } from 'react';
import { Bell, ChevronDown, ChevronUp } from 'lucide-react';

/**
 * Regroupe les bandeaux d'alerte (sauvegarde, retards, bilan…) : un seul visible à la fois,
 * les autres derrière « N autres alertes ». Les bandeaux restent autonomes (chacun décide s'il s'affiche).
 * Affichés uniquement sur l'écran Aujourd'hui (décision 7), réduits à une ligne
 * (« N alertes · début du premier message ») qu'un toucher déplie.
 */
export default function AlertStack({ children }) {
  const ref = useRef(null);
  const [count, setCount] = useState(0);
  const [first, setFirst] = useState('');
  const [open, setOpen] = useState(false);
  const [mini, setMini] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const update = () => {
      setCount(el.childElementCount);
      setFirst((el.firstElementChild?.textContent || '').replace(/\s+/g, ' ').trim());
    };
    update();
    const mo = new MutationObserver(update);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    return () => mo.disconnect();
  }, []);
  return (
    <div className={count ? (mini ? 'mb-4' : 'mb-6') : ''}>
      {count > 0 && mini && (
        <button
          type="button"
          onClick={() => setMini(false)}
          className="flex w-full items-center gap-2 rounded-lg border border-indigo-100 bg-indigo-50/60 px-3 py-2 text-left text-xs text-indigo-900 dark:border-indigo-500/20 dark:bg-indigo-500/5 dark:text-indigo-200"
        >
          <Bell className="h-3.5 w-3.5 shrink-0" />
          <span className="shrink-0 font-semibold">
            {count} alerte{count > 1 ? 's' : ''}
          </span>
          <span className="min-w-0 flex-1 truncate text-indigo-700/80 dark:text-indigo-300/80">{first}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0" />
        </button>
      )}
      <div ref={ref} className={mini ? 'hidden' : open ? 'alert-stack space-y-3' : 'alert-stack alert-collapsed'}>
        {children}
      </div>
      {!mini && count > 0 && (
        <div className="mt-2 flex items-center gap-4">
          {count > 1 && (
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              className="flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
            >
              {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              {open ? 'Réduire' : `${count - 1} autre${count > 2 ? 's' : ''} alerte${count > 2 ? 's' : ''}`}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setMini(true);
            }}
            className="ml-auto flex items-center gap-1 text-xs font-medium text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          >
            <ChevronUp className="h-3.5 w-3.5" /> Masquer
          </button>
        </div>
      )}
    </div>
  );
}
