import { X } from 'lucide-react';
import { cx } from './ui';

/** Récapitulatif ouvert sous une rangée de cases : liste des éléments comptés dans la case choisie. */
export default function TileDetail({ title, detail, onClose, className }) {
  if (!detail) return null;
  const { rows = [], note, empty } = detail;
  return (
    <div className={cx('tile-detail mt-3 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 dark:border-indigo-500/30 dark:bg-indigo-500/5', className)}>
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold">{title}</span>
        <button type="button" onClick={onClose} title="Fermer le détail" className="rounded-md p-1 text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
          <X className="h-4 w-4" />
        </button>
      </div>
      {rows.length ? (
        <ul className="max-h-80 divide-y divide-zinc-200 overflow-y-auto dark:divide-zinc-800">
          {rows.map((r) => (
            <li key={r.key} className="flex items-center gap-3 py-1.5 text-sm">
              <div className="min-w-0 flex-1">
                <div className="truncate">{r.label}</div>
                {r.sub && <div className="truncate text-xs text-zinc-500">{r.sub}</div>}
              </div>
              <span className="shrink-0 font-medium tabular-nums">{r.value}</span>
            </li>
          ))}
        </ul>
      ) : (
        empty && <p className="text-sm text-zinc-500">{empty}</p>
      )}
      {note && <p className="mt-2 text-xs text-zinc-500">{note}</p>}
    </div>
  );
}
