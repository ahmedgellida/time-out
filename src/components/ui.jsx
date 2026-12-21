// Primitives d'interface réutilisables.
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export const cx = (...a) => a.filter(Boolean).join(' ');

const VARIANTS = {
  primary: 'bg-indigo-600 font-bold text-white shadow-sm hover:bg-indigo-700 active:bg-indigo-700 disabled:opacity-50',
  secondary:
    'border border-zinc-200 bg-white text-zinc-700 shadow-sm hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800',
  ghost: 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
  danger: 'bg-red-600 text-white shadow-sm hover:bg-red-500',
  success: 'bg-emerald-600 text-white shadow-sm hover:bg-emerald-500',
};
const SIZES = {
  sm: 'h-7 px-2.5 text-xs gap-1.5',
  md: 'h-9 px-3.5 text-sm gap-2',
  icon: 'h-7 w-7 justify-center',
};

export function Button({ variant = 'secondary', size = 'md', className, type = 'button', ...props }) {
  return (
    <button
      type={type}
      className={cx(
        'inline-flex shrink-0 items-center rounded-lg font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500 disabled:cursor-not-allowed',
        VARIANTS[variant],
        SIZES[size],
        className
      )}
      {...props}
    />
  );
}

/** Liste longue repliée : les `limit` premiers éléments, puis « Voir les N autres ». */
export function ShowMore({ items, limit = 5, render, className }) {
  const [open, setOpen] = useState(false);
  const shown = open ? items : items.slice(0, limit);
  return (
    <div className={className}>
      {shown.map(render)}
      {items.length > limit && (
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="w-full rounded-lg border border-dashed border-zinc-300 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800/60"
        >
          {open ? 'Réduire la liste' : `Voir les ${items.length - limit} autres`}
        </button>
      )}
    </div>
  );
}

export function IconButton({ title, className, active, ...props }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      className={cx(
        'inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors [&>svg]:h-4 [&>svg]:w-4',
        active
          ? 'bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-300'
          : 'text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100',
        className
      )}
      {...props}
    />
  );
}

export function Badge({ className, children, dot }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset',
        className
      )}
    >
      {dot && <span className={cx('h-1.5 w-1.5 rounded-full', dot)} />}
      {children}
    </span>
  );
}

export function ProgressBar({ value, className, barClass = 'bg-indigo-500', size = 'md', marker }) {
  const v = Math.min(100, Math.max(0, value || 0));
  return (
    <div
      className={cx('relative w-full overflow-hidden rounded-full bg-zinc-200/70 dark:bg-zinc-800', size === 'sm' ? 'h-1.5' : 'h-2', className)}
      role="progressbar"
      aria-valuenow={v}
      aria-valuemin={0}
      aria-valuemax={100}
    >
      <div className={cx('h-full rounded-full transition-all duration-500', barClass)} style={{ width: `${v}%` }} />
      {marker != null && (
        <div
          className="absolute top-0 h-full w-0.5 bg-zinc-900/40 dark:bg-white/50"
          style={{ left: `${Math.min(100, Math.max(0, marker))}%` }}
          title={`Progression attendue : ${marker}%`}
        />
      )}
    </div>
  );
}

export function Card({ className, children, ...props }) {
  return (
    <div
      className={cx('rounded-xl border border-zinc-200 bg-white shadow-sm dark:border-zinc-800 dark:bg-zinc-900', className)}
      {...props}
    >
      {children}
    </div>
  );
}

export function SectionTitle({ children, action, icon: Icon }) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
        {Icon && <Icon className="h-4 w-4 text-zinc-400" />}
        {children}
      </h2>
      {action}
    </div>
  );
}

export function Modal({ open, onClose, title, children, footer, width = 'max-w-lg' }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-zinc-950/40 backdrop-blur-[2px]" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={cx(
          // Téléphone : plein écran (boutons du bas toujours visibles) ; plus grand : fenêtre centrée.
          'relative flex h-[100dvh] w-full flex-col bg-white shadow-2xl sm:h-auto sm:max-h-[92vh] sm:rounded-2xl sm:border sm:border-zinc-200 dark:bg-zinc-900 sm:dark:border-zinc-800',
          width
        )}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-zinc-100 px-5 pb-3.5 pt-[max(0.875rem,env(safe-area-inset-top))] sm:pt-3.5 dark:border-zinc-800">
          <h3 className="text-base font-semibold sm:text-sm">{title}</h3>
          <IconButton title="Fermer" onClick={onClose}>
            <X />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">{children}</div>
        {footer && (
          <div className="safe-bottom flex shrink-0 justify-end gap-2 border-t border-zinc-100 px-5 py-3 dark:border-zinc-800">{footer}</div>
        )}
      </div>
    </div>
  );
}

export function Field({ label, hint, children, className }) {
  return (
    <label className={cx('block', className)}>
      <span className="mb-1 block text-xs font-medium text-zinc-600 dark:text-zinc-400">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-zinc-400">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full rounded-lg border border-zinc-200 bg-white px-2.5 py-2 text-base text-zinc-900 sm:py-1.5 sm:text-sm placeholder:text-zinc-400 shadow-sm outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100';

export function EmptyState({ icon: Icon, title, text, action }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-zinc-300 px-6 py-10 text-center dark:border-zinc-700">
      {Icon && <Icon className="mb-3 h-8 w-8 text-zinc-300 dark:text-zinc-600" />}
      <p className="text-sm font-medium">{title}</p>
      {text && <p className="mt-1 max-w-sm text-xs text-zinc-500">{text}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** Saisie d'une durée en heures + minutes, valeur exprimée en minutes. */
export function DurationInput({ value, onChange }) {
  const h = Math.floor((value || 0) / 60);
  const m = (value || 0) % 60;
  const set = (nh, nm) => onChange(Math.max(0, (Number(nh) || 0) * 60 + (Number(nm) || 0)));
  return (
    <div className="flex items-center gap-1.5">
      <input type="number" min="0" className={cx(inputCls, 'w-16')} value={h} onChange={(e) => set(e.target.value, m)} />
      <span className="text-xs text-zinc-500">h</span>
      <input type="number" min="0" max="59" step="5" className={cx(inputCls, 'w-16')} value={m} onChange={(e) => set(h, e.target.value)} />
      <span className="text-xs text-zinc-500">min</span>
    </div>
  );
}
