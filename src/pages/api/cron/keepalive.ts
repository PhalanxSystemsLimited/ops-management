import type { APIRoute } from 'astro';
import { CRON_SECRET } from 'astro:env/server';
import { fail, json } from '../../../lib/api';
import { createSupabaseAdminClient } from '../../../lib/supabase/admin';

/**
 * Keeps the Supabase database active (free projects pause after a week with no
 * activity). Called daily by the Vercel cron in vercel.json, which sends
 * `Authorization: Bearer <CRON_SECRET>` automatically when CRON_SECRET is set.
 */
export const GET: APIRoute = async ({ request }) => {
  if (!CRON_SECRET) return fail('CRON_SECRET is not configured', 500);
  if (request.headers.get('authorization') !== `Bearer ${CRON_SECRET}`) return fail('Unauthorized', 401);

  const started = Date.now();
  const { error } = await createSupabaseAdminClient().from('badges').select('id').limit(1);
  if (error) return fail(`Database ping failed: ${error.message}`, 503);

  return json({ status: 'ok', db: 'ok', ms: Date.now() - started, time: new Date().toISOString() });
};
