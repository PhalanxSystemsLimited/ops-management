import type { TaskPriority, TaskStatus, UserRole } from './types';

export const STATUS_META: Record<TaskStatus, { label: string; pill: string; dot: string; icon: string }> = {
  todo: {
    label: 'To Do',
    pill: 'bg-surface-container-high text-on-surface-variant',
    dot: 'bg-outline',
    icon: 'radio_button_unchecked',
  },
  in_progress: {
    label: 'In Progress',
    pill: 'bg-primary-container text-on-primary-container',
    dot: 'bg-primary',
    icon: 'pending',
  },
  blocked: {
    label: 'Blocked',
    pill: 'bg-tertiary-container text-on-tertiary-container',
    dot: 'bg-tertiary',
    icon: 'block',
  },
  in_review: {
    label: 'Pending Review',
    pill: 'bg-warning-container text-on-warning-container',
    dot: 'bg-warning',
    icon: 'rate_review',
  },
  changes_requested: {
    label: 'Changes Requested',
    pill: 'bg-error-container text-on-error-container',
    dot: 'bg-error',
    icon: 'undo',
  },
  approved: {
    label: 'Approved',
    pill: 'bg-success-container text-on-success-container',
    dot: 'bg-success',
    icon: 'task_alt',
  },
};

export const PRIORITY_META: Record<TaskPriority, { label: string; short: string; className: string }> = {
  urgent: { label: 'Urgent', short: 'P0', className: 'text-error' },
  high: { label: 'High', short: 'P1', className: 'text-tertiary' },
  medium: { label: 'Medium', short: 'P2', className: 'text-on-surface-variant' },
  low: { label: 'Low', short: 'P3', className: 'text-outline' },
};

export const ROLE_LABEL: Record<UserRole, string> = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  dev: 'Developer',
};

export function initials(name: string | null | undefined, fallback = '?'): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return fallback;
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return (first + last).toUpperCase();
}

const dateFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit' });
const dateYearFmt = new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
const dateTimeFmt = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const timeFmt = new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });

export function fmtDate(value: string | null | undefined, withYear = false): string {
  if (!value) return '—';
  return (withYear ? dateYearFmt : dateFmt).format(new Date(value));
}
export function fmtDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  return dateTimeFmt.format(new Date(value));
}
export function fmtTime(value: string | null | undefined): string {
  if (!value) return '—';
  return timeFmt.format(new Date(value));
}

export function relativeTime(value: string | null | undefined, now = Date.now()): string {
  if (!value) return '—';
  const diff = Math.round((new Date(value).getTime() - now) / 1000);
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (abs < 60) return rtf.format(diff, 'second');
  if (abs < 3600) return rtf.format(Math.round(diff / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diff / 86400), 'day');
  return fmtDate(value, true);
}

export function isOverdue(due: string | null, status: TaskStatus): boolean {
  if (!due || status === 'approved' || status === 'in_review') return false;
  return new Date(due).getTime() < Date.now();
}

/** `<input type="date">` value (local) from an ISO timestamp. */
export function toDateInput(value: string | null | undefined): string {
  if (!value) return '';
  const d = new Date(value);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** End of the chosen local day as ISO, from an `<input type="date">` value. */
export function fromDateInput(value: string): string | null {
  if (!value) return null;
  const [y, m, d] = value.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 23, 59, 0).toISOString();
}

export function hoursBetween(a: string | null, b: string | null): number | null {
  if (!a || !b) return null;
  return (new Date(b).getTime() - new Date(a).getTime()) / 3_600_000;
}

export function pct(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}
