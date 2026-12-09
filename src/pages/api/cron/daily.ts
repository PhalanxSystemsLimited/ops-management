import type { APIRoute } from 'astro';
import { CRON_SECRET } from 'astro:env/server';
import { fail, json } from '../../../lib/api';
import { deliverPendingEmails } from '../../../lib/email/notifications';
import { createDueReminders } from '../../../lib/reminders';
import { siteUrl } from '../../../lib/site';
import { createSupabaseAdminClient } from '../../../lib/supabase/admin';

/**
 * Daily job (Vercel cron, see vercel.json):
 *  1. keeps the Supabase project active (one small query),
 *  2. creates due-soon / overdue reminders,
 *  3. sends any notification emails still waiting.
 * Protected by CRON_SECRET (Vercel sends `Authorization: Bearer <CRON_SECRET>`).
 */
export const GET: APIRoute = async ({ request }) => {
  if (!CRON_SECRET) return fail('CRON_SECRET is not configured', 500);
  if (request.headers.get('authorization') !== `Bearer ${CRON_SECRET}`) return fail('Unauthorized', 401);

  const started = Date.now();
  const { error: pingError } = await createSupabaseAdminClient().from('badges').select('id').limit(1);
  if (pingError) return fail(`Database ping failed: ${pingError.message}`, 503);

  let reminders: unknown;
  try {
    reminders = await createDueReminders();
  } catch (err) {
    reminders = { error: err instanceof Error ? err.message : String(err) };
  }

  // Send in batches until the queue is empty or ~20s have passed (function limit is 30s).
  const emails = { sent: 0, skipped: 0, failed: 0, disabled: undefined as string | undefined };
  const base = siteUrl(request);
  while (Date.now() - started < 20_000) {
    const r = await deliverPendingEmails(base, 25);
    emails.sent += r.sent;
    emails.skipped += r.skipped;
    emails.failed += r.failed;
    emails.disabled = r.disabled;
    if (r.disabled || r.claimed === 0) break;
  }

  return json({ status: 'ok', db: 'ok', reminders, emails, ms: Date.now() - started, time: new Date().toISOString() });
};
