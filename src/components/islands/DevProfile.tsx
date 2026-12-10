import { useCallback, useMemo, useState } from 'react';
import { useRealtime } from '../../lib/client/realtime';
import { useRevalidateIfCached } from '../../lib/client/useRevalidateIfCached';
import { fmtDate, fmtDateTime } from '../../lib/format';
import { avgReviewHours, computeDevStats, fetchEarnedBadges, fetchProfile, fetchRevisionHistoryForDev, fetchTasks, sortTasksForWork, toPersonLite } from '../../lib/queries';
import { getBrowserSupabase } from '../../lib/supabase/browser';
import type { Badge, EarnedBadge, PersonLite, Profile, Task, TaskUpdate } from '../../lib/types';
import { BadgeGrid } from '../features/Badges';
import { CreateTaskModal } from '../features/LazyModals';
import { ReinviteButton } from '../features/ReinviteButton';
import { SYSTEM_AUTHOR } from '../features/TaskThread';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { Icon } from '../ui/Icon';
import { CountPill, StatusPill } from '../ui/Pills';
import { ProgressBar } from '../ui/ProgressBar';
import { computeMilestone } from '../../lib/queries';

interface Props {
  dev: Profile;
  tasks: Task[];
  badges: Badge[];
  earned: EarnedBadge[];
  revisions: TaskUpdate[];
  devs: PersonLite[];
}

/** Admin view of one developer: live progress bar, badges, task + revision history. */
export default function DevProfile(props: Props) {
  const [dev, setDev] = useState(props.dev);
  const [tasks, setTasks] = useState(props.tasks);
  const [earned, setEarned] = useState(props.earned);
  const [revisions, setRevisions] = useState(props.revisions);
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(async () => {
    const supabase = getBrowserSupabase();
    const [p, t, e, r] = await Promise.all([
      fetchProfile(supabase, props.dev.id),
      fetchTasks(supabase, { assignedTo: props.dev.id }),
      fetchEarnedBadges(supabase, props.dev.id),
      fetchRevisionHistoryForDev(supabase, props.dev.id),
    ]);
    if (p) setDev(p);
    setTasks(t);
    setEarned(e);
    setRevisions(r);
  }, [props.dev.id]);

  useRevalidateIfCached(() => refresh());

  useRealtime(
    `dev-profile:${props.dev.id}`,
    [
      { table: 'tasks', filter: `assigned_to=eq.${props.dev.id}` },
      { table: 'user_badges', event: 'INSERT', filter: `user_id=eq.${props.dev.id}` },
      { table: 'profiles', event: 'UPDATE', filter: `id=eq.${props.dev.id}` },
    ],
    () => void refresh(),
  );

  const stats = useMemo(() => computeDevStats(dev, tasks, earned), [dev, tasks, earned]);
  const milestone = computeMilestone(dev.approved_tasks_count, props.badges);
  const turnaround = avgReviewHours(tasks);
  const sorted = useMemo(() => sortTasksForWork(tasks), [tasks]);
  const taskKey = new Map(tasks.map((t) => [t.id, t]));

  return (
    <>
      <section className="card grid grid-cols-1 gap-gutter-xl p-gutter-lg md:p-gutter-xl lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <div className="flex items-start gap-gutter-lg">
          <Avatar name={dev.full_name} src={dev.avatar_url} size="xl" />
          <div className="min-w-0">
            <h2 className="font-headline text-headline-lg text-on-surface">{dev.full_name}</h2>
            <p className="font-body text-body-lg text-on-surface-variant">{dev.job_title || 'Developer'}</p>
            <p className="truncate font-mono text-mono-sm text-on-surface-variant">{dev.email}</p>
            <p className="mt-gutter-xs font-mono text-mono-sm uppercase text-on-surface-variant">Member since {fmtDate(dev.created_at, true)}</p>
            <div className="mt-gutter-md flex flex-wrap gap-gutter-sm">
              {dev.status !== 'active' && <CountPill tone={dev.status === 'invited' ? 'warning' : 'neutral'}>{dev.status === 'invited' ? 'Invite pending' : 'Deactivated'}</CountPill>}
              <button type="button" onClick={() => setCreating(true)} disabled={dev.status === 'deactivated'} className="btn btn-primary btn-sm">
                <Icon name="add_task" size={16} /> Assign Task
              </button>
              <ReinviteButton person={dev} onDone={() => void refresh()} />
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-gutter-md">
          <div className="flex items-end justify-between gap-gutter-md">
            <div>
              <p className="font-body text-label-md text-on-surface-variant">Task Completion</p>
              <p className="font-headline text-headline-md tabular-nums text-on-surface">
                {stats.completionPct}% <span className="font-mono text-mono-md text-on-surface-variant">({stats.approved} / {stats.total} tasks)</span>
              </p>
            </div>
            <span className="text-right font-mono text-mono-sm text-on-surface-variant">
              {stats.inReview} pending review · {stats.changesRequested} changes requested
            </span>
          </div>
          <ProgressBar value={stats.completionPct} label="Task completion" size="lg" />
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between font-body text-label-md">
              <span className="text-on-surface">{milestone.next ? `Next badge: ${milestone.next.name}` : 'All milestone badges earned'}</span>
              <span className="font-mono text-mono-sm text-on-surface-variant">{milestone.next ? `${milestone.current} / ${milestone.next.threshold}` : milestone.current}</span>
            </div>
            <ProgressBar value={milestone.pctToNext} label="Progress to next badge" size="sm" tone="success" />
          </div>
          <dl className="grid grid-cols-3 gap-gutter-sm border-t border-outline-variant pt-gutter-md text-center">
            <div>
              <dt className="font-body text-label-sm text-on-surface-variant">Approved all-time</dt>
              <dd className="font-headline text-headline-md tabular-nums">{dev.approved_tasks_count}</dd>
            </div>
            <div>
              <dt className="font-body text-label-sm text-on-surface-variant">First-pass streak</dt>
              <dd className="font-headline text-headline-md tabular-nums">{dev.first_try_streak}</dd>
            </div>
            <div>
              <dt className="font-body text-label-sm text-on-surface-variant">Avg review turnaround</dt>
              <dd className="font-headline text-headline-md tabular-nums">{turnaround === null ? '—' : `${turnaround.toFixed(1)}h`}</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="flex flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-headline-md text-on-surface">Earned Achievement Badges</h2>
          <span className="font-mono text-mono-md text-on-surface-variant">
            {earned.length} / {props.badges.length}
          </span>
        </div>
        <BadgeGrid badges={props.badges} earned={earned} approvedCount={dev.approved_tasks_count} streak={dev.first_try_streak} />
      </section>

      <div className="grid grid-cols-1 items-start gap-gutter-xl xl:grid-cols-3">
        <section className="flex flex-col gap-gutter-md xl:col-span-2">
          <h2 className="font-headline text-headline-md text-on-surface">Assigned Task History</h2>
          {sorted.length === 0 ? (
            <div className="card">
              <EmptyState icon="assignment" title="No tasks assigned yet" />
            </div>
          ) : (
            <div className="card overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-outline-variant bg-surface-container-low">
                  <tr>
                    <th scope="col" className="th">ID</th>
                    <th scope="col" className="th">Task</th>
                    <th scope="col" className="th">Status</th>
                    <th scope="col" className="th hidden sm:table-cell">Updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {sorted.map((t) => (
                    <tr key={t.id} className="hover:bg-surface-container-low/60">
                      <td className="td whitespace-nowrap font-mono text-mono-md text-on-surface-variant">{t.task_key}</td>
                      <td className="td">
                        <a href={`/admin/tasks/${t.id}`} className="font-body text-title-md text-on-surface hover:text-primary hover:underline">
                          {t.title}
                        </a>
                        {t.revision_count > 0 && <span className="block font-mono text-mono-sm text-error">{t.revision_count} revision(s)</span>}
                      </td>
                      <td className="td">
                        <StatusPill status={t.status} />
                      </td>
                      <td className="td hidden whitespace-nowrap font-mono text-mono-sm text-on-surface-variant sm:table-cell">{fmtDateTime(t.updated_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-md text-on-surface">Revision History</h2>
          <div className="card flex flex-col divide-y divide-outline-variant">
            {revisions.length === 0 && <p className="p-gutter-lg font-body text-body-md text-on-surface-variant">No change requests — every submission approved first time.</p>}
            {revisions.map((r) => {
              const t = taskKey.get(r.task_id);
              return (
                <div key={r.id} className="flex flex-col gap-gutter-xs p-gutter-lg">
                  <div className="flex items-center justify-between gap-gutter-sm font-mono text-mono-sm text-on-surface-variant">
                    <a href={`/admin/tasks/${r.task_id}`} className="text-primary hover:underline">
                      {t?.task_key ?? 'Task'}
                    </a>
                    <span>{fmtDateTime(r.created_at)}</span>
                  </div>
                  <p className="line-clamp-3 whitespace-pre-wrap font-body text-body-md text-on-surface">{r.content}</p>
                  <p className="font-body text-label-sm text-on-surface-variant">— {r.author?.full_name ?? SYSTEM_AUTHOR}</p>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <CreateTaskModal open={creating} onClose={() => setCreating(false)} devs={props.devs.length ? props.devs : [toPersonLite(dev)]} defaultAssignee={dev.id} onCreated={() => void refresh()} />
    </>
  );
}
