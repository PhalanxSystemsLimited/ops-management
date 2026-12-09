import { computeMilestone } from '../../lib/queries';
import type { Badge, DevStats } from '../../lib/types';
import { ProgressBar } from '../ui/ProgressBar';

/** Completion % across assigned tasks + progress toward the next badge milestone. */
export function ProgressCard({ stats, badges, title = 'Completion Progress', className = '' }: { stats: DevStats; badges: Badge[]; title?: string; className?: string }) {
  const milestone = computeMilestone(stats.profile.approved_tasks_count, badges);
  return (
    <article className={`card flex h-full flex-col justify-between gap-gutter-lg p-gutter-lg ${className}`}>
      <div className="flex items-start justify-between gap-gutter-md">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">{title}</h2>
          <p className="font-body text-body-md text-on-surface-variant">
            {stats.approved} of {stats.total} assigned tasks approved · {stats.inReview} pending review · {stats.changesRequested} changes requested
          </p>
        </div>
        <span className="font-headline text-headline-lg tabular-nums text-primary">{stats.completionPct}%</span>
      </div>

      <div className="flex flex-col gap-gutter-sm">
        <ProgressBar value={stats.completionPct} label="Task completion" size="lg" />
        <div className="flex items-center justify-between font-mono text-mono-sm tabular-nums text-on-surface-variant">
          <span>{stats.profile.approved_tasks_count} approved all-time</span>
          <span>{stats.total - stats.approved} open</span>
        </div>
      </div>

      <div className="flex flex-col gap-gutter-xs rounded-sm bg-surface-container-low p-gutter-md">
        <div className="flex items-center justify-between gap-gutter-sm font-body text-label-md">
          <span className="text-on-surface">
            {milestone.next ? (
              <>
                Next badge: <strong>{milestone.next.name}</strong>
              </>
            ) : (
              'All milestone badges earned'
            )}
          </span>
          <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
            {milestone.next ? `${milestone.current} / ${milestone.next.threshold}` : `${milestone.current} approved`}
          </span>
        </div>
        <ProgressBar value={milestone.pctToNext} label="Progress to next badge" size="sm" tone="success" />
      </div>
    </article>
  );
}
