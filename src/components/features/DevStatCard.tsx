import type { ReactNode } from 'react';
import type { DevStats } from '../../lib/types';
import { Avatar } from '../ui/Avatar';

interface Row {
  label: string;
  value: ReactNode;
  tone?: string;
}

/**
 * One developer at a glance: caption, name, a headline number and a label/value breakdown.
 * The card gets a strong outline when something needs the reviewer (blocked or waiting for review).
 */
export function DevStatCard({ stats: s, href, aside, flash = false, dimmed = false }: { stats: DevStats; href: string; aside?: ReactNode; flash?: boolean; dimmed?: boolean }) {
  const open = s.total - s.approved;
  const needsAttention = s.blocked > 0 || s.inReview > 0;

  const rows: Row[] = [
    { label: 'To do · in progress', value: `${s.todo} · ${s.inProgress}` },
    { label: 'In review', value: s.inReview, tone: s.inReview ? 'text-warning' : undefined },
    { label: 'Changes requested', value: s.changesRequested, tone: s.changesRequested ? 'text-tertiary' : undefined },
    { label: 'Blocked', value: s.blocked, tone: s.blocked ? 'text-error' : undefined },
    { label: 'Approved', value: `${s.approved} / ${s.total} · ${s.completionPct}%` },
    { label: 'Badges', value: s.badgeCount },
  ];

  return (
    <a
      href={href}
      className={`flex flex-col gap-gutter-md rounded-lg border bg-surface-container-lowest p-gutter-lg transition-all hover:-translate-y-0.5 hover:shadow-md ${
        needsAttention ? 'border-on-surface' : 'border-outline-variant hover:border-primary'
      } ${dimmed ? 'opacity-60' : ''} ${flash ? 'animate-flash' : ''}`}
    >
      <div className="flex items-start justify-between gap-gutter-sm">
        <div className="min-w-0">
          <p className="truncate font-body text-label-sm font-semibold uppercase tracking-wide text-on-surface-variant">{s.profile.job_title || 'Developer'}</p>
          <h3 className="truncate font-body text-title-md font-semibold uppercase text-on-surface">{s.profile.full_name}</h3>
        </div>
        <span className="flex shrink-0 items-center gap-gutter-sm">
          {aside}
          <Avatar name={s.profile.full_name} src={s.profile.avatar_url} size="sm" />
        </span>
      </div>

      <p className="flex items-baseline gap-gutter-sm">
        <span className="font-headline text-headline-lg tabular-nums text-on-surface">{open}</span>
        <span className="font-body text-label-md text-on-surface-variant">open task{open === 1 ? '' : 's'}</span>
      </p>

      <dl className="flex flex-col gap-0.5">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-gutter-sm font-body text-label-md">
            <dt className="text-on-surface-variant">{r.label}</dt>
            <dd className={`tabular-nums ${r.tone ?? 'text-on-surface'}`}>{r.value}</dd>
          </div>
        ))}
      </dl>
    </a>
  );
}
