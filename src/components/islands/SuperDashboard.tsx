import { useCallback, useMemo, useState } from 'react';
import { api, errorMessage } from '../../lib/client/api';
import { confirmDialog } from '../../lib/client/confirm';
import { useRealtime } from '../../lib/client/realtime';
import { useRevalidateIfCached } from '../../lib/client/useRevalidateIfCached';
import { toast } from '../../lib/client/toast';
import { fmtDateTime, isOverdue, pct, relativeTime, ROLE_LABEL, STATUS_META } from '../../lib/format';
import { avgReviewHours, computeDevStats, fetchAuditLog, fetchEarnedBadges, fetchPeople, fetchReviewActivity, fetchTasks, type ReviewActivity } from '../../lib/queries';
import { getBrowserSupabase } from '../../lib/supabase/browser';
import type { AuditRow, EarnedBadge, Profile, Task, TaskStatus, UserRole } from '../../lib/types';
import { Avatar } from '../ui/Avatar';
import { Spinner } from '../ui/Field';
import { Icon } from '../ui/Icon';
import { ProgressBar } from '../ui/ProgressBar';

interface Props {
  viewer: Profile;
  people: Profile[];
  tasks: Task[];
  earned: EarnedBadge[];
  audit: AuditRow[];
  reviews: ReviewActivity[];
}

const EVENT_LABEL: Record<string, { text: string; icon: string }> = {
  EVENT_TASK_CREATE: { text: 'created task', icon: 'add_task' },
  EVENT_TASK_REASSIGN: { text: 'reassigned', icon: 'swap_horiz' },
  EVENT_TASK_DELETE: { text: 'deleted task', icon: 'delete' },
  EVENT_PROOF_SUBMIT: { text: 'submitted proof for', icon: 'upload_file' },
  EVENT_REVIEW_APPROVE: { text: 'approved', icon: 'task_alt' },
  EVENT_REVIEW_RETURN: { text: 'requested changes on', icon: 'undo' },
  EVENT_TASK_BLOCKED: { text: 'flagged blocker on', icon: 'block' },
  EVENT_STATUS_CHANGE: { text: 'changed status of', icon: 'sync_alt' },
  EVENT_TASK_NOTE: { text: 'posted an update on', icon: 'chat_bubble' },
  EVENT_BADGE_AWARD: { text: 'badge awarded', icon: 'military_tech' },
  EVENT_AUTH_ACTIVATE: { text: 'completed invite activation', icon: 'how_to_reg' },
  EVENT_USER_INVITE: { text: 'invited', icon: 'forward_to_inbox' },
  EVENT_USER_REINVITE: { text: 're-invited', icon: 'forward_to_inbox' },
  EVENT_USER_DEACTIVATE: { text: 'account deactivated', icon: 'person_off' },
  EVENT_USER_DELETE: { text: 'deleted account', icon: 'person_remove' },
  EVENT_USER_STATUS: { text: 'account status changed', icon: 'manage_accounts' },
  EVENT_ROLE_CHANGE: { text: 'role changed', icon: 'admin_panel_settings' },
  EVENT_SUPER_USER_EDIT: { text: 'edited account', icon: 'admin_panel_settings' },
};

const STATUS_BAR: TaskStatus[] = ['approved', 'in_review', 'in_progress', 'todo', 'changes_requested', 'blocked'];

export default function SuperDashboard(props: Props) {
  const [people, setPeople] = useState(props.people);
  const [tasks, setTasks] = useState(props.tasks);
  const [earned, setEarned] = useState(props.earned);
  const [audit, setAudit] = useState(props.audit);
  const [reviews, setReviews] = useState(props.reviews);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');

  /**
   * Reload data. With `changed`, only the data sets those tables feed are fetched
   * (the audit trail always, since every change writes to it); without, everything.
   */
  const refresh = useCallback(async (changed?: Set<string>) => {
    const supabase = getBrowserSupabase();
    const all = !changed;
    const reviewChanged = all || changed.has('task_updates:review');
    await Promise.all([
      (all || changed.has('profiles')) && fetchPeople(supabase).then(setPeople),
      (all || changed.has('tasks') || changed.has('profiles')) && fetchTasks(supabase).then(setTasks),
      (all || changed.has('user_badges') || changed.has('profiles')) && fetchEarnedBadges(supabase).then(setEarned),
      reviewChanged && fetchReviewActivity(supabase).then(setReviews),
      fetchAuditLog(supabase).then(setAudit),
    ]);
  }, []);

  useRevalidateIfCached(() => refresh());

  useRealtime(
    'super-oversight',
    [{ table: 'tasks' }, { table: 'profiles' }, { table: 'user_badges', event: 'INSERT' }, { table: 'task_updates', event: 'INSERT' }],
    (payloads) => {
      const changed = new Set<string>();
      for (const p of payloads) {
        if (p.table !== 'task_updates') changed.add(p.table);
        else {
          // Only review decisions feed the reviewer stats; comments only touch the audit trail.
          const type = (p.new as { update_type?: string } | null)?.update_type;
          if (type === 'approval' || type === 'revision_request') changed.add('task_updates:review');
        }
      }
      void refresh(changed);
    },
    400,
  );

  const byId = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const admins = people.filter((p) => p.role === 'admin');
  const devs = people.filter((p) => p.role === 'dev');
  const supers = people.filter((p) => p.role === 'super_admin');
  const approved = tasks.filter((t) => t.status === 'approved').length;
  const turnaround = avgReviewHours(tasks);
  const reviewsBy = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of reviews) if (r.author_id) m.set(r.author_id, (m.get(r.author_id) ?? 0) + 1);
    return m;
  }, [reviews]);
  const blocked = tasks.filter((t) => t.status === 'blocked').length;
  const ROLE_RANK: Record<UserRole, number> = { super_admin: 0, admin: 1, dev: 2 };

  const statusCounts = STATUS_BAR.map((s) => ({ s, n: tasks.filter((t) => t.status === s).length }));

  const rows = people
    .filter((p) => roleFilter === 'all' || p.role === roleFilter)
    .sort((a, b) => ROLE_RANK[a.role] - ROLE_RANK[b.role] || a.full_name.localeCompare(b.full_name));

  const changeRole = async (user: Profile, role: UserRole) => {
    if (role === user.role) return;
    if (
      role === 'super_admin' &&
      !(await confirmDialog({
        title: `Make ${user.full_name} a Super Admin?`,
        message: 'They will get full control of the workspace, including over other super admins.',
        confirmLabel: 'Make Super Admin',
        tone: 'warning',
        icon: 'admin_panel_settings',
      }))
    )
      return;
    if (
      user.role === 'super_admin' &&
      !(await confirmDialog({
        title: `Demote ${user.full_name}?`,
        message: `They will change from Super Admin to ${ROLE_LABEL[role]} and lose super admin controls.`,
        confirmLabel: `Demote to ${ROLE_LABEL[role]}`,
        tone: 'warning',
        icon: 'admin_panel_settings',
      }))
    )
      return;
    void patchUser(user, { role }, `${user.full_name} is now ${ROLE_LABEL[role]}`);
  };

  const deactivateUser = async (user: Profile) => {
    const ok = await confirmDialog({
      title: `Deactivate ${user.full_name}?`,
      points: ['They are signed out everywhere straight away.', 'They cannot sign in until a super admin reactivates them.'],
      confirmLabel: 'Deactivate',
      tone: 'danger',
      icon: 'person_off',
    });
    if (ok) void patchUser(user, { status: 'deactivated' }, `${user.full_name} deactivated`);
  };

  const patchUser = async (user: Profile, body: Record<string, unknown>, message: string) => {
    setBusyId(user.id);
    try {
      await api(`/api/super/users/${user.id}`, { method: 'PATCH', body });
      toast(message);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const deleteUser = async (user: Profile) => {
    const openTasks = tasks.filter((t) => t.assigned_to === user.id && t.status !== 'approved').length;
    const ok = await confirmDialog({
      title: `Delete ${user.full_name}?`,
      message: `${user.email} will be permanently removed. This cannot be undone.`,
      points: [
        'They are signed out and can no longer sign in or reset their password.',
        'They are removed from every list. Their past comments stay, without a name.',
        ...(openTasks ? [`Their ${openTasks} open task${openTasks === 1 ? '' : 's'} will become unassigned.`] : []),
        'You can invite the same email again later as a fresh account.',
      ],
      confirmLabel: 'Delete permanently',
      tone: 'danger',
      icon: 'person_remove',
    });
    if (!ok) return;

    setBusyId(user.id);
    try {
      const res = await api<{ unassignedTasks: number }>(`/api/super/users/${user.id}`, { method: 'DELETE' });
      toast(res.unassignedTasks ? `${user.full_name} deleted · ${res.unassignedTasks} task(s) unassigned` : `${user.full_name} deleted`);
      await refresh();
    } catch (err) {
      toast(errorMessage(err), 'error');
      await refresh();
    } finally {
      setBusyId(null);
    }
  };

  const name = (id: string | null) => {
    if (!id) return 'System';
    if (id === props.viewer.id) return 'You';
    return byId.get(id)?.full_name ?? 'Removed user';
  };

  const kpis = [
    { label: 'Global Completion', value: `${pct(approved, tasks.length)}%`, foot: `${approved} / ${tasks.length} tasks approved`, icon: 'monitoring' },
    { label: 'Accounts', value: people.length, foot: `${supers.length} super · ${admins.length} admin · ${devs.length} dev`, icon: 'groups' },
    { label: 'Avg Review SLA', value: turnaround === null ? '—' : `${turnaround.toFixed(1)}h`, foot: 'Submission → approval', icon: 'timer' },
    { label: 'Blocked Tasks', value: blocked, foot: blocked ? 'Needs attention' : 'No blockers', icon: 'block' },
  ];

  return (
    <>
      <section className="grid grid-cols-2 gap-gutter-md lg:grid-cols-4 lg:gap-gutter-lg">
        {kpis.map((k) => (
          <article key={k.label} className="card flex flex-col gap-gutter-xs p-gutter-lg">
            <span className="flex items-center justify-between font-body text-label-md text-on-surface-variant">
              {k.label}
              <Icon name={k.icon} size={18} />
            </span>
            <span className="font-headline text-headline-lg tabular-nums text-on-surface">{k.value}</span>
            <span className="font-mono text-mono-sm text-on-surface-variant">{k.foot}</span>
          </article>
        ))}
      </section>

      <section className="card flex flex-col gap-gutter-md p-gutter-lg">
        <div className="flex items-center justify-between">
          <h2 className="font-body text-title-lg text-on-surface">Task Pipeline</h2>
          <a href="/admin/tasks" className="font-body text-label-md text-primary hover:underline">
            Open all tasks →
          </a>
        </div>
        <p className="-mt-gutter-sm font-body text-body-md text-on-surface-variant">Every task by status. Open a card to see its tasks.</p>
        <ul className="grid grid-cols-1 gap-gutter-md sm:grid-cols-2 xl:grid-cols-3">
          {statusCounts.map(({ s, n }) => {
            const inStatus = tasks.filter((t) => t.status === s);
            const urgent = inStatus.filter((t) => t.priority === 'high' || t.priority === 'urgent').length;
            const latest = inStatus.reduce<string | null>((m, t) => (!m || t.updated_at > m ? t.updated_at : m), null);
            const attention = n > 0 && (s === 'blocked' || s === 'in_review');
            const rows: { label: string; value: string | number; tone?: string }[] = [
              { label: 'Share of all tasks', value: `${pct(n, tasks.length)}%` },
              { label: 'High / urgent', value: urgent },
              s === 'approved'
                ? { label: 'Approved first try', value: inStatus.filter((t) => t.revision_count === 0).length }
                : (() => {
                    const late = inStatus.filter((t) => isOverdue(t.due_date, t.status)).length;
                    return { label: 'Overdue', value: late, tone: late ? 'text-error' : undefined };
                  })(),
              { label: 'Latest change', value: latest ? relativeTime(latest) : '—' },
            ];
            return (
              <li key={s}>
                <a
                  href={`/admin/tasks?status=${s}&view=list`}
                  className={`flex h-full flex-col gap-gutter-sm rounded-lg border bg-surface-container-lowest p-gutter-lg transition-all hover:-translate-y-0.5 hover:shadow-md ${
                    attention ? 'border-on-surface' : 'border-outline-variant hover:border-primary'
                  }`}
                >
                  <span className="flex items-center justify-between gap-gutter-sm">
                    <span className="flex items-center gap-gutter-xs font-body text-label-sm font-semibold uppercase tracking-wide text-on-surface-variant">
                      <span className={`h-2 w-2 rounded-full ${STATUS_META[s].dot}`} />
                      {STATUS_META[s].label}
                    </span>
                    <Icon name="chevron_right" size={18} className="text-on-surface-variant" />
                  </span>
                  <span className="flex items-baseline gap-gutter-sm">
                    <span className="font-headline text-headline-lg tabular-nums text-on-surface">{n}</span>
                    <span className="font-body text-label-md text-on-surface-variant">task{n === 1 ? '' : 's'}</span>
                  </span>
                  <dl className="flex flex-col gap-0.5">
                    {rows.map((r) => (
                      <div key={r.label} className="flex items-center justify-between gap-gutter-sm font-body text-label-md">
                        <dt className="text-on-surface-variant">{r.label}</dt>
                        <dd className={`tabular-nums ${r.tone ?? 'text-on-surface'}`}>{r.value}</dd>
                      </div>
                    ))}
                  </dl>
                </a>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="flex flex-col gap-gutter-md">
        <div className="flex flex-col gap-gutter-sm sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-headline text-headline-md text-on-surface">User &amp; Access Matrix</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              Promote or demote anyone, including other super admins. You can't change your own role or access.
            </p>
          </div>
          <select className="field w-auto" value={roleFilter} onChange={(e) => setRoleFilter(e.target.value as typeof roleFilter)} aria-label="Filter by role">
            <option value="all">All roles</option>
            <option value="super_admin">Super Admins</option>
            <option value="admin">Admins</option>
            <option value="dev">Developers</option>
          </select>
        </div>

        <div className="card overflow-x-auto">
          <table className="w-full min-w-[820px] border-collapse text-left">
            <thead className="border-b border-outline-variant bg-surface-container-low">
              <tr>
                <th scope="col" className="th">User</th>
                <th scope="col" className="th">Role</th>
                <th scope="col" className="th">Throughput</th>
                <th scope="col" className="th">Access</th>
                <th scope="col" className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {rows.map((p) => {
                const s = p.role === 'dev' ? computeDevStats(p, tasks, earned) : null;
                const busy = busyId === p.id;
                const isSelf = p.id === props.viewer.id;
                return (
                  <tr key={p.id} className={`hover:bg-surface-container-low/60 ${p.status === 'deactivated' ? 'opacity-60' : ''}`}>
                    <td className="td">
                      <span className="flex items-center gap-gutter-md">
                        <Avatar name={p.full_name} src={p.avatar_url} size="sm" tone={p.role === 'admin' ? 'neutral' : 'primary'} />
                        <span className="min-w-0">
                          <span className="block font-body text-title-md text-on-surface">
                            {p.full_name}
                            {isSelf && <span className="font-body text-label-sm text-on-surface-variant"> (you)</span>}
                          </span>
                          <span className="block font-mono text-mono-sm text-on-surface-variant">{p.job_title || p.email}</span>
                        </span>
                      </span>
                    </td>
                    <td className="td">
                      {isSelf ? (
                        <span className="rounded-full bg-inverse-surface px-gutter-sm py-0.5 font-body text-label-sm text-inverse-on-surface">{ROLE_LABEL[p.role]}</span>
                      ) : (
                        <select
                          className="field w-auto py-gutter-xs text-label-md"
                          value={p.role}
                          disabled={busy}
                          aria-label={`Role for ${p.full_name}`}
                          onChange={(e) => void changeRole(p, e.target.value as UserRole)}
                        >
                          <option value="dev">Developer</option>
                          <option value="admin">Admin</option>
                          <option value="super_admin">Super Admin</option>
                        </select>
                      )}
                    </td>
                    <td className="td min-w-[200px]">
                      {s ? (
                        <span className="flex flex-col gap-gutter-xs">
                          <span className="font-mono text-mono-sm tabular-nums text-on-surface">
                            {s.completionPct}% ({s.approved}/{s.total}) · {s.badgeCount} badge{s.badgeCount === 1 ? '' : 's'}
                          </span>
                          <ProgressBar value={s.completionPct} label={`${p.full_name} completion`} size="sm" />
                        </span>
                      ) : (
                        <span className="font-mono text-mono-sm tabular-nums text-on-surface">{reviewsBy.get(p.id) ?? 0} review decisions</span>
                      )}
                    </td>
                    <td className="td">
                      <span
                        className={`rounded-full px-gutter-sm py-0.5 font-body text-label-sm ${
                          p.status === 'active' ? 'bg-success-container text-on-success-container' : p.status === 'invited' ? 'bg-warning-container text-on-warning-container' : 'bg-surface-container-high text-on-surface-variant'
                        }`}
                      >
                        {p.status}
                      </span>
                    </td>
                    <td className="td text-right">
                      <span className="inline-flex items-center gap-gutter-sm">
                        {busy && <Spinner className="text-primary" />}
                        {p.role === 'dev' && (
                          <a href={`/admin/team/${p.id}`} className="btn btn-outline btn-sm">
                            Inspect
                          </a>
                        )}
                        {isSelf ? null : p.status === 'deactivated' ? (
                          <button type="button" disabled={busy} onClick={() => void patchUser(p, { status: 'active' }, `${p.full_name} reactivated`)} className="btn btn-outline btn-sm">
                            Reactivate
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void deactivateUser(p)}
                            className="btn btn-danger btn-sm"
                          >
                            Deactivate
                          </button>
                        )}
                        {!isSelf && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void deleteUser(p)}
                            className="btn btn-danger btn-sm"
                            title={`Delete ${p.full_name}`}
                            aria-label={`Delete ${p.full_name}`}
                          >
                            <Icon name="delete" size={18} />
                          </button>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="flex flex-col gap-gutter-md">
        <h2 className="font-headline text-headline-md text-on-surface">Immutable System Audit Trail</h2>
        <ol className="card divide-y divide-outline-variant">
          {audit.length === 0 && <li className="p-gutter-lg font-body text-body-md text-on-surface-variant">No events recorded yet.</li>}
          {audit.map((a) => {
            const meta = EVENT_LABEL[a.event] ?? { text: a.event.toLowerCase(), icon: 'info' };
            const details = (a.details && typeof a.details === 'object' && !Array.isArray(a.details) ? a.details : {}) as Record<string, unknown>;
            const deletedName = a.event === 'EVENT_USER_DELETE' && typeof details.full_name === 'string' ? `${details.full_name} (${String(details.email ?? '')})` : null;
            const key = typeof details.key === 'string' ? details.key : null;
            return (
              <li key={a.id} className="flex flex-col gap-gutter-xs p-gutter-md sm:flex-row sm:items-center sm:gap-gutter-lg">
                <span className="w-28 shrink-0 font-mono text-mono-sm tabular-nums text-on-surface-variant">{fmtDateTime(a.created_at)}</span>
                <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-gutter-xs font-body text-body-md text-on-surface">
                  <Icon name={meta.icon} size={16} className="text-on-surface-variant" />
                  <strong>{name(a.actor_id)}</strong>
                  <span className="text-on-surface-variant">{meta.text}</span>
                  {key && a.task_id ? (
                    <a href={`/admin/tasks/${a.task_id}`} className="font-mono text-mono-md text-primary hover:underline">
                      {key}
                    </a>
                  ) : key ? (
                    <span className="font-mono text-mono-md">{key}</span>
                  ) : null}
                  {a.target_user_id && a.target_user_id !== a.actor_id && <span className="text-on-surface-variant">· {name(a.target_user_id)}</span>}
                  {deletedName && <span className="text-on-surface-variant">· {deletedName}</span>}
                </span>
                <span className="shrink-0 font-mono text-mono-sm text-outline">{a.event}</span>
              </li>
            );
          })}
        </ol>
      </section>
    </>
  );
}
