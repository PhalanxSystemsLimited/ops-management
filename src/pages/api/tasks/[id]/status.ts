import type { APIRoute } from 'astro';
import { dbFail, fail, isResponse, json, parseBody, requireRole } from '../../../../lib/api';
import { fetchTask } from '../../../../lib/queries';
import { devStatusSchema } from '../../../../lib/validation';
import { queueEmailDelivery } from '../../../../lib/email/notifications';

/** Developer workflow status: todo ↔ in_progress ↔ blocked (blocked needs a note). */
export const POST: APIRoute = async ({ params, request, locals }) => {
  const caller = requireRole(locals, ['dev', 'super_admin']);
  if (isResponse(caller)) return caller;
  const id = params.id;
  if (!id) return fail('Missing task id', 400);

  const body = await parseBody(request, devStatusSchema);
  if (isResponse(body)) return body;
  if (body.status === 'blocked' && !body.note) return fail('Describe what is blocking you', 422);

  const { error } = await locals.supabase.rpc('dev_set_task_status', {
    p_task_id: id,
    p_status: body.status,
    p_note: body.note ?? null,
  });
  if (error) return dbFail(error);
  queueEmailDelivery(request);
  return json({ task: await fetchTask(locals.supabase, id) });
};
