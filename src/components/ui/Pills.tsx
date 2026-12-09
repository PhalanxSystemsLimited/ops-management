import type { ReactNode } from 'react';
import { PRIORITY_META, STATUS_META } from '../../lib/format';
import type { TaskPriority, TaskStatus } from '../../lib/types';
import { Icon } from './Icon';

export function StatusPill({ status, className = '' }: { status: TaskStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <span
      className={`inline-flex items-center gap-gutter-xs whitespace-nowrap rounded-full px-gutter-md py-gutter-xs font-body text-label-sm transition-colors duration-300 ${meta.pill} ${className}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

export function PriorityTag({ priority }: { priority: TaskPriority }) {
  const meta = PRIORITY_META[priority];
  return (
    <span className={`inline-flex items-center gap-1 font-mono text-mono-sm uppercase ${meta.className}`}>
      {priority === 'urgent' && <Icon name="priority_high" size={14} />}
      {meta.short} · {meta.label}
    </span>
  );
}

export function CountPill({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'error' | 'warning' | 'primary' }) {
  const tones = {
    neutral: 'bg-surface-container-high text-on-surface-variant',
    error: 'bg-error-container text-on-error-container',
    warning: 'bg-warning-container text-on-warning-container',
    primary: 'bg-primary-container text-on-primary-container',
  };
  return <span className={`rounded-full px-gutter-sm py-0.5 font-mono text-mono-sm tabular-nums ${tones[tone]}`}>{children}</span>;
}
