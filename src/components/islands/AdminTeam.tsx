import { useMemo, useState } from 'react';
import { fmtDate, ROLE_LABEL } from '../../lib/format';
import { computeDevStats } from '../../lib/queries';
import type { EarnedBadge, Profile, Task, UserRole } from '../../lib/types';
import { InviteModal } from '../features/LazyModals';
import { useTeamData } from '../features/useTeamData';
import { Avatar } from '../ui/Avatar';
import { EmptyState } from '../ui/EmptyState';
import { Icon } from '../ui/Icon';
import { ProgressBar } from '../ui/ProgressBar';

interface Props {
  tasks: Task[];
  people: Profile[];
  earned: EarnedBadge[];
  viewerRole: UserRole;
}

function StatusChip({ status }: { status: Profile['status'] }) {
  if (status === 'active') return null;
  const cls = status === 'invited' ? 'bg-warning-container text-on-warning-container' : 'bg-surface-container-high text-on-surface-variant';
  return <span className={`rounded-full px-gutter-sm py-0.5 font-body text-label-sm ${cls}`}>{status === 'invited' ? 'Invite pending' : 'Deactivated'}</span>;
}

export default function AdminTeam(props: Props) {
  const team = useTeamData({ tasks: props.tasks, people: props.people, earned: props.earned }, 'admin-team');
  const [inviting, setInviting] = useState(false);
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();
  const match = (p: Profile) => !q || p.full_name.toLowerCase().includes(q) || p.email.toLowerCase().includes(q) || (p.job_title ?? '').toLowerCase().includes(q);

  const devStats = useMemo(
    () =>
      team.people
        .filter((p) => p.role === 'dev')
        .map((p) => computeDevStats(p, team.tasks, team.earned))
        .sort((a, b) => (a.profile.status === 'deactivated' ? 1 : 0) - (b.profile.status === 'deactivated' ? 1 : 0) || a.profile.full_name.localeCompare(b.profile.full_name)),
    [team.people, team.tasks, team.earned],
  );
  const admins = team.people
    .filter((p) => p.role === 'admin' || p.role === 'super_admin')
    .sort((a, b) => (a.role === b.role ? a.full_name.localeCompare(b.full_name) : a.role === 'super_admin' ? -1 : 1));
  const activeDevs = devStats.filter((s) => s.profile.status === 'active').length;

  return (
    <>
      <div className="flex flex-col gap-gutter-md sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-headline text-headline-md text-on-surface">Engineering Team Directory</h2>
          <p className="font-mono text-mono-md text-on-surface-variant">
            {activeDevs} active developer{activeDevs === 1 ? '' : 's'} · {admins.length} admin{admins.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="flex gap-gutter-sm">
          <div className="relative flex-1 sm:w-64 sm:flex-none">
            <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search people…" className="field pl-9" aria-label="Search people" />
          </div>
          <button type="button" onClick={() => setInviting(true)} className="btn btn-primary shrink-0">
            <Icon name="person_add" /> Invite
          </button>
        </div>
      </div>

      {devStats.length === 0 ? (
        <div className="card">
          <EmptyState icon="group_add" title="No developers yet">
            Invite teammates by email. They set their own password and appear here immediately.
          </EmptyState>
        </div>
      ) : (
        <section className="grid grid-cols-1 gap-gutter-lg md:grid-cols-2 xl:grid-cols-3">
          {devStats
            .filter((s) => match(s.profile))
            .map((s) => (
              <a
                key={s.profile.id}
                href={`/admin/team/${s.profile.id}`}
                className={`card flex flex-col gap-gutter-md p-gutter-lg transition-all hover:-translate-y-0.5 hover:border-primary hover:shadow-md ${s.profile.status === 'deactivated' ? 'opacity-60' : ''}`}
              >
                <div className="flex items-start justify-between gap-gutter-sm">
                  <div className="flex min-w-0 items-center gap-gutter-md">
                    <Avatar name={s.profile.full_name} src={s.profile.avatar_url} size="lg" />
                    <div className="min-w-0">
                      <h3 className="truncate font-body text-title-lg text-on-surface">{s.profile.full_name}</h3>
                      <p className="truncate font-body text-body-md text-on-surface-variant">{s.profile.job_title || 'Developer'}</p>
                    </div>
                  </div>
                  <StatusChip status={s.profile.status} />
                </div>
                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex items-center justify-between font-mono text-mono-sm tabular-nums">
                    <span className="text-on-surface">{s.completionPct}%</span>
                    <span className="text-on-surface-variant">
                      {s.approved} / {s.total} tasks
                    </span>
                  </div>
                  <ProgressBar value={s.completionPct} label={`${s.profile.full_name} completion`} />
                </div>
                <div className="flex items-center justify-between font-body text-label-md text-on-surface-variant">
                  <span className="inline-flex items-center gap-gutter-xs">
                    <Icon name="military_tech" size={16} /> {s.badgeCount} badge{s.badgeCount === 1 ? '' : 's'}
                  </span>
                  <span className="inline-flex items-center gap-gutter-xs">
                    {s.inReview > 0 && <span className="text-warning">{s.inReview} in review</span>}
                    {s.blocked > 0 && <span className="text-error">{s.blocked} blocked</span>}
                    {!s.inReview && !s.blocked && <span>{s.total - s.approved} open</span>}
                  </span>
                </div>
              </a>
            ))}
        </section>
      )}

      {admins.length > 0 && (
        <section className="flex flex-col gap-gutter-md">
          <h2 className="font-headline text-headline-md text-on-surface">Admins &amp; Super Admins</h2>
          <ul className="card divide-y divide-outline-variant">
            {admins.filter(match).map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-gutter-md p-gutter-lg">
                <span className="flex min-w-0 items-center gap-gutter-md">
                  <Avatar name={a.full_name} src={a.avatar_url} tone="neutral" />
                  <span className="min-w-0">
                    <span className="block truncate font-body text-title-md text-on-surface">{a.full_name}</span>
                    <span className="block truncate font-mono text-mono-sm text-on-surface-variant">{a.email}</span>
                  </span>
                </span>
                <span className="flex shrink-0 items-center gap-gutter-sm">
                  <StatusChip status={a.status} />
                  <span
                    className={`rounded-full px-gutter-sm py-0.5 font-body text-label-sm ${a.role === 'super_admin' ? 'bg-inverse-surface text-inverse-on-surface' : 'bg-surface-container-high text-on-surface-variant'}`}
                  >
                    {ROLE_LABEL[a.role]}
                  </span>
                  {a.job_title && <span className="hidden font-body text-label-md text-on-surface-variant lg:inline">{a.job_title}</span>}
                  <span className="hidden font-mono text-mono-sm text-on-surface-variant md:inline">since {fmtDate(a.created_at, true)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <InviteModal open={inviting} onClose={() => setInviting(false)} onInvited={() => void team.refresh()} allowSuperAdmin={props.viewerRole === 'super_admin'} />
    </>
  );
}
