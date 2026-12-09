import { waitUntil } from '@vercel/functions';
import { PUBLIC_APP_NAME } from 'astro:env/client';
import type { Database } from '../database.types';
import { fmtDate } from '../format';
import { siteUrl } from '../site';
import { createSupabaseAdminClient } from '../supabase/admin';
import { emailConfigured, sendMail } from './mailer';

type NotificationRow = Database['public']['Tables']['notifications']['Row'];

/** In-app notification types that are also emailed. Comments and minor changes stay in-app only. */
export const EMAIL_TYPES: Record<string, { subject: (key: string) => string; cta: string }> = {
  task_assigned: { subject: (k) => `New task assigned: ${k}`, cta: 'Open task' },
  task_submitted: { subject: (k) => `${k} is ready for review`, cta: 'Review task' },
  task_blocked: { subject: (k) => `${k} is blocked`, cta: 'Open task' },
  changes_requested: { subject: (k) => `Changes requested on ${k}`, cta: 'See feedback' },
  task_approved: { subject: (k) => `${k} approved`, cta: 'Open task' },
  due_soon: { subject: (k) => `${k} is due soon`, cta: 'Open task' },
  task_overdue: { subject: (k) => `${k} is overdue`, cta: 'Open task' },
};

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

interface MailContext {
  message: string;
  subject: string;
  cta: string;
  url: string;
  task: { task_key: string; title: string; due_date: string | null } | null;
  settingsUrl: string;
}

function render({ message, cta, url, task, settingsUrl }: MailContext): { html: string; text: string } {
  const due = task?.due_date ? `Due ${fmtDate(task.due_date)}` : '';
  const html = `<!doctype html>
<html><body style="margin:0;background:#f3f2fe;font-family:Arial,Helvetica,sans-serif;color:#1a1b23">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:24px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #c4c5d7;border-radius:12px">
        <tr><td style="padding:20px 24px;border-bottom:1px solid #e8e7f3;font-weight:700;font-size:15px;color:#0037b0">${escapeHtml(PUBLIC_APP_NAME)}</td></tr>
        <tr><td style="padding:24px">
          <p style="margin:0 0 16px;font-size:15px;line-height:22px">${escapeHtml(message)}</p>
          ${
            task
              ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;background:#f3f2fe;border-radius:8px">
            <tr><td style="padding:12px 16px">
              <div style="font-family:Consolas,monospace;font-size:12px;color:#434655">${escapeHtml(task.task_key)}${due ? ` · ${escapeHtml(due)}` : ''}</div>
              <div style="font-size:14px;font-weight:600;margin-top:4px">${escapeHtml(task.title)}</div>
            </td></tr></table>`
              : ''
          }
          <a href="${escapeHtml(url)}" style="display:inline-block;background:#0037b0;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:10px 18px;border-radius:6px">${escapeHtml(cta)}</a>
        </td></tr>
        <tr><td style="padding:16px 24px;border-top:1px solid #e8e7f3;font-size:12px;line-height:18px;color:#747686">
          You get these emails because email notifications are on in your profile.
          <a href="${escapeHtml(settingsUrl)}" style="color:#4d5b94">Change this in My profile</a>.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>`;
  const text = [message, task ? `${task.task_key} — ${task.title}${due ? ` (${due})` : ''}` : '', `${cta}: ${url}`, '', `Turn these emails off in My profile: ${settingsUrl}`]
    .filter((l) => l !== '')
    .join('\n');
  return { html, text };
}

export interface DeliveryResult {
  claimed: number;
  sent: number;
  skipped: number;
  failed: number;
  disabled?: string;
}

/**
 * Email pending in-app notifications of the types in EMAIL_TYPES.
 * Rows are claimed atomically (claim_email_notifications), so concurrent
 * callers never double-send. Recipients who are inactive or opted out are skipped.
 */
export async function deliverPendingEmails(baseUrl: string, batchSize = 25): Promise<DeliveryResult> {
  const result: DeliveryResult = { claimed: 0, sent: 0, skipped: 0, failed: 0 };
  if (!emailConfigured()) return { ...result, disabled: 'SMTP is not configured' };

  const admin = createSupabaseAdminClient();
  const { data: rows, error } = await admin.rpc('claim_email_notifications', { p_types: Object.keys(EMAIL_TYPES), p_limit: batchSize });
  if (error) {
    // Migration not run yet: emails stay off, everything else keeps working.
    return { ...result, disabled: `Email queue unavailable: ${error.message}` };
  }
  const claimed = (rows ?? []) as NotificationRow[];
  result.claimed = claimed.length;
  if (!claimed.length) return result;

  const recipientIds = [...new Set(claimed.map((n) => n.recipient_id))];
  const taskIds = [...new Set(claimed.map((n) => n.task_id).filter((id): id is string => Boolean(id)))];
  const [{ data: people }, { data: tasks }] = await Promise.all([
    admin.from('profiles').select('id, email, role, status, email_notifications').in('id', recipientIds),
    taskIds.length ? admin.from('tasks').select('id, task_key, title, due_date').in('id', taskIds) : Promise.resolve({ data: [] }),
  ]);
  const personById = new Map((people ?? []).map((p) => [p.id, p]));
  const taskById = new Map((tasks ?? []).map((t) => [t.id, t]));

  const queue = claimed.map((n) => async () => {
    const person = personById.get(n.recipient_id);
    const meta = EMAIL_TYPES[n.type];
    if (!person || !meta || person.status !== 'active' || person.email_notifications === false) {
      result.skipped++;
      return;
    }
    const task = n.task_id ? (taskById.get(n.task_id) ?? null) : null;
    const url = task ? `${baseUrl}${person.role === 'dev' ? '/dev/tasks/' : '/admin/tasks/'}${task.id}` : baseUrl;
    const { html, text } = render({
      message: n.message,
      subject: meta.subject(task?.task_key ?? 'Task'),
      cta: meta.cta,
      url,
      task,
      settingsUrl: baseUrl,
    });
    try {
      await sendMail({ to: person.email, subject: meta.subject(task?.task_key ?? 'Task'), html, text });
      result.sent++;
    } catch (err) {
      result.failed++;
      console.error('[email] send failed', n.id, err instanceof Error ? err.message : err);
    }
  });

  // Small concurrency so a batch finishes quickly without hammering the SMTP server.
  const workers = Array.from({ length: Math.min(3, queue.length) }, async () => {
    for (let job = queue.shift(); job; job = queue.shift()) await job();
  });
  await Promise.all(workers);
  return result;
}

/**
 * Send any emails created by the request that just ran, after the response is
 * returned (Vercel keeps the function alive via waitUntil). Never throws.
 */
export function queueEmailDelivery(request: Request): void {
  if (!emailConfigured()) return;
  const base = siteUrl(request);
  const job = deliverPendingEmails(base)
    .then((r) => {
      if (r.failed || r.disabled) console.warn('[email] delivery', r);
    })
    .catch((err) => console.error('[email] delivery error', err));
  waitUntil(job);
}
