import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, Json } from './database.types';
import { pct } from './format';
import type {
  Attachment,
  ChecklistCount,
  ChecklistItem,
  AuditRow,
  Badge,
  DevStats,
  EarnedBadge,
  Milestone,
  NotificationRow,
  PersonLite,
  Profile,
  Task,
  TaskStatus,
  TaskUpdate,
} from './types';

type Client = SupabaseClient<Database>;

const PERSON = 'id, full_name, email, job_title, avatar_url, role';
export const TASK_SELECT = `*, assignee:profiles!tasks_assigned_to_fkey(${PERSON}), creator:profiles!tasks_created_by_fkey(${PERSON})`;
const UPDATE_SELECT = `*, author:profiles!task_updates_author_id_fkey(${PERSON})`;

export function parseAttachments(value: Json | null | undefined): Attachment[] {
  if (!Array.isArray(value)) return [];
  const out: Attachment[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const name = typeof item.name === 'string' ? item.name : null;
    const url = typeof item.url === 'string' ? item.url : undefined;
    const path = typeof item.path === 'string' ? item.path : undefined;
    if (!name || (!url && !path)) continue;
    out.push({ name, url, path, kind: path ? 'file' : 'link' });
  }
  return out;
}

function unwrap<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  if (result.data === null) throw new Error('Not found');
  return result.data;
}

type RawTask = Database['public']['Tables']['tasks']['Row'] & {
  assignee: PersonLite | null;
  creator: PersonLite | null;
};

function toTask(raw: RawTask): Task {
  return { ...raw, attachments: parseAttachments(raw.attachments) };
}

export interface TaskFilter {
  assignedTo?: string;
  statuses?: TaskStatus[];
  limit?: number;
}

export async function fetchTasks(client: Client, filter: TaskFilter = {}): Promise<Task[]> {
  let query = client.from('tasks').select(TASK_SELECT).order('updated_at', { ascending: false });
  if (filter.assignedTo) query = query.eq('assigned_to', filter.assignedTo);
  if (filter.statuses?.length) query = query.in('status', filter.statuses);
  if (filter.limit) query = query.limit(filter.limit);
  const rows = unwrap(await query) as unknown as RawTask[];
  return rows.map(toTask);
}

export async function fetchTask(client: Client, id: string): Promise<Task | null> {
  const { data, error } = await client.from('tasks').select(TASK_SELECT).eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toTask(data as unknown as RawTask) : null;
}

export async function fetchTaskUpdates(client: Client, taskId: string): Promise<TaskUpdate[]> {
  const rows = unwrap(
    await client.from('task_updates').select(UPDATE_SELECT).eq('task_id', taskId).order('created_at', { ascending: true }),
  ) as unknown as Array<Database['public']['Tables']['task_updates']['Row'] & { author: PersonLite | null }>;
  return rows.map((r) => ({ ...r, attachments: parseAttachments(r.attachments) }));
}

export async function fetchRecentUpdates(client: Client, limit = 20): Promise<Array<TaskUpdate & { task: Pick<Task, 'id' | 'task_key' | 'title'> | null }>> {
  const rows = unwrap(
    await client
      .from('task_updates')
      .select(`${UPDATE_SELECT}, task:tasks!task_updates_task_id_fkey(id, task_key, title)`)
      .order('created_at', { ascending: false })
      .limit(limit),
  ) as unknown as Array<
    Database['public']['Tables']['task_updates']['Row'] & {
      author: PersonLite | null;
      task: Pick<Task, 'id' | 'task_key' | 'title'> | null;
    }
  >;
  return rows.map((r) => ({ ...r, attachments: parseAttachments(r.attachments) }));
}

export async function fetchBadges(client: Client): Promise<Badge[]> {
  return unwrap(await client.from('badges').select('*').order('sort_order'));
}

export async function fetchEarnedBadges(client: Client, userId?: string): Promise<EarnedBadge[]> {
  let query = client.from('user_badges').select('*, badge:badges!user_badges_badge_id_fkey(*)').order('awarded_at', { ascending: false });
  if (userId) query = query.eq('user_id', userId);
  return unwrap(await query) as unknown as EarnedBadge[];
}

export async function fetchProfile(client: Client, id: string): Promise<Profile | null> {
  const { data, error } = await client.from('profiles').select('*').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  return data;
}

/** Everyone the caller may see (RLS hides the super admin from admins/devs). */
export async function fetchPeople(client: Client): Promise<Profile[]> {
  return unwrap(await client.from('profiles').select('*').order('full_name'));
}

export async function fetchNotifications(client: Client, userId: string, limit = 30): Promise<NotificationRow[]> {
  return unwrap(
    await client
      .from('notifications')
      .select('*')
      .eq('recipient_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit),
  );
}

export async function fetchAuditLog(client: Client, limit = 60): Promise<AuditRow[]> {
  return unwrap(await client.from('audit_log').select('*').order('created_at', { ascending: false }).limit(limit));
}

// ---------------------------------------------------------------------------
// Derived metrics
// ---------------------------------------------------------------------------

export function computeDevStats(profile: Profile, tasks: Task[], earned: EarnedBadge[]): DevStats {
  const mine = tasks.filter((t) => t.assigned_to === profile.id);
  const count = (s: TaskStatus) => mine.filter((t) => t.status === s).length;
  const approved = count('approved');
  return {
    profile,
    total: mine.length,
    approved,
    inReview: count('in_review'),
    inProgress: count('in_progress'),
    blocked: count('blocked'),
    changesRequested: count('changes_requested'),
    todo: count('todo'),
    completionPct: pct(approved, mine.length),
    badgeCount: earned.filter((e) => e.user_id === profile.id).length,
  };
}

/** Progress toward the next approved-count badge milestone. */
export function computeMilestone(approvedCount: number, badges: Badge[]): Milestone {
  const ladder = badges.filter((b) => b.criteria === 'approved_count').sort((a, b) => a.threshold - b.threshold);
  const next = ladder.find((b) => b.threshold > approvedCount) ?? null;
  const previousThreshold = [...ladder].reverse().find((b) => b.threshold <= approvedCount)?.threshold ?? 0;
  const span = next ? next.threshold - previousThreshold : 1;
  const pctToNext = next ? Math.round(((approvedCount - previousThreshold) / span) * 100) : 100;
  return { current: approvedCount, next, previousThreshold, pctToNext };
}

export function sortTasksForWork(tasks: Task[]): Task[] {
  const rank: Record<TaskStatus, number> = {
    changes_requested: 0,
    blocked: 1,
    in_progress: 2,
    todo: 3,
    in_review: 4,
    approved: 5,
  };
  return [...tasks].sort((a, b) => {
    const r = rank[a.status] - rank[b.status];
    if (r !== 0) return r;
    const ad = a.due_date ? new Date(a.due_date).getTime() : Number.POSITIVE_INFINITY;
    const bd = b.due_date ? new Date(b.due_date).getTime() : Number.POSITIVE_INFINITY;
    return ad - bd;
  });
}

/** Latest submission update per task (for the review queue). */
export async function fetchLatestSubmissions(client: Client, taskIds: string[]): Promise<Record<string, TaskUpdate>> {
  if (!taskIds.length) return {};
  const rows = unwrap(
    await client
      .from('task_updates')
      .select(UPDATE_SELECT)
      .eq('update_type', 'submission')
      .in('task_id', taskIds)
      .order('created_at', { ascending: false }),
  ) as unknown as Array<Database['public']['Tables']['task_updates']['Row'] & { author: PersonLite | null }>;
  const out: Record<string, TaskUpdate> = {};
  for (const r of rows) {
    if (!out[r.task_id]) out[r.task_id] = { ...r, attachments: parseAttachments(r.attachments) };
  }
  return out;
}

/** Revision requests across a set of tasks, newest first. */
export async function fetchRevisionHistory(client: Client, taskIds: string[]): Promise<TaskUpdate[]> {
  if (!taskIds.length) return [];
  const rows = unwrap(
    await client
      .from('task_updates')
      .select(UPDATE_SELECT)
      .eq('update_type', 'revision_request')
      .in('task_id', taskIds)
      .order('created_at', { ascending: false })
      .limit(100),
  ) as unknown as Array<Database['public']['Tables']['task_updates']['Row'] & { author: PersonLite | null }>;
  return rows.map((r) => ({ ...r, attachments: parseAttachments(r.attachments) }));
}

export interface ReviewActivity {
  author_id: string | null;
  update_type: 'approval' | 'revision_request';
  created_at: string;
}

/** Review decisions (approvals + change requests) for reviewer throughput metrics. */
export async function fetchReviewActivity(client: Client): Promise<ReviewActivity[]> {
  const rows = unwrap(
    await client
      .from('task_updates')
      .select('author_id, update_type, created_at')
      .in('update_type', ['approval', 'revision_request'])
      .order('created_at', { ascending: false })
      .limit(2000),
  );
  return rows as ReviewActivity[];
}

/** Average hours between submission and approval across approved tasks. */
export function avgReviewHours(tasks: Task[]): number | null {
  const samples = tasks
    .filter((t) => t.status === 'approved' && t.completed_at && t.approved_at)
    .map((t) => (new Date(t.approved_at!).getTime() - new Date(t.completed_at!).getTime()) / 3_600_000)
    .filter((h) => h >= 0);
  if (!samples.length) return null;
  return samples.reduce((a, b) => a + b, 0) / samples.length;
}

export function toPersonLite(p: Profile): PersonLite {
  return { id: p.id, full_name: p.full_name, email: p.email, job_title: p.job_title, avatar_url: p.avatar_url, role: p.role };
}

/** Latest submission per task currently in review — one query, no task-id round trip first. */
export async function fetchReviewQueueSubmissions(client: Client): Promise<Record<string, TaskUpdate>> {
  const rows = unwrap(
    await client
      .from('task_updates')
      .select(`${UPDATE_SELECT}, task:tasks!task_updates_task_id_fkey!inner(status)`)
      .eq('update_type', 'submission')
      .eq('task.status', 'in_review')
      .order('created_at', { ascending: false }),
  ) as unknown as Array<Database['public']['Tables']['task_updates']['Row'] & { author: PersonLite | null }>;
  const out: Record<string, TaskUpdate> = {};
  for (const r of rows) {
    if (!out[r.task_id]) out[r.task_id] = { ...r, attachments: parseAttachments(r.attachments) };
  }
  return out;
}

/** Revision requests on every task assigned to a developer — joined, single query. */
export async function fetchRevisionHistoryForDev(client: Client, devId: string): Promise<TaskUpdate[]> {
  const rows = unwrap(
    await client
      .from('task_updates')
      .select(`${UPDATE_SELECT}, task:tasks!task_updates_task_id_fkey!inner(assigned_to)`)
      .eq('update_type', 'revision_request')
      .eq('task.assigned_to', devId)
      .order('created_at', { ascending: false })
      .limit(100),
  ) as unknown as Array<Database['public']['Tables']['task_updates']['Row'] & { author: PersonLite | null }>;
  return rows.map((r) => ({ ...r, attachments: parseAttachments(r.attachments) }));
}

/** Checklist items of one task, in order. Resolves to null if checklists aren't set up yet. */
export async function fetchChecklist(client: Client, taskId: string): Promise<ChecklistItem[] | null> {
  const { data, error } = await client.from('task_checklist_items').select('*').eq('task_id', taskId).order('position').order('created_at');
  if (error) return null;
  return data;
}

/** Done / total checklist items per task (for progress on cards). Empty if not set up. */
export async function fetchChecklistCounts(client: Client): Promise<Map<string, ChecklistCount>> {
  const { data, error } = await client.from('task_checklist_items').select('task_id, is_done');
  const out = new Map<string, ChecklistCount>();
  if (error || !data) return out;
  for (const row of data) {
    const c = out.get(row.task_id) ?? { done: 0, total: 0 };
    c.total++;
    if (row.is_done) c.done++;
    out.set(row.task_id, c);
  }
  return out;
}
