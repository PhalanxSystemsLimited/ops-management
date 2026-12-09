import type { APIRoute } from 'astro';
import { dbFail, fail, isResponse, json, parseBody, requireRole } from '../../lib/api';
import { notificationsSchema } from '../../lib/validation';

/** Mark notifications as read: `{ all: true }` or `{ ids: [...] }`. */
export const POST: APIRoute = async ({ request, locals }) => {
  const caller = requireRole(locals);
  if (isResponse(caller)) return caller;

  const body = await parseBody(request, notificationsSchema);
  if (isResponse(body)) return body;
  if (!body.all && !body.ids?.length) return fail('Nothing to mark', 422);

  let query = locals.supabase.from('notifications').update({ is_read: true }).eq('recipient_id', caller.id).eq('is_read', false);
  if (!body.all && body.ids) query = query.in('id', body.ids);
  const { error } = await query;
  if (error) return dbFail(error);
  return json({ ok: true });
};
