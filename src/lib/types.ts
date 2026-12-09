import type { Tables, TaskPriority, TaskStatus, UserRole } from './database.types';

export type { TaskPriority, TaskStatus, TaskUpdateType, UserRole, UserStatus } from './database.types';

export type Profile = Tables<'profiles'>;
export type TaskRow = Tables<'tasks'>;
export type TaskUpdateRow = Tables<'task_updates'>;
export type Badge = Tables<'badges'>;
export type UserBadgeRow = Tables<'user_badges'>;
export type NotificationRow = Tables<'notifications'>;
export type AuditRow = Tables<'audit_log'>;

export type PersonLite = Pick<Profile, 'id' | 'full_name' | 'email' | 'job_title' | 'avatar_url' | 'role'>;

export interface Attachment {
  name: string;
  kind: 'link' | 'file';
  /** External URL for links */
  url?: string;
  /** Storage object path inside the `task-attachments` bucket for files */
  path?: string;
}

export type Task = Omit<TaskRow, 'attachments'> & {
  attachments: Attachment[];
  assignee: PersonLite | null;
  creator: PersonLite | null;
};

export type TaskUpdate = Omit<TaskUpdateRow, 'attachments'> & {
  attachments: Attachment[];
  author: PersonLite | null;
};

export type EarnedBadge = UserBadgeRow & { badge: Badge };

export interface DevStats {
  profile: Profile;
  total: number;
  approved: number;
  inReview: number;
  inProgress: number;
  blocked: number;
  changesRequested: number;
  todo: number;
  completionPct: number;
  badgeCount: number;
}

export interface Milestone {
  current: number;
  /** Next approved-count badge, or null when all are earned */
  next: Badge | null;
  previousThreshold: number;
  pctToNext: number;
}

export const ROLE_HOME: Record<UserRole, string> = {
  super_admin: '/super/dashboard',
  admin: '/admin/dashboard',
  dev: '/dev/dashboard',
};

export const STATUS_ORDER: TaskStatus[] = ['changes_requested', 'blocked', 'in_progress', 'todo', 'in_review', 'approved'];
export const PRIORITY_ORDER: TaskPriority[] = ['urgent', 'high', 'medium', 'low'];

export type ChecklistItem = import('./database.types').Database['public']['Tables']['task_checklist_items']['Row'];
export interface ChecklistCount {
  done: number;
  total: number;
}
