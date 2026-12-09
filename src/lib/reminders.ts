import { createSupabaseAdminClient } from './supabase/admin';

export interface ReminderResult {
  dueSoon: number;
  overdue: number;
}

const OPEN_STATUSES = ['todo', 'in_progress', 'blocked', 'changes_requested'] as const;

/**
 * Daily due-date reminders, written as in-app notifications (and emailed when
 * email is configured):
 *  - due_soon: due within the next 24 hours → the assignee, once per task per day.
 *  - task_overdue: past due → the assignee and the task's creator, once per due date.
 * Tasks in review or approved are skipped (the developer has already delivered).
 */
export async function createDueReminders(now = new Date()): Promise<ReminderResult> {
  const admin = createSupabaseAdminClient();
  const in24h = new Date(now.getTime() + 24 * 3600_000).toISOString();

  const { data: tasks, error } = await admin
    .from('tasks')
    .select('id, task_key, title, due_date, assigned_to, created_by')
    .in('status', [...OPEN_STATUSES])
    .not('assigned_to', 'is', null)
    .not('due_date', 'is', null)
    .lt('due_date', in24h);
  if (error) throw new Error(error.message);
  if (!tasks?.length) return { dueSoon: 0, overdue: 0 };

  // Recent reminders, to avoid repeats.
  const since = new Date(now.getTime() - 40 * 24 * 3600_000).toISOString();
  const { data: recent } = await admin
    .from('notifications')
    .select('task_id, recipient_id, type, created_at')
    .in('type', ['due_soon', 'task_overdue'])
    .in(
      'task_id',
      tasks.map((t) => t.id),
    )
    .gte('created_at', since);

  const already = (taskId: string, recipient: string, type: string, after: string) =>
    (recent ?? []).some((r) => r.task_id === taskId && r.recipient_id === recipient && r.type === type && Date.parse(r.created_at) >= Date.parse(after));

  const rows: Array<{ recipient_id: string; task_id: string; type: string; message: string }> = [];
  const dayAgo = new Date(now.getTime() - 20 * 3600_000).toISOString();
  let dueSoon = 0;
  let overdue = 0;

  for (const t of tasks) {
    if (!t.assigned_to || !t.due_date) continue;
    if (Date.parse(t.due_date) >= now.getTime()) {
      if (!already(t.id, t.assigned_to, 'due_soon', dayAgo)) {
        rows.push({ recipient_id: t.assigned_to, task_id: t.id, type: 'due_soon', message: `${t.task_key} is due within 24 hours — ${t.title}` });
        dueSoon++;
      }
      continue;
    }
    // Overdue: one reminder per recipient per due date (a new due date can trigger another).
    const recipients = new Set([t.assigned_to, ...(t.created_by ? [t.created_by] : [])]);
    for (const r of recipients) {
      if (already(t.id, r, 'task_overdue', t.due_date)) continue;
      rows.push({
        recipient_id: r,
        task_id: t.id,
        type: 'task_overdue',
        message: r === t.assigned_to ? `${t.task_key} is overdue — ${t.title}` : `${t.task_key} assigned to your team is overdue — ${t.title}`,
      });
      overdue++;
    }
  }

  if (rows.length) {
    const { error: insertError } = await admin.from('notifications').insert(rows);
    if (insertError) throw new Error(insertError.message);
  }
  return { dueSoon, overdue };
}
