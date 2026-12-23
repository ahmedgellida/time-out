import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, GripVertical, X } from 'lucide-react';
import { useStore } from '../store/store';
import { orderedStages } from '../lib/stages';
import { showToast } from './Toast';
import { cx } from './ui';

/**
 * « Ordre des paliers » (maquette 06) : les paliers franchis restent en tête ; les suivants se réordonnent
 * par glisser-déposer (poignée) ou en touchant les six points puis « Monter » / « Descendre ».
 * Le premier palier restant devient le palier actuel (aperçu en direct). Rien n'est enregistré avant
 * « Enregistrer l'ordre » : fermer rétablit l'ordre précédent.
 */
export default function StagesOrder({ onClose }) {
  const { state, actions } = useStore();
  const { passed, rest } = orderedStages(state.stages || []);
  const initial = rest.map((s) => s.id);
  const [ids, setIds] = useState(initial);
  const [sel, setSel] = useState(null);
  const [drag, setDrag] = useState(null);
  const rows = useRef({});
  const byId = Object.fromEntries(rest.map((s) => [s.id, s]));
  const changed = ids.join() !== initial.join();
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const move = (id, d) =>
    setIds((list) => {
      const i = list.indexOf(id);
      const j = i + d;
      if (i < 0 || j < 0 || j >= list.length) return list;
      const next = [...list];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });

  // Glisser-déposer au doigt ou à la souris : la ligne prend la place de celle survolée.
  const onDown = (id) => (e) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setDrag(id);
    setSel(id);
  };
  const onMove = (e) => {
    if (!drag) return;
    const y = e.clientY;
    setIds((list) => {
      let target = list.indexOf(drag);
      for (let k = 0; k < list.length; k++) {
        const r = rows.current[list[k]]?.getBoundingClientRect();
        if (r && y >= r.top && y <= r.bottom) target = k;
      }
      const from = list.indexOf(drag);
      if (target === from) return list;
      const next = list.filter((x) => x !== drag);
      next.splice(target, 0, drag);
      return next;
    });
  };
  const onUp = () => setDrag(null);

  const save = () => {
    actions.reorderStages(ids);
    onClose();
    showToast(`Nouveau palier actuel : « ${byId[ids[0]]?.title} »`);
  };
  const status = (i) => (i === 0 ? 'Palier actuel' : i === 1 ? 'Prochain palier' : 'Plus tard');

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <button type="button" aria-label="Fermer sans enregistrer" className="absolute inset-0 bg-zinc-950/40 backdrop-blur-[2px]" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-labelledby="order-title" className="safe-bottom relative max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-t-[28px] bg-white px-6 pb-6 pt-3 shadow-2xl sm:rounded-[28px] dark:bg-zinc-900">
        <div className="mx-auto mb-4 h-1.5 w-12 rounded-full bg-zinc-200 dark:bg-zinc-700 sm:hidden" aria-hidden="true" />
        <div className="flex items-center justify-between">
          <h2 id="order-title" className="text-[26px] font-bold">
            Ordre des paliers
          </h2>
          <button type="button" onClick={onClose} aria-label="Fermer sans enregistrer" className="flex h-11 w-11 items-center justify-center rounded-full bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300">
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-1 text-[15px] text-zinc-500">{sel ? 'Choisis où déplacer ce palier.' : 'Fais glisser un palier ou touche les six points.'}</p>

        <ol className="mt-4" onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          {passed.map((s) => (
            <li key={s.id} className="relative flex items-center gap-4 pb-3">
              <span className="absolute left-[13px] top-8 h-full w-0.5 bg-indigo-600" aria-hidden="true" />
              <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-white">
                <Check className="h-4 w-4" strokeWidth={3} />
              </span>
              <span className="min-w-0 px-4 py-2">
                <span className="block text-[17px] font-bold text-zinc-600 dark:text-zinc-300">{s.title}</span>
                <span className="block text-[15px] text-zinc-500">Franchi</span>
              </span>
            </li>
          ))}
          {ids.map((id, i) => {
            const s = byId[id];
            const current = i === 0;
            const on = sel === id;
            return (
              <li key={id} ref={(el) => (rows.current[id] = el)} className="relative flex items-center gap-4 pb-3">
                {i < ids.length - 1 && <span className="absolute left-[13px] top-8 h-full w-0.5 bg-indigo-100 dark:bg-indigo-500/25" aria-hidden="true" />}
                {current ? (
                  <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-[3px] border-indigo-600 bg-white ring-4 ring-indigo-100 dark:bg-zinc-900 dark:ring-indigo-500/20">
                    <span className="h-2.5 w-2.5 rounded-full bg-indigo-600" />
                  </span>
                ) : (
                  <span className="relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-indigo-200 bg-white text-xs font-bold text-indigo-500 dark:border-indigo-500/40 dark:bg-zinc-900">
                    {passed.length + i + 1}
                  </span>
                )}
                <div
                  className={cx(
                    'flex min-w-0 flex-1 items-center gap-2 rounded-[19px] border-2 px-4 py-2.5 transition-shadow',
                    current ? 'border-transparent bg-indigo-50 dark:bg-indigo-500/10' : 'border-zinc-100 dark:border-zinc-800',
                    on && 'border-indigo-500',
                    drag === id && 'shadow-lg'
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className={cx('block text-[17px] font-bold leading-snug', current && 'text-indigo-600 dark:text-indigo-400')}>{s.title}</span>
                    <span className="block text-[15px] text-zinc-500">{status(i)}</span>
                  </span>
                  <button
                    type="button"
                    onPointerDown={onDown(id)}
                    onClick={() => setSel(on ? null : id)}
                    aria-label={`Déplacer « ${s.title} »`}
                    aria-pressed={on}
                    className="-mr-2 flex h-11 w-9 shrink-0 touch-none cursor-grab items-center justify-center text-indigo-500 active:cursor-grabbing"
                  >
                    <GripVertical className="h-5 w-5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ol>

        {sel ? (
          <div className="mt-3 grid grid-cols-2 gap-3">
            <button
              type="button"
              disabled={ids.indexOf(sel) === 0}
              onClick={() => move(sel, -1)}
              className="flex h-[50px] items-center justify-center gap-2 rounded-[15px] bg-indigo-600 text-base font-bold text-white disabled:opacity-40"
            >
              <ArrowUp className="h-5 w-5" /> Monter
            </button>
            <button
              type="button"
              disabled={ids.indexOf(sel) === ids.length - 1}
              onClick={() => move(sel, 1)}
              className="flex h-[50px] items-center justify-center gap-2 rounded-[15px] bg-indigo-600 text-base font-bold text-white disabled:opacity-40"
            >
              <ArrowDown className="h-5 w-5" /> Descendre
            </button>
            <button type="button" onClick={() => setSel(null)} className="col-span-2 h-11 text-[15px] font-bold text-indigo-600 dark:text-indigo-400">
              Terminé
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!changed}
            onClick={save}
            className={cx('mt-3 h-[50px] w-full rounded-[15px] text-base font-bold', changed ? 'bg-indigo-600 text-white hover:bg-indigo-500' : 'bg-indigo-50 text-zinc-500 dark:bg-indigo-500/10')}
          >
            Enregistrer l’ordre
          </button>
        )}
      </div>
    </div>
  );
}
