import { useCallback, useEffect, useMemo, useState } from 'react';
import { fmtDate, fmtDateTime, pct, relativeTime } from '../../lib/format';
import { avgReviewHours, computeDevStats, fetchLatestSubmissions, toPersonLite } from '../../lib/queries';
import { getBrowserSupabase } from '../../lib/supabase/browser';
import type { EarnedBadge, Profile, Task, TaskUpdate } from '../../lib/types';
import { AttachmentList } from '../features/Attachments';
import { CreateTaskModal, ReviewModal } from '../features/LazyModals';
import { useTeamData } from '../features/useTeamData';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { Icon } from '../ui/Icon';
import { CountPill, PriorityTag, StatusPill } from '../ui/Pills';
import { ProgressBar } from '../ui/ProgressBar';

interface Props {
  tasks: Task[];
  people: Profile[];
  earned: EarnedBadge[];
  submissions: Record<string, TaskUpdate>;
}

export default function AdminDashboard(props: Props) {
  const [submissions, setSubmissions] = useState(props.submissions);
  const team = useTeamData({ tasks: props.tasks, people: props.people, earned: props.earned }, 'admin-dashboard');
  const [creating, setCreating] = useState(false);
  const [review, setReview] = useState<{ task: Task; mode: 'approve' | 'request_changes' } | null>(null);

  const queue = useMemo(
    () => team.tasks.filter((t) => t.status === 'in_review').sort((a, b) => (a.completed_at ?? '').localeCompare(b.completed_at ?? '')),
    [team.tasks],
  );
  const queueKey = queue.map((t) => t.id).join(',');

  const loadSubmissions = useCallback(async (ids: string[]) => {
    setSubmissions(await fetchLatestSubmissions(getBrowserSupabase(), ids));
  }, []);
  useEffect(() => {
    if (queueKey) void loadSubmissions(queueKey.split(','));
  }, [queueKey, loadSubmissions]);

  const devs = team.people.filter((p) => p.role === 'dev' && p.status !== 'deactivated');
  const devLites = devs.filter((d) => d.status === 'active' || d.status === 'invited').map(toPersonLite);
  const blocked = team.tasks.filter((t) => t.status === 'blocked');
  const open = team.tasks.filter((t) => t.status !== 'approved');
  const approved = team.tasks.filter((t) => t.status === 'approved');
  const firstPass = pct(approved.filter((t) => t.revision_count === 0).length, approved.length);
  const turnaround = avgReviewHours(team.tasks);

  const workload = devs
    .map((d) => computeDevStats(d, team.tasks, team.earned))
    .sort((a, b) => b.total - b.approved - (a.total - a.approved));

  const kpis = [
    { label: 'Pending Review', value: queue.length, foot: turnaround === null ? 'No reviews yet' : `Avg ${turnaround.toFixed(1)}h turnaround`, icon: 'rate_review', tone: queue.length ? 'text-warning' : 'text-on-surface' },
    { label: 'Open Tasks', value: open.length, foot: `${pct(approved.length, team.tasks.length)}% of all tasks approved`, icon: 'pending_actions', tone: 'text-on-surface' },
    { label: 'Blocked', value: blocked.length, foot: blocked.length ? 'Needs attention' : 'No blockers', icon: 'block', tone: blocked.length ? 'text-error' : 'text-on-surface' },
    { label: 'First-Pass Approval', value: `${firstPass}%`, foot: `${devs.length} developers`, icon: 'verified', tone: 'text-success' },
  ];

  return (
    <>
      <div className="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
        <p className="font-body text-body-md text-on-surface-variant">Verify submitted proof, unblock your team and assign new work. Everything updates live.</p>
        <button type="button" onClick={() => setCreating(true)} className="btn btn-primary min-h-[40px] shrink-0">
          <Icon name="add_task" /> Assign Task
        </button>
      </div>

      <section className="grid grid-cols-2 gap-gutter-md lg:grid-cols-4 lg:gap-gutter-lg">
        {kpis.map((k) => (
          <article key={k.label} className="card flex flex-col gap-gutter-xs p-gutter-lg">
            <span className="flex items-center justify-between font-body text-label-md text-on-surface-variant">
              {k.label}
              <Icon name={k.icon} size={18} />
            </span>
            <span className={`font-headline text-headline-lg tabular-nums transition-colors ${k.tone}`}>{k.value}</span>
            <span className="font-mono text-mono-sm text-on-surface-variant">{k.foot}</span>
          </article>
        ))}
      </section>

      {blocked.length > 0 && (
        <section className="flex flex-col gap-gutter-sm rounded-md border-l-4 border-tertiary bg-tertiary-container p-gutter-lg text-on-tertiary-container animate-fade-in">
          <h2 className="flex items-center gap-gutter-sm font-body text-title-lg">
            <Icon name="warning" filled /> {blocked.length} blocked task{blocked.length > 1 ? 's' : ''}
          </h2>
          <ul className="flex flex-col gap-gutter-xs">
            {blocked.map((t) => (
              <li key={t.id} className={`flex flex-wrap items-center gap-x-gutter-sm font-body text-body-md ${team.flash.has(t.id) ? 'animate-flash rounded-sm' : ''}`}>
                <a href={`/admin/tasks/${t.id}`} className="font-mono text-mono-md underline">
                  {t.task_key}
                </a>
                <span>{t.title}</span>
                <span className="opacity-80">— {t.assignee?.full_name ?? 'Unassigned'}, {relativeTime(t.updated_at)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="grid grid-cols-1 items-start gap-gutter-xl xl:grid-cols-3">
        <div className="flex flex-col gap-gutter-md xl:col-span-2">
          <div className="flex items-end justify-between gap-gutter-md">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">Pending-Review Queue</h2>
              <p className="font-body text-body-md text-on-surface-variant">Approve, or return with actionable feedback.</p>
            </div>
            <a href="/admin/tasks" className="shrink-0 font-body text-label-md text-primary hover:underline">
              View all {team.tasks.length} tasks →
            </a>
          </div>

          {queue.length === 0 ? (
            <div className="card">
              <EmptyState icon="inbox" title="Review queue is empty">
                Submissions appear here the moment a developer marks a task complete.
              </EmptyState>
            </div>
          ) : (
            <ul className="flex flex-col gap-gutter-md">
              {queue.map((t) => {
                const sub = submissions[t.id];
                return (
                  <li key={t.id} className={`card flex flex-col gap-gutter-md p-gutter-lg animate-fade-in ${team.flash.has(t.id) ? 'animate-flash' : ''}`}>
                    <header className="flex items-start justify-between gap-gutter-md">
                      <div className="flex min-w-0 items-start gap-gutter-md">
                        <Avatar name={t.assignee?.full_name} src={t.assignee?.avatar_url} />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-x-gutter-sm">
                            <span className="font-mono text-mono-sm text-on-surface-variant">{t.task_key}</span>
                            <PriorityTag priority={t.priority} />
                            {t.revision_count > 0 && <span className="font-mono text-mono-sm text-error">Revision {t.revision_count}</span>}
                          </div>
                          <a href={`/admin/tasks/${t.id}`} className="block font-body text-title-lg text-on-surface hover:text-primary hover:underline">
                            {t.title}
                          </a>
                          <p className="font-body text-body-md text-on-surface-variant">
                            Submitted by <strong className="text-on-surface">{t.assignee?.full_name ?? '—'}</strong> · {fmtDateTime(t.completed_at)} · due {fmtDate(t.due_date)}
                          </p>
                        </div>
                      </div>
                      <StatusPill status={t.status} className="hidden sm:inline-flex" />
                    </header>
                    {sub && (
                      <div className="rounded-sm bg-surface-container-low p-gutter-md">
                        <p className="font-body text-label-md text-on-surface-variant">Completion notes</p>
                        <p className="line-clamp-4 whitespace-pre-wrap font-body text-body-md text-on-surface">{sub.content}</p>
                        <AttachmentList items={sub.attachments} />
                      </div>
                    )}
                    <footer className="flex flex-col gap-gutter-sm border-t border-outline-variant pt-gutter-md sm:flex-row sm:justify-end">
                      <a href={`/admin/tasks/${t.id}`} className="btn btn-outline btn-sm min-h-[36px]">
                        Inspect
                      </a>
                      <button type="button" onClick={() => setReview({ task: t, mode: 'request_changes' })} className="btn btn-outline btn-sm min-h-[36px]">
                        <Icon name="undo" size={16} /> Request Changes
                      </button>
                      <button type="button" onClick={() => setReview({ task: t, mode: 'approve' })} className="btn btn-success btn-sm min-h-[36px]">
                        <Icon name="task_alt" size={16} /> Approve
                      </button>
                    </footer>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <aside className="flex flex-col gap-gutter-md">
          <div className="flex items-end justify-between">
            <h2 className="font-headline text-headline-md text-on-surface">Team Workload</h2>
            <a href="/admin/team" className="font-body text-label-md text-primary hover:underline">
              Directory →
            </a>
          </div>
          <div className="card divide-y divide-outline-variant">
            {workload.length === 0 && (
              <EmptyState icon="group_add" title="No developers yet">
                <a href="/admin/team" className="text-primary underline">
                  Invite your first developer
                </a>
              </EmptyState>
            )}
            {workload.map((s) => (
              <a key={s.profile.id} href={`/admin/team/${s.profile.id}`} className="flex flex-col gap-gutter-sm p-gutter-lg transition-colors hover:bg-surface-container-low">
                <div className="flex items-center justify-between gap-gutter-sm">
                  <span className="flex min-w-0 items-center gap-gutter-sm">
                    <Avatar name={s.profile.full_name} src={s.profile.avatar_url} size="sm" />
                    <span className="truncate font-body text-title-md text-on-surface">{s.profile.full_name}</span>
                  </span>
                  <span className="flex shrink-0 gap-gutter-xs">
                    {s.blocked > 0 && <CountPill tone="error">{s.blocked} blocked</CountPill>}
                    {s.inReview > 0 && <CountPill tone="warning">{s.inReview} review</CountPill>}
                    <CountPill>{s.total - s.approved} open</CountPill>
                  </span>
                </div>
                <ProgressBar value={s.completionPct} label={`${s.profile.full_name} completion`} size="sm" />
                <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant">
                  {s.completionPct}% · {s.approved}/{s.total} approved · {s.badgeCount} badge{s.badgeCount === 1 ? '' : 's'}
                </span>
              </a>
            ))}
          </div>
        </aside>
      </section>

      <CreateTaskModal open={creating} onClose={() => setCreating(false)} devs={devLites} onCreated={team.upsertTask} />
      <ReviewModal task={review?.task ?? null} mode={review?.mode ?? 'approve'} devs={devLites} onClose={() => setReview(null)} onDone={team.upsertTask} />
    </>
  );
}
