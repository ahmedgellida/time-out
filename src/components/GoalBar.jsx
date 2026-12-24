import { cx } from './ui';
import { isQuantity } from '../lib/stages';

/**
 * Barre de progression d'un objectif (maquette 06) : continue pour une quantité, segmentée pour des étapes.
 * onDark : sur la carte violette (blanc sur blanc translucide).
 */
export default function GoalBar({ goal, stats, onDark = false, onScene = false, className }) {
  // onScene : sur un paysage (indigo en thème clair, blanc en thème sombre).
  const track = onScene ? 'bg-indigo-600/15 dark:bg-white/30' : onDark ? 'bg-white/30' : 'bg-indigo-100 dark:bg-indigo-500/20';
  const fill = onScene ? 'bg-indigo-600 dark:bg-white' : onDark ? 'bg-white' : 'bg-indigo-600';
  const segments = !isQuantity(goal) && stats?.milestonesTotal > 0 && stats.milestonesTotal <= 12 ? stats.milestonesTotal : 0;
  if (segments)
    return (
      <div className={cx('flex gap-1.5', className)} aria-hidden="true">
        {Array.from({ length: segments }, (_, i) => (
          <span key={i} className={cx('h-2 flex-1 rounded-full', i < stats.milestonesDone ? fill : track)} />
        ))}
      </div>
    );
  return (
    <div className={cx('h-2 overflow-hidden rounded-full', track, className)} aria-hidden="true">
      <div className={cx('h-full rounded-full', fill)} style={{ width: `${Math.min(100, stats?.progress || 0)}%` }} />
    </div>
  );
}
