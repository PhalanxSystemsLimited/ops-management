import { useCallback, useMemo, useState } from 'react';
import { useRealtime } from '../../lib/client/realtime';
import { useRevalidateIfCached } from '../../lib/client/useRevalidateIfCached';
import { fmtDate, isOverdue } from '../../lib/format';
import { computeDevStats, fetchEarnedBadges, fetchProfile, fetchTasks, sortTasksForWork } from '../../lib/queries';
import { getBrowserSupabase } from '../../lib/supabase/browser';
import type { Badge, EarnedBadge, Profile, Task, TaskStatus } from '../../lib/types';
import { BadgeGrid } from '../features/Badges';
import { canSubmit, DevStatusSelect, useDevTaskActions } from '../features/DevTaskControls';
import { ProgressCard } from '../features/ProgressCard';
import { EmptyState } from '../ui/EmptyState';
import { Icon } from '../ui/Icon';
import { CountPill, PriorityTag, StatusPill } from '../ui/Pills';

type Filter = 'all' | 'active' | 'changes' | 'review' | 'approved';

const FILTERS: Array<{ key: Filter; label: string; match: (s: TaskStatus) => boolean }> = [
  { key: 'all', label: 'All', match: () => true },
  { key: 'active', label: 'Active', match: (s) => s === 'todo' || s === 'in_progress' || s === 'blocked' },
  { key: 'changes', label: 'Changes Requested', match: (s) => s === 'changes_requested' },
  { key: 'review', label: 'Pending Review', match: (s) => s === 'in_review' },
  { key: 'approved', label: 'Approved', match: (s) => s === 'approved' },
];

interface Props {
  profile: Profile;
  tasks: Task[];
  badges: Badge[];
  earned: EarnedBadge[];
}

export default function DevDashboard(props: Props) {
  const [profile, setProfile] = useState(props.profile);
  const [tasks, setTasks] = useState(props.tasks);
  const [earned, setEarned] = useState(props.earned);
  const [filter, setFilter] = useState<Filter>('all');
  const [flash, setFlash] = useState<Set<string>>(new Set());

  const flashRows = (ids: string[]) => {
    setFlash(new Set(ids));
    setTimeout(() => setFlash(new Set()), 1500);
  };

  const refresh = useCallback(async () => {
    const supabase = getBrowserSupabase();
    const [t, p, e] = await Promise.all([
      fetchTasks(supabase, { assignedTo: props.profile.id }),
      fetchProfile(supabase, props.profile.id),
      fetchEarnedBadges(supabase, props.profile.id),
    ]);
    setTasks(t);
    if (p) setProfile(p);
    setEarned(e);
  }, [props.profile.id]);

  useRevalidateIfCached(() => refresh());

  useRealtime(
    `dev-dashboard:${props.profile.id}`,
    [
      { table: 'tasks', filter: `assigned_to=eq.${props.profile.id}` },
      { table: 'user_badges', event: 'INSERT', filter: `user_id=eq.${props.profile.id}` },
      { table: 'profiles', event: 'UPDATE', filter: `id=eq.${props.profile.id}` },
    ],
    (payloads) => {
      const ids = payloads
        .filter((p) => p.table === 'tasks')
        .map((p) => (p.new as { id?: string }).id)
        .filter((id): id is string => Boolean(id));
      void refresh().then(() => flashRows(ids));
    },
  );

  const upsertTask = (task: Task) => {
    setTasks((prev) => {
      const exists = prev.some((t) => t.id === task.id);
      return exists ? prev.map((t) => (t.id === task.id ? task : t)) : [task, ...prev];
    });
    flashRows([task.id]);
  };
  const { changeStatus, openSubmit, pendingId, modals } = useDevTaskActions(upsertTask);

  const stats = useMemo(() => computeDevStats(profile, tasks, earned), [profile, tasks, earned]);
  const sorted = useMemo(() => sortTasksForWork(tasks), [tasks]);
  const active = FILTERS.find((f) => f.key === filter)!;
  const visible = sorted.filter((t) => active.match(t.status));
  const returned = sorted.filter((t) => t.status === 'changes_requested');
  const blocked = sorted.filter((t) => t.status === 'blocked');
  const earnedCount = earned.length;

  return (
    <>
      <section className="grid grid-cols-1 items-stretch gap-gutter-lg lg:grid-cols-3">
        <ProgressCard stats={stats} badges={props.badges} className="lg:col-span-2" />

        <article className="card flex h-full flex-col justify-between gap-gutter-md p-gutter-lg">
          <header className="flex items-center justify-between">
            <h2 className="font-body text-title-lg text-on-surface">Action Required</h2>
            {returned.length + blocked.length > 0 ? (
              <CountPill tone="error">
                {returned.length} returned{blocked.length ? ` · ${blocked.length} blocked` : ''}
              </CountPill>
            ) : (
              <CountPill>All clear</CountPill>
            )}
          </header>
          {returned[0] ? (
            <>
              <p className="font-body text-body-md text-on-surface-variant">
                <strong className="text-on-surface">{returned[0].task_key}</strong> — {returned[0].title} was returned with change requests.
              </p>
              <a href={`/dev/tasks/${returned[0].id}`} className="inline-flex items-center gap-gutter-xs font-body text-label-md text-primary hover:underline">
                Inspect feedback &amp; resubmit <Icon name="arrow_forward" size={16} />
              </a>
            </>
          ) : blocked[0] ? (
            <>
              <p className="font-body text-body-md text-on-surface-variant">
                <strong className="text-on-surface">{blocked[0].task_key}</strong> is blocked. Admins have been alerted — update the thread when it clears.
              </p>
              <a href={`/dev/tasks/${blocked[0].id}`} className="inline-flex items-center gap-gutter-xs font-body text-label-md text-primary hover:underline">
                Open task <Icon name="arrow_forward" size={16} />
              </a>
            </>
          ) : (
            <p className="font-body text-body-md text-on-surface-variant">Nothing needs your attention right now. Keep shipping!</p>
          )}
          <div className="grid grid-cols-3 gap-gutter-sm border-t border-outline-variant pt-gutter-md text-center">
            <div>
              <p className="font-headline text-headline-md tabular-nums text-on-surface">{stats.inProgress}</p>
              <p className="font-body text-label-sm text-on-surface-variant">In progress</p>
            </div>
            <div>
              <p className="font-headline text-headline-md tabular-nums text-on-surface">{stats.inReview}</p>
              <p className="font-body text-label-sm text-on-surface-variant">In review</p>
            </div>
            <div>
              <p className="font-headline text-headline-md tabular-nums text-on-surface">{profile.first_try_streak}</p>
              <p className="font-body text-label-sm text-on-surface-variant">First-pass streak</p>
            </div>
          </div>
        </article>
      </section>

      <section id="achievements" className="flex scroll-mt-20 flex-col gap-gutter-md">
        <div className="flex items-center justify-between">
          <h2 className="font-headline text-headline-md text-on-surface">Achievement Badges</h2>
          <span className="font-mono text-mono-md tabular-nums text-on-surface-variant">
            {earnedCount} / {props.badges.length} Earned
          </span>
        </div>
        <BadgeGrid badges={props.badges} earned={earned} approvedCount={profile.approved_tasks_count} streak={profile.first_try_streak} />
      </section>

      <section className="flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-gutter-md md:flex-row md:items-center md:justify-between">
          <h2 className="font-headline text-headline-md text-on-surface">Assigned Tasks</h2>
          <div className="-mx-gutter-lg flex gap-gutter-xs overflow-x-auto px-gutter-lg md:mx-0 md:px-0" role="tablist" aria-label="Filter tasks by status">
            {FILTERS.map((f) => {
              const n = sorted.filter((t) => f.match(t.status)).length;
              const on = f.key === filter;
              return (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setFilter(f.key)}
                  className={`shrink-0 rounded-sm px-gutter-md py-gutter-xs font-body text-label-md transition-colors ${
                    on ? 'bg-primary text-on-primary' : 'border border-outline-variant bg-surface-container-lowest text-on-surface-variant hover:bg-surface-container-low'
                  }`}
                >
                  {f.label} ({n})
                </button>
              );
            })}
          </div>
        </div>

        {visible.length === 0 ? (
          <div className="card">
            <EmptyState icon="inbox" title={tasks.length ? 'No tasks in this view' : 'No tasks assigned yet'}>
              {tasks.length ? 'Try another filter.' : 'New assignments appear here instantly.'}
            </EmptyState>
          </div>
        ) : (
          <>
            {/* Desktop table */}
            <div className="card hidden overflow-x-auto md:block">
              <table className="w-full border-collapse text-left">
                <thead className="border-b border-outline-variant bg-surface-container-low">
                  <tr>
                    <th scope="col" className="th">ID</th>
                    <th scope="col" className="th">Task</th>
                    <th scope="col" className="th">Due</th>
                    <th scope="col" className="th">Status</th>
                    <th scope="col" className="th text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant">
                  {visible.map((t) => (
                    <tr key={t.id} className={`transition-colors hover:bg-surface-container-low/60 ${flash.has(t.id) ? 'animate-flash' : ''}`}>
                      <td className="td whitespace-nowrap font-mono text-mono-md tabular-nums text-on-surface-variant">{t.task_key}</td>
                      <td className="td">
                        <a href={`/dev/tasks/${t.id}`} className="block font-body text-title-md text-on-surface hover:text-primary hover:underline">
                          {t.title}
                        </a>
                        <span className="flex flex-wrap items-center gap-x-gutter-sm">
                          <PriorityTag priority={t.priority} />
                          {t.revision_count > 0 && <span className="font-mono text-mono-sm text-error">Revision {t.revision_count}</span>}
                        </span>
                      </td>
                      <td className={`td whitespace-nowrap font-mono text-mono-md tabular-nums ${isOverdue(t.due_date, t.status) ? 'text-error' : 'text-on-surface-variant'}`}>
                        {fmtDate(t.due_date)}
                      </td>
                      <td className="td">
                        <DevStatusSelect task={t} disabled={pendingId === t.id} onChange={(s) => void changeStatus(t, s)} />
                      </td>
                      <td className="td text-right">
                        <div className="inline-flex items-center gap-gutter-sm">
                          {canSubmit(t.status) && (
                            <button type="button" onClick={() => openSubmit(t)} className={`btn btn-sm ${t.status === 'changes_requested' ? 'btn-primary' : 'btn-outline'}`}>
                              {t.status === 'changes_requested' ? 'Resubmit' : 'Mark Complete'}
                            </button>
                          )}
                          <a href={`/dev/tasks/${t.id}`} className="btn btn-outline btn-sm">
                            {t.status === 'in_review' ? 'View Submission' : 'Details'}
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <ul className="flex flex-col gap-gutter-md md:hidden">
              {visible.map((t) => (
                <li key={t.id} className={`card flex flex-col gap-gutter-md p-gutter-lg ${flash.has(t.id) ? 'animate-flash' : ''}`}>
                  <div className="flex items-start justify-between gap-gutter-sm">
                    <span className="font-mono text-mono-sm text-on-surface-variant">{t.task_key}</span>
                    <StatusPill status={t.status} />
                  </div>
                  <a href={`/dev/tasks/${t.id}`} className="font-body text-title-md text-on-surface">
                    {t.title}
                  </a>
                  <div className="flex items-center justify-between font-mono text-mono-sm">
                    <PriorityTag priority={t.priority} />
                    <span className={isOverdue(t.due_date, t.status) ? 'text-error' : 'text-on-surface-variant'}>Due {fmtDate(t.due_date)}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-gutter-sm">
                    {t.status !== 'in_review' && t.status !== 'approved' && (
                      <DevStatusSelect task={t} disabled={pendingId === t.id} onChange={(s) => void changeStatus(t, s)} />
                    )}
                    {canSubmit(t.status) && (
                      <button type="button" onClick={() => openSubmit(t)} className="btn btn-primary btn-sm min-h-[36px] flex-1">
                        {t.status === 'changes_requested' ? 'Resubmit' : 'Mark Complete'}
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {modals}
    </>
  );
}
